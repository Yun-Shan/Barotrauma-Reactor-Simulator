'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseBlueprint, CircuitSimulator } = require('..');
const { sourceDirectory, reductions, simplify, profiles, compare, repairXml, fuelDisplayRepair } = require('../tools/simplify-saved-blueprints.cjs');

test('saved reductions preserve signal gaps, startup and source timing, including WiFi payloads and the final display', () => {
  let saved = 0;
  for (const relative of Object.keys(reductions)) {
    const source = fs.readFileSync(path.join(sourceDirectory, relative), 'utf8'), reduced = simplify(source, relative);
    saved += parseBlueprint(source).components.length - reduced.components;
    const candidates = profiles(relative);
    const selected = candidates.filter(p => /reactor-P|fuel-burning|fuel-time-|wifi-incoming|all-plant-warning/.test(p.name));
    for (const profile of selected) for (const phase of ['early', 'late']) {
      const result = compare(source, reduced, relative, { ...profile, frames: Math.min(profile.frames, 960) }, phase);
      assert.equal(result.firstDifference, null, relative + ' ' + profile.name + ' ' + phase);
    }
  }
  assert.equal(saved, 13);
});

test('the approved XML repair restores every declared edge and retains the original creation order', () => {
  const result = repairXml(), source = parseBlueprint(fs.readFileSync(path.join(sourceDirectory, result.source), 'utf8'));
  const repaired = parseBlueprint(result.text), imported = new CircuitSimulator(result.text, { loadMode: 'blueprints' });
  assert.equal(result.faultyImportedWires, 39); assert.equal(imported.blueprint.wires.length, 54);
  assert.deepEqual(source.components.map(c => c.prefab), repaired.components.map(c => c.prefab));
  assert.deepEqual(source.components.map(c => c.properties), repaired.components.map(c => c.properties));
  assert.deepEqual(source.wires.map(w => ({ from: { ...w.from, target: w.from.target == null ? null : result.idMap[w.from.target] },
    to: { ...w.to, target: w.to.target == null ? null : result.idMap[w.to.target] } })), repaired.wires.map(w => ({ from: w.from, to: w.to })));
});

test('the approved fuel-time fixes format seconds correctly and exercise the estimator feedback', () => {
  const fix = fuelDisplayRepair(), repaired = parseBlueprint(fix.text);
  assert.equal(repaired.components.length, 28);
  const display = structuredClone(repaired), keep = [23, 24, 25, 26, 27, 31].map(id => fix.idMap[id]);
  display.components = display.components.filter(c => keep.includes(c.id));
  display.wires = display.wires.filter(w => keep.includes(w.from.target) && keep.includes(w.to.target));
  display.outputPorts = ['signal_out0'];
  display.wires.push({ id: 100, from: { target: fix.idMap[26], name: 'signal_out' }, to: { target: null, name: 'signal_out0' } });
  const sim = new CircuitSimulator(display);
  let output;
  for (let frame = 1; frame <= 3; frame++) output = sim.step([
    { target: fix.idMap[23], port: 'signal_in1', value: '137' },
    { target: fix.idMap[24], port: 'signal_in', value: '137' }
  ]);
  assert.deepEqual(output.map(e => e.value), ['2:17']);
  const filter = repaired.components.find(c => c.id === fix.idMap[20]);
  const gate = new CircuitSimulator({ components: [{ ...filter, id: 0 }], wires: [] }, { trace: true });
  for (const [value, expected] of [['1999.9', '0'], ['2014.2905', '1'], ['2500', '1']]) {
    gate.step([{ target: 0, port: 'signal_in', value }]); assert.equal(gate.world.trace.at(-1).value, expected);
  }
  const natural = profiles(fix.source).find(p => p.name === 'fuel-time-natural-sampling-window');
  const result = compare(fix.baseline, fix, fix.source, { ...natural, frames: 1800 });
  assert.equal(result.firstDifference, null); assert.equal(result.events, 5);
});
