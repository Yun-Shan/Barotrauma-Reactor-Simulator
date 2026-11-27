#!/usr/bin/env node
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { createHash } = require('node:crypto'), { spawnSync } = require('node:child_process');
const { CircuitSimulator, parseBlueprint, writeBlueprint, catalog, numeric } = require('..');
const prior = require('./simplify-saved-blueprints.cjs');
const notification = require('./refine-notification-blueprints.cjs');
const paths = require('./blueprint-paths.cjs');
const cache = path.resolve(__dirname, '../.cache/library-refinement');
const hash = x => createHash('sha256').update(x).digest('hex');
const node = (b, id) => { const n = b.components.find(c => c.id === id); assert.ok(n, 'Missing component ' + id); return n; };
const wire = (b, a, z, port, out = 'signal_out') => b.wires.push({ from: { target: a, name: out }, to: { target: z, name: port } });
function remove(b, ids) { b.components = b.components.filter(c => !ids.includes(c.id)); b.wires = b.wires.filter(w => !ids.includes(w.from.target) && !ids.includes(w.to.target)); }
function clearInputs(b, ids) { b.wires = b.wires.filter(w => !ids.includes(w.to.target)); }
function kind(b, id, prefab, properties) { Object.assign(node(b, id), { prefab, className: catalog[prefab].className, properties }); }
function moveAfter(b, ids, after) { const nodes = ids.map(id => node(b, id)); b.components = b.components.filter(c => !ids.includes(c.id)); b.components.splice(b.components.findIndex(c => c.id === after) + 1, 0, ...nodes); }
function finish(b) {
  const map = Object.fromEntries(b.components.map((c, i) => [c.id, i]));
  b.components.forEach((c, i) => { c.id = i; c.backingItemId = `${i},0`; });
  b.wires.forEach((w, i) => { w.id = i; for (const ep of [w.from, w.to]) if (ep.target != null) { assert.ok(map[ep.target] != null); ep.target = map[ep.target]; } w.backingItemId = w.from.target != null && w.to.target != null ? `${i},0` : ''; });
  b.labels = [];
  const text = writeBlueprint(b), sim = new CircuitSimulator(text, { loadMode: 'blueprints' });
  assert.deepEqual(sim.blueprint.importDiagnostics, []); assert.equal(sim.blueprint.wires.length, b.wires.length);
  return { text, map, components: b.components.length, wires: b.wires.length };
}
function candidates() {
  const result = [], notifications = notification.candidates();
  const historicalFile = path.join(paths.reports, 'history/library-refinement/baselines.json');
  const historical = fs.existsSync(historicalFile) ? JSON.parse(fs.readFileSync(historicalFile, 'utf8')).files : {};
  const add = (id, relative, edit, details = {}) => {
    const baselineText = historical[relative]?.text ?? fs.readFileSync(path.join(paths.simplified, relative), 'utf8'), b = parseBlueprint(baselineText);
    const metadata = edit(b) || {};
    result.push({ id, relative, baselineText, baselineComponents: parseBlueprint(baselineText).components.length,
      ...finish(b), ...details, ...metadata, baselineSha256: hash(baselineText) });
  };
  add('backup_shadowed_choice', 'backup/[WIP]理论最优温控反应堆.txt', b => remove(b, [16, 17]), { family: 'reactor', intended: 'exact', idea: '删除在支路数据到达前总被后一组选择信号覆盖的乘法与正则。' });
  const sharedCubic = b => {
    clearInputs(b, [4, 7, 11, 13, 16, 24, 29]);
    node(b, 5).properties.Value = '3';
    for (const id of [7, 11, 13]) kind(b, id, 'addercomponent', { TimeFrame: '0', ClampMin: '-999999', ClampMax: '999999' });
    wire(b, 0, 11, 'signal_in1'); wire(b, 0, 11, 'signal_in2');
    wire(b, 11, 13, 'signal_in1'); wire(b, 11, 13, 'signal_in2');
    wire(b, 12, 16, 'signal_in1'); wire(b, 13, 16, 'signal_in2');
    wire(b, 13, 24, 'signal_in1'); wire(b, 3, 24, 'signal_in2');
    wire(b, 24, 4, 'signal_in'); wire(b, 24, 7, 'signal_in1'); wire(b, 24, 7, 'signal_in2');
    wire(b, 9, 29, 'signal_in1'); wire(b, 15, 29, 'signal_in2');
    remove(b, [6, 10, 14, 25, 26, 27, 28]); moveAfter(b, [4, 7, 8, 9], 24);
  };
  add('mixed_shared_cubic', '杂项/负载模板/混合波负载.txt', sharedCubic, { family: 'wave', intended: 'float-tail', superseded: true, idea: '令u=4x−档位，共用u²(3−2u)，首段直接使用、末段减1；中段改为2−4x。' });
  add('mixed_table_cubic', '杂项/负载模板/混合波负载.txt', b => {
    sharedCubic(b); clearInputs(b, [1, 2]);
    kind(b, 1, 'concatcomponent', { TimeFrame: '0', Separator: '#[0:0][1:1][3:3]#' });
    kind(b, 2, 'regexcomponent', { Expression: '^(?:(?=0\\.(?:7[5-9]|[89])[0-9]*#)[^#]*#\\[[^]]*\\]\\[[^]]*\\]\\[3:|(?=0\\.(?:2[5-9]|[3-9])[0-9]*#)[^#]*#\\[[^]]*\\]\\[1:|[^#]*#\\[0:)(?<slot>[013])\\](?:\\[[^]]*\\])*#[^#]*$',
      Output: 'slot', FalseOutput: '', ContinuousOutput: 'false', UseCaptureGroup: 'true', OutputEmptyCaptureGroup: 'false' });
    for (const w of b.wires) if (w.from.target === 3) w.from.target = 2;
    remove(b, [3]); wire(b, 0, 1, 'signal_in1'); wire(b, 15, 1, 'signal_in2'); wire(b, 1, 2, 'signal_in'); moveAfter(b, [15], 0);
  }, { family: 'wave', intended: 'float-tail', idea: '共用三次多项式，再以串联静态表＋捕获正则代替两组阈值正则及索引加法。' });
  for (const reverse of [false, true]) add(reverse ? 'saw_reverse_degrees' : 'saw_forward_degrees', '杂项/负载模板/' + (reverse ? '反' : '正') + '锯齿负载.txt', b => {
    node(b, 1).properties.UseRadians = 'false'; node(b, reverse ? 4 : 3).properties.Value = numeric.formatFloat(Math.fround(80 * 180 / Math.PI));
    const target = reverse ? 5 : 4; remove(b, [2]); wire(b, 1, target, 'signal_in1');
  }, { family: 'wave', intended: 'small-angle', idea: '用角度模式的sin(x°)×80×180/π替代asin(sin(x))×80，保留三角函数。' });
  for (const stone of [false, true]) {
    const previous = notifications.find(c => c.id === (stone ? 'pomegranate_remaining_counter' : 'plant_binary_remaining_counter'));
    add(stone ? 'stone_unit_counter' : 'plant_unit_counter', stone ? '杂项/植物浇水计时器(石榴爆弹专属).txt' : '杂项/植物浇水计时器.txt', b => {
      const state = stone ? 6 : 10, step = stone ? 5 : 9, reset = stone ? 8 : 12, gate = stone ? 4 : 8;
      node(b, state).properties.Value = numeric.formatFloat(Math.fround(numeric.numberOrZero(node(b, state).properties.Value) / 19500));
      Object.assign(node(b, step).properties, { ClampMax: '1', ClampMin: '-50.3' });
      if (stone) for (const p of ['Output', 'FalseOutput']) node(b, 10).properties[p] = numeric.formatFloat(Math.fround(Number(node(b, 10).properties[p]) / 19500));
      else node(b, 14).properties.Value = node(b, 14).properties.Value.replace(/,([\d.]+)/g, (_, value) => ',' + numeric.formatFloat(Math.fround(Number(value) / 19500)));
      if (node(b, gate).properties.Output) node(b, gate).properties.Output = numeric.formatFloat(Math.fround(Number(node(b, gate).properties.Output) / 19500));
      remove(b, [reset]); wire(b, null, state, 'lock_state', 'signal_in7'); wire(b, null, state, 'signal_in', 'signal_in7'); wire(b, 0, state, 'lock_state');
      return { state, scaledState: true };
    }, { family: 'plant', intended: 'fractional-state', source: previous.source, inputMap: previous.map, stone, idea: '寿命与消耗率统一除以19500，按钮1直接写满寿命；先接写锁再接写入，时钟重新开放计时写入，省重置检查器。' });
  }
  add('reactor_common_selector', '反应堆/理论最优温控反应堆.txt', b => {
    remove(b, [1, 24, 26, 27, 28, 29, 30]);
    Object.assign(node(b, 22).properties, { Output: '1', FalseOutput: '0', ContinuousOutput: 'true' });
    Object.assign(node(b, 25).properties, { Output: '0', FalseOutput: '1', ContinuousOutput: 'true' });
    b.components.push({ id: -100, prefab: 'greatercomponent', className: catalog.greatercomponent.className, properties: { TimeFrame: '0', Output: '1', FalseOutput: '0' }, position: { x: 0, y: 0 } },
      { id: -101, prefab: 'xorcomponent', className: catalog.xorcomponent.className, properties: { TimeFrame: '0', Output: '1', FalseOutput: '0' }, position: { x: 0, y: 0 } },
      { id: -102, prefab: 'andcomponent', className: catalog.andcomponent.className, properties: { TimeFrame: '0', Output: '', FalseOutput: '' }, position: { x: 0, y: 0 } });
    moveAfter(b, [20, -100, -101, -102], 25);
    wire(b, 20, -100, 'signal_in1'); wire(b, 15, -100, 'signal_in2'); wire(b, -100, -101, 'signal_in1'); wire(b, 25, -101, 'signal_in2');
    wire(b, -101, -102, 'signal_in1'); wire(b, 22, -102, 'signal_in2'); wire(b, 15, -102, 'set_output');
    wire(b, 20, 32, 'signal_in1'); wire(b, -102, 32, 'signal_in1');
  }, { family: 'reactor', intended: 'conditional-overwrite', idea: '共用一次A>B判断，以方向异或和条件AND覆盖默认温度，替代两套min/max及两级选择。' });
  add('chat_capture_clock', '杂项/(WIP)聊天栏输出器.txt', b => {
    remove(b, [3]);
    Object.assign(node(b, 1).properties, { Expression: '^(?<1>@)@*(?:[^@]+(?<1>@.*)?)?$', Output: '1', OutputEmptyCaptureGroup: 'false' });
    Object.assign(node(b, 5).properties, { Expression: '^@+([^@]+)', Output: '1' });
    for (const id of [1, 5]) { wire(b, 2, id, 'signal_in'); wire(b, 2, id, 'set_output'); wire(b, 4, id, 'signal_in'); wire(b, 6, id, 'set_output'); }
    b.components = [0, 5, 1, 2, 4, 6, 7, 8].map(id => node(b, id));
  }, { family: 'chat', intended: 'queue-boundary-change', source: '杂项/(WIP)聊天栏输出器.txt', inputMap: JSON.parse(fs.readFileSync(path.join(paths.reports, 'history/saved_simplified/validation.json'))).variants.find(v => /聊天栏输出器/.test(v.source)).idMap,
    idea: '用正则捕获组选择作脉冲门，队列文本复位到无效组名；共用重复捕获保留非空队列哨兵，删除出队OR。' });
  add('fuel_brief_message', '反应堆/反应堆燃料提示.txt', b => {
    remove(b, [1, 5, 6]); node(b, 7).properties.Separator = '% → ';
    wire(b, 17, 8, 'signal_in', 'signal_out1'); wire(b, 0, 12, 'signal_in2');
  }, { family: 'fuel', intended: 'message-format', source: '反应堆/反应堆燃料提示.txt', idea: '燃料变化改为“旧值% → 新值”，删除前缀、后缀和空字符串时钟；低燃料表改用既有燃料内存作时钟。' });
  const time = notifications.find(c => c.id === 'time_accumulated_sum');
  add('time_external_display', '反应堆/(WIP)反应堆燃料剩余时间计算.txt', b => { remove(b, [15]); wire(b, 19, null, 'signal_out1'); },
    { family: 'time', intended: 'external-display', source: time.source, inputMap: time.map, idea: '最终分钟:秒直接从输出1送到外部文字显示器，利用显示器保留文本，删除盒内结果内存。' });
  add('door_cached_compare', '气闸/自动关门气闸.txt', b => { remove(b, [2]); kind(b, 3, 'greatercomponent', { TimeFrame: '0', Output: '1', FalseOutput: '' }); wire(b, null, 3, 'signal_in2', 'signal_in3'); },
    { family: 'door', intended: 'probe', idea: '试验以延迟信号>对接状态替换NOT+AND，检查延迟输入空窗。' });
  add('airlock_false_output', '气闸/自动气闸控制器.txt', b => { remove(b, [11]); node(b, 10).properties.FalseOutput = '0'; },
    { family: 'airlock', intended: 'default-button-and-delay', source: '气闸/自动气闸控制器.txt', idea: '复用按钮状态检查器的FalseOutput=0进入手动模式，删除按钮NOT；检查按钮脉冲与状态延迟。' });
  return result;
}

