'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { oracle } = require('./differential.cjs');
const { assertTraceEquivalent, comparisonPolicy } = require('./trace-comparison.cjs');
const { CircuitSimulator, parseBlueprint, writeBlueprint, catalog, boxInputPorts, boxOutputPorts, prefabAliases } = require('..');
const { parseDocument } = require('../blueprint.js');
const upstream = require('./upstream.json');
const libraryPaths = require('./blueprint-paths.cjs');
const root = path.resolve(__dirname, '..');
const gameDir = process.env.BAROTRAUMA_DIR || 'F:\\Game\\Steam\\steamapps\\common\\Barotrauma';
const savedBlueprintsDir = process.env.BAROTRAUMA_BLUEPRINTS_DIR || path.join(gameDir, 'LocalMods/Blueprints_saved_blueprints');
const hash = text => createHash('sha256').update(text).digest('hex');

function savedBlueprints(directory = savedBlueprintsDir) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...savedBlueprints(filename));
    else if (entry.isFile() && /\.txt$/i.test(entry.name)) files.push(filename);
  }
  return files.sort();
}

function installedPorts() {
  const filename = path.join(gameDir, 'Content/Items/Electricity/signalitems.xml');
  const doc = parseDocument(fs.readFileSync(filename, 'utf8'));
  const items = doc.children.find(n => n.name === 'Items').children;
  const prefabNames = items.filter(n => n.name === 'Item' && (n.attributes.Tags || '').split(',').map(t => t.trim()).includes('circuitboxcomponent')).map(n => n.attributes.identifier).sort();
  assert.deepEqual(prefabNames, Object.keys(catalog).sort(), 'Installed circuit box component set changed');
  const byName = new Map(items.map(item => [item.attributes?.identifier, item]));
  function componentPanel(name) {
    const item = byName.get(name);
    if (!name || !item) return null;
    return item.children.find(n => n.name?.toLowerCase() === 'connectionpanel') ?? componentPanel(item.attributes.variantof);
  }
  for (const prefab of prefabNames) {
    const component = componentPanel(prefab);
    assert.ok(component, prefab);
    for (const direction of ['input', 'output']) {
      const pins = component.children.filter(n => n.name === direction).map(n => n.attributes.name).sort();
      assert.deepEqual(pins, [...catalog[prefab][direction + 's']].sort(), prefab + ' ' + direction);
    }
  }
  const panel = items.find(n => n.attributes?.identifier === 'circuitbox').children.find(n => n.name === 'ConnectionPanel');
  const names = direction => panel.children.filter(n => n.name === direction)
    .map((n, index) => ({ name: n.attributes.name, order: Number(n.attributes.displayorderoverride ?? index) }))
    .sort((a, b) => a.order - b.order).map(n => n.name);
  const ports = { inputPorts: names('input'), outputPorts: names('output') };
  assert.deepEqual(ports.inputPorts, boxInputPorts, 'Installed circuit box input order changed');
  assert.deepEqual(ports.outputPorts, boxOutputPorts, 'Installed circuit box output order changed');
  return { ...ports, componentPrefabs: prefabNames, prefabFile: filename, prefabSha256: hash(fs.readFileSync(filename)) };
}

function inputProfiles() {
  const continuous = [];
  for (let frame = 1; frame <= 600; frame++) for (let i = 0; i <= 9; i++) {
    const value = frame <= 120 ? (i === 1 ? 1000 + frame * 10 : i === 2 ? 80 : frame % 5 ? 0 : 1)
      : frame <= 240 ? 0 : frame <= 360 ? (i === 1 ? 3000 : i === 2 ? 160 : 1)
      : frame <= 480 ? (frame % 7 ? -0.5 : '') : (i === 2 ? 80 : frame % 11 ? '1' : 'invalid');
    continuous.push({ frame, port: 'signal_in' + i, value: String(value) });
  }
  const pulses = [];
  for (const frame of [1, 2, 901, 902]) for (let i = 0; i <= 9; i++) pulses.push({ frame, port: 'signal_in' + i, value: frame % 2 ? '1' : '0' });
  return [{ name: 'continuous-values-and-branches', frames: 600, inputs: continuous }, { name: 'button-pulses-idle-and-countdown', frames: 1200, inputs: pulses }];
}

function simulateImported(text, profile) {
  const sim = new CircuitSimulator(text, { loadMode: 'blueprints', trace: true });
  const timeline = new Map(), trace = [];
  for (const event of profile.inputs) { if (!timeline.has(event.frame)) timeline.set(event.frame, []); timeline.get(event.frame).push(event); }
  for (let frame = 1; frame <= profile.frames; frame++) {
    sim.step(timeline.get(frame) || []);
    trace.push(...sim.world.trace.map(({ time, box, sender, ...event }) => event));
  }
  return { blueprint: sim.blueprint, trace };
}

