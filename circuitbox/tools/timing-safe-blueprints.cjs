'use strict';

const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { spawnSync } = require('node:child_process'), { createHash } = require('node:crypto');
const { CircuitSimulator, catalog, numeric, parseBlueprint, writeBlueprint } = require('..');
const { boxInputPorts, boxOutputPorts } = require('../importer.js');
const { DotNetRegex } = require('../regex.js');
const paths = require('./blueprint-paths.cjs');
const organizer = require('./organize-blueprints.cjs');
const { recipe } = require('./timing-safe-recipes.cjs');
const { profiles: originalProfiles } = require('./simplify-saved-blueprints.cjs');
const { configurations, headset } = require('./refine-notification-blueprints.cjs');
const { profiles: auditProfiles } = require('./structural-blueprint-audit.cjs');
const { assertTraceEquivalent } = require('./trace-comparison.cjs');

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const game = process.env.BAROTRAUMA_DIR || 'F:/Game/Steam/steamapps/common/Barotrauma';
const cache = path.resolve(__dirname, '../.cache');
const staging = path.join(cache, 'timing-safe');
const oracle = path.join(staging, 'oracle');
const reportFile = path.join(paths.reports, 'timing-safe.json');
const validationFile = path.join(staging, 'validated.json');
const inputFile = path.join(paths.reports, 'library-inputs.json');
const maxDelay = 10;
const extraOriginals = new Set(['杂项/压载舱植物处理.txt', '杂项/倒计时.txt', '杂项/两路加法.txt', '杂项/自动放电线圈.txt',
  '官船改造/袋鼠号电网控制器.txt', '电网/低压电网控制器.txt']);
