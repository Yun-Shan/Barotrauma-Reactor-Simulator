#!/usr/bin/env node
'use strict';

// Reproduce the blueprint reductions and compare observable signals, not speed.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { CircuitSimulator, parseBlueprint, writeBlueprint, catalog, numeric } = require('..');
const {reactorSignals,timingPlan,stepWithReactor}=require('./blueprint-timing.cjs');
const root = path.resolve(__dirname, '..');
const outputDirectory = path.join(require('./blueprint-paths.cjs').staging, 'starter');
const sha256 = data => createHash('sha256').update(data).digest('hex');
const gameDirectory = process.env.BAROTRAUMA_DIR || 'F:/Game/Steam/steamapps/common/Barotrauma';
const localDirectory = process.env.BAROTRAUMA_BLUEPRINTS_DIR || path.join(gameDirectory, 'LocalMods/Blueprints_saved_blueprints');
const upstreamDirectory = path.join(root, '.cache/blueprints/Blueprints/starter_blueprints');
const rateTolerance = 0.0001; // Percentage points of the fission rate setting, strictly less.
const engineExpression = '^[+-]?(?:(?:[1-9][0-9]{2,}|[2-9][0-9]|1[1-9])(?:\\.[0-9]*)?|10\\.[0-9]*[1-9][0-9]*)$';

const recipes = [
  { source: 'on_the_blink.txt', output: 'on_the_blink_5.txt', count: 5, kind: 'blink',
    contract: 'Same original configuration, arbitrary box input strings and gaps; retain component update order.',
    change: 'Remove AND 1; square oscillator 2 drives Regex 0.set_output; Regex drives Demux 5.signal_in.' },
  { source: 'default_docking_hatch.txt', output: 'default_docking_hatch_8_continuous_bool.txt', count: 8, kind: 'door',
    contract: 'signal_in1 and signal_in3 each send exactly one literal 0 or 1 before every update. Other ports retain their original role.',
    change: 'Replace NOT 0 + AND 2 by Greater 2: signal_in1 > signal_in3, with FalseOutput=0.' },
  { source: 'guard_drowner.txt', output: 'guard_drowner_11_continuous_bool.txt', count: 11, kind: 'door',
    contract: 'signal_in2, signal_in3 and signal_in6 each send exactly one literal 0 or 1 before every update. Other ports retain their original role.',
    change: 'Replace NOT 2 + AND 0 by dock > hatch, then NOT 3 + AND 1 by previous result > guard switch.' },
  { source: 'self_closing_airlock.txt', output: 'self_closing_airlock_5_continuous_bool.txt', count: 5, kind: 'door',
    contract: 'signal_in2 and signal_in3 each send exactly one literal 0 or 1 before every update. Other ports retain their original role.',
    change: 'Replace NOT 1 + AND 0 by dock > hatch, with FalseOutput empty.' },
  { source: 'overclock_reactor.txt', output: 'overclock_reactor_12.txt', count: 12, kind: 'reactor',
    contract: 'Continuous finite inputs: load/power 0..20000, fuel 80..600, temperature 0..10000. Original ratio k=1.15; keep original clamps and update order.',
    change: 'Remove Subtract 2; Adder 3 becomes Subtract: 2k*load - power. Memory 12 changes from k to 2k=2.3.' },
  { source: 'overclock_auto_reactor.txt', output: 'overclock_auto_reactor_14.txt', count: 14, kind: 'reactor',
    contract: 'Same reactor input ranges; engine -100..100. Retains Abs, Greater and threshold Memory, including their startup behavior.',
    change: 'Same arithmetic fold; Greater 12 outputs 2.3/1.7 instead of 1.15/0.85.' },
  { source: 'overclock_auto_reactor.txt', output: 'overclock_auto_reactor_12_decimal_engine.txt', count: 12, kind: 'reactor', decimalEngine: true,
    contract: 'Same reactor input ranges. Engine is canonical float32 signal text in -100..100, first frame 0, then may pause. Keep original ratio presets.',
    change: 'Also replace Abs 14 + threshold Memory 13 + Greater 12 by a continuous Regex distinguishing abs(engine)>10, output 2.3/1.7.' }
];

function listTextFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const filename = path.join(directory, entry.name);
    return entry.isDirectory() ? listTextFiles(filename) : entry.isFile() && /\.txt$/i.test(entry.name) ? [filename] : [];
  }).sort();
}

function inventory() {
  const files = [
    ...listTextFiles(upstreamDirectory).map(filename => ({ group: 'upstream-example', filename })),
    ...listTextFiles(localDirectory).map(filename => ({ group: 'local-saved-blueprint', filename })),
    { group: 'simulator-example', filename: path.join(root, 'examples/adder.txt') }
  ];
  assert.ok(files.some(f => f.group === 'local-saved-blueprint'), 'No local test blueprints found');
  return files.map(file => {
    const bytes = fs.readFileSync(file.filename), blueprint = parseBlueprint(bytes.toString('utf8'));
    const sim = new CircuitSimulator(blueprint, { loadMode: 'blueprints' });
    assert.deepEqual(sim.blueprint.importDiagnostics, [], file.filename);
    return { ...file, sha256: sha256(bytes), components: sim.components.length, wires: sim.blueprint.wires.length };
  });
}

const component = (b, id) => b.components.find(c => c.id === id);
function replace(b, id, prefab, properties) {
  Object.assign(component(b, id), { prefab, className: catalog[prefab].className, properties });
}
function remove(b, ids) {
  b.components = b.components.filter(c => !ids.includes(c.id));
  b.wires = b.wires.filter(w => ![w.from.target, w.to.target].some(id => ids.includes(id)));
}
function wire(b, from, output, to, input) {
  b.wires.push({ from: { target: from, name: output }, to: { target: to, name: input } });
}

function simplify(text, recipe) {
  const b = parseBlueprint(text);
  if (recipe.kind === 'blink') {
    remove(b, [1]);
    wire(b, 2, 'signal_out', 0, 'set_output');
    wire(b, 0, 'signal_out', 5, 'signal_in');
    component(b, 0).properties.Output = '0'; // Matches the initial square-wave state.
  } else if (recipe.source === 'default_docking_hatch.txt') {
    remove(b, [0]);
    replace(b, 2, 'greatercomponent', { TimeFrame: '0', Output: '1', FalseOutput: '0' });
    wire(b, null, 'signal_in3', 2, 'signal_in2');
  } else if (recipe.source === 'self_closing_airlock.txt') {
    remove(b, [1]);
    replace(b, 0, 'greatercomponent', { TimeFrame: '0', Output: '1', FalseOutput: '' });
    for (const w of b.wires) if (w.to.target === 0 && w.to.name === 'signal_in2') w.to.name = 'signal_in1';
    wire(b, null, 'signal_in2', 0, 'signal_in2');
  } else if (recipe.source === 'guard_drowner.txt') {
    remove(b, [2, 3]);
    replace(b, 0, 'greatercomponent', { TimeFrame: '0', Output: '1', FalseOutput: '0' });
    replace(b, 1, 'greatercomponent', { TimeFrame: '0', Output: '1', FalseOutput: '' });
    for (const w of b.wires) if (w.to.target === 0 && w.to.name === 'signal_in2') w.to.name = 'signal_in1';
    wire(b, null, 'signal_in2', 0, 'signal_in2');
    wire(b, null, 'signal_in6', 1, 'signal_in2');
  } else {
    remove(b, [2]);
    replace(b, 3, 'subtractcomponent', { ClampMax: '999999', ClampMin: '-999999', TimeFrame: '0' });
    wire(b, null, 'signal_in3', 3, 'signal_in2');
    if (recipe.source === 'overclock_reactor.txt') component(b, 12).properties.Value = '2.3';
    else if (!recipe.decimalEngine) {
      Object.assign(component(b, 12).properties, { Output: '2.3', FalseOutput: '1.7' });
    } else {
      remove(b, [13, 14]);
      replace(b, 12, 'regexcomponent', { Output: '2.3', FalseOutput: '1.7', ContinuousOutput: 'true',
        UseCaptureGroup: 'false', OutputEmptyCaptureGroup: 'false', Expression: engineExpression });
      wire(b, null, 'signal_in5', 12, 'signal_in');
    }
    // Old labels give k directly; this design stores 2k instead.
    for (const label of b.labels) if (/^Overclock/.test(label.header)) {
      label.body = 'This simplified circuit stores twice the voltage ratio.\n2.3 = 1.15x; 1.7 = 0.85x.\nWhen changing the ratio, set Value or Output to 2*k.';
    }
  }
  const idMap = new Map(b.components.map((c, i) => [c.id, i]));
  b.components.forEach((c, i) => { c.id = i; c.backingItemId = `${i},0`; });
  b.wires.forEach((w, i) => {
    w.id = i;
    for (const ep of [w.from, w.to]) if (ep.target !== null) {
      assert.ok(idMap.has(ep.target), 'Dangling component wire'); ep.target = idMap.get(ep.target);
    }
    w.backingItemId = w.from.target !== null && w.to.target !== null ? `${i},0` : '';
  });
  b.labels.push({ id: String(Math.max(-1, ...b.labels.map(l => Number(l.id))) + 1), color: '#FFCC66',
    position: '800,-1800', size: '1200,500', header: 'SIMPLIFIED CIRCUIT', body: `${recipe.change}\n\nContract: ${recipe.contract}\nSee circuitbox/tools/blueprints/README.md for validation and limits.` });
  assert.equal(b.components.length, recipe.count);
  const result = writeBlueprint(b);
  const imported = new CircuitSimulator(result, { loadMode: 'blueprints' });
  assert.deepEqual(imported.blueprint.importDiagnostics, [], recipe.output);
  assert.equal(imported.blueprint.wires.length, b.wires.length, 'Importer discarded a wire');
  assert.equal(writeBlueprint(parseBlueprint(result)), result, 'Export roundtrip');
  assert.deepEqual(parseBlueprint(result).inputNode, parseBlueprint(text).inputNode, 'Input labels changed');
  assert.deepEqual(parseBlueprint(result).outputNode, parseBlueprint(text).outputNode, 'Output labels changed');
  return { text: result, originalToSimplifiedIds: Object.fromEntries(idMap), wires: b.wires.length };
}