function modRequest(text, profile, ports) {
  return { mode: 'modImport', modSource: path.join(root, '.cache/blueprints/Blueprints/Lua/load_blueprint.lua'),
    utilitiesSource: path.join(root, '.cache/blueprints/Blueprints/Lua/utilities/utilities.lua'),
    catalog, inputPorts: ports.inputPorts, outputPorts: ports.outputPorts, text, frames: profile.frames, inputs: profile.inputs };
}

function verifyAllPrefabImports(ports) {
  const settings = { ClampMin: '-100', ClampMax: '100', TimeFrame: '0.1', Output: 'digits', FalseOutput: 'NO', TargetSignal: '1', Value1: '01', Value2: '2.5',
    ContinuousOutput: '1', UseHSV: 'True', UseRadians: 'True', IsOn: 'False', Separator: ':', Exponent: '2.5', Modulus: '3.5',
    Delay: '0.033333335', ResetWhenSignalReceived: 'False', ResetWhenDifferentSignalReceived: 'True', UseCaptureGroup: 'True', OutputEmptyCaptureGroup: 'True',
    Expression: '(?<digits>\\d+)', OutputType: 'Sine', Frequency: '13.55', Channel: '3', SelectedConnection: '3', WrapAround: 'False', SkipEmptyConnections: 'False',
    MaxOutputLength: '3', MaxValueLength: '3', Writeable: 'False', Range: '100', Function: 'Floor' };
  const components = Object.entries(catalog).map(([prefab, definition], id) => ({ id, prefab, className: definition.className, properties: settings }));
  components.push({ id: components.length, prefab: 'wificomponent', className: 'WifiComponent', properties: settings });
  const wires = components.flatMap(c => catalog[c.prefab].outputs.filter(name => !name.startsWith('power_')).map(name => ({
    from: { target: c.id, name }, to: { target: null, name: 'signal_out' + c.id % 10 } }))).map((w, id) => ({ ...w, id }));
  const inputs = [];
  const values = ['0','1','-1','2.5','invalid','','NaN','Infinity','0.0001','90','123.5','-0'];
  for (let i = 0; i < values.length; i++) for (const c of components) for (const port of catalog[c.prefab].inputs.filter(name => !name.startsWith('power_'))) inputs.push({ frame: i + 1, target: c.id, port, value: values[i] });
  const profile = { frames: 24, inputs }, aliases = Object.fromEntries(Object.entries(prefabAliases).map(([old, current]) => [current, old]));
  const variants = [components, components.map(c => ({ ...c, prefab: aliases[c.prefab] || c.prefab }))].map(items => writeBlueprint({ components: items, wires }));
  const results = oracle(variants.map(text => modRequest(text, profile, ports)));
  return results.map((result, i) => {
    if (result.error) throw new Error('All-prefab mod import: ' + result.error);
    assert.deepEqual(result.diagnostics, [], 'All-prefab mod diagnostics');
    const actual = simulateImported(variants[i], profile);
    const stats = assertTraceEquivalent(actual.trace, result.simulation.trace, 'All-prefab post-mod traces');
    if (i) assert.deepEqual(result.simulation.trace, results[0].simulation.trace, 'Legacy prefab aliases changed execution');
    return { variant: i ? 'legacy-prefab-aliases' : 'current-prefabs', componentPrefabs: Object.keys(catalog).length,
      frames: profile.frames, inputEvents: inputs.length, signalEventsCompared: result.simulation.trace.length,
      numericToleranceMatches: stats.numericToleranceMatches, maxAcceptedAbsoluteError: stats.maxAcceptedAbsoluteError, failures: 0 };
  });
}