const acceptedOriginals = /^反应堆\/.*反应堆\.txt$|^反应堆\/省油公式堆\.txt$|^backup\/.*\.txt$/;
const reactor = /温控反应堆|双模反应堆|省油公式堆|超频反应堆|控制模板\/|基础省油反应堆/;
const input = (n, value, extra = {}) => ({ port: 'signal_in' + n, value: String(value), ...extra });
const ascii = value => JSON.stringify(value).replace(/[^\x00-\x7f]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const waveform = new Set(['wave', 'mixed']);

function sourceLibrary(library) {
  const base = library.entries.filter(e => !e.meta.timingSafe && !e.meta.localCopy && !paths.retiredWateringTimer(e.relative));
  const simplified = new Set(base.filter(e => e.meta.simplified).map(e => e.relative.split('/').slice(1).join('/')));
  return base.map(entry => ({ entry, relative: entry.relative.split('/').slice(1).join('/') }))
    .filter(({ entry, relative }) => entry.meta.simplified || !simplified.has(relative) && (extraOriginals.has(relative) || acceptedOriginals.test(relative)));
}

function seeded(seed) { return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296; }
function shuffle(list, random) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// The mod creates component IDs by list order. Renumbering here tests the
// order actually written by the importer, including same-source fan-out.
function reorder(text, seed) {
  const b = parseBlueprint(text), rnd = seeded(seed);
  b.components = seed === -1 ? b.components.reverse() : seed <= 0 ? b.components : shuffle(b.components, rnd);
  b.wires = seed === -1 || seed === -2 ? b.wires.reverse() : seed <= 0 ? b.wires : shuffle(b.wires, rnd);
  const ids = Object.fromEntries(b.components.map((c, i) => [c.id, i]));
  for (const c of b.components) { c.id = ids[c.id]; c.backingItemId = `${c.id},0`; }
  b.wires.forEach((w, i) => {
    w.id = i;
    if (w.from.target != null) w.from.target = ids[w.from.target];
    if (w.to.target != null) w.to.target = ids[w.to.target];
    w.backingItemId = w.from.target == null || w.to.target == null ? '' : `${i},0`;
  });
  return { text: writeBlueprint(b), ids };
}

function warm(text) {
  const b = parseBlueprint(text), separators = b.components.filter(c => c.prefab === 'concatcomponent').map(c => c.properties.Separator);
  for (const c of b.components.filter(c => c.prefab === 'regexcomponent')) {
    const expression = c.properties.Expression;
    const regex = new DotNetRegex(expression);
    const samples = ['0', '1', '0:0:0:0', '30', '5.8', '0.23', '0.28', '5049', '3500', '8000', '', '15', '20',
      ...separators.flatMap(table => ['0', '57.4', '119.8', '367.1', '3', '400'].map(n => n + table + '19500'))];
    for (let i = 0; i < 720; i++) regex.match(samples[i % samples.length]);
  }
}

function systems(relative, family, base, quick) {
  const cases = [];
  const add = (name, frames, events) => {
    const profile = { name, frames, events };
    cases.push(profile);
    return profile;
  };
  if (waveform.has(family)) add('wave', family === 'mixed' ? (quick ? 3100 : 6200) : (quick ? 1350 : 3100), () => []);
  else if (family === 'blink') add('ten independent thresholds', quick ? 450 : 2100, f => Array.from({ length: 10 }, (_, i) => input(i,
    (Math.floor((f + i * 19) / (91 + i * 2)) + i) % 3 === 0 ? '20' : i % 2 ? '19.9' : '8')));
  else if (family === 'plant') {
    const auto = /计时器\.txt$/.test(relative), life = auto ? 10 : 6;
    add('watering and warning tiers', quick ? 1100 : 3100, f => [
      input(1, f < 320 || f >= 720 && f < 1000 ? 0 : 1),
      ...([10, 612, 990].includes(f) ? [input(7, 1)] : []),
      ...(auto && [210, 500, 865].includes(f) ? [input(8, 1)] : []),
      ...([40, 645].includes(f) ? [input(0, f === 40 ? 495 : 1280, { target: life, property: 'Value' })] : [])
    ]);
    const stresses = quick ? [-1, 0, 1] : [-4, -2, -1, 0, 1, 2, 4];
    const preset = (frame, value) => frame === 40 ? [{ target: life, property: 'Value', value }] : [];
    for (const wet of [0, 1]) for (const offset of stresses) {
      add(`water transition at debit ${wet}/${offset}`, 550, f => [input(1, f < 181 + offset ? wet : 1 - wet), ...preset(f, '1200')]);
      if (auto) add(`plant selection at debit ${wet}/${offset}`, 550, f => [input(1, wet), ...preset(f, '495'), ...(f === 181 + offset ? [input(8, 1)] : [])]);
    }
    const presetIndex = Math.max(0, Number(base.components[19]?.properties.SelectedConnection) - 1);
    const record = auto ? [...base.components[14].properties.Value.matchAll(/\[[^,]+,([^,]+),([^\]]+)\]/g)][presetIndex]?.slice(1)
      : /手动/.test(relative) ? base.components[2].properties.Separator.match(/#\(([^,]+),([^\)]+)\)/)?.slice(1)
        : [base.components[10].properties.Output, base.components[10].properties.FalseOutput];
    assert.ok(record?.length === 2);
    const seconds = (life, rate) => numeric.gameMath.round(Math.fround(life / numeric.parseFloat32(rate)));
    for (const [wet, rate] of record.entries()) for (const offset of stresses) {
      const at = 181 + offset;
      const p = add(`approved reset at debit ${wet}/${offset}`, 215, f => [input(1, wet), ...preset(f, '1200'), ...(f === at ? [input(7, 1)] : [])]);
      p.reset = { at, full: seconds(19500, rate), next: seconds(Math.fround(19500 - numeric.parseFloat32(rate)), rate) };
    }
  } else if (family === 'docking' || family === 'sensorAirlock') {
    let source = auditProfiles({ key: family === 'docking' ? 'docking' : 'airlock', relative }, !quick);
    if (family === 'sensorAirlock') source = source.filter(s => s.name.startsWith('button-and-state-edge-') || s.name.startsWith('ten-minute'));
    for (const s of quick ? source.slice(0, 4) : source) add(s.name, s.frames, family === 'docking' ? frame => s.inputs(frame).map(e =>
      // A healthy door's state_out is the literal 0 or 1. Keep the missing
      // status frames, which also exercise input loss from a broken door.
      e.port === 'signal_in2' && e.value === '' ? { ...e, value: '0' } : e) : s.inputs);
  } else if (family === 'airlock') {
    for (const edges of [-1, 0, 1]) add('pressure, dock and delay ' + edges, 2350, f => [input(1, [840, 1400].includes(f) ? 1 : 0),
      input(2, +(f >= 115 && f < 715 + edges || f >= 1310 && f < 1920 + edges)), input(3, +(f >= 820 && f < 1310 + edges)),
      input(6, +(f >= 2010 && f < 2120)), input(7, +(f >= 1455 && f < 2140)),
      ...([820].includes(f) ? [input(4, 1)] : []), ...([1310].includes(f) ? [input(5, 1)] : [])]);
  } else if (family === 'fuelNotice' || family === 'fuelTime') {
    for (const s of originalProfiles(relative).filter(p => /fuel-burning|fuel-time-natural/.test(p.name))) add(s.name, quick ? Math.min(s.frames, 5400) : s.frames, s.inputs);
    if (family === 'fuelTime') {
      const periods = [50, 35, 300, 71, 72, 73, 74, 279, 280, 281, 282, 299, 350, 419, 420, 421, 422, 423, 430, 500, 3300, 6131, 325, 3629, 330];
      const edges = [1];
      for (const span of periods) edges.push(edges.at(-1) + span);
      add('debounce and sampling boundaries', quick ? 3700 : edges.at(-1) + 500, f => [input(1, 400 - edges.filter(t => t <= f).length)]);
      add('input gaps and resumed sampling', 7500, f => {
        const q = (f - 1) % 4000;
        if (q >= 120 && q < 133 || q >= 402 && q < 411 || q >= 1500 && q < 1941) return [];
        return [input(1, 400 - Math.floor((f - 1) / 4000) * 20 - Math.floor(q / 300))];
      });
      add('manual calibration between sample events', 2250, f => [input(1, 400 - Math.floor((f - 1) / 300)),
        ...(f === 1010 ? [{ target: 9, property: 'Value', value: '6600' }] : [])]);
    }
  } else if (family === 'countdown') add('reload and reset near pulses', 2000, f => [23, 239, 600, 661, 1080].includes(f) ? [input(1, 1)] : []);
  else if (family === 'ballast') add('pump and lamp states', 1250, f => [input(1, +(f % 201 < 78)), input(2, f % 85 < 60 ? -100 : 0), input(3, +(f % 149 < 75))]);
  else if (family === 'discharge') add('both detectors and pulse edges', 1750, f => [input(1, +(f % 211 < 160)), input(2, +(f % 301 < 201))]);
  else if (family === 'adder') add('changing inputs', 240, f => [input(1, f % 19), input(2, (f % 7) / 2)]);
  else if (family === 'grid' && relative.startsWith('电网/')) {
    add('battery responding across voltage thresholds', 3600, f => {
      const load = 800 + f % 53;
      const voltage = [.43, .53, .475, .498, .502, .499, .64, .455][Math.floor((f - 1) / 449) % 8];
      return [input(0, voltage * load), input(1, load)];
    });
  } else if (family === 'grid') {
    add('load variation and switches', 1160, f => [input(0, f % 186 === 2 ? '1' : '0'),
      input(1, 300 + f % 19), input(2, 630 + f % 41), input(3, 1400 + f % 89), input(4, 0)]);
    add('independent inputs and unclamped output', 1160, f => [input(0, f % 186 === 2 ? '1' : '0'),
      input(1, 900 - f % 151), input(2, 300 + f % 57), input(3, 300 + f % 601), input(4, 0)]);
  }
  else if (family === 'chatQueue') {
    const received = frames => f => frames.includes(f) ? [{ port: 'signal_in', target: 0, value: '消息' + f }] : [];
    add('messages in bursts', 1800, received([9, 20, 113, 270, 293, 610, 611, 612, 613, 1401]));
    add('enqueue and dequeue edges', 1800, received([8, 65, 67, 131, 134, 200, 201, 270, 401, 666, 672]));
  }
  else if (family === 'reactor') {
    const ports = {};
    for (const [key, name] of Object.entries(base.inputNode.labels)) {
      const id = Number(key.slice(-1));
      if (/热值|\bFUEL\b/i.test(name)) ports.H = id;
      else if (/温度|\bTEMP(?:ERATURE)?\b/i.test(name)) ports.T = id;
      else if (/负载|\bLOAD\b/i.test(name)) ports.L = id;
      else if (/功率|\bPOWER\b/i.test(name)) ports.P = id;
    }
    Object.assign(ports, { L: ports.L ?? 1, H: ports.H ?? 2, P: ports.P ?? 3, T: ports.T ?? 4 });
    for (const p of originalProfiles(relative, false, ports).filter(p => p.name.startsWith('reactor-'))) add(p.name, quick ? 1600 : p.frames, p.inputs);
  }
  for (const c of cases) c.inputs = Array.from({ length: c.frames }, (_, i) => c.events(i + 1).map(e => e.property ? { target: e.target, property: e.property, value: e.value } : e));
  return cases;
}

function run(text, profile, map = {}, phase = 'early', wantsTrace = false) {
  const sim = new CircuitSimulator(text, { loadMode: 'blueprints', trace: wantsTrace, maxSignalsPerFrame: 3000 });
  assert.deepEqual(sim.blueprint.importDiagnostics, []);
  const effects = [], values = [], inputs = [], trace = [], heads = new Map();
  for (const c of sim.components.filter(c => c.prefab === 'wificomponent')) {
    const head = headset(c), receive = c.receive.bind(c);
    c.receive = (signal, port) => { if (port === 'signal_in') head.receive({ frame: sim.frame, value: signal.value }); receive(signal, port); };
    heads.set(c, head);
  }
  const phases = sim.updateOrder.length;
  const position = phase === 'early' ? 0 : phase === 'late' ? phases : Math.max(1, Math.floor(phases / 2));
  for (let index = 0; index < profile.frames; index++) {
    const events = profile.inputs[index].flatMap(e => e.target == null ? [e] : map[e.target] == null ? [] : [{ ...e, target: map[e.target] }]);
    let i = 0;
    const deliver = () => { for (const e of events) {
      if (e.property) sim.setProperty(e.target, e.property, e.value);
      else if (e.target == null) sim.input(e.port, e.value);
      else sim.receive(e.target, e.port, e.value);
    } };
    const outputs = sim.step(position === 0 ? events : [], { beforeComponent(_, c) {
      if (position && i === position) deliver(); i++; heads.get(c)?.tick();
    }, afterComponents() { if (position === phases) deliver(); } });
    effects.push(outputs.filter(e => e.port.startsWith('signal_out')).map(e => [e.port, e.value]));
    values.push({ ...sim.lastOutputs });
    if (wantsTrace) {
      const step = position === phases ? { afterUpdates: true } : position > 0 ? { beforeUpdate: sim.updateOrder[position].id } : {};
      inputs.push(...events.map(e => ({ ...e, ...step, frame: sim.frame })));
      trace.push(...sim.world.trace.map(({ time, box, sender, ...event }) => event));
    }
  }
  const timedOut = sim.components.find(c => c.timedOut);
  assert.ok(!timedOut, `${profile.name} regex timeout at component ${timedOut?.id}`);
  const chat = [...heads].flatMap(([c, head]) => head.events.map(e => ({ frame: e.frame, channel: c.properties.Channel, value: e.value })))
    .sort((a, b) => a.frame - b.frame || a.channel - b.channel);
  return { effects, values, chat, trace, inputs };
}

function pairEvents(a, b, near = maxDelay) {
  if (a.length !== b.length) return { error: 'event count', expected: a.length, actual: b.length, example: [a.at(0), b.at(0)] };
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const delta = Math.abs(a[i].frame - b[i].frame);
    if (a[i].value !== b[i].value || delta > near) return { error: 'event value/order', expected: a[i], actual: b[i] };
    max = Math.max(max, delta);
  }
  return { max };
}
function held(a, b, ports, window = maxDelay, tolerance = 0) {
  let age = 0, max = 0, differing = 0;
  const equal = (x, y) => x === y || tolerance && x != null && y != null && Number.isFinite(+x) && Number.isFinite(+y) && Math.abs(+x - +y) <= tolerance;
  for (let i = 0; i < a.length; i++) {
    if (!ports.every(p => equal(a[i][p], b[i][p]))) { age++; differing++; }
    else age = 0;
    if (age > window) return { error: 'persistent state difference', frame: i + 1, ports, expected: a[i], actual: b[i] };
    max = Math.max(max, age);
  }
  return { max, differing };
}
function events(rows, port, accept = value => value !== '0' && value !== '') {
  return rows.flatMap((list, i) => list.filter(([p, value]) => p === port && accept(value)).map(([, value]) => ({ value, frame: i + 1 })));
}
function changedValues(rows, port) {
  const result = [];
  let previous;
  for (const [i, row] of rows.entries()) {
    if (row[port] !== previous) result.push({ frame: i + 1, value: row[port] });
    previous = row[port];
  }
  return result;
}
function evaluate(a, b, family, profile, key) {
  const out = n => 'signal_out' + n;
  if (family === 'wave' || family === 'mixed') {
    let best;
    const start = b.values.findIndex(v => v[out(0)] !== undefined);
    if (start < 0 || start > maxDelay) return { error: 'waveform startup exceeds ten updates', frame: start + 1 };
    for (let delay = 0; delay <= maxDelay; delay++) {
      let largest = 0, sum = 0;
      for (let i = maxDelay; i < profile.frames; i++) {
        const diff = Math.abs(Number(a.values[i - delay][out(0)]) - Number(b.values[i][out(0)]));
        largest = Math.max(largest, diff); sum += diff;
      }
      if (!best || largest < best.largest || largest === best.largest && sum < best.sum) best = { delay, largest, sum };
    }
    const limit = family === 'wave' ? 0 : 1;
    return best.largest <= limit ? { max: best.delay, peakPercentDifference: best.largest }
      : { error: 'waveform differs at every constant alignment', ...best, limit };
  }
  if (family === 'reactor') {
    const compare = profile.controlPorts.map(p => {
      const aa = a.values.map((x, i) => ({ value: x[p], frame: i + 1 })), bb = b.values.map((x, i) => ({ value: x[p], frame: i + 1 }));
      const delay = Array.from({ length: maxDelay + 1 }, (_, k) => k).find(k => bb.every((x, i) => i < k || x.value === aa[i - k].value));
      const firstDifference = bb.findIndex((x, i) => i > 10 && x.value !== aa[i].value) + 1;
      return { port: p, delay, firstDifference, ...(firstDifference ? { expected: aa[firstDifference - 1].value, actual: bb[firstDifference - 1].value } : {}) };
    });
    return compare.some(x => x.delay === undefined) ? { error: 'commands not exactly equal at any allowed delay', probes: compare }
      : { max: Math.max(...compare.map(x => x.delay)), probes: compare };
  }
  if (family === 'blink') {
    // Baseline scans ten inputs, so compare each lamp's state with the
    // intended shared square wave and same-channel threshold after warm-up.
    const expected = Array.from({ length: profile.frames }, (_, i) => {
      const state = profile.inputs[i], high = Math.floor((i + 1) / 30) % 2 === 1;
      return Object.fromEntries(state.map(({ port, value }) => [out(+(port.slice(-1))), high && Number(value) < 20 ? '1' : '0']));
    });
    return held(expected, b.values, Array.from({ length: 10 }, (_, i) => out(i)));
  }
  if (family === 'countdown') return pairEvents(events(a.effects, out(1), () => true), events(b.effects, out(1), () => true));
  if (family === 'discharge') return pairEvents(events(a.effects, out(1)), events(b.effects, out(1)));
  if (family === 'airlock' || family === 'docking') {
    const checks = [1, 2, 3, 4].map(n => pairEvents(events(a.effects, out(n), n >= 3 ? () => true : undefined), events(b.effects, out(n), n >= 3 ? () => true : undefined)));
    const failure = checks.find(x => x.error);
    return failure || { max: Math.max(...checks.map(x => x.max)) };
  }
  if (family === 'plant' && profile.reset) {
    const { at, full, next } = profile.reset;
    const earlier = held(a.values.slice(0, at - 1), b.values.slice(0, at - 1), [out(1), out(2)]);
    if (earlier.error) return earlier;
    const recovered = row => [full, next].includes(Number(row[out(2)]));
    const index = b.values.findIndex((row, i) => i >= at - 1 && recovered(row));
    if (index < 0 || index + 1 - at > maxDelay || !b.values.slice(index).every(recovered)) {
      return { error: 'reset did not restore full life within ten updates', at, observed: b.values.at(-1), expected: full };
    }
    const unexpected = b.chat.find(c => c.frame >= at + maxDelay);
    if (unexpected) return { error: 'watering message after full reset', message: unexpected };
    const chatBefore = pairEvents(a.chat.filter(c => c.frame < at - maxDelay), b.chat.filter(c => c.frame < at - maxDelay));
    return chatBefore.error ? chatBefore : { max: Math.max(earlier.max, chatBefore.max, index + 1 - at) };
  }
  if (family === 'plant' || family === 'fuelNotice' || family === 'chatQueue') {
    for (const channel of new Set([...a.chat, ...b.chat].map(c => c.channel))) {
      const messages = pairEvents(a.chat.filter(e => e.channel === channel), b.chat.filter(e => e.channel === channel));
      if (messages.error) return { ...messages, channel };
    }
    if (family === 'plant') return held(a.values, b.values, [out(1), out(2)]);
    return { max: Math.max(0, ...a.chat.map((e, i) => Math.abs(e.frame - b.chat[i].frame))) };
  }
  if (family === 'fuelTime') return pairEvents(changedValues(a.values, out(1)), changedValues(b.values, out(1)));
  if (family === 'sensorAirlock') return held(a.values, b.values, [out(1), out(2)]);
  if (family === 'ballast') return held(a.values, b.values, [out(1), out(2), out(3)]);
  if (family === 'grid') {
    const battery = key.startsWith('电网/'), port = out(battery ? 0 : 3);
    const step = Math.fround(battery ? .1 : .05);
    const quantize = rows => rows.map(v => {
      const value = v[port];
      if (value === undefined) return v;
      const fraction = Math.min(1, Math.max(0, Math.fround(numeric.numberOrZero(value) / 100)));
      const ratio = Math.fround(fraction / step), low = Math.floor(ratio);
      const rounded = ratio - low === .5 ? low + low % 2 : Math.round(ratio);
      return { ...v, [port]: String(rounded) };
    });
    return held(quantize(a.values), quantize(b.values), [out(0), out(1), out(2), out(3)]);
  }
  if (family === 'adder') {
    for (const k of [0, 1]) {
      const values = Array.from({ length: b.values.length }, (_, i) => i >= k ? a.values[i - k] : {});
      if (b.values.every((x, i) => x[out(1)] === values[i][out(1)])) return { max: k };
    }
    return { error: 'a sum uses samples from different updates' };
  }
  throw new Error(key + ' missing evaluator');
}

