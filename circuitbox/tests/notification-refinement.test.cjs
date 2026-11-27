'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { CircuitSimulator, parseBlueprint, numeric } = require('..');
const { candidates, profiles, simulatePair, lifetimeBounds } = require('../tools/refine-notification-blueprints.cjs');
const { DotNetRegex } = require('../regex.js');
const { FUEL_SEPARATOR, fuelDifferenceExpression } = require('../tools/timing-safe-recipes.cjs');
const { simplified } = require('../tools/blueprint-paths.cjs');
const { reorder, run } = require('../tools/timing-safe-blueprints.cjs');
const all = candidates();

function tableCircuit(candidate, concatId, regexId, clock) {
  const b = parseBlueprint(candidate.text);
  const a = b.components.find(c => c.id === candidate.map[concatId]), r = b.components.find(c => c.id === candidate.map[regexId]);
  return new CircuitSimulator({ components: [
    { id: 0, prefab: 'memorycomponent', properties: { Value: clock } }, { ...a, id: 1 }, { ...r, id: 2 }
  ], wires: [
    { id: 0, from: { target: 0, name: 'signal_out' }, to: { target: 1, name: 'signal_in2' } },
    { id: 1, from: { target: 1, name: 'signal_out' }, to: { target: 2, name: 'signal_in' } },
    { id: 2, from: { target: 2, name: 'signal_out' }, to: { target: null, name: 'signal_out0' } }
  ] });
}

test('fuel lookup preserves each former alert band, including zero and leading zero spellings', () => {
  const sim = tableCircuit(all.find(c => c.id === 'warning_lookup'), 15, 12, '');
  for (const value of [...Array.from({ length: 110 }, (_, i) => String(i)), '00', '01', '06', '09', '0.0', '-0', 'NaN', 'invalid', '3#fake']) {
    const match = /^([0-5]\d?)$/.exec(value);
    const expected = match ? ['反应堆燃料已不足' + Math.ceil(Number(match[1]) / 10) + '0%，请注意补充燃料！'] : [];
    assert.deepEqual(sim.step([{ target: 1, port: 'signal_in1', value }]).map(e => e.value), expected, value);
  }
});

test('fuel change filter captures the whole message across the five-point boundary', () => {
  const filter = new DotNetRegex(fuelDifferenceExpression());
  for (let old = 0; old <= 400; old++) for (const difference of [-6, -5, 0, 5, 6]) {
    const current = old + difference;
    if (current < 0 || current > 400) continue;
    const text = old + FUEL_SEPARATOR + current;
    const match = filter.match(text);
    assert.equal(match.success, Math.abs(difference) > 5, text);
    if (match.success) assert.equal(match.groups.get('change'), text);
  }
});

test('fuel detector keeps the 1% sample, commits empty fuel and uses the next five-point baseline', () => {
  const text = readFileSync(path.join(simplified, '反应堆/反应堆燃料提示.txt'), 'utf8');
  const schedule = [[1, 88], [160, 1], [169, 70], [340, 0], [500, 45], [660, 50], [820, 56]];
  const inputs = Array.from({ length: 1000 }, (_, index) => [
    { port: 'signal_in1', value: String(schedule.findLast(([frame]) => frame <= index + 1)[1]) },
    { port: 'signal_in2', value: '600' }
  ]);
  const profile = { name: 'fuel sample and baseline', frames: inputs.length, inputs };
  const events = run(text, profile).chat;
  assert.deepEqual(events.map(({ frame, value }) => [frame, value]), [
    [82, '反应堆剩余燃料：0% -> 88%'],
    [250, '反应堆剩余燃料：1% -> 70%'],
    [420, '反应堆燃料已不足00%，请注意补充燃料！'],
    [421, '反应堆剩余燃料：70% -> 0%'],
    [580, '反应堆燃料已不足50%，请注意补充燃料！'],
    [581, '反应堆剩余燃料：0% -> 45%'],
    [900, '反应堆燃料已不足60%，请注意补充燃料！'],
    [901, '反应堆剩余燃料：50% -> 56%']
  ]);
  const safe = readFileSync(path.join(simplified, '反应堆/反应堆燃料提示_时序安全版.txt'), 'utf8');
  const reversed = run(reorder(safe, -1).text, profile).chat;
  assert.deepEqual(reversed.map(e => e.value), events.map(e => e.value));
  assert.ok(reversed.every((e, i) => Math.abs(e.frame - events[i].frame) <= 9));
});

test('fuel notifications read the old baseline through 1% and 80-frame transitions', () => {
  const text = readFileSync(path.join(simplified, '反应堆/反应堆燃料提示_时序安全版.txt'), 'utf8');
  const reordered = reorder(text, 158).text;
  const check = (label, schedule, effects) => {
    const frames = schedule.at(-1)[0] + 100;
    const inputs = Array.from({ length: frames }, (_, i) => [
      { port: 'signal_in1', value: String(schedule.findLast(([f]) => f <= i + 1)[1]) },
      { port: 'signal_in2', value: '600' }
    ]);
    const swap = run(reordered, { name: label, frames, inputs }).chat.filter(e => e.value.startsWith('反应堆剩余燃料：'));
    assert.deepEqual(swap.map(e => e.value), effects.map(e => '反应堆剩余燃料：' + e));
  };
  check('1% write at the old capture boundary', [[1,200], [160,53], [240,1], [400,278]], ['0% -> 200%', '200% -> 53%', '1% -> 278%']);
  check('stable for only 80 updates', [[1,200], [150,53], [230,56]], ['0% -> 200%', '200% -> 53%', '200% -> 56%']);
});