const signal = (frame, port, value) => ({ frame, port: 'signal_in' + port, value: String(value) });
function legacyProfiles() {
  const continuous = [], pulses = [];
  for (let frame = 1; frame <= 600; frame++) for (let i = 0; i < 10; i++) {
    const value = frame <= 120 ? (i === 1 ? 1000 + frame * 10 : i === 2 ? 80 : frame % 5 ? 0 : 1)
      : frame <= 240 ? 0 : frame <= 360 ? (i === 1 ? 3000 : i === 2 ? 160 : 1)
      : frame <= 480 ? (frame % 7 ? -0.5 : '') : (i === 2 ? 80 : frame % 11 ? '1' : 'invalid');
    continuous.push(signal(frame, i, value));
  }
  for (const frame of [1, 2, 901, 902]) for (let i = 0; i < 10; i++) pulses.push(signal(frame, i, frame % 2 ? 1 : 0));
  return [{ name: 'legacy-continuous', frames: 600, inputs: continuous }, { name: 'legacy-pulses-and-idle', frames: 1200, inputs: pulses }];
}
function random(seed) {
  let state = seed >>> 0;
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
}
function booleanProfile(seed, frames = 1800) {
  const rng = random(seed), inputs = [];
  for (let frame = 1; frame <= frames; frame++) {
    const order = Array.from({ length: 10 }, (_, i) => i); if (frame % 2) order.reverse();
    for (const i of order) inputs.push(signal(frame, i, rng() < 0.5 ? 0 : 1));
  }
  return { name: `continuous-bool-${seed}`, frames, seed, inputs };
}
function doorCycle() {
  const frames = 5400, inputs = [];
  for (let frame = 1; frame <= frames; frame++) {
    // Long steady intervals exercise the full eight-second delay, not only resets.
    const dock = Math.floor((frame - 1) / 900) % 2, hatch = frame % 1200 < 700 ? 1 : 0;
    for (const [i, value] of [[1,frame % 150 < 75 ? 1 : 0],[2,hatch],[3,dock],[6,frame > 2700 && frame <= 4500 ? 1 : 0],[7,hatch]]) inputs.push(signal(frame, i, value));
    if (frame % 900 === 1) inputs.push(signal(frame, dock ? 4 : 5, 1));
  }
  return { name: 'doors-steady-docking-delays-and-switch', frames, inputs };
}
function blinkProfile(seed, sparse) {
  const rng = random(seed), frames = 2400, inputs = [];
  const values = ['','0','0.0','00','1','9.5','10','19.9999','20','-1','1e1','invalid','１２','19.\n','1\n','Infinity','NaN'];
  for (let frame = 1; frame <= frames; frame++) for (let i = 0; i < 10; i++) {
    if (sparse && (frame > 600 && frame < 1200 || rng() < 0.75)) continue;
    inputs.push(signal(frame, i, values[Math.floor(rng() * values.length)]));
    if (frame % 137 === 0) inputs.push(signal(frame, i, '19.5'));
  }
  return { name: `blink-${sparse ? 'sparse' : 'dense'}-${seed}`, frames, seed, inputs };
}
function reactorProfile(seed, boundaries = false) {
  const rng = random(seed), frames = boundaries ? 2400 : 6000, inputs = [];
  const fuels = [80,100,150,160,200,300,320,400,600];
  const engine = [-100,-10.000001,-10,-9.999999,-0.00001,0,0.00001,9.999999,10,10.000001,100];
  for (let frame = 1; frame <= frames; frame++) {
    const load = boundaries ? [0,1,100,3000,10000,20000][frame % 6] : rng() * 20000;
    const power = boundaries ? [0,0.0001,1,load * 2.3,20000][Math.floor(frame / 6) % 5] : rng() * 20000;
    const values = { 1:load, 2:fuels[Math.floor(rng() * fuels.length)], 3:power,
      4:boundaries ? [0,1,5000,10000][Math.floor(frame / 30) % 4] : rng() * 10000,
      5:frame === 1 ? 0 : boundaries ? engine[frame % engine.length] : rng() * 200 - 100 };
    // Reactor emits P, L, H, then temperature. Place the engine after the reactor and
    // before the imported circuit components in this source-order scenario.
    const order = [...reactorSignals.map(({port})=>Number(port.slice('signal_in'.length))),5];
    for (const i of order) inputs.push(signal(frame, i, numeric.formatFloat(Math.fround(values[i]))));
  }
  return { name: `reactor-${boundaries ? 'boundaries' : 'random'}-${seed}`, frames, seed, inputs,
    schedule:{reactorIndex:0,inputOrder:[...reactorSignals.map(s=>s.key),'engine'],engineAfterReactor:true} };
}
function engineHoldProfile() {
  const p = reactorProfile(57, true); p.name = 'reactor-engine-pauses-after-threshold-crossings';
  p.inputs = p.inputs.filter(e => e.port !== 'signal_in5' || [1,101,501,1001,1501,2001].includes(e.frame));
  for (const e of p.inputs) if (e.port === 'signal_in5') e.value = ({ 1:'0',101:'10.000001',501:'10',1001:'-100',1501:'-10',2001:'0' })[e.frame];
  return p;
}
function profilesFor(recipe) {
  const idle = { name: 'idle', frames: 1200, inputs: [] };
  if (recipe.kind === 'door') return [booleanProfile(1), booleanProfile(0x12345678), booleanProfile(0xdeadbeef), doorCycle()];
  if (recipe.kind === 'blink') return [idle, ...legacyProfiles(), blinkProfile(42, false), blinkProfile(0xdeadbeef, true), booleanProfile(123)];
  return [idle, ...legacyProfiles(), reactorProfile(42, true), reactorProfile(123), reactorProfile(0xdeadbeef), engineHoldProfile()];
}