function fits(text) {
  const b = parseBlueprint(text), ends = new Map();
  for (const w of b.wires) if (w.from.target != null && w.to.target != null) for (const end of [w.from, w.to]) {
    const key = `${end.target}:${end.name}`; ends.set(key, (ends.get(key) || 0) + 1);
  }
  assert.ok(b.components.length <= 64, 'Circuit box capacity');
  assert.ok(Math.max(0, ...ends.values()) <= 5, 'Five wires per physical connector');
}

function verifyDll(text, replay, headsetId) {
  const lua = path.join(cache, 'blueprints/Blueprints/Lua');
  const row = { mode: 'modImport', text, catalog, frames: replay.values.length, inputs: replay.inputs, inputPorts: boxInputPorts, outputPorts: boxOutputPorts,
    modSource: path.join(lua, 'load_blueprint.lua'), utilitiesSource: path.join(lua, 'utilities/utilities.lua'), headset: headsetId };
  const p = spawnSync('dotnet', [path.join(oracle, 'GameOracle.dll'), game], { input: ascii(row) + '\n', encoding: 'utf8', maxBuffer: 96 * 1024 * 1024, timeout: 45000 });
  if (p.error) throw p.error;
  assert.equal(p.status, 0, p.stderr);
  const r = JSON.parse(p.stdout);
  assert.ok(!r.error, r.error);
  assert.deepEqual(r.diagnostics, []);
  assert.equal(r.wires.length, parseBlueprint(text).wires.length);
  return r.simulation;
}