test('fuel-rod messages rearm silently on a full set of rods', () => {
  const text = readFileSync(path.join(simplified, '反应堆/反应堆燃料提示.txt'), 'utf8');
  const heat = [[12,600], [98,240], [190,360], [282,240], [374,600], [466,240]];
  const inputs = Array.from({ length: 540 }, (_, i) => {
    const current = heat.findLast(([f]) => f <= i + 1);
    return current ? [{ port: 'signal_in2', value: String(current[1]) }] : [];
  });
  const result = run(text, { name: 'rod warning rearm', frames: inputs.length, inputs });
  assert.deepEqual(result.chat.map(({ frame, value }) => [frame, value]),
    [98, 282, 466].map(frame => [frame, '反应堆内的燃料不足4棒，请及时填充！']));
});

test('plant lookup preserves integer-part minute rounding at every warning boundary', () => {
  const sim = tableCircuit(all.find(c => c.id === 'pomegranate_lookup'), 5, 3, '19500');
  for (const x of [-1, 0, .25, 1, 59.999, 60, 60.999, 61, 119.5, 120.1, 180, 180.99, 240, 300.5, 359.99, 360, 1e-5, 600]) {
    const value = numeric.formatFloat(Math.fround(x)), match = /^(3[0-5]\d|[12]\d\d|\d\d?)(?:\.\d+)?$/.exec(value);
    const expected = match ? ['距离爆弹石榴枯萎已不足' + Math.ceil(Number(match[1]) / 60) + '分钟，请及时浇水！'] : [];
    assert.deepEqual(sim.step([{ target: 1, port: 'signal_in1', value }]).map(e => e.value), expected, value);
  }
});

test('water 0/1 selects complete dry-rate match and wet capture directly, retaining the last state through gaps', () => {
  const candidate = all.find(c => c.id === 'plant_binary_lookup'), b = parseBlueprint(candidate.text), def = b.components.find(c => c.id === candidate.map[24]);
  const sim = new CircuitSimulator({ components: [{ ...def, id: 0 }], wires: [] }, { trace: true });
  sim.step([{ target: 0, port: 'signal_in', value: '[盐木磷,8.424,18.824]' }, { target: 0, port: 'set_output', value: '0' }]);
  assert.equal(sim.world.trace.at(-1).value, '8.424');
  sim.step([{ target: 0, port: 'set_output', value: '1' }]); assert.equal(sim.world.trace.at(-1).value, '18.824');
  sim.step(); assert.equal(sim.world.trace.at(-1).value, '18.824');
  sim.step([{ target: 0, port: 'set_output', value: '0' }]); assert.equal(sim.world.trace.at(-1).value, '8.424');
  const p = { name: 'binary-water-gaps', frames: 1800, inputs: frame => frame % 137 < 50 ? [{ port: 'signal_in1', value: frame % 277 < 130 ? '0' : '1' }] : [] };
  for (const phase of ['early', 'late']) assert.equal(simulatePair(candidate, p, phase).differingFrames, 0);
});

test('exact notification reductions preserve event frames and metadata in active and interrupted paths', () => {
  for (const candidate of all.filter(c => c.approval === 'exact-candidate')) {
    const selected = profiles(candidate).filter(p => /all-plant-warning|near-wilt|fuel-time-natural|fuel-burning|independent-pulses/.test(p.name));
    for (const p of selected) for (const phase of ['early', 'late']) {
      const r = simulatePair(candidate, { ...p, frames: Math.min(p.frames, 1200) }, phase);
      assert.equal(r.differingFrames, 0, candidate.id + ' ' + p.name + ' ' + phase);
      assert.equal(r.sameChatTextSequence, true); assert.equal(r.maxChatFrameShift, 0);
      assert.equal(r.sameChatSenderSequence, true);
    }
  }
});

test('removing plant-name buffering is rejected when rapid switches change the spoken plant', () => {
  const candidate = all.find(c => c.id === 'plant_remaining_counter_no_delay'), p = profiles(candidate).find(p => p.name.startsWith('near-wilt'));
  const r = simulatePair(candidate, p);
  assert.equal(r.sameChatTextSequence, false);
});

test('sum storage suppresses only the initial zero estimate in the natural sampling startup case', () => {
  const candidate = all.find(c => c.id === 'time_accumulated_sum'), p = profiles(candidate).find(p => p.name === 'fuel-time-natural-sampling-window');
  const r = simulatePair(candidate, { ...p, frames: 1800 });
  assert.equal(r.fuelTimeDisplayEventDifference, 1); assert.equal(r.maxFuelTimeDisplaySecondsDifference, 0);
  assert.equal(r.first.raw.source[0].value, '0:0'); assert.deepEqual(r.first.raw.candidate, []);
});

test('fixed-rate lifetime error stays within one displayed second and one warning tick', () => {
  for (const row of lifetimeBounds().results) {
    assert.ok(row.maxRoundedSecondsDifference <= 1); assert.equal(row.sameTierSequence, true); assert.ok(row.maxTierPulseShift <= 1);
  }
});
