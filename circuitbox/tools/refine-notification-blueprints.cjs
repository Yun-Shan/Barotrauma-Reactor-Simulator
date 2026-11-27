#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { CircuitSimulator, parseBlueprint, writeBlueprint, catalog, numeric } = require('..');
const prior = require('./simplify-saved-blueprints.cjs');
const cache = path.resolve(__dirname, '../.cache/notification-refinement');
const libraryPaths = require('./blueprint-paths.cjs');
const out = path.join(libraryPaths.staging, 'notification-candidates');
const published = path.join(libraryPaths.staging, 'notifications');
const files = {
  plant: '杂项/植物浇水计时器.txt',
  pomegranate: '杂项/植物浇水计时器(石榴爆弹专属).txt',
  warning: '反应堆/反应堆燃料提示.txt',
  time: '反应堆/(WIP)反应堆燃料剩余时间计算.txt'
};
const hash = v => crypto.createHash('sha256').update(v).digest('hex');
const node = (b, id) => { const c = b.components.find(c => c.id === id); assert.ok(c, 'Missing ' + id); return c; };
const ep = (target, name = 'signal_out') => ({ target, name });
function wire(b, source, target, name) { b.wires.push({ from: { ...source }, to: { target, name } }); }
function remove(b, ids) {
  b.components = b.components.filter(c => !ids.includes(c.id));
  b.wires = b.wires.filter(w => !ids.includes(w.from.target) && !ids.includes(w.to.target));
}
function disconnect(b, fromId, toId, input) { b.wires = b.wires.filter(w => !(w.from.target === fromId && w.to.target === toId && (!input || w.to.name === input))); }
function placeBefore(b, id, before) {
  const component = node(b, id); b.components = b.components.filter(c => c.id !== id);
  b.components.splice(b.components.findIndex(c => c.id === before), 0, component);
}
function prefab(b, id, name, properties) { Object.assign(node(b, id), { prefab: name, className: catalog[name].className, properties }); }
function finalize(b) {
  const map = Object.fromEntries(b.components.map((c, i) => [c.id, i]));
  b.components.forEach((c, i) => { c.id = i; c.backingItemId = `${i},0`; });
  b.wires.forEach((w, i) => {
    w.id = i; for (const e of [w.from, w.to]) if (e.target != null) { assert.ok(map[e.target] != null); e.target = map[e.target]; }
    w.backingItemId = w.from.target != null && w.to.target != null ? `${i},0` : '';
  });
  const text = writeBlueprint(b), imported = new CircuitSimulator(text, { loadMode: 'blueprints' });
  assert.deepEqual(imported.blueprint.importDiagnostics, []); assert.equal(imported.blueprint.wires.length, b.wires.length);
  return { text, map, components: b.components.length, wires: b.wires.length };
}