function tracedOutput(simulation, frames, ports) {
  const values = [], events = new Map(), latest = {};
  for (const e of simulation.trace) if (e.component == null && ports.includes(e.port)) {
    const row = events.get(e.frame) || {};
    row[e.port] = e.value;
    events.set(e.frame, row);
  }
  for (let frame = 1; frame <= frames; frame++) {
    Object.assign(latest, events.get(frame));
    values.push({ ...latest });
  }
  return { values, chat: (simulation.chat || []).map(e => ({ ...e, channel: 0 })) };
}

function confirmDll(baseline, candidate, base, profile, family) {
  const isWave = waveform.has(family);
  const isPlant = family === 'plant';
  const ports = isWave ? ['signal_out0'] : family === 'fuelTime' ? ['signal_out1'] : isPlant ? ['signal_out1', 'signal_out2'] : null;
  const wifi = b => isPlant ? b.components.find(c => c.prefab === 'wificomponent')?.id : undefined;
  const gameBase = ports ? verifyDll(baseline, run(baseline, profile, Object.fromEntries(base.components.map(c => [c.id, c.id])), 'early', true), wifi(base)) : null;
  return [0, -1, 193].map((seed, i) => {
    const reordered = reorder(candidate.text, seed), map = Object.fromEntries(Object.entries(candidate.map).map(([k, v]) => [k, reordered.ids[v]]));
    const phase = ['early', 'late', 'middle'][i], replay = run(reordered.text, profile, map, phase, true);
    const real = verifyDll(reordered.text, replay, wifi(parseBlueprint(reordered.text)));
    // Float32 trig near zero differs slightly between the local native math
    // backend and this DLL build. Compare actual wave outputs DLL to DLL too.
    const numericTolerance = family === 'mixed' ? .001 : isWave ? .000125 : undefined;
    const result = { seed, phase, version: real.version, ...assertTraceEquivalent(replay.trace, real.trace, 'reordered import', numericTolerance) };
    if (isPlant) assert.deepEqual(real.chat, replay.chat.map(({ frame, value }) => ({ frame, value })));
    if (gameBase) {
      const game = evaluate(tracedOutput(gameBase, profile.frames, ports), tracedOutput(real, profile.frames, ports), family, profile);
      assert.ok(!game.error, JSON.stringify(game));
      result.max = game.max; result.peakPercentDifference = game.peakPercentDifference;
    }
    return result;
  });
}