function simulate(text, profile, trace = false) {
  const sim = new CircuitSimulator(text, { loadMode: 'blueprints', trace });
  const plan=profile.schedule?timingPlan(sim.blueprint,profile.schedule):null;
  const timeline = new Map(), events = [], sends = [];
  for (const e of profile.inputs) {
    if (!timeline.has(e.frame)) timeline.set(e.frame, []);
    timeline.get(e.frame).push(e);
  }
  for (let frame = 1; frame <= profile.frames; frame++) {
    if(plan)events.push(...stepWithReactor(sim,plan,()=>{
      for(const input of timeline.get(frame)||[])sim.input(input.port,input.value);
    }));
    else events.push(...sim.step(timeline.get(frame) || []));
    if (trace) sends.push(...sim.world.trace.map(({ time, box, sender, ...e }) => e));
  }
  return { events, trace: sends };
}

// Only the arithmetic candidates permit a numeric difference, on fission output.
// Decimal comparison prevents a rounded subtraction accepting the boundary.
function decimal(value) {
  const m = /^([+-]?)([0-9]+)(?:\.([0-9]*))?(?:[eE]([+-]?[0-9]+))?$/.exec(value);
  if (!m || !Number.isFinite(Number(value))) return null;
  return { c: BigInt((m[1] || '') + m[2] + (m[3] || '')), e: Number(m[4] || 0) - (m[3] || '').length };
}
function difference(a, b) {
  const x = decimal(a), y = decimal(b); if (!x || !y) return null;
  const e = Math.min(x.e, y.e, -4);
  const signed = x.c * 10n ** BigInt(x.e - e) - y.c * 10n ** BigInt(y.e - e);
  const c = signed < 0n ? -signed : signed;
  return { accepted: c < 10n ** BigInt(-4 - e), error: Number(`${c}e${e}`) };
}
function observable(event) {
  // The producer identity and component numbering necessarily change after edits.
  const { frame, port, value, stepsTaken, power, strength, creationTime } = event;
  return { frame, port, value, stepsTaken, power, strength, creationTime };
}
function compareOutputs(original, simplified, recipe) {
  const stats = { originalEvents: original.length, simplifiedEvents: simplified.length, mismatches: 0,
    numericDifferences: 0, maxAbsoluteError: 0, firstMismatch: null };
  for (let i = 0; i < Math.max(original.length, simplified.length); i++) {
    const a = original[i] && observable(original[i]), b = simplified[i] && observable(simplified[i]);
    let match = false;
    if (a && b) {
      const { value: x, ...am } = a, { value: y, ...bm } = b;
      if (JSON.stringify(am) === JSON.stringify(bm)) {
        match = x === y;
        if (!match && recipe.kind === 'reactor' && a.port === 'signal_out1') {
          const delta = difference(x, y);
          if (delta) { stats.numericDifferences++; stats.maxAbsoluteError = Math.max(stats.maxAbsoluteError, delta.error); match = delta.accepted; }
        }
      }
    }
    if (!match) { stats.mismatches++; stats.firstMismatch ||= { index: i, original: a ?? null, simplified: b ?? null }; }
  }
  return stats;
}