// Compact digit tries avoid hundreds of repeated numeric alternatives.
function integerPattern(strings) {
  const root = { end: false, next: new Map() };
  for (const value of strings) { let n = root; for (const char of value) { if (!n.next.has(char)) n.next.set(char, { end: false, next: new Map() }); n = n.next.get(char); } n.end = true; }
  function pattern(n) {
    const groups = new Map();
    for (const [char, child] of n.next) { const suffix = pattern(child); if (!groups.has(suffix)) groups.set(suffix, []); groups.get(suffix).push(char); }
    const choices = [...groups].map(([suffix, chars]) => (chars.length === 1 ? chars[0] : '[' + chars.sort().join('') + ']') + suffix);
    if (!choices.length) return '';
    const text = choices.length === 1 ? choices[0] : '(?:' + choices.join('|') + ')';
    return n.end ? '(?:' + text + ')?' : text;
  }
  return pattern(root);
}
function lookup(rows, fraction = false) {
  const separator = '#' + rows.map((r, i) => `[${i}:${r.text}]`).join('') + '#';
  assert.ok(separator.length < 230, 'Leave room for a numeric clock and signal under Concat 256');
  const parts = rows.map((r, i) => `(?=(?:${integerPattern(r.values)})${fraction ? '(?:\\.\\d+)?' : ''}#)[^#]*#(?:\\[[^]]*\\]){${i}}\\[${i}:`);
  return { separator, expression: '^(?:' + parts.join('|') + ')(?<message>[^]]*)\\](?:\\[[^]]*\\])*#[^#]*$', length: separator.length };
}
function minuteRows(text) {
  return Array.from({ length: 7 }, (_, minute) => ({ text: text(minute), values: Array.from({ length: 360 }, (_, second) => second)
    .filter(second => Math.ceil(second / 60) === minute).flatMap(second => second < 10 ? [String(second), '0' + second] : [String(second)]) }));
}
function plantLookup(b, kind, keepSpeaker = false) {
  const stone = kind === 'pomegranate', seconds = stone ? 15 : 17;
  const prefix = node(b, 5).properties.Separator, suffix = node(b, 6).properties.Separator;
  const table = lookup(minuteRows(n => stone ? prefix + n + suffix : n + suffix), true);
  node(b, 5).properties.Separator = table.separator;
  Object.assign(node(b, 3).properties, { Expression: table.expression, Output: 'message', UseCaptureGroup: 'true' });
  b.wires = b.wires.filter(w => ![1, 2, 4].includes(w.from.target) && ![1, 2, 4].includes(w.to.target)
    && !(w.from.target === 3) && !(w.to.target === 5) && !(w.from.target === 5) && !(w.to.target === 6));
  disconnect(b, seconds, 3);
  wire(b, ep(seconds), 5, 'signal_in1'); wire(b, ep(5), 3, 'signal_in');
  if (stone) {
    wire(b, ep(10), 5, 'signal_in2');
    if (keepSpeaker) {
      node(b, 6).properties.Separator = ''; wire(b, ep(3), 6, 'signal_in1'); wire(b, ep(8), 6, 'signal_in2'); remove(b, [1, 2, 4]);
    } else { wire(b, ep(3), 7, 'signal_in'); remove(b, [1, 2, 4, 6, 8]); }
  } else {
    wire(b, ep(8), 5, 'signal_in2'); wire(b, ep(10), 6, 'signal_in1'); wire(b, ep(3), 6, 'signal_in2');
    node(b, 6).properties.Separator = prefix; remove(b, [1, 2, 4]);
  }
  for (const label of b.labels) if (/接近枯萎时发出提示/.test(label.header)) label.body = '提示文字和分钟档位保存在查表串联组件的分隔符。修改文字请同步修改表内各档消息；不再使用原文字内存。';
  return { tableLength: table.length, regexLength: table.expression.length, changesSpeaker: stone && !keepSpeaker };
}
function remainingCounter(b, kind) {
  const stone = kind === 'pomegranate', ids = stone ? { max: 10, step: 12, state: 13, subtract: 14, divide: 15, reset: 16 } : { max: 12, step: 14, state: 15, subtract: 16, divide: 17, reset: 18 };
  const initial = numeric.numberOrZero(node(b, ids.state).properties.Value);
  node(b, ids.state).properties.Value = numeric.formatFloat(Math.fround(19500 - initial));
  node(b, ids.reset).properties.Output = '19500';
  prefab(b, ids.step, 'subtractcomponent', { ClampMax: '19500', ClampMin: '-980499', TimeFrame: '0' });
  disconnect(b, ids.state, ids.subtract); wire(b, ep(ids.state), ids.divide, 'signal_in1');
  // The lifetime state is also a clock prefix for the fixed plant's lookup.
  if (stone) { disconnect(b, ids.max, 5); wire(b, ep(ids.state), 5, 'signal_in2'); }
  remove(b, [ids.max, ids.subtract]); return ids;
}
function removePlantDelay(b) {
  const outgoing = b.wires.filter(w => w.from.target === 11);
  remove(b, [11]); for (const w of outgoing) wire(b, ep(23), w.to.target, w.to.name);
  // Current rate is available before seconds are calculated. The name and
  // warning pipeline then align without its former two-tick name Delay.
  placeBefore(b, 17, 26);
}
function directWaterGroup(b) {
  // Make the complete regex match (group 0) the dry rate, and group 1 the wet
  // rate. Default water-detector 0/1 can select those groups directly.
  Object.assign(node(b, 24).properties, { Output: '0', Expression: '[^,\\[\\]]+(?=,([^,\\[\\]]+)\\]$)' });
  remove(b, [25]); wire(b, ep(null, 'signal_in1'), 24, 'set_output');
  return { binaryWater: true };
}
function warningLookup(b, keepSpeaker = false) {
  const rows = Array.from({ length: 7 }, (_, n) => ({ text: '反应堆燃料已不足' + n + '0%，请注意补充燃料！', values: [] }));
  for (let n = 0; n <= 59; n++) for (const spelling of n < 10 ? [String(n), '0' + n] : [String(n)]) {
    if (/^([0-5]\d?)$/.test(spelling)) rows[Math.ceil(n / 10)].values.push(spelling);
  }
  const table = lookup(rows);
  node(b, 15).properties.Separator = table.separator;
  Object.assign(node(b, 12).properties, { Expression: table.expression, Output: 'message', UseCaptureGroup: 'true' });
  const removed = keepSpeaker ? [17, 18, 19] : [16, 17, 18, 19];
  b.wires = b.wires.filter(w => !removed.includes(w.from.target) && !removed.includes(w.to.target)
    && !(w.to.target === 12) && !(w.to.target === 15) && !(w.from.target === 12) && !(w.from.target === 15) && !(w.to.target === 16));
  wire(b, ep(6), 15, 'signal_in2'); wire(b, ep(4), 15, 'signal_in1'); wire(b, ep(15), 12, 'signal_in');
  if (keepSpeaker) { node(b, 16).properties.Separator = ''; wire(b, ep(12), 16, 'signal_in1'); wire(b, ep(6), 16, 'signal_in2'); }
  else wire(b, ep(12), 20, 'signal_in');
  remove(b, removed); return { tableLength: table.length, regexLength: table.expression.length, changesSpeaker: !keepSpeaker };
}
function timeOrdering(b) {
  // Reset-on-receive 1.2-second Delay spaces samples by at least 72 ticks.
  // Its count feedback is ready long before the next possible sample.
  disconnect(b, 8, 10); disconnect(b, 10, 11); wire(b, ep(8), 11, 'signal_in');
  placeBefore(b, 11, 8); remove(b, [10]);
  // Feed the filter directly from the current counter adder. Emit its memory
  // only after filtering and averaging, at the former zero-Delay position.
  disconnect(b, 14, 20); disconnect(b, 14, 30); disconnect(b, 30, 19);
  wire(b, ep(13), 20, 'signal_in'); wire(b, ep(14), 19, 'signal_in3');
  placeBefore(b, 14, 30); remove(b, [30]);
  for (const label of b.labels) if (label.header === '采样计数') label.body = '采样复位延迟为1.2秒，相邻样本至少间隔72次更新。计数内存放在加法器之前，不再使用原0.5秒中转延迟。';
}
function timeSum(b) {
  timeOrdering(b);
  // Keep the running sum instead of reconstructing it from mean * count.
  // The existing 100 constant closes the write gate after this frame's sample.
  disconnect(b, 18, 15); disconnect(b, 17, 18); disconnect(b, 8, 18); disconnect(b, 15, 28);
  wire(b, ep(17), 15, 'signal_in'); wire(b, ep(15), 17, 'signal_in2');
  wire(b, ep(15), 18, 'signal_in1'); wire(b, ep(11), 18, 'signal_in2'); wire(b, ep(18), 28, 'signal_in1');
  wire(b, ep(7), 15, 'lock_state'); wire(b, ep(29), 15, 'lock_state');
  // With count zero, division suppresses the first, uninformative 0:0 display.
  // The next accepted sample uses the now-established mean.
  remove(b, [16]);
  for (const label of b.labels) if (/均值计算|如果因为各种波动导致均值误差/.test(label.header)) label.body = '本版内存保存累计值，均值由累计值除以样本数得到。手工校准时，原均值m须乘当前样本数n后写入累计值内存。首次无效的0:0不再显示。';
  return { sumState: { state: 15, count: 11 } };
}

