'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { assertTraceEquivalent, comparisonPolicy } = require('./trace-comparison.cjs');
const { CircuitSimulator, catalog, numeric, readBlueprintFile } = require('..');
const gameDir = process.env.BAROTRAUMA_DIR || 'F:\\Game\\Steam\\steamapps\\common\\Barotrauma';
const dll = path.join(__dirname, 'bin/Debug/net8.0/GameOracle.dll');
function oracle(requests) {
  const result = spawnSync('dotnet', [dll, gameDir], { input: requests.map(r => JSON.stringify(r)).join('\n') + '\n', encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, timeout: 120000 });
  if (result.error) throw result.error;
  if (result.status) throw new Error(result.stderr || result.stdout);
  const lines = result.stdout.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length !== requests.length) throw new Error('Unexpected oracle output: ' + result.stdout.slice(0, 3000));
  return lines.map(line => JSON.parse(line));
}
function request(blueprint, frames, inputs = []) {
  return { ...blueprint, components: blueprint.components.map(c => ({ ...catalog[c.prefab], ...c })), frames, inputs };
}
function simulate(req) {
  const sim = new CircuitSimulator(req, { trace: true, updateOrder: req.updateOrder });
  const trace = [];
  for (let frame = 1; frame <= req.frames; frame++) {
    sim.step(req.inputs.filter(e => e.frame === frame));
    trace.push(...sim.world.trace.map(({ time, box, sender, ...rest }) => rest));
  }
  return trace;
}
function comparisonCases() {
  return [
    {
      name: 'Equals fixed fallback replaces the expired cached string',
      ...request({ components: [{ id: 0, prefab: 'equalscomponent', properties: { Value1: '01', TimeFrame: '0.02' } }], wires: [] }, 10, [
        { frame: 2, target: 0, port: 'signal_in2', value: '01' },
        { frame: 3, target: 0, port: 'signal_in1', value: '1' },
        { frame: 7, target: 0, property: 'Value1', value: '' },
        { frame: 8, target: 0, port: 'signal_in2', value: '01' },
      ]),
    },
    {
      name: 'Greater fixed fallback leaves the expired wired float cached',
      ...request({ components: [{ id: 0, prefab: 'greatercomponent', properties: { Value1: '50', Value2: '40.5' } }], wires: [] }, 10, [
        { frame: 2, target: 0, port: 'signal_in1', value: '39' },
        { frame: 4, target: 0, property: 'Value1', value: 'invalid' },
        { frame: 6, target: 0, port: 'signal_in1', value: 'invalid' },
        { frame: 8, target: 0, property: 'Value2', value: '' },
      ]),
    },
    ...['signalcheckcomponent', 'regexcomponent', 'equalscomponent', 'greatercomponent', 'andcomponent', 'orcomponent', 'xorcomponent'].map(prefab => {
      const pins = catalog[prefab].inputs.filter(port => /^signal_in/.test(port));
      return {
        name: `${prefab} set_falseoutput preserves a long wired string and accepts empty`,
        ...request({ components: [{ id: 0, prefab, properties: { MaxOutputLength: 3, FalseOutput: '', Expression: '^1$', TargetSignal: '1' } }], wires: [] }, 7, [
          { frame: 2, target: 0, port: 'set_falseoutput', value: 'literal false' },
          ...pins.map(port => ({ frame: 3, target: 0, port, value: '0' })),
          { frame: 5, target: 0, port: 'set_falseoutput', value: '' },
          ...pins.map(port => ({ frame: 6, target: 0, port, value: '0' })),
          // Wake boolean operators even when they previously went idle.
          { frame: 1, target: 0, port: pins[0], value: '1' },
        ].map(event => prefab === 'equalscomponent' && event.port === 'signal_in2' ? { ...event, value: '1' } : event)),
      };
    }),
  ];
}
function buildCases() {
  const cases = comparisonCases();
  const add = (name, blueprint, frames, inputs) => cases.push({ name, ...request(blueprint, frames, inputs) });
  for (const [prefab, def] of Object.entries(catalog)) {
    const properties = prefab === 'regexcomponent' ? { Expression: '(?<name>\\d+)', UseCaptureGroup: 'True', Output: 'name' }
      : def.className === 'TrigonometricFunctionComponent' ? { UseRadians: true } : {};
    const inputs = [];
    for (let i = 0; i < 12; i++) {
      const values = ['0', '1', '-1', '2.5', 'invalid', '', 'NaN', 'Infinity', '0.0001', '90', '123.5', '-0'];
      for (const port of def.inputs.filter(n => !n.startsWith('power_'))) inputs.push({ frame: i + 1, target: 0, port, value: values[i] });
    }
    add(prefab, { components: [{ id: 0, prefab, properties }], wires: [] }, 16, inputs);
  }
  const sampleDir = path.join(__dirname, '../.cache/blueprints/Blueprints/starter_blueprints');
  if (fs.existsSync(sampleDir)) for (const folder of fs.readdirSync(sampleDir)) for (const filename of fs.readdirSync(path.join(sampleDir, folder))) {
    const blueprint = readBlueprintFile(path.join(sampleDir, folder, filename));
    const inputs = [];
    for (let frame = 1; frame <= 180; frame++) for (let i = 1; i <= 8; i++) inputs.push({ frame, port: 'signal_in' + i, value: String(i === 2 ? 80 : i === 1 ? 1000 + frame * 10 : frame % 5 ? 0 : 1) });
    add(filename, blueprint, 180, inputs);
  }
  const chain = Array.from({ length: 24 }, (_, id) => ({ id, prefab: 'notcomponent' }));
  const chainWires = chain.slice(1).map((c, i) => ({ id: i, from: { target: i, name: 'signal_out' }, to: { target: i + 1, name: 'signal_in' } }));
  chainWires.push({ id: 99, from: { target: 23, name: 'signal_out' }, to: { target: null, name: 'signal_out1' } });
  add('long chain', { components: chain, wires: chainWires }, 8, [{ frame: 1, target: 0, port: 'signal_in', value: '0' }]);
  add('wifi network', { components: [{ id: 0, prefab: 'wificomponent' }, { id: 1, prefab: 'wificomponent' }], wires: [{ id: 0, from: { target: 1, name: 'signal_out' }, to: { target: null, name: 'signal_out1' } }] }, 3, [{ frame: 1, target: 0, port: 'signal_in', value: 'hello' }]);
  for (const properties of [{}, { Channel: 1 }, { JamTimer: 1 }, { TeamID: 'Team1' }, { Range: 500 }, { AllowCrossTeamCommunication: true, TeamID: 'Team1' }])
    add('wifi distance ' + JSON.stringify(properties), { components: [{ id: 0, prefab: 'wificomponent', worldPosition: { x: 0, y: 0 } }, { id: 1, prefab: 'wificomponent', properties, worldPosition: { x: 300, y: 400 } }],
      wires: [{ id: 0, from: { target: 1, name: 'signal_out' }, to: { target: null, name: 'signal_out1' } }] }, 3, [{ frame: 1, target: 0, port: 'signal_in', value: 'hello' }]);
  for (const prefab of Object.keys(catalog)) add('idle ' + prefab, { components: [{ id: 0, prefab, properties: catalog[prefab].className === 'TrigonometricFunctionComponent' ? { UseRadians: true } : {} }], wires: [] }, 8, []);
  for (const OutputType of ['Pulse', 'Sawtooth', 'Sine', 'Square', 'Triangle']) for (const Frequency of [0, 1, 13.55, 60, 240])
    add(`oscillator ${OutputType} ${Frequency}`, { components: [{ id: 0, prefab: 'oscillator', properties: { OutputType, Frequency } }], wires: [] }, 240, []);
  for (const Delay of ['0', '0.016666667', '0.033333335', '0.1', '1']) for (const reset of [{}, { ResetWhenSignalReceived: true }, { ResetWhenDifferentSignalReceived: true }]) {
    const inputs = Array.from({ length: 90 }, (_, i) => ({ frame: i + 1, target: 0, port: 'signal_in', value: i < 40 ? 'A' : 'B', strength: 0.8 }));
    add(`delay ${Delay} ${JSON.stringify(reset)}`, { components: [{ id: 0, prefab: 'delaycomponent', properties: { Delay, ...reset } }], wires: [] }, 160, inputs);
  }
  for (const TimeFrame of [0, 0.05, 0.1]) for (const prefab of ['andcomponent','orcomponent','xorcomponent','equalscomponent','greatercomponent','addercomponent','concatcomponent']) {
    add(`expiry ${prefab} ${TimeFrame}`, { components: [{ id: 0, prefab, properties: { TimeFrame, FalseOutput: '' } }], wires: [] }, 20,
      [{ frame: 1, target: 0, port: 'signal_in1', value: '1' }, { frame: 2, target: 0, port: 'signal_in2', value: '2' }, { frame: 6, target: 0, port: 'signal_in1', value: '0' }]);
  }
  const rgbInputs = [];
  for (let frame = 1; frame <= 80; frame++) for (const [i, port] of ['signal_r','signal_g','signal_b','signal_a'].entries()) rgbInputs.push({ frame, target: 0, port, value: String(i === 0 ? (frame - 10) * 6 : i === 3 ? 127 : frame / 60) });
  add('HSV color', { components: [{ id: 0, prefab: 'colorcomponent', properties: { UseHSV: true } }], wires: [] }, 80, rgbInputs);
  for (const Expression of ['[', '\\1', '(?<name>\\d+)', '(a)+', '(?<x>a)+(?<-x>b)+(?(x)(?!))', '(?i)\\p{Lu}+', '(?<=a(b+))c'])
    for (const ContinuousOutput of [false, true]) add(`regex ${Expression} ${ContinuousOutput}`, { components: [{ id: 0, prefab: 'regexcomponent', properties: { Expression, ContinuousOutput, UseCaptureGroup: true, Output: '0', OutputEmptyCaptureGroup: true } }], wires: [] }, 10,
      [{ frame: 1, target: 0, port: 'signal_in', value: 'aabbc' }, { frame: 4, target: 0, port: 'signal_in', value: '' }, { frame: 7, target: 0, property: 'Expression', value: '(' }]);
  const feedback = { components: [{ id: 0, prefab: 'delaycomponent', properties: { Delay: '0', ResetWhenSignalReceived: true } }, { id: 1, prefab: 'notcomponent' }], wires: [
    { id: 0, from: { target: 0, name: 'signal_out' }, to: { target: 1, name: 'signal_in' } },
    { id: 1, from: { target: 1, name: 'signal_out' }, to: { target: 0, name: 'signal_in' } }] };
  add('delay feedback reset', feedback, 20, [{ frame: 1, target: 0, port: 'signal_in', value: '1' }]);
  return cases;
}
if (require.main === module) {
  const cases = buildCases(), results = oracle(cases); let failures = 0, events = 0;
  for (let i = 0; i < cases.length; i++) {
    const result = results[i];
    try {
      if (result.error) throw new Error(result.error);
      const actual = simulate(cases[i]); events += result.trace.length;
      assertTraceEquivalent(actual, result.trace, cases[i].name);
      console.log('PASS', cases[i].name, result.trace.length);
    } catch (error) {
      failures++; console.error('FAIL', cases[i].name, error.message.slice(0, 1800));
      fs.mkdirSync(path.join(__dirname, '../.cache/failures'), { recursive: true });
      let actual = null; try { actual = simulate(cases[i]); } catch {}
      fs.writeFileSync(path.join(__dirname, '../.cache/failures', cases[i].name.replace(/[^a-z0-9]/gi, '_') + '.json'), JSON.stringify({ request: cases[i], expected: result, actual }, null, 2));
    }
  }
  console.log(JSON.stringify({ cases: cases.length, events, comparisonPolicy, failures })); process.exitCode = failures ? 1 : 0;
}
module.exports = { oracle, request, simulate, buildCases };