function checkMixedDuration(baseline, candidate) {
  const frames = 108000;
  const profile = { name: 'mixed wave for 30 minutes', frames, inputs: Array.from({ length: frames }, () => []) };
  const source = run(baseline, profile);
  const samples = [0, -1, 193].map(seed => ({ seed, ...evaluate(source, run(reorder(candidate.text, seed).text, profile), 'mixed', profile) }));
  return { frames, samples };
}

function buildOracle() {
  const build = spawnSync('dotnet', ['build', path.join(__dirname, 'GameOracle.csproj'), '--nologo', '-o', oracle,
    `-p:BaseIntermediateOutputPath=${path.join(oracle, 'obj')}/`, `-p:GameDir=${game}`], { encoding: 'utf8', timeout: 120000 });
  if (build.error) throw build.error;
  assert.equal(build.status, 0, build.stdout + build.stderr);
}

function baselineOnly(relative, text) {
  // Diagnostic, never an automatic publication. A wider input window by
  // itself is insufficient when two independent signal streams can change.
  const b = parseBlueprint(text);
  if (!reactor.test(relative)) return null;
  for (const c of b.components) if (/^(?:adder|subtract|multiply|divide)component$/.test(c.prefab) && c.properties.TimeFrame === '0') c.properties.TimeFrame = '0.02';
  return { text: writeBlueprint(b), components: b.components.length, family: 'reactor', map: Object.fromEntries(b.components.map(c => [c.id, c.id])), roles: [] };
}