function candidates() {
  const result = [];
  const add = (kind, name, change, details) => {
    const relative = files[kind], original = fs.readFileSync(path.join(prior.sourceDirectory, relative), 'utf8');
    const baseline = kind === 'time' ? prior.fuelDisplayRepair() : prior.simplify(original, relative);
    const b = parseBlueprint(original); prior.reductions[relative].edit(b);
    if (kind === 'time') { node(b, 24).properties.Modulus = '60'; node(b, 20).properties.Expression = '^2\\d\\d\\d+(?:\\.\\d+)?$'; }
    const meta = change(b) || {};
    if (meta.counter) for (const label of b.labels) {
      if (label.header === '最大生命值') { label.header = '剩余寿命初始值'; label.body = '19500并入计时内存初始值及重置检查器输出；本版直接递减剩余寿命。'; }
      if (label.header === '生命值降低量重置为0') { label.header = '剩余寿命重置为19500'; label.body = '按重置键写入19500。'; }
    }
    const built = finalize(b);
    result.push({ id: kind + '_' + name, kind, source: relative, title: name, baselineText: baseline.text,
      baselineMap: baseline.idMap, baselineComponents: baseline.components, ...built, ...meta, ...details,
      baselineSha256: hash(baseline.text), sha256: hash(built.text) });
  };
  add('pomegranate', 'lookup', b => plantLookup(b, 'pomegranate'), { approval: 'speaker-label', change: '静态消息查表取代分钟除法、取整和拼接；寿命常量兼作查表时钟。聊天发送者改为正则组件。' });
  add('plant', 'lookup_exact', b => plantLookup(b, 'plant'), { approval: 'exact-candidate', change: '查表输出分钟及后缀，保留植物名前缀和原有延迟。' });
  add('warning', 'lookup', warningLookup, { approval: 'speaker-label', change: '查表直接选择完整分档消息，保持原分档和原消息文本；低燃料消息发送者改为正则组件。' });
  add('time', 'ordering_exact', timeOrdering, { approval: 'exact-candidate', change: '利用最小采样间隔去掉计数 Delay；把计时内存移到过滤之后替代零 Delay。' });
  add('pomegranate', 'remaining_counter', b => { const meta = plantLookup(b, 'pomegranate'); return { ...meta, counter: remainingCounter(b, 'pomegranate') }; },
    { approval: 'pending', change: '在查表版本上直接递减剩余寿命，删除最大寿命常量及减法器；需量化浮点累积差异。' });
  add('plant', 'remaining_counter', b => { const meta = plantLookup(b, 'plant'); return { ...meta, counter: remainingCounter(b, 'plant') }; },
    { approval: 'pending', change: '在查表版本上直接递减剩余寿命，删除最大寿命常量及减法器；需量化浮点累积差异。' });
  add('plant', 'remaining_counter_no_delay', b => { const meta = plantLookup(b, 'plant'), counter = remainingCounter(b, 'plant'); removePlantDelay(b); return { ...meta, counter }; },
    { approval: 'pending', change: '再去掉植物名 Delay，先更新消耗率再计算秒数；需验证切换时的一个更新帧差异。' });
  add('time', 'accumulated_sum', timeSum, { approval: 'pending', change: '保存累计时长并用内存写锁按采样更新，省去均值×样本数乘法；跳过首次0:0，手工校准改为累计值。' });
  add('plant', 'binary_lookup', b => ({ ...plantLookup(b, 'plant'), ...directWaterGroup(b) }),
    { approval: 'binary-only', change: '利用正则第0组是完整匹配，让干燥消耗率成为第0组、泡水消耗率成为第1组，删除水位选择检查器；输入1须使用默认0/1。' });
  add('plant', 'binary_remaining_counter', b => ({ ...plantLookup(b, 'plant'), counter: remainingCounter(b, 'plant'), ...directWaterGroup(b) }),
    { approval: 'pending', change: '保留植物名 Delay，合并查表、递减寿命与正则第0组选择；输入1须使用默认0/1，需确认浮点计时差异。' });
  add('pomegranate', 'lookup_sender', b => plantLookup(b, 'pomegranate', true), { approval: 'exact-candidate', change: '保留末级串联和空字符串时钟，使消息发送者名称也保持不变。' });
  add('pomegranate', 'remaining_counter_sender', b => ({ ...plantLookup(b, 'pomegranate', true), counter: remainingCounter(b, 'pomegranate') }),
    { approval: 'pending', change: '直接递减寿命，同时保留原聊天发送者名称；需确认计时浮点差异。' });
  add('warning', 'lookup_sender', b => warningLookup(b, true), { approval: 'exact-candidate', change: '保留低燃料提示的末级串联，消息发送者名称保持不变。' });
  return result;
}