function profiles(c, long) {
  if (c.family === 'wave') return [{ name: 'wave-120-seconds', frames: 7200, inputs: () => [] }, ...(long ? [{ name: 'wave-30-minutes', frames: 108000, inputs: () => [] }] : [])];
  const result = c.family === 'plant' ? notification.profiles({ kind: c.stone ? 'pomegranate' : 'plant', source: c.source, binaryWater: !c.stone }, long).filter(p => !p.outsideContract)
    : prior.profiles(c.source || c.relative, false);
  if (c.family === 'door') result.push({ name: 'door-open-then-closed-during-delay-reset', frames: 1800, inputs: f => [
    { port: 'signal_in1', value: '0' }, { port: 'signal_in2', value: f < 900 ? '1' : '0' }, { port: 'signal_in3', value: '0' }, { port: 'signal_in5', value: '0' }] });
  if (c.family === 'airlock') for (const rapid of [false, true]) result.push({ name: rapid ? 'default-buttons-rapid-double-press' : 'default-buttons-human-spacing', frames: 4200, inputs(f) {
    return [{ port: 'signal_in1', value: f % 900 < 120 ? '1' : '0' }, { port: 'signal_in2', value: f % 800 < 300 ? '1' : '0' }, { port: 'signal_in3', value: f > 3000 && f < 3600 ? '1' : '0' },
      ...((rapid ? [300, 301, 302, 600, 602, 900, 903, 1200, 1204, 1800] : [300, 600, 900, 1200, 1800, 2400]).includes(f) ? [{ port: 'signal_in8', value: '1' }] : []),
      ...([1500, 2100].includes(f) ? [{ port: 'signal_in7', value: '1' }] : [])];
  } });
  if (c.family === 'chat') {
    result.push({ name: 'ordinary-alerts-away-from-pulse', frames: 7200, inputs: f => f % 181 === 10 ? [{ target: 0, port: 'signal_in', value: '警报' + f }] : [] });
    result.push({ name: 'all-message-arrival-phases', frames: 7200, inputs: f => f <= 3600 && f % 5 === 0 ? [{ target: 0, port: 'signal_in', value: 'M' + f }] : [] });
  }
  if (c.family === 'fuel') result.push({ name: 'clean-rod-replacements', frames: 6000, inputs: f => [{ port: 'signal_in1', value: f < 1200 ? '400' : f < 2400 ? '200' : f < 3600 ? '350' : '50' }, { port: 'signal_in2', value: '160' }] });
  return result;
}
function mapped(c, events, side) {
  return events.flatMap(e => {
    if (e.target == null) return [e];
    let target = c.inputMap ? c.inputMap[e.target] : e.target, value = e.value;
    if (target == null) return [];
    if (c.family === 'plant' && e.property === 'Value' && target === c.state) {
      value = numeric.formatFloat(Math.fround(19500 - numeric.numberOrZero(value)));
      if (side) value = numeric.formatFloat(Math.fround(Number(value) / 19500));
    }
    if (side) target = c.map[target];
    return target == null ? [] : [{ ...e, target, value }];
  });
}
function heardRadio(component) {
  let previous, cooldown = 0;
  return { events: [], tick() { cooldown = Math.fround(cooldown - Math.fround(1 / 60)); }, receive(e) {
    const p = component.properties;
    if (p.LinkToChat && e.value && (!p.DiscardDuplicateChatMessages || e.value !== previous) && cooldown <= 0) { this.events.push(e); cooldown = Math.fround(p.MinChatMessageInterval); }
    previous = e.value;
  } };
}
function compare(c, p, phase = 'early', fullTrace = false) {
  const sims = [c.baselineText, c.text].map(text => new CircuitSimulator(text, { loadMode: 'blueprints', trace: true }));
  const radios = sims.map(s => new Map(s.components.filter(n => n.prefab === 'wificomponent').map(n => [n.id, heardRadio(n)])));
  const seen = [[], []], chats = [[], []], traces = [[], []], displays = [undefined, undefined], last = [{}, {}];
  for (let side = 0; side < 2; side++) for (const n of sims[side].components) {
    const radio = radios[side].get(n.id), display = c.family === 'time' && n.id === (side ? c.map[15] : 15);
    if (!radio && !display) continue;
    const receive = n.receive.bind(n);
    n.receive = (signal, pin) => {
      if (pin === 'signal_in') {
        const event = { frame: sims[side].frame, port: radio ? 'wifi:' + (side ? Object.keys(c.map).find(k => c.map[k] === n.id) : n.id) : 'display', value: signal.value, sender: signal.source?.prefab };
        seen[side].push(event);
        if (radio) { const length = radio.events.length; radio.receive(event); if (radio.events.length > length) chats[side].push(event); }
        else displays[side] = signal.value;
      }
      receive(signal, pin);
    };
  }
  const stats = { name: p.name, phase, frames: p.frames, differingFrames: 0, lastDifferingFrame: 0, valueDifferentFrames: 0, differingLastValueFrames: 0, maxConsecutiveLastValueDifference: 0, maxPositive: 0, maxNegative: 0, maxNumericDifference: 0, meanAbsoluteDifference: 0, first: null };
  let consecutiveDifference = 0;
  for (let frame = 1; frame <= p.frames; frame++) {
    const inputs = p.inputs(frame), output = [[], []]; seen.forEach(a => a.length = 0);
    for (let side = 0; side < 2; side++) {
      const sim = sims[side], events = mapped(c, inputs, side);
      const out = sim.step(phase === 'early' ? events : [], {
        beforeComponent(box, n) { if (box === sim) radios[side].get(n.id)?.tick(); },
        afterComponents() { if (phase === 'late') for (const e of events) { if (e.property) sim.setProperty(e.target, e.property, e.value); else if (e.target == null) sim.input(e.port, e.value, e); else sim.receive(e.target, e.port, e.value, e); } }
      });
      for (const e of out) {
        const value = c.family === 'time' && side && e.port === 'signal_out1' ? { frame, port: 'display', value: e.value } : { frame, port: e.port, value: e.value };
        if (value.port === 'display') displays[side] = value.value; else last[side][value.port] = value.value;
        output[side].push(value);
      }
      output[side].push(...seen[side].map(({ sender, ...e }) => e));
      if (fullTrace) traces[side].push(...sim.world.trace.map(({ time, box, sender, ...e }) => e));
    }
    if (JSON.stringify(output[0]) !== JSON.stringify(output[1])) { stats.differingFrames++; stats.lastDifferingFrame = frame; stats.first ||= { frame, before: output[0], after: output[1] }; }
    if (JSON.stringify(last[0]) !== JSON.stringify(last[1]) || displays[0] !== displays[1]) { stats.differingLastValueFrames++; consecutiveDifference++; stats.maxConsecutiveLastValueDifference = Math.max(stats.maxConsecutiveLastValueDifference, consecutiveDifference); } else consecutiveDifference = 0;
    let delta = 0;
    for (const port of Object.keys(last[0])) if (last[1][port] != null) {
      const a = Number(last[0][port]), b = Number(last[1][port]);
      if (Number.isFinite(a) && Number.isFinite(b)) { const d = b - a; stats.maxPositive = Math.max(stats.maxPositive, d); stats.maxNegative = Math.min(stats.maxNegative, d); delta = Math.max(delta, Math.abs(d)); }
    }
    if (delta) stats.valueDifferentFrames++;
    stats.maxNumericDifference = Math.max(stats.maxNumericDifference, delta); stats.meanAbsoluteDifference += delta / p.frames;
  }
  const chatText = chats.map(a => a.map(e => ({ port: e.port, value: e.value })));
  const sameChat = JSON.stringify(chatText[0]) === JSON.stringify(chatText[1]);
  const meaning = e => {
    if (c.family !== 'fuel') return { port: e.port, value: e.value };
    const before = /^反应堆剩余燃料：([^%]+)%\s*->\s*([^%]+)%$/.exec(e.value), after = /^([^%]+)% → (.+)$/.exec(e.value);
    return { port: e.port, value: before ? [before[1], before[2]] : after ? [after[1], after[2]] : e.value };
  };
  const sameMeaning = JSON.stringify(chats[0].map(meaning)) === JSON.stringify(chats[1].map(meaning));
  return { ...stats, chatMessages: chats.map(a => a.length), sameChatTextSequence: sameChat,
    sameChatMeaningSequence: sameMeaning, maxChatMeaningFrameShift: sameMeaning ? Math.max(0, ...chats[0].map((e, i) => Math.abs(e.frame - chats[1][i].frame))) : null,
    maxChatFrameShift: sameChat ? Math.max(0, ...chats[0].map((e, i) => Math.abs(e.frame - chats[1][i].frame))) : null,
    firstChatDifference: sameChat ? null : (() => { const i = chatText[0].findIndex((e, i) => JSON.stringify(e) !== JSON.stringify(chatText[1][i])); return { index: i, before: chats[0][i], after: chats[1][i] }; })(),
    ...(['fuel', 'chat'].includes(c.family) ? { chat: chats } : {}), ...(fullTrace ? { traces } : {}) };
}
function dllCheck(c, p, phase = 'early') {
  const inputs = []; for (let f = 1; f <= p.frames; f++) inputs.push(...p.inputs(f).map(e => ({ ...e, frame: f })));
  const timeline = Map.groupBy(inputs, e => e.frame), actual = compare(c, { ...p, inputs: f => timeline.get(f) || [] }, phase, true);
  const { boxInputPorts, boxOutputPorts } = require('../importer');
  const requests = [c.baselineText, c.text].map((text, side) => ({ mode: 'modImport', text, catalog, frames: p.frames, inputPorts: boxInputPorts, outputPorts: boxOutputPorts,
    inputs: mapped(c, inputs, side).map(e => ({ ...e, ...(phase === 'late' ? { afterUpdates: true } : {}) })),
    modSource: path.resolve(__dirname, '../.cache/blueprints/Blueprints/Lua/load_blueprint.lua'), utilitiesSource: path.resolve(__dirname, '../.cache/blueprints/Blueprints/Lua/utilities/utilities.lua') }));
  const ascii = x => JSON.stringify(x).replace(/[\u007f-\uffff]/g, ch => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
  const result = spawnSync('dotnet', [path.join(__dirname, 'bin/Debug/net8.0/GameOracle.dll'), process.env.BAROTRAUMA_DIR || 'F:/Game/Steam/steamapps/common/Barotrauma'], { input: requests.map(ascii).join('\n') + '\n', encoding: 'utf8', maxBuffer: 160 * 1024 * 1024, timeout: 120000 });
  assert.equal(result.status, 0, result.stderr); const rows = result.stdout.trim().split(/\r?\n/).map(s => JSON.parse(s));
  const { assertTraceEquivalent } = require('./trace-comparison.cjs'); let events = 0; const comparisons = [];
  for (let side = 0; side < 2; side++) {
    assert.ok(!rows[side].error, rows[side].error); assert.deepEqual(rows[side].diagnostics, []);
    let strict = true, stats;
    try { stats = assertTraceEquivalent(actual.traces[side], rows[side].simulation.trace, c.id + ' ' + side); }
    catch (error) { if (c.family !== 'wave') throw error; strict = false; stats = assertTraceEquivalent(actual.traces[side], rows[side].simulation.trace, c.id + ' ' + side, 0.0001); }
    comparisons.push({ side, strict, absoluteTolerance: strict ? 1e-6 : 0.0001, ...stats }); events += stats.eventsCompared;
  }
  const outputs = rows.map(r => r.simulation.trace.filter(e => e.component == null && e.port.startsWith('signal_out')));
  const exactDLLPair = JSON.stringify(outputs[0]) === JSON.stringify(outputs[1]);
  return { name: p.name, phase, frames: p.frames, events, comparisons, exactDLLPair, differingFrames: actual.differingFrames, maxNumericDifference: actual.maxNumericDifference };
}
function normalizedBounds() {
  return [5.85, 21.45, 8.424, 18.824, 2.769, 22.269, 7.8, 18.2, 3.72, 27.72].map(rate => {
    const d = Math.fround(rate), u = Math.fround(rate / 19500), pulses = Math.ceil(19500 / d) + 2;
    let old = 19500, scaled = 1, maxSeconds = 0, maxRoundedSeconds = 0;
    const tiers = [[], []], previous = [null, null];
    for (let i = 0; i <= pulses; i++) {
      const values = [Math.fround(old / d), Math.fround(scaled / u)];
      maxSeconds = Math.max(maxSeconds, Math.abs(values[0] - values[1])); maxRoundedSeconds = Math.max(maxRoundedSeconds, Math.abs(numeric.gameMath.round(values[0]) - numeric.gameMath.round(values[1])));
      for (let j = 0; j < 2; j++) {
        const match = /^(3[0-5]\d|[12]\d\d|\d\d?)(?:\.\d+)?$/.exec(numeric.formatFloat(values[j])), tier = match ? Math.ceil(Number(match[1]) / 60) : null;
        if (tier != null && tier !== previous[j]) { tiers[j].push({ tier, pulse: i }); previous[j] = tier; }
      }
      old = Math.fround(old - d); scaled = Math.fround(scaled - u);
    }
    const sameTiers = tiers[0].length === tiers[1].length && tiers[0].every((t, i) => t.tier === tiers[1][i].tier);
    return { rate, pulses, maxSeconds, maxRoundedSeconds, sameTiers, maxTierTickShift: sameTiers ? Math.max(0, ...tiers[0].map((t, i) => Math.abs(t.pulse - tiers[1][i].pulse))) : null };
  });
}
function closedLoops(c) {
  if (c.intended === 'exact') return prior.closedLoopChecks(c.baselineText, { text: c.text, recipe: true }, c.relative);
  const { Reactor, FuelRod } = require('../../reactor'), presets = require('../../preset-templates');
  const { timingPlan, stepWithReactor } = require('./blueprint-timing.cjs');
  const cases = [...Array.from({ length: 8 }, (_, loadIndex) => ({ name: 'load-' + loadIndex, loadIndex, temperature: 45 })),
    { name: 'cold-step-and-restart', temperature: 0, steps: [[1, 5000], [1800, 0], [3600, 5000]] },
    { name: 'hot-step-and-restart', temperature: 75, steps: [[1, 5000], [1800, 0], [3600, 5000]] },
    { name: 'empty-fuel', temperature: 45, rods: [], steps: [[1, 3000]] }];
  const result = [];
  for (const scenario of cases) for (const phase of ['early', 'late']) {
    const rodNames = scenario.rods || (scenario.loadIndex % 3 === 0 ? ['uranium'] : scenario.loadIndex % 3 === 1 ? ['thorium', 'uranium'] : ['fulgurium', 'fulgurium', 'fulgurium', 'fulgurium']);
    const reactors = [0, 1].map(() => { const r = new Reactor(5000, .2); r.fuelsContainer = rodNames.map(n => new FuelRod(n)); r.temperature = scenario.temperature; r.fissionRate = r.targetFissionRate = r.signal.in.fissionRate = 0; r.turbineOutput = r.targetTurbineOutput = r.signal.in.turbineOutput = 0; return r; });
    const contexts = [{ value: 'before-reactor' }, { value: 'before-reactor' }], commands = [[], []];
    const sims = [c.baselineText, c.text].map((text, i) => new CircuitSimulator(text, { loadMode: 'blueprints', onOutput(e) {
      const property = e.port === 'signal_out1' ? 'fissionRate' : e.port === 'signal_out2' ? 'turbineOutput' : null, value = numeric.parseFloat32(e.value);
      if (property && value !== undefined) { reactors[i].signal.in[property] = numeric.gameClamp(value, 0, 100); commands[i].push({ value: e.value, port: e.port, frame: e.frame }); }
    } }));
    const plans = sims.map(s => timingPlan(s.blueprint, { reactorIndex: phase === 'early' ? 0 : s.components.length }));
    const load = new Function('memory', 'deltaTime', 'output', presets.load[scenario.loadIndex || 0].code), memory = {}, output = { load: 0 };
    const stats = { name: scenario.name, phase, frames: 7200, stateDifferentFrames: 0, commandDifferentFrames: 0, maxPositivePowerDifference: 0, maxNegativePowerDifference: 0, maxTemperatureDifference: 0,
      loadFit: [0, 1].map(() => ({ positiveFrames: 0, negativeFrames: 0, maxPositive: 0, maxNegative: 0, positiveMeanOverAllFrames: 0, negativeMeanOverAllFrames: 0 })) };
    for (let f = 1; f <= stats.frames; f++) {
      load(memory, 1 / 60, output); if (scenario.steps) output.load = scenario.steps.findLast(([frame]) => f >= frame)[1];
      commands.forEach(a => a.length = 0);
      for (let i = 0; i < 2; i++) stepWithReactor(sims[i], plans[i], () => {
        const r = reactors[i]; r.update(1 / 60, output.load);
        for (const [port, value] of [[2, r.signal.out.temperature], [4, r.signal.out.power], [1, r.signal.out.load], [3, r.signal.out.allHeatPotential]]) sims[i].input('signal_in' + port, String(value));
      }, contexts[i]);
      if (JSON.stringify(commands[0]) !== JSON.stringify(commands[1])) stats.commandDifferentFrames++;
      const states = reactors.map(r => ({ temperature: r.temperature, fission: r.fissionRate, turbine: r.turbineOutput, targetFission: r.targetFissionRate, targetTurbine: r.targetTurbineOutput, input: r.signal.in, output: r.signal.out, fuel: r.fuelsContainer }));
      if (JSON.stringify(states[0]) !== JSON.stringify(states[1])) stats.stateDifferentFrames++;
      const delta = reactors[1].signal.out.power - reactors[0].signal.out.power;
      stats.maxPositivePowerDifference = Math.max(stats.maxPositivePowerDifference, delta); stats.maxNegativePowerDifference = Math.min(stats.maxNegativePowerDifference, delta);
      stats.maxTemperatureDifference = Math.max(stats.maxTemperatureDifference, Math.abs(reactors[0].temperature - reactors[1].temperature));
      for (let i = 0; i < 2; i++) {
        const fit = stats.loadFit[i], error = reactors[i].signal.out.power - reactors[i].signal.out.load;
        if (error > 0) { fit.positiveFrames++; fit.maxPositive = Math.max(fit.maxPositive, error); fit.positiveMeanOverAllFrames += error / stats.frames; }
        if (error < 0) { fit.negativeFrames++; fit.maxNegative = Math.min(fit.maxNegative, error); fit.negativeMeanOverAllFrames += error / stats.frames; }
      }
    }
    console.log(JSON.stringify({ id: c.id, closedLoop: scenario.name, phase, stateDifferentFrames: stats.stateDifferentFrames, maxPositive: stats.maxPositivePowerDifference, maxNegative: stats.maxNegativePowerDifference })); result.push(stats);
  }
  return result;
}
function main(args = process.argv.slice(2)) {
  fs.mkdirSync(cache, { recursive: true });
  const only = args.find(a => a.startsWith('--only='))?.slice(7), entries = [];
  const selected = candidates().filter(c => only ? c.id.includes(only) : !c.superseded);
  const generatorSha256 = hash(fs.readFileSync(__filename)), configuration = notification.configurations(selected);
  const reportFile = path.join(cache, only ? 'analysis-' + only + '.json' : 'analysis.json');
  const save = () => fs.writeFileSync(reportFile, JSON.stringify({ generatedAt: new Date().toISOString(), mathBackend: numeric.defaultMathBackend,
    generatorSha256, arguments: args, complete: entries.length === selected.length, normalizedBounds: normalizedBounds(), configuration, entries }, null, 2));
  const errorRecord = error => ({ message: error.message.slice(0, 4000), eventIndex: error.eventIndex, stack: error.stack?.slice(0, 5000) });
  for (const c of selected) {
    const checks = [], errors = [], boundaryChecks = [];
    for (const p of profiles(c, args.includes('--long'))) for (const phase of ['early', 'late']) {
      const check = compare(c, p, phase); checks.push(check);
      console.log(JSON.stringify({ id: c.id, n: c.baselineComponents + '->' + c.components, p: p.name, phase, diff: check.differingFrames, max: check.maxNumericDifference, sameChat: check.sameChatTextSequence }));
      if (c.intended === 'exact' || c.id === 'mixed_table_cubic') boundaryChecks.push(prior.compare(c.baselineText, { text: c.text, idMap: c.map }, c.relative, p, phase));
    }
    const game = [];
    if (args.includes('--dll')) for (const p of profiles(c, false).filter(p => /wave-120|reactor-T|all-plant-warning|ordinary-alerts|fuel-burning|fuel-time-natural|human-spacing/.test(p.name)).slice(0, 2)) {
      for (const phase of ['early', 'late']) {
        try { game.push(dllCheck(c, { ...p, frames: Math.min(p.frames, c.family === 'wave' ? 3600 : 1800) }, phase)); }
        catch (error) { errors.push({ stage: 'dll', profile: p.name, phase, ...errorRecord(error) }); }
      }
    }
    fs.writeFileSync(path.join(cache, c.id + '.txt'), c.text);
    let loops = [];
    if (args.includes('--closed-loop') && c.family === 'reactor') {
      try { loops = closedLoops(c); } catch (error) { errors.push({ stage: 'closed-loop', ...errorRecord(error) }); }
    }
    entries.push({ ...Object.fromEntries(Object.entries(c).filter(([k]) => !['text', 'baselineText'].includes(k))), sha256: hash(c.text), checks, boundaryChecks, game, closedLoops: loops, errors });
    save();
    console.log(JSON.stringify({ id: c.id, finished: true, dllCases: game.length, closedLoopCases: loops.length, errors }));
  }
  if (entries.some(e => e.errors.length)) process.exitCode = 1;
  return JSON.parse(fs.readFileSync(reportFile, 'utf8'));
}
if (require.main === module) main();
module.exports = { candidates, profiles, compare, dllCheck, normalizedBounds, closedLoops, main };