function playerEntry(source, candidate, validation) {
  const { entry, relative } = source;
  const newRelative = 'Blueprints_simplified_blueprints/' + relative.replace(/\.txt$/, '_时序安全版.txt');
  const meta = { ...entry.meta, original: false, simplified: true, relative: newRelative, timingSafe: true,
    timingSafeBase: entry.relative, timingSafeFrames: validation.max, timingSafeFamily: candidate.family,
    componentMap: undefined, extraTimingPairs: undefined, extraRoles: candidate.roles, structuralAudit: undefined,
    additionalCards: undefined, notification: entry.meta.notification };
  if (candidate.parameter != null) meta.timingSafeParameter = candidate.parameter;
  if (extraOriginals.has(relative)) meta.upstream ||= {
    '杂项/压载舱植物处理.txt': 'ballast_flora_colored', '杂项/倒计时.txt': 'countdown_timer', '杂项/自动放电线圈.txt': 'auto_discharge_new_style'
  }[relative];
  return { relative: newRelative, meta, text: candidate.text, source: entry.relative, sourceSha256: hash(candidate.text),
    predecessor: { source: entry.source, sourceSha256: hash(entry.text) } };
}

function keepUnlistedFiles(library, organization) {
  // Local import copies may intentionally sit beside the managed tree. Keep
  // those exact bytes and path rather than letting the organizer prune them.
  const known = new Set(library.entries.map(e => e.relative));
  const visit = (directory) => {
    for (const name of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, name.name);
      if (name.isDirectory()) { visit(file); continue; }
      const relative = path.relative(paths.root, file).replaceAll('\\', '/');
      if (known.has(relative)) continue;
      const text = fs.readFileSync(file, 'utf8'), sha256 = hash(fs.readFileSync(file));
      assert.equal(hash(text), sha256, relative + ' UTF-8');
      const copy = organization.files.find(x => x.sha256 === sha256);
      assert.ok(copy && /^(?:Blueprints_saved_blueprints|Blueprints_simplified_blueprints)\//.test(relative), relative + ' unrecognized blueprint');
      library.entries.push({ relative, text, source: copy.filename, sourceSha256: sha256,
        meta: { relative, localCopy: true } });
    }
  };
  visit(paths.root);
}