function headset(component) {
  let previous, cooldown = 0, active = false;
  return { events: [], receive(event) {
    const props = component.properties;
    if ((!props.DiscardDuplicateChatMessages || event.value !== previous) && props.LinkToChat && cooldown <= 0 && event.value) {
      this.events.push({ frame: event.frame, value: event.value, senderPrefab: event.senderPrefab }); cooldown = Math.fround(props.MinChatMessageInterval); active = true;
    }
    previous = event.value;
  }, tick() { if (active) { cooldown = Math.fround(cooldown - Math.fround(1 / 60)); if (cooldown <= 0) active = false; } } };
}
function mapInputs(candidate, inputs, side, baselineCount = 0) {
  const map = side ? candidate.map : candidate.baselineMap;
  const countOverride = inputs.find(e => e.property === 'Value' && e.target === candidate.sumState?.count);
  const originalCount = countOverride ? numeric.numberOrZero(countOverride.value) : baselineCount;
  return inputs.map(e => {
    if (e.target == null) return e;
    const target = map[e.target]; if (target == null) return null;
    let value = e.value;
    if (side && candidate.counter && e.property === 'Value' && e.target === candidate.counter.state) value = numeric.formatFloat(Math.fround(19500 - numeric.numberOrZero(value)));
    if (side && candidate.sumState && e.property === 'Value') {
      if (e.target === candidate.sumState.state) value = numeric.formatFloat(numeric.gameClamp(Math.fround(numeric.numberOrZero(value) * originalCount), -999999, 999999));
    }
    return { ...e, target, value };
  }).filter(Boolean);
}
function simulatePair(candidate, profile, phase = 'early', fullTrace = false) {
  const sims = [candidate.baselineText, candidate.text].map(text => new CircuitSimulator(text, { loadMode: 'blueprints', trace: true }));
  const maps = [candidate.baselineMap, candidate.map], watches = sims.map((s, i) => prior.observations(s.blueprint, candidate.source, maps[i]));
  const radios = sims.map(s => new Map(s.components.filter(c => c.prefab === 'wificomponent').map(c => [c.id, headset(c)])));
  const chat = [[], []], traces = [[], []], rounded = [[], []], digest = [crypto.createHash('sha256'), crypto.createHash('sha256')];
  const first = { raw: null, chat: null }, stats = { frames: profile.frames, phase, profile: profile.name, differingFrames: 0, sourceEvents: 0, candidateEvents: 0,
    maxRoundedSecondsDifference: 0, maxSameRateSecondsDifference: 0, maxSameRateUnroundedSecondsDifference: 0,
    maxFuelTimeDisplaySecondsDifference: 0, fuelTimeDisplayEventDifference: 0, roundedSecondsDifferentFrames: 0, outputEventCountDifference: 0, sourceChatMessages: 0, candidateChatMessages: 0 };
  const secondsId = candidate.kind === 'plant' ? 17 : candidate.kind === 'pomegranate' ? 15 : null;
  const lastRounded = [undefined, undefined];
  for (let i = 0; i < 2; i++) for (const c of sims[i].components) if (radios[i].has(c.id)) {
    const receive = c.receive.bind(c);
    c.receive = (signal, pin) => { if (pin === 'signal_in') { const h = radios[i].get(c.id), before = h.events.length; h.receive({ frame: sims[i].frame, value: signal.value, senderPrefab: signal.source?.prefab || null }); if (h.events.length > before) chat[i].push(h.events.at(-1)); } receive(signal, pin); };
  }
  for (let frame = 1; frame <= profile.frames; frame++) {
    const inputs = profile.inputs(frame), observed = [], rates = [], unrounded = [];
    const baselineCount = candidate.sumState ? numeric.numberOrZero(sims[0].getComponent(maps[0][candidate.sumState.count]).properties.Value) : 0;
    for (let i = 0; i < 2; i++) {
      const sim = sims[i], events = mapInputs(candidate, inputs, i, baselineCount);
      sim.step(phase === 'early' ? events : [], {
        beforeComponent(box, c) {
          if (box !== sim) return;
          if (radios[i].has(c.id)) radios[i].get(c.id).tick();
          if (secondsId != null && c.id === maps[i][secondsId]) rates[i] = c.values[1];
        },
        afterComponents() { if (phase === 'late') for (const e of events) { if (e.property) sim.setProperty(e.target, e.property, e.value); else if (e.target == null) sim.input(e.port, e.value, e); else sim.receive(e.target, e.port, e.value, e); } }
      });
      if (fullTrace) traces[i].push(...sim.world.trace.map(({ time, box, sender, ...e }) => e));
      const eventsOut = watches[i](sim.world.trace); observed.push(eventsOut); digest[i].update(JSON.stringify(eventsOut) + '\n');
      const outputSeconds = eventsOut.find(e => e.port === 'signal_out2'); if (outputSeconds) lastRounded[i] = Number(outputSeconds.value);
      rounded[i].push(lastRounded[i]);
      if (secondsId != null) unrounded[i] = Number(sim.world.trace.find(e => e.component === maps[i][secondsId] && e.port === 'signal_out')?.value);
    }
    stats.sourceEvents += observed[0].length; stats.candidateEvents += observed[1].length;
    if (JSON.stringify(observed[0]) !== JSON.stringify(observed[1])) { stats.differingFrames++; first.raw ||= { frame, source: observed[0], candidate: observed[1] }; }
    const seconds = observed.map(a => a.filter(e => e.port === 'signal_out2'));
    stats.outputEventCountDifference += Math.abs(seconds[0].length - seconds[1].length);
    for (let j = 0; j < Math.min(seconds[0].length, seconds[1].length); j++) {
      const delta = Math.abs(Number(seconds[0][j].value) - Number(seconds[1][j].value));
      stats.maxRoundedSecondsDifference = Math.max(stats.maxRoundedSecondsDifference, delta);
      if (delta) stats.roundedSecondsDifferentFrames++;
      if (rates[0] === rates[1]) stats.maxSameRateSecondsDifference = Math.max(stats.maxSameRateSecondsDifference, delta);
    }
    if (rates[0] === rates[1] && unrounded.length === 2 && unrounded.every(Number.isFinite)) stats.maxSameRateUnroundedSecondsDifference = Math.max(stats.maxSameRateUnroundedSecondsDifference, Math.abs(unrounded[0] - unrounded[1]));
    const timeDisplays = observed.map(a => a.find(e => e.port === 'display:22')?.value);
    if ((timeDisplays[0] == null) !== (timeDisplays[1] == null)) stats.fuelTimeDisplayEventDifference++;
    const parseTime = value => { const m = /^(\d+):(\d+)$/.exec(value || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
    const times = timeDisplays.map(parseTime);
    if (times.every(t => t != null)) stats.maxFuelTimeDisplaySecondsDifference = Math.max(stats.maxFuelTimeDisplaySecondsDifference, Math.abs(times[0] - times[1]));
  }
  stats.sourceChatMessages = chat[0].length; stats.candidateChatMessages = chat[1].length;
  stats.maxSecondsDifferenceAllowingOneFrameShift = 0;
  for (let frame = 0; frame < profile.frames; frame++) if (Number.isFinite(rounded[1][frame])) {
    const peers = [-1, 0, 1].map(d => rounded[0][frame + d]).filter(Number.isFinite);
    if (peers.length) stats.maxSecondsDifferenceAllowingOneFrameShift = Math.max(stats.maxSecondsDifferenceAllowingOneFrameShift, Math.min(...peers.map(v => Math.abs(v - rounded[1][frame]))));
  }
  stats.sameChatTextSequence = chat[0].length === chat[1].length && chat[0].every((e, j) => e.value === chat[1][j].value);
  stats.sameChatSenderSequence = chat[0].length === chat[1].length && chat[0].every((e, j) => e.senderPrefab === chat[1][j].senderPrefab);
  stats.maxChatFrameShift = stats.sameChatTextSequence ? Math.max(0, ...chat[0].map((e, j) => Math.abs(e.frame - chat[1][j].frame))) : null;
  for (let j = 0; j < Math.max(chat[0].length, chat[1].length); j++) if (JSON.stringify(chat[0][j]) !== JSON.stringify(chat[1][j])) { first.chat = { source: chat[0][j], candidate: chat[1][j], index: j }; break; }
  return { ...stats, hashes: digest.map(d => d.digest('hex')), first, chat, ...(fullTrace ? { traces } : {}) };
}

function profiles(candidate, long = false) {
  const result = prior.profiles(candidate.source, long);
  if (candidate.binaryWater) for (const p of result) if (p.name === 'independent-pulses-strings-and-gaps') p.outsideContract = 'Input 1 includes nonbinary strings; direct capture-group selection only accepts default water-detector 0/1.';
  if (candidate.kind === 'plant') result.push({ name: 'near-wilt-rapid-plant-switches-and-water-changes', frames: 3600, inputs(frame) {
    return [{ port: 'signal_in1', value: frame >= 1800 ? '1' : '0' },
      ...(frame === 30 ? [{ target: 15, property: 'Value', value: '19000' }] : []),
      ...([100, 101, 102, 103, 104, 420, 432, 444, 456, 468, 900, 902, 904, 906, 908, 1800, 1801, 1802].includes(frame) ? [{ port: 'signal_in8', value: '1' }] : [])];
  } });
  if (candidate.kind === 'time') for (const period of [72, 279, 280, 281, 299, 300, 419, 420, 421, 2800, 4200]) result.push({ name: 'sampling-period-' + period, frames: Math.max(1800, period * 3 + 120),
    inputs: frame => [{ port: 'signal_in1', value: String(400 - Math.floor((frame - 1) / period) % 300) }] });
  if (candidate.kind === 'time' && long) result.push({ name: 'long-sampling-history-through-sum-clamp', frames: 360000,
    inputs: frame => [{ port: 'signal_in1', value: String(400 - Math.floor((frame - 1) / 300) % 300) }] });
  if (candidate.kind === 'time' && long) {
    const cuts = [1]; let seed = 0x19af;
    for (let i = 0; i < 600; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; cuts.push(cuts.at(-1) + 282 + seed % 137); }
    let index = 0;
    result.push({ name: 'random-valid-sampling-history-through-sum-clamp', frames: cuts.at(-1) + 120, inputs(frame) {
      if (frame === 1) index = 0; while (index + 1 < cuts.length && cuts[index + 1] <= frame) index++;
      return [{ port: 'signal_in1', value: String(400 - index % 300) }];
    } });
  }
  return result;
}
function lifetimeBounds() {
  const results = [];
  for (const rate of [5.85, 21.45, 8.424, 18.824, 2.769, 22.269, 7.8, 18.2, 3.72, 27.72]) {
    const d = Math.fround(rate); let damage = 0, life = 19500, maxSeconds = 0, maxRoundedSeconds = 0;
    const tiers = [[], []], previousTier = [null, null];
    const pulses = Math.ceil(19500 / d) + 5;
    for (let i = 0; i <= pulses; i++) {
      const a = Math.fround(Math.fround(19500 - damage) / d), b = Math.fround(life / d);
      maxSeconds = Math.max(maxSeconds, Math.abs(a - b)); maxRoundedSeconds = Math.max(maxRoundedSeconds, Math.abs(numeric.gameMath.round(a) - numeric.gameMath.round(b)));
      for (const [j, value] of [a, b].entries()) {
        const match = /^(3[0-5]\d|[12]\d\d|\d\d?)(?:\.\d+)?$/.exec(numeric.formatFloat(value)), tier = match ? Math.ceil(Number(match[1]) / 60) : null;
        if (tier != null && tier !== previousTier[j]) { tiers[j].push({ pulse: i, tier }); previousTier[j] = tier; }
      }
      damage = Math.fround(damage + d); life = Math.fround(life - d);
    }
    const sameTiers = tiers[0].length === tiers[1].length && tiers[0].every((t, j) => t.tier === tiers[1][j].tier);
    results.push({ rate, pulses, maxUnroundedSecondsDifference: maxSeconds, maxRoundedSecondsDifference: maxRoundedSeconds,
      sameTierSequence: sameTiers, maxTierPulseShift: sameTiers ? Math.max(0, ...tiers[0].map((t, j) => Math.abs(t.pulse - tiers[1][j].pulse))) : null });
  }
  return { method: 'Float32 recurrence for every 1 Hz update over each fixed-rate lifetime; separate from the full blueprint frame simulations.', results };
}

const asciiJSON = value => JSON.stringify(value).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
function dotnet(args, input) {
  const r = spawnSync('dotnet', args, { input: input == null ? undefined : typeof input === 'string' ? input : asciiJSON(input), encoding: 'utf8', timeout: 120000, maxBuffer: 128 * 1024 * 1024 });
  if (r.error) throw r.error; assert.equal(r.status, 0, r.stderr || r.stdout); return r.stdout;
}
function verifyDLL(candidate, profile, phase = 'early') {
  const { boxInputPorts, boxOutputPorts } = require('../importer.js'), { assertTraceEquivalent } = require('./trace-comparison.cjs');
  const timeline = new Map(), inputs = [];
  for (let frame = 1; frame <= profile.frames; frame++) { const events = profile.inputs(frame).map(e => ({ ...e, frame })); timeline.set(frame, events); inputs.push(...events); }
  const actual = simulatePair(candidate, { ...profile, inputs: f => timeline.get(f) || [] }, phase, true);
  const requests = [candidate.baselineText, candidate.text].map((text, i) => ({ mode: 'modImport', text, catalog, frames: profile.frames,
    inputPorts: boxInputPorts, outputPorts: boxOutputPorts, inputs: mapInputs(candidate, inputs, i).map(e => ({ ...e, ...(phase === 'late' ? { afterUpdates: true } : {}) })),
    modSource: path.resolve(__dirname, '../.cache/blueprints/Blueprints/Lua/load_blueprint.lua'), utilitiesSource: path.resolve(__dirname, '../.cache/blueprints/Blueprints/Lua/utilities/utilities.lua') }));
  const results = dotnet([path.join(__dirname, 'bin/Debug/net8.0/GameOracle.dll'), process.env.BAROTRAUMA_DIR || 'F:/Game/Steam/steamapps/common/Barotrauma'], requests.map(asciiJSON).join('\n') + '\n').trim().split(/\r?\n/).map(s => JSON.parse(s));
  assert.equal(results.length, 2); let count = 0;
  for (let i = 0; i < 2; i++) {
    assert.ok(!results[i].error, results[i].error); assert.deepEqual(results[i].diagnostics, []);
    assert.equal(results[i].wires.length, parseBlueprint(requests[i].text).wires.length);
    count += assertTraceEquivalent(actual.traces[i], results[i].simulation.trace, candidate.id + ' ' + phase + ' ' + i).eventsCompared;
  }
  const observed = results.map((r, i) => prior.observations(new CircuitSimulator(requests[i].text, { loadMode: 'blueprints' }).blueprint, candidate.source, i ? candidate.map : candidate.baselineMap)(r.simulation.trace));
  if (['exact-candidate', 'speaker-label'].includes(candidate.approval) || candidate.binaryWater && !candidate.counter) assert.deepEqual(observed[0], observed[1], candidate.id + ' DLL external differences');
  return { profile: profile.name, phase, frames: profile.frames, fullTraceEvents: count, inputSha256: hash(asciiJSON(inputs)),
    sourceObservedEvents: observed[0].length, candidateObservedEvents: observed[1].length, exact: JSON.stringify(observed[0]) === JSON.stringify(observed[1]) };
}
function configurations(cs) {
  const properties = [], seen = new Set();
  for (const c of cs) for (const n of parseBlueprint(c.text).components) for (const [property, value] of Object.entries(n.properties)) {
    const v = { className: n.className, property, value: String(value) }, key = JSON.stringify(v); if (!seen.has(key)) { seen.add(key); properties.push(v); }
  }
  const checked = JSON.parse(dotnet([path.resolve(__dirname, '../.cache/config-check/bin/Debug/net8.0/ConfigRules.dll'), process.env.BAROTRAUMA_DIR || 'F:/Game/Steam/steamapps/common/Barotrauma'], { properties }));
  assert.deepEqual(checked.checks.filter(c => !c.legal), []); return checked;
}

const filenameFor = kind => kind === 'time' ? '(WIP)反应堆燃料剩余时间计算_修复简化版.txt' : path.basename(files[kind]);
function review(report) {
  assert.equal(report.generatorSha256, hash(fs.readFileSync(__filename)), 'Revalidate after changing the generator');
  fs.mkdirSync(out, { recursive: true });
  const all = candidates();
  for (const c of all.filter(c => c.id !== 'plant_remaining_counter_no_delay')) {
    assert.equal(report.entries.find(e => e.id === c.id)?.sha256, c.sha256);
    fs.writeFileSync(path.join(out, c.id + '.txt'), c.text);
  }
  fs.writeFileSync(path.join(out, 'validation.json'), JSON.stringify(report, null, 2));
  const rows = report.entries.map(e => `| ${e.id} | ${e.baselineComponents} → ${e.components} | ${e.change} |`).join('\n');
  fs.writeFileSync(path.join(out, 'README.md'), '# 提示与计时蓝图候选\n\n这些是本轮对照候选。正式选用结果另存到 `notification_simplified`，此前版本均保留。\n\n| 候选 | 组件数 | 特点 |\n| --- | --- | --- |\n' + rows + '\n\n`lookup_sender` / 通用 `lookup_exact` / `ordering_exact` 为已测同表现方案。石榴和燃料提示不带sender的lookup正文相同，但聊天发送者名称改为正则组件。`binary_lookup` 还要求水传感器保持默认0/1。`remaining_counter` 改为直接递减寿命，已测显示差最多1秒，分档提示可能相差一次1Hz更新。`accumulated_sum` 跳过首次0:0，内部校准值改为累计值。\n\n`plant_remaining_counter_no_delay` 在濒死快速切换中改变了实际聊天提示的植物名，已排除，不提供其候选文件。推荐的20件通用版是保留名延迟的 `plant_binary_remaining_counter`。\n\n完整时序、配置合法性、DLL对照和耳机去重推演见 `validation.json`。候选名称中的 exact 表示在已测输入和原配置下等效，不表示全局穷举证明。聊天发送者字段依据WifiComponent.TransmitSignal与ChatMessage.TextWithSenderName单独记录。\n');
}
function publish(report, selection, check = false) {
  assert.equal(report.generatorSha256, hash(fs.readFileSync(__filename)), 'Revalidate after changing the generator');
  const all = candidates(), chosen = selection.ids.map(id => all.find(c => c.id === id));
  assert.equal(chosen.length, 4); assert.ok(chosen.every(Boolean)); assert.equal(new Set(chosen.map(c => c.kind)).size, 4);
  assert.ok(!selection.ids.includes('plant_remaining_counter_no_delay'));
  for (const c of chosen) {
    assert.equal(report.entries.find(e => e.id === c.id)?.sha256, c.sha256);
    if (c.approval !== 'exact-candidate') assert.ok(selection.approvedIds?.includes(c.id), 'Missing user approval for ' + c.id);
    const filename = path.join(published, filenameFor(c.kind));
    if (check) assert.equal(fs.readFileSync(filename, 'utf8'), c.text);
    else { fs.mkdirSync(published, { recursive: true }); fs.writeFileSync(filename, c.text); }
  }
  const outputFiles = chosen.map(c => ({ id: c.id, filename: filenameFor(c.kind), components: c.components, baselineComponents: c.baselineComponents,
    sha256: c.sha256, originalToNewIds: c.map, creationOrder: parseBlueprint(c.text).components.map(({ id, prefab }) => ({ id, prefab })), wireOrder: parseBlueprint(c.text).wires }));
  const configurationsReport = configurations(chosen);
  const final = { ...report, selection, outputFiles, selectedConfiguration: configurationsReport, summary: { files: 4,
    baselineComponents: chosen.reduce((s, c) => s + c.baselineComponents, 0), components: chosen.reduce((s, c) => s + c.components, 0),
    savedComponents: chosen.reduce((s, c) => s + c.baselineComponents - c.components, 0) } };
  if (!check) fs.writeFileSync(path.join(published, 'validation.json'), JSON.stringify(final, null, 2));
  console.log(JSON.stringify(final.summary)); return final;
}

function main(args = process.argv.slice(2)) {
  assert.ok(args.every(a => ['--long', '--dll', '--review', '--publish', '--check'].includes(a) || a.startsWith('--only=') || a.startsWith('--selection=')));
  fs.mkdirSync(cache, { recursive: true });
  if (args.includes('--review') || args.includes('--publish') || args.includes('--check')) {
    const report = JSON.parse(fs.readFileSync(path.join(cache, 'report.json')));
    if (args.includes('--review')) review(report);
    if (args.includes('--publish') || args.includes('--check')) {
      const filename = args.find(a => a.startsWith('--selection='))?.slice(12); assert.ok(filename, '--selection=path required');
      publish(report, JSON.parse(fs.readFileSync(filename)), args.includes('--check'));
    }
    return;
  }
  const entries = [], filter = args.find(a => a.startsWith('--only='))?.slice(7), selected = candidates().filter(c => !filter || c.id.includes(filter));
  for (const c of selected) {
    const checks = [];
    for (const profile of profiles(c, args.includes('--long'))) for (const phase of ['early', 'late']) {
      const result = simulatePair(c, profile, phase); checks.push(result);
      if (profile.outsideContract) result.outsideContract = profile.outsideContract;
      if (!profile.outsideContract && (['exact-candidate', 'speaker-label'].includes(c.approval) || c.binaryWater && !c.counter)) assert.equal(result.differingFrames, 0, c.id + ' exact profile ' + profile.name + ' ' + phase);
      if (!profile.outsideContract && (c.approval === 'exact-candidate' || c.binaryWater && !c.counter)) assert.equal(result.sameChatSenderSequence, true, c.id + ' chat sender changed');
      console.log(JSON.stringify({ id: c.id, components: `${c.baselineComponents}->${c.components}`, profile: result.profile, phase,
        differences: result.differingFrames, seconds: result.maxRoundedSecondsDifference, steadySeconds: result.maxSameRateSecondsDifference,
        alignedSeconds: result.maxSecondsDifferenceAllowingOneFrameShift, sameChat: result.sameChatTextSequence, sameSender: result.sameChatSenderSequence, chatFrameShift: result.maxChatFrameShift,
        fuelTimeSeconds: result.maxFuelTimeDisplaySecondsDifference,
        ...(result.first.chat ? { firstChatDifference: result.first.chat } : {}) }));
    }
    const gameChecks = [];
    if (args.includes('--dll')) {
      const gameProfiles = profiles(c).filter(p => /all-plant-warning|near-wilt|fuel-time-natural|fuel-time-legal|fuel-burning/.test(p.name));
      for (const profile of gameProfiles) for (const phase of ['early', 'late']) gameChecks.push(verifyDLL(c, { ...profile, frames: /fuel-burning/.test(profile.name) ? 5700 : Math.min(profile.frames, 4200) }, phase));
    }
    fs.writeFileSync(path.join(cache, c.id + '.txt'), c.text);
    entries.push({ ...Object.fromEntries(Object.entries(c).filter(([k]) => !['text', 'baselineText'].includes(k))), checks, gameChecks });
  }
  const gameDirectory = process.env.BAROTRAUMA_DIR || 'F:/Game/Steam/steamapps/common/Barotrauma';
  fs.writeFileSync(path.join(cache, filter ? 'report-' + filter + '.json' : 'report.json'), JSON.stringify({ generatedAt: new Date().toISOString(), mathBackend: numeric.defaultMathBackend,
    generatorSha256: hash(fs.readFileSync(__filename)), sourceHashes: Object.fromEntries(['../simulator.js', '../components.js', '../importer.js', 'ModImport.cs', 'GameOracle.cs', 'config-check/ConfigRules.cs'].map(f => [f, hash(fs.readFileSync(path.join(__dirname, f)))])),
    gameDllSha256: hash(fs.readFileSync(path.join(gameDirectory, 'DedicatedServer.dll'))), coreDllSha256: hash(fs.readFileSync(path.join(gameDirectory, 'BarotraumaCore.dll'))),
    comparison: { baseline: 'Previously accepted saved_simplified variants, including the approved fuel-time repairs', signals: 'Frame, order, string, stepsTaken, power, strength, creationTime; producer IDs may change',
      headset: 'Source-derived single in-range headset model: per-transmitter duplicate suppression, 1-second float32 cooldown, actual receive/update order, signal-source prefab as sender-name identity. No game client or chat GUI launched.' },
    sources: [
      { file: 'Networking/ChatMessage.cs', blob: '786347ad1ee45bef96447ea8185d68831eca65ed' },
      { file: 'Items/Components/Signal/WifiComponent.cs', role: 'TransmitSignal uses signal.source.Name for the chat sender name.' },
      { file: 'Items/Components/Signal/WaterDetector.cs', role: 'Default output/false output are 1/0; state switch interval is 1 second.' }
    ].map(s => ({ ...s, url: 'https://github.com/FakeFishGames/Barotrauma/blob/5332d91fe05e051db61360136b317389b5f5e3f3/Barotrauma/BarotraumaShared/SharedSource/' + s.file })),
    configurations: configurations(selected), fixedRateLifetimeBounds: lifetimeBounds(), entries }, null, 2));
}
if (require.main === module) main();
module.exports = { candidates, simulatePair, verifyDLL, configurations, profiles, lifetimeBounds, headset, lookup, integerPattern, review, publish, main };
