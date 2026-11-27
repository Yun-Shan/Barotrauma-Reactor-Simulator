using System.Globalization;
using System.Reflection;
using System.Runtime.Loader;
using System.Text.Json;
using System.Text.RegularExpressions;

// Metadata and pure numeric formatting only. No game entry point or GUI is run.
class ConfigRules
{
    static readonly BindingFlags All = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.Static;
    static object Field(object value, string name) => value.GetType().GetField(name)!.GetValue(value)!;
    static void Main(string[] args)
    {
        Console.InputEncoding = System.Text.Encoding.UTF8;
        Console.OutputEncoding = new System.Text.UTF8Encoding(false);
        var directory = Path.GetFullPath(args[0]);
        AssemblyLoadContext.Default.Resolving += (_, name) => {
            string file = Path.Combine(directory, name.Name + ".dll");
            return File.Exists(file) ? AssemblyLoadContext.Default.LoadFromAssemblyPath(file) : null;
        };
        var game = AssemblyLoadContext.Default.LoadFromAssemblyPath(Path.Combine(directory, "DedicatedServer.dll"));
        var core = AssemblyLoadContext.Default.LoadFromAssemblyPath(Path.Combine(directory, "BarotraumaCore.dll"));
        var formatters = new[] { game,core }.SelectMany(a => a.GetTypes()).SelectMany(t => t.GetMethods(All))
            .Where(m => m.IsStatic && m.Name == "Format" && m.ReturnType == typeof(string) && m.GetParameters().Length == 2
                && m.GetParameters()[0].ParameterType == typeof(float) && m.GetParameters()[1].ParameterType == typeof(int)).ToArray();
        var formatter = formatters.Single();
        using var document = JsonDocument.Parse(Console.In.ReadToEnd());
        var checks = new List<object>();
        foreach (var entry in document.RootElement.GetProperty("properties").EnumerateArray())
        {
            string kind = entry.GetProperty("className").GetString()!, key = entry.GetProperty("property").GetString()!, text = entry.GetProperty("value").GetString()!;
            var property = game.GetType("Barotrauma.Items.Components." + kind, true)!.GetProperty(key, All);
            var editable = property?.GetCustomAttributes(true).FirstOrDefault(a => a.GetType().Name is "InGameEditable" or "ConditionallyEditable");
            var reasons = new List<string>();
            string? enteredText = null;
            object? rules = null;
            bool conditional = editable?.GetType().Name == "ConditionallyEditable";
            if (property == null || editable == null) reasons.Add("Not an in-game editable property");
            else if (conditional && !(key == "LinkToChat" && (bool)editable.GetType().GetMethod("IsEditable", All)!.Invoke(editable, new object?[] { null })!))
                reasons.Add("Conditional in-game editing is unavailable");
            else if ((bool)Field(editable,"ReadOnly")) reasons.Add("Read-only property");
            else if (property.PropertyType == typeof(float))
            {
                int decimals = (int)Field(editable,"DecimalCount");
                float min = (float)Field(editable,"MinValueFloat"), max = (float)Field(editable,"MaxValueFloat");
                rules = new { type="float", min, max, decimals };
                if (!float.TryParse(text,NumberStyles.Float,CultureInfo.InvariantCulture,out float value) || !float.IsFinite(value)) reasons.Add("Not a finite float");
                else
                {
                    // Digits/dot/minus are the GUINumberInput text filter. This
                    // property can use an equivalent decimal spelling without E.
                    enteredText = (string)formatter.Invoke(null,new object[] { value,decimals })!;
                    if (!Regex.IsMatch(enteredText,@"^-?[0-9]+(?:\.[0-9]*)?$")) reasons.Add("Float input text filter rejects formatted value");
                    float entered = float.Parse(enteredText,NumberStyles.Any,CultureInfo.InvariantCulture);
                    if (value < min || value > max) reasons.Add("Outside InGameEditable range");
                    if (BitConverter.SingleToInt32Bits(value) != BitConverter.SingleToInt32Bits(entered)) reasons.Add("Enter/deselect reformats to a different float");
                    if (key == "Frequency" && (value < 0 || value > 240)) reasons.Add("Oscillator setter clamps outside 0..240");
                    if (key == "TimeFrame" && value < 0) reasons.Add("TimeFrame setter clamps negative input");
                }
            }
            else if (property.PropertyType == typeof(int))
            {
                int min = (int)Field(editable,"MinValueInt"), max = (int)Field(editable,"MaxValueInt");
                rules = new { type="int",min,max };
                if (!int.TryParse(text,out int value) || value < min || value > max) reasons.Add("Outside integer input range");
                else if (key == "SelectedConnection" && (value < 0 || value > 9)) reasons.Add("Selector setter clamps outside 0..9");
                enteredText = text;
            }
            else if (property.PropertyType == typeof(bool))
            {
                rules = new { type="bool" }; if (!bool.TryParse(text,out _)) reasons.Add("Not a checkbox value"); enteredText = text;
            }
            else if (property.PropertyType.IsEnum)
            {
                rules = new { type="enum", values=Enum.GetNames(property.PropertyType) };
                if (!Enum.TryParse(property.PropertyType,text,true,out object? value) || !Enum.IsDefined(property.PropertyType,value!)) reasons.Add("Not a listed enum option");
                enteredText = text;
            }
            else if (property.PropertyType == typeof(string))
            {
                int maxLength = (int)Field(editable,"MaxLength");
                // Memory/Output setters cap UTF-16 length. Regex.FalseOutput
                // and SignalCheck.TargetSignal are uncapped auto-properties.
                int? setterLimit = key == "Value" || key == "Output" || key == "FalseOutput" && kind != "RegExFindComponent" ? 200 : null;
                rules = new { type="string",attributeMaxLength=maxLength,setterLimit };
                if (maxLength > 0 && text.Length > maxLength || setterLimit.HasValue && text.Length > setterLimit.Value) reasons.Add("String exceeds input/setter length");
                if (key == "Expression") try { _ = new Regex(text,RegexOptions.None,TimeSpan.FromMilliseconds(50)); } catch { reasons.Add("Invalid .NET regex"); }
                enteredText = text;
            }
            else reasons.Add("Unhandled input type");
            checks.Add(new { className=kind,property=key,value=text,enteredText,rules,conditional,
                condition = conditional ? "AllowLinkingWifiToChat must not be disabled by server settings" : null,
                legal=reasons.Count==0,reasons });
        }
        var limitedString = new[] { game, core }.SelectMany(a => a.GetTypes()).FirstOrDefault(t => t.Name == "NetLimitedString");
        var labelLengthLimit = limitedString?.GetField("MaxLength", All)?.GetValue(null);
        Console.WriteLine(JsonSerializer.Serialize(new { gameVersion=game.GetName().Version?.ToString(),
            floatFormatter=formatter.DeclaringType!.FullName + "." + formatter.Name,labelLengthLimit,checks }));
    }
}