function outsideContractProbe(text, simplified, recipe) {
  if (recipe.kind === 'blink') return [];
  let profiles;
  if (recipe.kind === 'door') profiles = legacyProfiles();
  else {
    const startup = reactorProfile(7, true); startup.name = 'engine-starts-at-5';
    const noncanonical = reactorProfile(7, true); noncanonical.name = 'engine-rounding-near-10';
    const saturation = reactorProfile(7, true); saturation.name = 'load-beyond-clamp-domain';
    for (const p of [startup, noncanonical, saturation]) for (const e of p.inputs) {
      const i = Number(e.port.slice(9));
      const values = p === saturation ? {1:'600000',2:'80',3:'600000',4:'1000',5:'0'}
        : {1:'1000',2:'80',3:'3000',4:'5000',5:p === startup ? (e.frame === 1 ? '5' : '0') : (e.frame === 1 ? '0' : '10.0000001')};
      e.value = values[i];
    }
    profiles = recipe.decimalEngine ? [startup, noncanonical, saturation] : [saturation];
  }
  return profiles.map(p => ({ profile: p.name, frames: p.frames, ...compareOutputs(simulate(text, p).events, simulate(simplified, p).events, recipe) }));
}

function verifyWithGame(original, simplified, recipe, profiles) {
  // These are the existing local DLL/Lua verification helpers, intentionally ignored by Git.
  const { oracle } = require('./differential.cjs');
  const { assertTraceEquivalent } = require('./trace-comparison.cjs');
  const { boxInputPorts, boxOutputPorts } = require('../importer.js');
  const request = (text, p) => ({ mode: 'modImport', catalog, text, frames: p.frames,
    inputs:p.schedule?p.inputs.map(e=>({...e,beforeUpdate:0})):p.inputs,
    inputPorts: boxInputPorts, outputPorts: boxOutputPorts,
    modSource: path.join(root, '.cache/blueprints/Blueprints/Lua/load_blueprint.lua'),
    utilitiesSource: path.join(root, '.cache/blueprints/Blueprints/Lua/utilities/utilities.lua') });
  return profiles.map(p => {
    const texts = [original, simplified], results = oracle(texts.map(text => request(text, p)));
    let sends = 0, numericToleranceMatches = 0;
    for (let i = 0; i < results.length; i++) {
      const result = results[i]; assert.ok(!result.error, result.error);
      assert.deepEqual(result.diagnostics, [], recipe.output + ' DLL import diagnostics');
      const actual = simulate(texts[i], p, true), expected = result.simulation.trace;
      const stats = assertTraceEquivalent(actual.trace, expected, `${recipe.output} ${p.name} ${i ? 'simplified' : 'original'}`);
      sends += expected.length; numericToleranceMatches += stats.numericToleranceMatches;
    }
    const boundary = results.map(r => r.simulation.trace.filter(e => e.component === null));
    const stats = compareOutputs(boundary[0], boundary[1], recipe);
    assert.equal(stats.mismatches, 0, `${recipe.output} DLL boundary: ${JSON.stringify(stats.firstMismatch)}`);
    return { profile: p.name, frames: p.frames, fullSignalEventsComparedToJS: sends, numericToleranceMatchesForSimulator: numericToleranceMatches, ...stats };
  });
}

