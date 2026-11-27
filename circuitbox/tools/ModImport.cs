using System.Collections;
using System.Globalization;
using System.Reflection;
using System.Text.Json;
using System.Xml.Linq;
using MoonSharp.Interpreter;

partial class GameOracle
{
    // Executes the original mod's electrical writing functions. GUI selection,
    // inventory supply and Timer.Wait are adapters; all property writes target
    // real DLL components and connection validation is the game's own method.
    // No Update is run during this paused-import fixture.
    static object ImportWithMod(JsonElement request)
    {
        ResetRuntime();
        var script = new Script();
        var callbacks = new Queue<DynValue>();
        var defs = new List<Dictionary<string, object?>>();
        var wires = new List<object>(); var writes = new List<object>(); var diagnostics = new List<string>();
        script.Options.DebugPrint = line => diagnostics.Add(line);
        var actualComponents = new List<object>();
        var catalog = request.GetProperty("catalog");
        var boxItem = NewItem("box0"); var box = Empty(T("CircuitBox")); Set(box, "item", boxItem); AddComponent(boxItem, box);
        var zero = Activator.CreateInstance(T("Barotrauma.CircuitBoxInputConnection").GetConstructors(All).Single().GetParameters()[0].ParameterType)!;
        var peers = new Dictionary<Table, object>();
        var nodes = new Dictionary<(int? Id, string Name), object>(); var wrappers = new Dictionary<string, object>();
        var componentTable = new Table(script); var ioNodes = new Table(script);
        var proxyBox = new Table(script); proxyBox.Set("Components", DynValue.NewTable(componentTable)); proxyBox.Set("InputOutputNodes", DynValue.NewTable(ioNodes));
        DynValue Fn(Func<CallbackArguments, DynValue> action) => DynValue.NewCallback((_, args) => action(args));
        Table Endpoint(object connection, int? target, string name)
        {
            nodes[(target, name)] = Get(connection, "Connection")!;
            var proxy = new Table(script); proxy.Set("name", DynValue.NewString(name));
            proxy.Set("target", target.HasValue ? DynValue.NewNumber(target.Value) : DynValue.Nil);
            peers[proxy] = connection; return proxy;
        }
        foreach (bool output in new[] { false, true })
        {
            var array = new Table(script);
            var names = request.GetProperty(output ? "outputPorts" : "inputPorts").EnumerateArray().Select(v => v.GetString()!).ToArray();
            for (int i = 0; i < names.Length; i++)
            {
                var port = NewPort(boxItem, null, names[i], output);
                var wrapper = Activator.CreateInstance(T(output ? "Barotrauma.CircuitBoxOutputConnection" : "Barotrauma.CircuitBoxInputConnection"), All, null, new[] { zero, port, box }, null)!;
                wrappers[names[i]] = wrapper;
                array.Set(DynValue.NewNumber(i), DynValue.NewTable(Endpoint(wrapper, null, names[i])));
            }
            array.Set("length", DynValue.NewNumber(names.Length));
            var node = new Table(script); node.Set("Connectors", DynValue.NewTable(array)); ioNodes.Set(output ? 2 : 1, DynValue.NewTable(node));
        }
        Set(box, "Inputs", Immutable(T("Barotrauma.CircuitBoxInputConnection"), wrappers.Where(kv => kv.Key.StartsWith("signal_in")).Select(kv => kv.Value)));
        var ui = new Table(script); string wirePrefab = "redwire";
        ui.Set("SelectWire", Fn(args => { wirePrefab = args[1].Table.Get("identifier").String; return DynValue.Nil; }));
        proxyBox.Set("UI", DynValue.NewTable(ui));
        proxyBox.Set("AddComponent", Fn(args => {
            string prefab = args[0].Table.Get("identifier").String;
            var definition = catalog.GetProperty(prefab); int id = defs.Count;
            string kind = definition.GetProperty("className").GetString()!;
            var item = NewItem("box0/" + id); var element = new XElement(kind);
            foreach (var prop in definition.GetProperty("prefabProperties").EnumerateObject()) element.SetAttributeValue(prop.Name, prop.Value.ToString());
            var component = Activator.CreateInstance(T(kind), All, null, new[] { item, Content(element) }, null)!; actualComponents.Add(component); AddComponent(item, component);
            var panel = Empty(T("ConnectionPanel")); Set(panel, "item", item); InitCollection(panel, "Connections"); AddComponent(item, panel);
            var realNode = Empty(T("Barotrauma.CircuitBoxComponent")); Set(realNode, "Item", item); Set(realNode, "ID", (ushort)id);
            var connectors = new Table(script); int index = 0;
            foreach (string direction in new[] { "inputs", "outputs" }) foreach (var pin in definition.GetProperty(direction).EnumerateArray())
            {
                string name = pin.GetString()!; var port = NewPort(item, id, name, direction == "outputs"); ((IList)Get(panel, "Connections")!).Add(port);
                if (name == "power_in" || name == "power_out") continue;
                var wrapper = Activator.CreateInstance(T("Barotrauma.CircuitBoxNodeConnection"), All, null, new[] { zero, realNode, port, box }, null)!;
                connectors.Set(DynValue.NewNumber(index++), DynValue.NewTable(Endpoint(wrapper, id, name)));
            }
            connectors.Set("length", DynValue.NewNumber(index)); Invoke(component, "OnItemLoaded");
            var properties = new Dictionary<string, object?>();
            var def = new Dictionary<string, object?> { ["id"] = id, ["prefab"] = prefab, ["className"] = kind, ["position"] = LuaValue(args[1]), ["properties"] = properties };
            defs.Add(def);
            var proxyComponent = new Table(script); var meta = new Table(script);
            meta.Set("__newindex", Fn(setArgs => {
                string key = setArgs[1].String; var prop = component.GetType().GetProperty(key, All | BindingFlags.IgnoreCase) ?? throw new ScriptRuntimeException("Unknown property " + key);
                var value = setArgs[2]; Type type = prop.PropertyType; object? converted;
                try {
                    if (type == typeof(string)) converted = value.Type == DataType.String ? value.String : throw new Exception("Expected string");
                    else if (type == typeof(bool)) converted = value.Type == DataType.Boolean ? value.Boolean : throw new Exception("Expected bool");
                    else if (type.IsEnum) converted = value.Type == DataType.Number ? Enum.ToObject(type, (int)value.Number) : throw new Exception("Expected enum");
                    else converted = Convert.ChangeType(value.Type == DataType.Number ? (object)value.Number : value.String, type, CultureInfo.InvariantCulture);
                    prop.SetValue(component, converted);
                } catch (Exception error) { throw new ScriptRuntimeException(error.Message); }
                var final = prop.GetValue(component); string text = final is IFormattable formattable ? formattable.ToString(null, CultureInfo.InvariantCulture) : final?.ToString() ?? "";
                properties[prop.Name] = text; writes.Add(new { target = id, property = prop.Name, value = text }); return DynValue.Nil;
            }));
            meta.Set("__index", Fn(getArgs => {
                string key = getArgs[1].String;
                if (key == "WaveType") { var waves = new Table(script); int i = 0; foreach (string wave in new[] { "Pulse","Sawtooth","Sine","Square","Triangle" }) waves.Set(wave, DynValue.NewNumber(i++)); return DynValue.NewTable(waves); }
                var prop = component.GetType().GetProperty(key, All | BindingFlags.IgnoreCase); return prop == null ? DynValue.Nil : DynValue.FromObject(script, prop.GetValue(component));
            })); proxyComponent.MetaTable = meta;
            var proxyItem = new Table(script);
            proxyItem.Set("GetComponentString", Fn(getArgs => getArgs[0].String == kind ? DynValue.NewTable(proxyComponent) : DynValue.Nil));
            proxyItem.Set("GetInGameEditableProperties", Fn(_ => {
                bool IsEditable(object attribute) => attribute.GetType().Name == "InGameEditable" ||
                    attribute.GetType().Name == "ConditionallyEditable" &&
                    (bool)attribute.GetType().GetMethod("IsEditable", All)!.Invoke(attribute, new[] { item })!;
                var editable = component.GetType().GetProperties(All).Where(p => p.GetCustomAttributes(true).Any(IsEditable)).Select(p => p.Name).ToArray(); int i = 0;
                return Fn(__ => {
                    if (i >= editable.Length) return DynValue.Nil;
                    var tuple = new Table(script); var property = new Table(script); property.Set("name", DynValue.NewString(editable[i++]));
                    tuple.Set("Item2", DynValue.NewTable(property)); return DynValue.NewTable(tuple);
                });
            }));
            var proxyNode = new Table(script); proxyNode.Set("ID", DynValue.NewNumber(id)); proxyNode.Set("Item", DynValue.NewTable(proxyItem)); proxyNode.Set("Connectors", DynValue.NewTable(connectors));
            componentTable.Set(id + 1, DynValue.NewTable(proxyNode)); return DynValue.Nil;
        }));
        proxyBox.Set("AddWire", Fn(args => {
            var from = args[0].Table; var to = args[1].Table;
            var a = peers[from]; var b = peers[to];
            if (!(bool)T("CircuitBox").GetMethod("VerifyConnection", All)!.Invoke(null, new[] { a, b })!) { diagnostics.Add("Connection rejected"); return DynValue.Nil; }
            object EndpointData(Table t) => new { name = t.Get("name").String, target = t.Get("target").IsNil() ? (int?)null : (int)t.Get("target").Number };
            var aTarget = from.Get("target"); var bTarget = to.Get("target");
            Connect(Get(a, "Connection")!, Get(b, "Connection")!, wrappers, zero, box, !aTarget.IsNil() && !bTarget.IsNil());
            wires.Add(new { id = wires.Count, prefab = wirePrefab, backingItemId = !aTarget.IsNil() && !bTarget.IsNil() ? wires.Count + ",0" : "", from = EndpointData(from), to = EndpointData(to) }); return DynValue.Nil;
        }));
        var proxyBoxItem = new Table(script); proxyBoxItem.Set("GetComponentString", Fn(_ => DynValue.NewTable(proxyBox)));
        var timer = new Table(script); timer.Set("Wait", Fn(args => { callbacks.Enqueue(args[0]); return DynValue.Nil; })); script.Globals.Set("Timer", DynValue.NewTable(timer));
        var prefabs = new Table(script); prefabs.Set("GetItemPrefab", Fn(args => { var p = new Table(script); p.Set("identifier", DynValue.NewString(args[0].String)); return DynValue.NewTable(p); })); script.Globals.Set("ItemPrefab", DynValue.NewTable(prefabs));
        script.Globals.Set("Vector2", Fn(args => { var p = new Table(script); p.Set("x", args[0]); p.Set("y", args[1]); return DynValue.NewTable(p); }));
        script.DoString("blue_prints = { add_advertisement_label = function() end }; Game = { IsSubEditor = true }; LuaUserData = { MakeMethodAccessible = function() end }; Descriptors = { ['Barotrauma.CircuitBoxUI'] = {} }");
        string helpers = File.ReadAllText(request.GetProperty("utilitiesSource").GetString()!);
        int begin = helpers.IndexOf("function blue_prints.getNthValue(", StringComparison.Ordinal), end = helpers.IndexOf("function blue_prints.get_circuit_box_lock_status(", StringComparison.Ordinal);
        script.DoString(helpers[begin..end]);
        begin = helpers.IndexOf("function blue_prints.getFurthestRightElement(", StringComparison.Ordinal); end = helpers.IndexOf("function blue_prints.print_all_saved_files(", StringComparison.Ordinal);
        script.DoString(helpers[begin..end]);
        script.DoString(File.ReadAllText(request.GetProperty("modSource").GetString()!));
        var mod = script.Globals.Get("blue_prints").Table; mod.Set("most_recent_circuitbox", DynValue.NewTable(proxyBoxItem)); mod.Set("time_delay_between_loops", DynValue.NewNumber(100));
        diagnostics.Clear();
        var parsed = script.Call(mod.Get("parseXML"), request.GetProperty("text").GetString()!).Tuple;
        void Drain() { int count = 0; while (callbacks.Count > 0) { if (++count > 10000) throw new Exception("Mod callbacks did not complete"); script.Call(callbacks.Dequeue()); } }
        script.Call(mod.Get("add_all_components_to_circuitbox"), parsed[2], DynValue.NewNumber(1), DynValue.NewTable(script)); Drain();
        script.Globals.Set("__adapter_box", DynValue.NewTable(proxyBox));
        script.DoString("for _, c in ipairs(__adapter_box.Components) do for i=0,c.Connectors.length-1 do assert(c.Connectors[i], 'Missing connector '..c.ID..':'..i..' / '..c.Connectors.length) end end");
        script.Call(mod.Get("add_wires_to_circuitbox_recursive"), parsed[3], DynValue.NewNumber(1)); Drain();
        script.Call(mod.Get("update_values_in_components"), parsed[2]); Drain();
        object? simulation = request.TryGetProperty("frames", out _) ? Execute(request, actualComponents.Select((c, i) => (c, i)).ToDictionary(p => p.i, p => p.c), nodes, Enumerable.Range(0, actualComponents.Count).ToArray()) : null;
        return new { components = defs, wires, propertyWrites = writes, diagnostics, simulation, inputPorts = request.GetProperty("inputPorts"), outputPorts = request.GetProperty("outputPorts"),
            importProfile = "Original mod electrical writers; sufficient inventory; paused simulation during Timer callbacks" };
    }
}