function main(args = process.argv.slice(2)) {
  const quick = args.includes('--quick'), dll = args.includes('--dll'), apply = args.includes('--apply');
  const filter = args.filter(x => !x.startsWith('--'));
  assert.ok(args.every(a => !a.startsWith('--') || ['--quick', '--dll', '--apply'].includes(a)));
  if (apply) assert.ok(dll && !quick && !filter.length, 'Publish only a complete DLL-validated review');
  const library = read(inputFile);
  const entries = sourceLibrary(library), results = [], adopted = [];
  fs.mkdirSync(staging, { recursive: true });
  if (dll) buildOracle();
  for (const source of entries) {
    const { entry, relative } = source;
    if (filter.length && !filter.some(x => relative.includes(x))) continue;
    const baseline = fs.readFileSync(path.join(paths.root, entry.relative), 'utf8'), base = parseBlueprint(baseline);
    const candidate = recipe(relative, baseline) || baselineOnly(relative, baseline);
    const row = { relative, source: entry.relative, before: base.components.length, baselineSha256: hash(baseline) }; results.push(row);
    if (!candidate) { row.status = 'unresolved'; continue; }
    Object.assign(row, { family: candidate.family, candidate: candidate.components, candidateSha256: hash(candidate.text) });
    try {
      fits(candidate.text); warm(baseline); warm(candidate.text);
      const profiles = systems(relative, candidate.family, base, quick);
      assert.ok(profiles.length);
      if (candidate.family === 'reactor') {
        assert.ok(candidate.components - base.components.length <= 5);
        const controlPorts = [...new Set(base.wires.filter(w => w.to.target == null).map(w => w.to.name))];
        for (const p of profiles) p.controlPorts = controlPorts;
      }
      const orders = quick ? [0, -1, -2, 42] : [0, -1, -2, 17, 193, 782, 4441, 211873];
      row.max = 0; row.runs = 0;
      for (const p of profiles) {
        const oldIds = Object.fromEntries(base.components.map(c => [c.id, c.id]));
        const original = run(baseline, p, oldIds);
        for (const seed of orders) {
          const reordered = reorder(candidate.text, seed);
          const map = Object.fromEntries(Object.entries(candidate.map).map(([k, v]) => [k, reordered.ids[v]]));
          for (const phase of seed === 0 ? ['early'] : ['early', 'late', 'middle']) {
            const measured = run(reordered.text, p, map, phase), result = evaluate(original, measured, candidate.family, p, relative);
            row.runs++;
            if (result.error) { row.failure = { profile: p.name, seed, phase, ...result }; break; }
            row.max = Math.max(row.max, result.max || 0);
            if (result.differing != null) row.maxDifferingFraction = Math.max(row.maxDifferingFraction || 0, result.differing / p.frames);
            if (result.peakPercentDifference != null) row.peakPercentDifference = Math.max(row.peakPercentDifference || 0, result.peakPercentDifference);
          }
          if (row.failure) break;
        }
        if (row.failure) break;
      }
      if (row.failure) row.status = reactor.test(relative) ? 'original' : 'unresolved';
      else if (candidate.family === 'reactor') {
        row.status = 'original'; row.failure = { error: 'Need exact actuator and closed-loop equivalence' };
      } else {
        if (candidate.family === 'mixed' && !quick) {
          row.long = checkMixedDuration(baseline, candidate);
          assert.ok(row.long.samples.every(s => !s.error), JSON.stringify(row.long));
          row.max = Math.max(row.max, ...row.long.samples.map(s => s.max));
          row.peakPercentDifference = Math.max(row.peakPercentDifference, ...row.long.samples.map(s => s.peakPercentDifference));
        }
        row.configuration = configurations([candidate]).checks.length;
        if (dll) {
          const p = candidate.family === 'fuelTime' ? profiles.find(p => p.name.startsWith('manual calibration')) : profiles[0];
          const frames = Math.min(p.frames, candidate.family === 'mixed' ? 3100 : candidate.family === 'fuelNotice' ? 2750 : candidate.family === 'fuelTime' ? 2250 : 1350);
          row.dll = confirmDll(baseline, candidate, base, { ...p, frames, inputs: p.inputs.slice(0, frames) }, candidate.family);
          row.max = Math.max(row.max, ...row.dll.map(d => d.max ?? 0));
        }
        row.status = 'verified'; adopted.push(playerEntry(source, candidate, row));
      }
    } catch (error) {
      row.status = reactor.test(relative) ? 'original' : 'unresolved';
      row.failure = { error: error.message.slice(0, 450) };
    }
    if (row.status === 'verified') fs.writeFileSync(path.join(staging, path.basename(relative)), candidate.text);
    console.log(ascii(row));
  }
  const report = { generatedAt: new Date().toISOString(), nativeMath: numeric.defaultMathBackend, maxDelayFrames: maxDelay,
    results, selected: adopted.map(e => ({ file: e.relative, graphSha256: organizer.semanticHash(e.text), source: e.source })) };
  fs.writeFileSync(path.join(staging, 'audit.json'), JSON.stringify(report, null, 2) + '\n');
  if (dll && !quick) fs.writeFileSync(validationFile, JSON.stringify({ report, adopted }) + '\n');
  if (apply) publish(report, adopted);
  console.log(JSON.stringify({ reviewed: results.length, verified: adopted.length, unresolved: results.filter(r => r.status === 'unresolved').length }));
  return { report, adopted };
}