function main(args = process.argv.slice(2)) {
  assert.ok(args.every(a => ['--check','--dll'].includes(a)), 'Usage: node circuitbox/tools/simplify-blueprints.cjs [--check] [--dll]');
  const files = inventory(), unique = new Set(files.map(f => f.sha256));
  const report = { generatedAt: new Date().toISOString(), node: process.version, mathBackend:numeric.defaultMathBackend,
    scope: { files: files.length, uniqueBlueprints: unique.size, uniqueComponents: [...new Map(files.map(f => [f.sha256,f.components])).values()].reduce((a,b) => a+b,0) },
    policy: { loadMode: 'blueprints', stepHz: 60, preserved: ['event count','frame','port','within-frame order','stepsTaken','power','strength','creationTime'],
      excluded: ['producer identity after component renumbering'], doorAndBlinkValues: 'exact strings',
      reactorValues: 'exact except finite signal_out1 absolute decimal error < 0.0001 percentage points; this is NOT the simulator/DLL 1e-6 tolerance',
      simulatorToDLL: 'Existing full-trace policy: numeric error < 1e-6, exact order and metadata',
      scheduling:'Preserve imported item and wire creation order. Reactor profiles inject P, L, H, T, then engine before the first component update. Other profiles stress arbitrary inputs.' },
    inputProfiles: [], sources: files, variants: [] };
  const generated = [], profileNames = new Set();
  for (const recipe of recipes) {
    const sources = files.filter(f => path.basename(f.filename) === recipe.source);
    assert.ok(sources.length, 'Missing source: ' + recipe.source);
    assert.equal(new Set(sources.map(f => f.sha256)).size, 1, 'Local/upstream source diverged: ' + recipe.source);
    const original = fs.readFileSync(sources[0].filename, 'utf8'), simplified = simplify(original, recipe), profiles = profilesFor(recipe);
    const checks = profiles.map(p => {
      if (!profileNames.has(p.name)) {
        report.inputProfiles.push({ name: p.name, frames: p.frames, seed: p.seed, inputEvents: p.inputs.length,
          schedule:p.schedule||'Arbitrary input/idle stress profile, not a source-device schedule',sha256: sha256(JSON.stringify(p.inputs)) });
        profileNames.add(p.name);
      }
      const stats = compareOutputs(simulate(original, p).events, simulate(simplified.text, p).events, recipe);
      assert.equal(stats.mismatches, 0, `${recipe.output} ${p.name}: ${JSON.stringify(stats.firstMismatch)}`);
      return { profile: p.name, frames: p.frames, ...stats };
    });
    const entry = { ...recipe, sourceSha256: sources[0].sha256, outputSha256: sha256(simplified.text),
      originalComponents: sources[0].components, simplifiedComponents: recipe.count, savedComponents: sources[0].components - recipe.count,
      originalWires: sources[0].wires, simplifiedWires: simplified.wires, originalToSimplifiedIds: simplified.originalToSimplifiedIds,
      simulatorChecks: checks, outsideContractProbes: outsideContractProbe(original, simplified.text, recipe) };
    if (args.includes('--dll')) entry.gameChecks = verifyWithGame(original, simplified.text, recipe, profiles);
    report.variants.push(entry); generated.push({ filename: recipe.output, text: simplified.text });
    console.log(`PASS ${recipe.output}: ${sources[0].components} -> ${recipe.count}; ${checks.length} profiles${entry.gameChecks ? ' + DLL/Lua' : ''}`);
  }
  const best = new Map();
  for (const v of report.variants) best.set(v.source, Math.min(best.get(v.source) ?? Infinity, v.count));
  report.summary = { reducedUniqueBlueprints: best.size,
    componentsSavedUsingMostReducedVariants: report.variants.filter(v => best.get(v.source) === v.count).reduce((sum,v) => sum+v.savedComponents,0),
    conditionalContractsRequired: true, generatedVariants: report.variants.length,
    simulatorChecks: report.variants.reduce((sum,v) => sum+v.simulatorChecks.length,0),
    simulatorFramesPerSide: report.variants.flatMap(v=>v.simulatorChecks).reduce((sum,p)=>sum+p.frames,0),
    maxFissionRateAbsoluteDifference: Math.max(...report.variants.flatMap(v=>v.simulatorChecks.map(p=>p.maxAbsoluteError))),
    gameChecks: report.variants.reduce((sum,v) => sum+(v.gameChecks?.length || 0),0),
    gameFullSignalEventsCompared: report.variants.flatMap(v=>v.gameChecks || []).reduce((sum,p)=>sum+p.fullSignalEventsComparedToJS,0) };
  if (args.includes('--dll')) {
    report.gameDll = { filename: path.join(gameDirectory, 'DedicatedServer.dll'), sha256: sha256(fs.readFileSync(path.join(gameDirectory,'DedicatedServer.dll'))) };
  }
  if (args.includes('--check')) {
    for (const f of generated) assert.equal(fs.readFileSync(path.join(outputDirectory, f.filename), 'utf8'), f.text, 'Generated file differs: ' + f.filename);
    const saved = JSON.parse(fs.readFileSync(path.join(outputDirectory, 'validation.json'), 'utf8'));
    for (const v of report.variants) assert.equal(saved.variants.find(s=>s.output===v.output)?.outputSha256,v.outputSha256,'Report hash differs');
  } else {
    fs.mkdirSync(outputDirectory, { recursive: true });
    for (const f of generated) fs.writeFileSync(path.join(outputDirectory, f.filename), f.text);
    fs.writeFileSync(path.join(outputDirectory, 'validation.json'), JSON.stringify(report, null, 2) + '\n');
  }
  console.log(JSON.stringify(report.summary, null, 2));
  return report;
}

if (require.main === module) main();
module.exports = { recipes, simplify, profilesFor, compareOutputs, main };