function verifyModImports(onProgress = () => {}) {
  const ports = installedPorts(), local = savedBlueprints();
  assert.ok(local.length, 'No saved local Blueprints files found: ' + savedBlueprintsDir);
  const active = savedBlueprints(libraryPaths.simplified);
  const files = [
    ...upstream.files.filter(f => f.path.endsWith('.txt')).map(f => ({ group: 'upstream-example', filename: path.join(root, '.cache/blueprints', f.path) })),
    ...local.map(filename => ({ group: 'local-saved-blueprint', filename })),
    ...active.map(filename => ({ group: 'active-blueprint', filename })),
    { group: 'simulator-example', filename: path.join(root, 'examples/adder.txt') }
  ];
  const profiles = inputProfiles(), checks = [];
  let events = 0;
  for (const file of files) {
    const waveform = file.group === 'active-blueprint' && path.basename(path.dirname(file.filename)) === '负载模板';
    const tolerance = waveform ? 0.001 : comparisonPolicy.absoluteNumericTolerance;
    const bytes = fs.readFileSync(file.filename), original = bytes.toString('utf8');
    const blueprint = parseBlueprint(original); assert.equal(writeBlueprint(blueprint), original);
    const canonical = writeBlueprint(blueprint, { canonical: true });
    const variants = [{ name: 'original', text: original }];
    if (file.group !== 'active-blueprint') variants.push({ name: 'rewritten', text: canonical });
    const scenarios = variants.flatMap(variant => profiles.map(profile => ({ variant, profile })));
    const results = oracle(scenarios.map(({ variant, profile }) => modRequest(variant.text, profile, ports)));
    const runs = [];
    for (let i = 0; i < scenarios.length; i++) {
      const { variant, profile } = scenarios[i], result = results[i];
      if (result.error) throw new Error(file.filename + ': ' + result.error);
      assert.equal(result.simulation.version, upstream.gameVersion);
      assert.deepEqual(result.diagnostics, [], file.filename + ': original mod diagnostics');
      const actual = simulateImported(variant.text, profile), expected = result.simulation.trace;
      let stats, waveformOutputComparison, strictSimulatorTolerancePassed = true;
      try {
        assert.deepEqual(actual.blueprint.components.map(c => [c.id, c.prefab, c.className]), result.components.map(c => [c.id, c.prefab, c.className]));
        assert.deepEqual(actual.blueprint.wires.map(w => [w.from, w.to]), result.wires.map(w => [w.from, w.to]));
        stats = assertTraceEquivalent(actual.trace, expected, `${file.filename} ${variant.name} ${profile.name}`, tolerance);
        if (waveform) {
          waveformOutputComparison = assertTraceEquivalent(
            actual.trace.filter(e => e.component === null), expected.filter(e => e.component === null), file.filename, 0.0001);
          try { assertTraceEquivalent(actual.trace, expected, file.filename); }
          catch { strictSimulatorTolerancePassed = false; }
        }
        if (variant.name === 'rewritten') assert.deepEqual(expected, results[i - profiles.length].simulation.trace, 'Re-export changed game behavior');
      } catch (error) {
        const index = error.eventIndex ?? Math.min(actual.trace.length, expected.length);
        fs.writeFileSync(path.join(root, '.cache/mod-validation-failure.json'), JSON.stringify({ file, variant: variant.name, profile: profile.name, imported: result, actual: actual.trace, mismatch: index }, null, 2));
        throw new Error(`${file.filename} ${variant.name} ${profile.name}: ${error.message.slice(0, 700)}; trace event ${index}`);
      }
      events += expected.length;
      runs.push({ variant: variant.name, inputProfile: profile.name, frames: profile.frames, inputEvents: profile.inputs.length,
        componentCount: result.components.length, acceptedWireCount: result.wires.length, propertyWrites: result.propertyWrites.length,
        signalEventsCompared: expected.length, boxOutputEventsCompared: expected.filter(e => e.component === null).length,
        absoluteNumericTolerance: tolerance, strictSimulatorTolerancePassed, waveformOutputComparison,
        numericToleranceMatches: stats.numericToleranceMatches, maxAcceptedAbsoluteError: stats.maxAcceptedAbsoluteError, failures: 0 });
    }
    checks.push({ ...file, sha256: hash(bytes), rewrittenSha256: hash(canonical), runs });
    onProgress(`Post-mod DLL comparison passed: ${file.group} / ${path.basename(file.filename)}`);
  }
  const allPrefabImportChecks = verifyAllPrefabImports(ports);
  return { profile: 'Original Lua parse/add-components/add-wires/write-properties; actual DLL instances run after writing; empty new box, sufficient inventory, paused during import; 60 Hz after import',
    savedBlueprintsDirectory: savedBlueprintsDir, upstreamFiles: files.filter(f => f.group === 'upstream-example').length, localFiles: local.length,
    simulatorExamples: 1, activeBlueprintFiles: active.length, scenarios: checks.reduce((sum, check) => sum + check.runs.length, 0), signalEventsCompared: events,
    circuitBoxPorts: ports, inputProfiles: profiles.map(({ name, frames, inputs }) => ({ name, frames, inputEvents: inputs.length, sha256: hash(JSON.stringify(inputs)) })),
    comparisonPolicy, allPrefabImportChecks, files: checks };
}

module.exports = { verifyModImports, verifyAllPrefabImports, savedBlueprints, savedBlueprintsDir, inputProfiles, installedPorts, modRequest, simulateImported };
