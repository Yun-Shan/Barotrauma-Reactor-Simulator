using System.Collections;
using System.Globalization;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.Loader;
using System.Text.Json;
using System.Xml.Linq;
using HarmonyLib;
using MoonSharp.Interpreter;

// Test oracle only: loads installed assemblies. Never invokes GameMain or Main.
partial class GameOracle
{
    const BindingFlags All = BindingFlags.Instance | BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;
    static Assembly game = null!;
    static readonly Dictionary<object, (int? Id, string Pin)> ports = new(ReferenceEqualityComparer.Instance);
    static readonly Dictionary<object, object> sources = new(ReferenceEqualityComparer.Instance);
    static readonly List<object> trace = new();
    static Action<string, object>? observeSignal;
    static int frame;
    static Type T(string name) => game.GetType(name.Contains('.') ? name : "Barotrauma.Items.Components." + name, true)!;
    static FieldInfo Field(Type type, string name)
    {
        for (Type? t = type; t != null; t = t.BaseType)
        {
            var field = t.GetField(name, All | BindingFlags.DeclaredOnly) ?? t.GetField("<" + name + ">k__BackingField", All | BindingFlags.DeclaredOnly);
            if (field != null) return field;
        }
        throw new Exception("Field not found: " + type.Name + "." + name);
    }
    static object? Get(object target, string name) => Field(target.GetType(), name).GetValue(target);
    static void Set(object target, string name, object? value) => Field(target.GetType(), name).SetValue(target, value);
    static object? Invoke(object target, string method, params object?[] args) => target.GetType().GetMethod(method, All)!.Invoke(target, args);
    static object Empty(Type type) => RuntimeHelpers.GetUninitializedObject(type);
    static object ListOf(Type type) => Activator.CreateInstance(typeof(List<>).MakeGenericType(type))!;
    static void InitCollection(object target, string name) { var field = Field(target.GetType(), name); field.SetValue(target, Activator.CreateInstance(field.FieldType)); }
    static object Content(XElement node) => Activator.CreateInstance(T("Barotrauma.ContentXElement"), All, null, new object?[] { null, node }, null)!;
    static void AddComponent(object item, object component)
    {
        ((IList)Get(item, "components")!).Add(component);
        var map = (IDictionary)Get(item, "componentsByType")!;
        for (Type? type = component.GetType(); type != null && type != typeof(object); type = type.BaseType)
        {
            if (!map.Contains(type)) map[type] = ListOf(T("ItemComponent"));
            ((IList)map[type]!).Add(component);
        }
    }
    static object NewItem(object sourceId)
    {
        object item = Empty(T("Barotrauma.Item"));
        foreach (var name in new[] { "components", "componentsByType", "connections", "LastSentSignalRecipients", "delayedSignals" }) InitCollection(item, name);
        Set(item, "condition", 100f); sources[item] = sourceId; return item;
    }
    static object NewPort(object item, int? id, string name, bool output)
    {
        object port = Empty(T("Connection"));
        Set(port, "Name", name); Set(port, "item", item); Set(port, "IsOutput", output); Set(port, "IsPower", name == "power_in" || name == "power_out");
        Set(port, "MaxWires", 5);
        foreach (var field in new[] { "wires", "removedWires", "recipients", "CircuitBoxConnections" }) InitCollection(port, field);
        ((IDictionary)Get(item, "connections")!)[name] = port; ports[port] = (id, name); return port;
    }
    static void AddPhysicalWire(object a, object b)
    {
        var wire = Empty(T("Wire")); var array = Array.CreateInstance(T("Connection"), 2);
        array.SetValue(a, 0); array.SetValue(b, 1); Set(wire, "connections", array);
        Invoke(Get(a, "wires")!, "Add", wire); Invoke(Get(b, "wires")!, "Add", wire);
    }
    static object Immutable(Type elementType, IEnumerable<object> items)
    {
        var list = (IList)ListOf(elementType); foreach (var item in items) list.Add(item);
        return typeof(System.Collections.Immutable.ImmutableArray).GetMethods().Single(m => m.Name == "CreateRange" && m.IsGenericMethod && m.GetParameters().Length == 1 && m.GetParameters()[0].ParameterType.GetGenericTypeDefinition() == typeof(IEnumerable<>))
            .MakeGenericMethod(elementType).Invoke(null, new object[] { list })!;
    }
    static void Capture(object __instance, object __0)
    {
        if (!ports.TryGetValue(__instance, out var port)) return;
        object? source = Get(__0, "source");
        trace.Add(new { frame, component = port.Id, port = port.Pin, value = Get(__0, "value"), stepsTaken = Get(__0, "stepsTaken"),
            source = source != null && sources.TryGetValue(source, out var name) ? name : null,
            power = (double)(float)Get(__0, "power")!, strength = (double)(float)Get(__0, "strength")!, creationTime = Get(__0, "CreationTime") });
        observeSignal?.Invoke(port.Pin, __0);
    }
    static object Signal(JsonElement input)
    {
        var value = input.GetProperty("value").ValueKind == JsonValueKind.Null ? null : input.GetProperty("value").ToString();
        return Activator.CreateInstance(T("Signal"), All, null, new object?[] { value, input.TryGetProperty("stepsTaken", out var steps) ? steps.GetInt32() : 0,
            null, null, input.TryGetProperty("power", out var power) ? power.GetSingle() : 0f, input.TryGetProperty("strength", out var strength) ? strength.GetSingle() : 1f }, null)!;
    }
    static void SetProperty(object component, string name, JsonElement value)
    {
        var prop = component.GetType().GetProperty(name, All | BindingFlags.IgnoreCase);
        if (prop == null || !prop.CanWrite) return;
        Type type = prop.PropertyType; string text = value.ToString();
        object? converted = type == typeof(string) ? text : type.IsEnum ? Enum.Parse(type, text, true) : Convert.ChangeType(text, type, CultureInfo.InvariantCulture);
        prop.SetValue(component, converted);
    }
    static void ResetRuntime()
    {
        ports.Clear(); sources.Clear(); trace.Clear(); frame = 0;
        T("Barotrauma.Timing").GetField("TotalTimeUnpaused", All)!.SetValue(null, 0d);
        foreach (var type in new[] { "Barotrauma.CoroutineManager", "WifiComponent" })
            foreach (var field in T(type).GetFields(All).Where(f => f.IsStatic && (f.Name == "Coroutines" || f.Name == "coroutinePass" || f.Name == "list"))) ((IList)field.GetValue(null)!).Clear();
    }
    static void Connect(object a, object b, Dictionary<string, object> wrappers, object zero, object box, bool physical)
    {
        if (physical) AddPhysicalWire(a, b);
        foreach (var pair in new[] { (a, b), (b, a) })
        {
            var one = ports[pair.Item1]; var two = ports[pair.Item2];
            if (one.Id == null && one.Pin.StartsWith("signal_in"))
            {
                object destination = two.Id == null ? wrappers[two.Pin] : Activator.CreateInstance(T("Barotrauma.CircuitBoxNodeConnection"), All, null, new object?[] { zero, null, pair.Item2, box }, null)!;
                var list = (IList)Get(wrappers[one.Pin], "ExternallyConnectedTo")!;
                if (!list.Cast<object>().Any(c => ReferenceEquals(Get(c, "Connection"), pair.Item2))) list.Add(destination);
            }
            if (one.Id != null && two.Id == null)
            {
                var list = (IList)Get(pair.Item1, "CircuitBoxConnections")!; if (!list.Contains(wrappers[two.Pin])) list.Add(wrappers[two.Pin]);
            }
        }
    }
    static object Run(JsonElement request)
    {
        ResetRuntime();
        var boxItem = NewItem("box0"); var box = Empty(T("CircuitBox")); Set(box, "item", boxItem); AddComponent(boxItem, box);
        var nodes = new Dictionary<(int? Id, string Name), object>(); var wrappers = new Dictionary<string, object>();
        var zero = Activator.CreateInstance(T("Barotrauma.CircuitBoxInputConnection").GetConstructors(All).Single().GetParameters()[0].ParameterType)!;
        foreach (bool output in new[] { false, true })
        {
            var names = request.TryGetProperty(output ? "outputPorts" : "inputPorts", out var customPorts) ? customPorts.EnumerateArray().Select(e => e.GetString()!).ToArray() : Enumerable.Range(0, 10).Select(i => (output ? "signal_out" : "signal_in") + i).ToArray();
            foreach (string name in names)
            {
            var port = NewPort(boxItem, null, name, output); nodes[(null, name)] = port;
            wrappers[name] = Activator.CreateInstance(T(output ? "Barotrauma.CircuitBoxOutputConnection" : "Barotrauma.CircuitBoxInputConnection"), All, null, new[] { zero, port, box }, null)!;
            }
        }
        Set(box, "Inputs", Immutable(T("Barotrauma.CircuitBoxInputConnection"), wrappers.Where(kv => kv.Key.StartsWith("signal_in")).Select(kv => kv.Value)));
        var components = new Dictionary<int, object>(); var defs = request.GetProperty("components").EnumerateArray().ToArray();
        foreach (var def in defs)
        {
            int id = def.GetProperty("id").GetInt32(); string kind = def.GetProperty("className").GetString()!;
            object item = NewItem("box0/" + id); var element = new XElement(kind);
            if (def.TryGetProperty("worldPosition", out var position)) {
                var rectangleType = Field(item.GetType(), "rect").FieldType;
                Set(item, "rect", Activator.CreateInstance(rectangleType, position.GetProperty("x").GetInt32(), position.GetProperty("y").GetInt32(), 0, 0));
            }
            if (def.TryGetProperty("prefabProperties", out var prefabProps)) foreach (var prop in prefabProps.EnumerateObject()) element.SetAttributeValue(prop.Name, prop.Value.ToString());
            object component = Activator.CreateInstance(T(kind), All, null, new[] { item, Content(element) }, null)!;
            components[id] = component; AddComponent(item, component);
            var panel = Empty(T("ConnectionPanel")); Set(panel, "item", item); InitCollection(panel, "Connections"); AddComponent(item, panel);
            foreach (var direction in new[] { "inputs", "outputs" }) foreach (var pin in def.GetProperty(direction).EnumerateArray())
            {
                string name = pin.GetString()!; var port = NewPort(item, id, name, direction == "outputs"); nodes[(id, name)] = port;
                ((IList)Get(panel, "Connections")!).Add(port);
            }
            if (def.TryGetProperty("condition", out var condition)) Set(item, "condition", condition.GetSingle());
            Invoke(component, "OnItemLoaded");
            if (def.TryGetProperty("properties", out var props)) foreach (var prop in props.EnumerateObject()) SetProperty(component, prop.Name, prop.Value);
        }
        foreach (var wire in request.GetProperty("wires").EnumerateArray())
        {
            object Endpoint(string key)
            {
                var ep = wire.GetProperty(key); int? id = ep.GetProperty("target").ValueKind == JsonValueKind.Null ? null : int.Parse(ep.GetProperty("target").ToString());
                return nodes[(id, ep.GetProperty("name").GetString()!)];
            }
            var a = Endpoint("from"); var b = Endpoint("to");
            Connect(a, b, wrappers, zero, box, ports[a].Id != null && ports[b].Id != null && (!wire.TryGetProperty("backingItemId", out var backing) || backing.GetString() != ""));
        }
        var order = request.TryGetProperty("updateOrder", out var updateOrder) ? updateOrder.EnumerateArray().Select(n => n.GetInt32()).ToArray() : defs.Select(d => d.GetProperty("id").GetInt32()).ToArray();
        return Execute(request, components, nodes, order);
    }
    static object Execute(JsonElement request, Dictionary<int, object> components, Dictionary<(int? Id, string Name), object> nodes, int[] order)
    {
        int count = request.GetProperty("frames").GetInt32();
        var inputs = request.TryGetProperty("inputs", out var events) ? events.EnumerateArray().ToArray() : Array.Empty<JsonElement>();
        var receive = T("Connection").GetMethod("SendSignalIntoConnection", All)!;
        var coroutineUpdate = T("Barotrauma.CoroutineManager").GetMethod("Update", All)!;
        double time = 0;
        var chatProbe = request.TryGetProperty("headset", out var radio) ? AttachHeadset(components[radio.GetInt32()]) : null;
        var chat = new List<HeadsetEvent>();
        for (frame = 1; frame <= count; frame++)
        {
            time += 1d / 60d; T("Barotrauma.Timing").GetField("TotalTimeUnpaused", All)!.SetValue(null, time);
            var frameInputs = inputs.Where(e => e.GetProperty("frame").GetInt32() == frame).ToArray();
            void Deliver(IEnumerable<JsonElement> events)
            {
            foreach (var input in events)
            {
                if (input.TryGetProperty("property", out var property)) { SetProperty(components[input.GetProperty("target").GetInt32()], property.GetString()!, input.GetProperty("value")); continue; }
                int? id = input.TryGetProperty("target", out var target) && target.ValueKind != JsonValueKind.Null ? target.GetInt32() : null;
                receive.Invoke(null, new[] { Signal(input), nodes[(id, input.GetProperty("port").GetString()!)] });
            }
            }
            Deliver(frameInputs.Where(e => !e.TryGetProperty("beforeUpdate", out _) && !(e.TryGetProperty("afterUpdates", out var late) && late.GetBoolean())));
            foreach (int id in order)
            {
                Deliver(frameInputs.Where(e => e.TryGetProperty("beforeUpdate", out var before) && before.GetInt32() == id));
                var component = components[id];
                if ((bool)component.GetType().GetProperty("IsActive", All)!.GetValue(component)! && (float)Get(Get(component, "item")!, "condition")! > 0) Invoke(component, "Update", 1f / 60f, null);
            }
            Deliver(frameInputs.Where(e => e.TryGetProperty("afterUpdates", out var late) && late.GetBoolean()));
            coroutineUpdate.Invoke(null, new object[] { false, 1f / 60f });
            if (chatProbe != null) chatProbe.CaptureFrame(frame, chat);
        }
        return chatProbe == null ? new { version = game.GetName().Version!.ToString(), trace = trace.ToArray() }
            : new { version = game.GetName().Version!.ToString(), trace = trace.ToArray(), chat };
    }
    static object Numbers(JsonElement request)
    {
        var results = new List<object>();
        foreach (var input in request.GetProperty("values").EnumerateArray())
        {
            string text = input.GetString()!; bool valid = float.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var value);
            bool any = float.TryParse(text, NumberStyles.Any, CultureInfo.InvariantCulture, out var anyValue);
            results.Add(new { text, valid, formatted = value.ToString("G", CultureInfo.InvariantCulture), any, anyFormatted = anyValue.ToString("G", CultureInfo.InvariantCulture), bits = BitConverter.SingleToInt32Bits(value) });
        }
        return results;
    }
    static object AngleConversions(JsonElement request)
    {
        var vectorType = T("Barotrauma.CircuitBoxInputConnection").GetConstructors(All).Single().GetParameters()[0].ParameterType;
        var helper = vectorType.Assembly.GetType("Microsoft.Xna.Framework.MathHelper", true)!;
        var toDegrees = helper.GetMethod("ToDegrees", new[] { typeof(float) })!.CreateDelegate<Func<float, float>>();
        var rows = request.GetProperty("radianBits").EnumerateArray().Select(bits => {
            int inputBits = bits.GetInt32(); float radians = BitConverter.Int32BitsToSingle(inputBits), degrees = toDegrees(radians);
            return new { radianBits = BitConverter.SingleToInt32Bits(radians), degreeBits = BitConverter.SingleToInt32Bits(degrees), degrees = degrees.ToString("G", CultureInfo.InvariantCulture) };
        }).ToArray();
        return new { version = game.GetName().Version!.ToString(), mathHelperAssembly = helper.Assembly.FullName, mathHelperDll = helper.Assembly.Location, rows };
    }
    static object RegexCases(JsonElement request)
    {
        return request.GetProperty("cases").EnumerateArray().Select(c => {
            try {
                var regex = new System.Text.RegularExpressions.Regex(c.GetProperty("pattern").GetString()!, System.Text.RegularExpressions.RegexOptions.None, TimeSpan.FromMilliseconds(50));
                var match = regex.Match(c.GetProperty("input").GetString()!);
                return (object)new { success = match.Success, index = match.Index, length = match.Length, groups = regex.GetGroupNames().ToDictionary(n => n, n => match.Groups[n].Value) };
            } catch (Exception e) { return new { error = e.GetType().Name }; }
        }).ToArray();
    }
    static object UnicodeData()
    {
        var ranges = new List<int[]>(); int start = 0, previous = (int)char.GetUnicodeCategory('\0');
        for (int i = 1; i <= 65536; i++) {
            int current = i == 65536 ? -1 : (int)char.GetUnicodeCategory((char)i);
            if (current != previous) { ranges.Add(new[] { start, i, previous }); start = i; previous = current; }
        }
        return ranges;
    }
    static object? LuaValue(DynValue value)
    {
        return value.Type switch {
            DataType.Nil or DataType.Void => null,
            DataType.Boolean => value.Boolean,
            DataType.Number => value.Number,
            DataType.String => value.String,
            DataType.Tuple => value.Tuple.Select(LuaValue).ToArray(),
            DataType.Table => value.Table.Pairs.All(p => p.Key.Type == DataType.Number)
                ? value.Table.Pairs.OrderBy(p => p.Key.Number).Select(p => LuaValue(p.Value)).ToArray()
                : value.Table.Pairs.ToDictionary(p => p.Key.String, p => LuaValue(p.Value)),
            _ => throw new Exception("Unexpected Lua value " + value.Type)
        };
    }
    static object? ParseWithMod(JsonElement request)
    {
        var script = new Script();
        script.Options.DebugPrint = _ => { };
        script.DoString("blue_prints = { add_advertisement_label = function() end }");
        script.DoString(File.ReadAllText(request.GetProperty("modSource").GetString()!));
        var function = script.Globals.Get("blue_prints").Table.Get("parseXML");
        return LuaValue(script.Call(function, request.GetProperty("text").GetString()!));
    }
    static object? BindingProbe()
    {
        var script = new Script();
        var array = System.Collections.Immutable.ImmutableArray.Create("signal_in1", "signal_in2", "signal_in3");
        UserData.RegisterType(array.GetType(), MoonSharp.Interpreter.InteropAccessMode.Reflection);
        script.Globals.Set("connectors", DynValue.FromObject(script, array));
        return LuaValue(script.DoString("return connectors[0], connectors[1], connectors.Length"));
    }
    static void Main(string[] args)
    {
        Console.InputEncoding = System.Text.Encoding.UTF8; Console.OutputEncoding = new System.Text.UTF8Encoding(false);
        string gameDir = Path.GetFullPath(args.Length > 0 ? args[0] : @"F:\Game\Steam\steamapps\common\Barotrauma");
        AssemblyLoadContext.Default.Resolving += (_, name) => { string path = Path.Combine(gameDir, name.Name + ".dll"); return File.Exists(path) ? AssemblyLoadContext.Default.LoadFromAssemblyPath(path) : null; };
        game = AssemblyLoadContext.Default.LoadFromAssemblyPath(Path.Combine(gameDir, "DedicatedServer.dll"));
        var harmony = new Harmony("circuitbox.oracle.trace");
        harmony.Patch(T("Connection").GetMethod("SendSignal", All)!, prefix: new HarmonyMethod(typeof(GameOracle).GetMethod(nameof(Capture), All)));
        string? line;
        while ((line = Console.ReadLine()) != null) try
        {
            using var document = JsonDocument.Parse(line); var request = document.RootElement;
            object? result = request.TryGetProperty("mode", out var mode) ? mode.GetString() switch { "numbers" => Numbers(request), "angleConversions" => AngleConversions(request), "regex" => RegexCases(request), "unicode" => UnicodeData(), "blueprint" => ParseWithMod(request), "bindingProbe" => BindingProbe(), "modImport" => ImportWithMod(request), "plantTiming" => PlantTiming(request), "reactorTiming" => ReactorTiming(request), _ => Run(request) } : Run(request);
            Console.WriteLine(JsonSerializer.Serialize(result));
        }
        catch (Exception e) { Console.WriteLine(JsonSerializer.Serialize(new { error = e is InterpreterException lua ? lua.DecoratedMessage + "\n" + e : e.ToString() })); }
    }
}