function publish(report, adopted) {
  const library = read(inputFile), org = read(path.join(paths.reports, 'organization.json'));
  assert.ok(adopted.length > 0 && adopted.length === report.results.filter(x => x.status === 'verified').length);
  const metrics = require('./blueprint-label-metrics.json'), targets = new Set(adopted.map(x => x.relative));
  for (const f of org.files) assert.equal(hash(fs.readFileSync(path.join(paths.root, f.filename))), f.sha256, f.filename);
  for (const e of adopted) {
    const tested = report.results.find(x => x.source === e.source);
    assert.ok(tested.dll?.length === 3 && tested.max <= maxDelay && tested.status === 'verified');
    assert.equal(tested.candidateSha256, hash(e.text));
    assert.equal(tested.baselineSha256, hash(fs.readFileSync(path.join(paths.root, e.source))));
    organizer.annotate(e, metrics);
  }
  keepUnlistedFiles(library, org);
  library.entries = library.entries.filter(e => !targets.has(e.relative)).concat(adopted);
  fs.writeFileSync(inputFile, JSON.stringify(library, null, 2) + '\n');
  const now = organizer.main([]);
  for (const f of org.files.filter(e => !targets.has(e.filename))) assert.equal(now.files.find(e => e.filename === f.filename).sha256, f.sha256, f.filename);
  report.selected = now.files.filter(x => targets.has(x.filename)).map(({ filename, graphSha256, source, sha256 }) => ({ file: filename, graphSha256, source, sha256 }));
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
}

if (require.main === module) main();
module.exports = { main, reorder, systems, run, evaluate, fits, publish, warm, verifyDll, buildOracle };
