using System.Text.Json;

partial class GameOracle
{
    // Exercise Reactor and ReactorBase on an isolated powered item.
    // The test supplies AvailableFuel as the containing status effects would.
    static object ReactorTiming(JsonElement request)
    {
        ResetRuntime();
        var item = NewItem("reactor");
        Set(item, "MaxCondition", 100f);
        Set(item, "InvulnerableToDamage", true);
        var reactor = Empty(T("Reactor"));
        Set(reactor, "item", item);
        Set(reactor, "_powerOn", true);
        Set(reactor, "fireDelay", float.MaxValue);

        foreach (var setting in request.GetProperty("initial").EnumerateObject())
        {
            if (setting.Name == "temperatureBoost") Set(reactor, setting.Name, setting.Value.GetSingle());
            else SetProperty(reactor, setting.Name, setting.Value);
        }
        foreach (string pin in new[] { "power_value_out", "load_value_out", "fuel_out", "fuel_percentage_left", "temperature_out", "meltdown_warning" })
            NewPort(item, null, pin, true);
        var fissionPin = NewPort(item, null, "set_fissionrate", false);
        var turbinePin = NewPort(item, null, "set_turbineoutput", false);
        var timing = T("Barotrauma.Timing").GetField("TotalTimeUnpaused", All)!;
        var rows = new List<object>();
        try
        {
            foreach (var step in request.GetProperty("steps").EnumerateArray())
            {
                frame++;
                timing.SetValue(null, frame / 60d);
                float load = step.GetProperty("load").GetSingle();
                Set(reactor, "AvailableFuel", step.GetProperty("fuel").GetSingle());
                var range = Invoke(reactor, "MinMaxPowerOut", null, load)!;
                Invoke(reactor, "GetConnectionPowerOut", null, 0f, range, load);

                void Apply(string name, object pin)
                {
                    if (step.TryGetProperty(name, out var command))
                        Invoke(reactor, "ReceiveSignal", Signal(command), pin);
                }
                string? trigger = step.TryGetProperty("trigger", out var field) ? field.GetString() : null;
                observeSignal = (pin, _) =>
                {
                    if (pin != trigger) return;
                    Apply("fission", fissionPin);
                    Apply("turbine", turbinePin);
                };
                if (trigger == null)
                {
                    Apply("fission", fissionPin);
                    Apply("turbine", turbinePin);
                }
                Invoke(reactor, "Update", 1f / 60f, null);
                var state = new[] { "temperature", "fissionRate", "turbineOutput", "TargetFissionRate", "TargetTurbineOutput", "CorrectTurbineOutput", "temperatureBoost" };
                rows.Add(state.Select(name => (double)(float)Get(reactor, name)!).ToArray());
            }
        }
        finally
        {
            observeSignal = null;
        }
        return new { version = game.GetName().Version!.ToString(), trace = trace.ToArray(), rows };
    }
}
