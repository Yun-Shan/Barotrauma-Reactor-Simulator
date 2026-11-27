using System.Globalization;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Xml.Linq;

partial class GameOracle
{
    sealed record HeadsetEvent(int frame, string value);
    sealed class HeadsetProbe(object transmitter)
    {
        float previousCooldown;
        public void CaptureFrame(int frame, List<HeadsetEvent> events)
        {
            var cooldown = (float)Get(transmitter, "chatMsgCooldown")!;
            // One second of float32 cooldown drops below zero before it can
            // be set again. An increase to a positive value marks delivery.
            if (cooldown > 0 && cooldown > previousCooldown)
                events.Add(new HeadsetEvent(frame, (string)Get(transmitter, "prevSignal")!));
            previousCooldown = cooldown;
        }
    }

    static HeadsetProbe AttachHeadset(object transmitter)
    {
        var item = NewItem("test-headset");
        var inventory = Empty(T("Barotrauma.ItemInventory"));
        Set(inventory, "Owner", Empty(T("Barotrauma.Character")));
        Set(item, "parentInventory", inventory);
        var element = new XElement("WifiComponent", new XAttribute("LinkToChat", "true"));
        var receiver = Activator.CreateInstance(T("WifiComponent"), All, null, new[] { item, Content(element) }, CultureInfo.InvariantCulture)!;
        Set(receiver, "channel", Get(transmitter, "channel"));
        return new HeadsetProbe(transmitter);
    }

    // The inventory is a fixture; Planter.Update still calls the real
    // Growable.OnGrowthTick. Suppress unrelated fruit/branch generation.
    static object PlantTiming(JsonElement request)
    {
        ResetRuntime();
        var planterType = T("Planter");
        RuntimeHelpers.RunClassConstructor(planterType.TypeHandle);
        var planter = Empty(planterType);
        var seed = Empty(T("Growable"));
        var soil = NewItem("planter");
        var seedItem = NewItem("seed");
        Set(seedItem, "Prefab", Empty(T("Barotrauma.ItemPrefab")));
        Set(planter, "item", soil);
        Set(soil, "hasInWaterStatusEffects", true);
        Set(seed, "item", seedItem);
        var container = Empty(T("ItemContainer"));
        Set(container, "Inventory", Empty(T("Barotrauma.ItemInventory")));
        Set(planter, "container", container);
        var seeds = Array.CreateInstance(seed.GetType(), 1);
        seeds.SetValue(seed, 0);
        Set(planter, "GrowableSeeds", seeds);
        InitCollection(planter, "PlantSlots");
        InitCollection(seed, "Vines");
        Set(seed, "productDelay", int.MinValue);
        foreach (var (name, value) in new[] { ("MaxWater", "maxWater"), ("WaterUsedPerSecond", "dry"), ("ExtraWaterUsedPerSecondWhileFlooded", "extra"), ("Health", "health") })
            SetProperty(seed, name, request.GetProperty(value));
        Set(seed, "FullyGrown", true);
        Set(planter, "FertilizerCapacity", 100f);
        var initialFertilizer = request.GetProperty("fertilizer").GetSingle();
        var initialTimer = request.TryGetProperty("timer", out var timer) ? timer.GetSingle() : 0f;
        Set(planter, "fertilizer", initialFertilizer);
        Set(planter, "growthTickTimer", initialTimer);

        var sensorItem = NewItem("waterdetector");
        Set(sensorItem, "hasInWaterStatusEffects", true);
        var sensor = Activator.CreateInstance(T("WaterDetector"), All, null, new[] { sensorItem, Content(new XElement("WaterDetector")) }, CultureInfo.InvariantCulture)!;
        var step = (float)(double)T("Barotrauma.Timing").GetField("Step", All)!.GetRawConstantValue()!;
        var update = planter.GetType().GetMethod("Update", All)!;
        var sensorUpdate = sensor.GetType().GetMethod("Update", All)!;
        var hpField = Field(seed.GetType(), "health");
        var timerField = Field(planter.GetType(), "growthTickTimer");
        var fertilizerField = Field(planter.GetType(), "fertilizer");
        var sensorField = Field(sensor.GetType(), "isInWater");
        var wet = request.GetProperty("wet").GetBoolean();
        var switchWater = request.GetProperty("waterChanges").EnumerateArray().ToDictionary(e => e[0].GetInt32(), e => e[1].GetBoolean());
        var fertilize = request.GetProperty("fertilize").EnumerateArray().ToDictionary(e => e[0].GetInt32(), e => e[1].GetSingle());
        var args = new object?[] { step, null };
        var frames = request.GetProperty("frames").GetInt32();
        var terminalOnly = request.TryGetProperty("terminalOnly", out var terminal) && terminal.GetBoolean();
        var rows = new List<object>();
        // Given the current actual plant state, keep the physical wet/dry
        // state fixed and replay the DLL to zero, including fertilizer expiry.
        var predictions = new Dictionary<(float Health, float Timer, float Fertilizer, bool Wet), int>();
        int Predict(float health, float elapsed, float fertilizer, bool inWater)
        {
            var key = (Health: health, Timer: elapsed, Fertilizer: fertilizer, Wet: inWater);
            if (predictions.TryGetValue(key, out var remaining)) return remaining;
            var visited = new List<(float Health, float Timer, float Fertilizer, bool Wet)>();
            var growing = key;
            while (!predictions.TryGetValue(growing, out remaining) && growing.Health > 0f)
            {
                visited.Add(growing);
                if (visited.Count > 600000) throw new InvalidOperationException("Plant did not run out of water");
                update.Invoke(planter, args);
                growing = ((float)hpField.GetValue(seed)!, (float)timerField.GetValue(planter)!, (float)fertilizerField.GetValue(planter)!, inWater);
            }
            for (int j = visited.Count - 1; j >= 0; j--) predictions[visited[j]] = ++remaining;
            hpField.SetValue(seed, health);
            timerField.SetValue(planter, elapsed);
            fertilizerField.SetValue(planter, fertilizer);
            Set(seed, "Decayed", health == 0f);
            return remaining;
        }
        int? emptyFrame = null;
        for (int i = 1; i <= frames; i++)
        {
            if (switchWater.TryGetValue(i, out var state)) wet = state;
            if (fertilize.TryGetValue(i, out var amount)) Set(planter, "fertilizer", Math.Clamp((float)fertilizerField.GetValue(planter)! + amount, 0, 100));
            Set(soil, "inWater", wet);
            Set(sensorItem, "inWater", wet);
            update.Invoke(planter, args);
            sensorUpdate.Invoke(sensor, args);
            var health = (float)hpField.GetValue(seed)!;
            if (!terminalOnly)
            {
                var elapsed = (float)timerField.GetValue(planter)!;
                var fertilizer = (float)fertilizerField.GetValue(planter)!;
                rows.Add(new { health, timer = elapsed, fertilizer, wet, sensor = (bool)sensorField.GetValue(sensor)!,
                    left = Predict(health, elapsed, fertilizer, wet) });
            }
            if (health == 0) { emptyFrame ??= i; if (terminalOnly) break; }
        }
        return new { version = game.GetName().Version!.ToString(), step, rows, emptyFrame };
    }
}
