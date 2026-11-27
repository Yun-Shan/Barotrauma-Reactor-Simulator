'use strict';

const assert = require('node:assert/strict');
const { parseBlueprint, writeBlueprint, catalog } = require('..');
const { latchedBelow } = require('./blueprint-comparisons.cjs');
const arithmetic = /^(?:adder|subtract|multiply|divide)component$/;
const bool = /^(?:or|xor|and)component$/;
const DELAY = { Delay: '0.04', ResetWhenSignalReceived: 'false', ResetWhenDifferentSignalReceived: 'false' };
const FUEL_SEPARATOR = '% -> ';
const rx = (Expression, Output = '1', FalseOutput = '', group = false, continuous = false) => ({ Expression, Output, FalseOutput,
  UseCaptureGroup: String(group), OutputEmptyCaptureGroup: 'false', ContinuousOutput: String(continuous) });
const check = (TargetSignal, Output, FalseOutput = '') => ({ TargetSignal, Output, FalseOutput });
const calc = (ClampMin = '-999999', ClampMax = '999999', TimeFrame = '.02') => ({ ClampMin, ClampMax, TimeFrame });
const pin = (target, name = target == null ? 'signal_in1' : 'signal_out') => ({ target, name });
const input = n => pin(null, 'signal_in' + n);
const output = n => pin(null, 'signal_out' + n);
const sender = endpoint => endpoint && [endpoint.target, endpoint.name].join(':');
const selectorSettings = index => ({ SelectedConnection: String(index), WrapAround: 'false', SkipEmptyConnections: 'false' });

class Edit {
  constructor(text) { this.b = parseBlueprint(text); this.roles = {}; this.next = Math.max(-1, ...this.b.components.map(c => c.id)) + 1; }
  part(id) { const part = this.b.components.find(c => c.id === id); assert.ok(part, `Component ${id}`); return part; }
  add(prefab, properties, name) {
    const id = this.next++;
    this.b.components.push({ id, prefab, className: catalog[prefab].className, properties, position: { x: 0, y: 0 }, usedResource: 'fpgacircuit' });
    if (name) this.roles[id] = name;
    return id;
  }
  kind(id, prefab, properties, name) {
    Object.assign(this.part(id), { prefab, className: catalog[prefab].className, properties });
    if (name) this.roles[id] = name;
  }
  props(id, properties) { Object.assign(this.part(id).properties, properties); }
  name(id, title) { this.roles[id] = title; }
  place(id, anchorId, after = false) {
    const part = this.part(id);
    this.b.components = this.b.components.filter(c => c !== part);
    this.b.components.splice(this.b.components.indexOf(this.part(anchorId)) + Number(after), 0, part);
  }
  wire(from, to, name = 'signal_in') {
    if (typeof from === 'number') from = pin(from);
    if (typeof to === 'number') to = pin(to, name);
    if (!this.b.wires.some(w => sender(w.from) === sender(from) && sender(w.to) === sender(to))) this.b.wires.push({ from, to, prefab: 'redwire' });
  }
  remove(...ids) {
    this.b.components = this.b.components.filter(c => !ids.includes(c.id));
    this.cut(w => ids.includes(w.from.target) || ids.includes(w.to.target));
  }
  cut(predicate) { this.b.wires = this.b.wires.filter(w => !predicate(w)); }
  clear(id, ...pins) { this.cut(w => w.to.target === id && (!pins.length || pins.includes(w.to.name))); }
  changeInput(id, name, from) { this.clear(id, name); this.wire(from, id, name); }
  split(from, to, destination, name, props = {}) {
    let ref = typeof from === 'number' ? pin(from) : from;
    this.cut(w => sender(w.from) === sender(ref) && w.to.target === to && w.to.name === destination);
    const d = this.add('delaycomponent', { ...DELAY, ...props }, name);
    this.wire(ref, d); this.wire(d, to, destination); return d;
  }
  unary(prefab, from, prop, name) { const id = this.add(prefab, prop, name); this.wire(from, id); return id; }
  memory(value, name) { return this.add('memorycomponent', { Value: String(value) }, name); }
  arithmetic(prefab, a, b, props, name) {
    const id = this.add(prefab + 'component', props || calc(), name);
    this.wire(a, id, 'signal_in1'); this.wire(b, id, 'signal_in2'); return id;
  }
  concat(a, b, separator, name) {
    return this.arithmetic('concat', a, b, { Separator: separator, TimeFrame: '.02' }, name);
  }
  bare() { this.b.components = []; this.b.wires = []; }
  finish() {
    const map = Object.fromEntries(this.b.components.map((c, id) => [c.id, id]));
    const roles = Object.entries(this.roles).filter(([id]) => map[id] != null).map(([id, name]) => [map[id], name]);
    for (const c of this.b.components) { c.id = map[c.id]; c.backingItemId = `${c.id},0`; }
    this.b.wires = this.b.wires.map((w, id) => {
      const remap = e => ({ ...e, target: e.target == null ? null : map[e.target] });
      const from = remap(w.from), to = remap(w.to);
      assert.ok(from.target !== undefined && to.target !== undefined);
      return { ...w, id, from, to, backingItemId: from.target == null || to.target == null ? '' : `${id},0` };
    });
    this.b.labels = [];
    return { text: writeBlueprint(this.b), components: this.b.components.length, map, roles };
  }
}

function simpleWave(e) {
  for (const c of e.b.components) if (arithmetic.test(c.prefab)) c.properties.TimeFrame = '.02';
}

function ballast(e) {
  e.props(0, { TimeFrame: '.02' });
  e.split(input(1), 1, 'signal_in', '压载模式采样', { Delay: '.04' });
}

function discharge(e) {
  // Keep each motion sample across the item update boundary; don't stretch
  // the clock itself (that would cause a second discharge).
  e.props(2, { TimeFrame: '.02' });
  const trigger = e.add('relaycomponent', { IsOn: 'false' }, '人员与怪物门控');
  e.remove(1);
  e.wire(2, trigger, 'set_state');
  e.wire(0, trigger, 'signal_in1');
  e.wire(pin(trigger, 'signal_out1'), output(1));
}

function countdown(e) {
  // Memory sends once per update. A zero-width window consumes exactly one
  // buffered clock pulse, regardless of which of the two items updates first.
  const delayedPulse = e.unary('delaycomponent', 2, DELAY, '脉冲跨帧缓冲');
  e.changeInput(3, 'signal_in2', delayedPulse);
  e.props(3, { TimeFrame: '0' });
  e.name(0, '按钮重置'); e.name(1, '剩余秒数');
}

function plant(e, mode) {
  const auto = mode === 'automatic', manual = mode === 'manual';
  const tick = auto ? 8 : 4, life = auto ? 10 : 6, subtract = auto ? 9 : 5, divide = auto ? 11 : 7, reset = auto ? 12 : 8;
  e.cut(w => w.from.target === 0);
  e.clear(subtract, 'signal_in2');
  e.clear(tick);
  // The upper multiples of 60 carry the wet bit (and the plant in the
  // automatic variant). Modulo recovers the clock phase for the next sample.
  e.kind(0, 'addercomponent', calc('0', auto ? '600' : '180', '0'), '水位采样时钟');
  const phase = e.memory(mode === 'pomegranate' ? '-1' : '0', '60帧采样计数');
  const cycle = e.unary('modulocomponent', 0, { Modulus: '60' }, '每60个水位信号循环');
  const buffer = e.add('delaycomponent', { ...DELAY, Delay: '.04' }, '水位采样缓冲');
  e.wire(phase, 0, 'signal_in1'); e.wire(buffer, 0, 'signal_in2'); e.wire(cycle, phase);
  let amounts;
  if (auto) {
    e.remove(tick, 16);
    e.props(19, { SkipEmptyConnections: 'true' });
    e.split(input(8), 19, 'move_output', '水位采样后切换植物', { Delay: '0' });
    e.wire(input(1), 19);
    const presets = [...e.part(14).properties.Value.matchAll(/\[([^,]+),[^\]]+\]/g)];
    assert.ok(presets.length > 0 && presets.length <= 5);
    const ranges = [], markers = [];
    for (const [i, [, name]] of presets.entries()) {
      const encode = e.unary('signalcheckcomponent', pin(19, 'signal_out' + (i + 1)), check('0', String(120 * i + 1), String(120 * i + 61)), name + '水位');
      e.wire(encode, buffer);
      const prefix = i ? String.raw`(?:\[[^\]]+\],){${i}}` : '';
      const dry = 120 * i + 60, wet = dry + 60;
      markers.push(dry, wet);
      ranges.push(`${dry}:` + prefix + String.raw`\[[^,]+,(?<rate>[^,]+),`);
      ranges.push(`${wet}:` + prefix + String.raw`\[[^,]+,[^,]+,(?<rate>[^\]]+)\]`);
    }
    const pulse = e.unary('regexcomponent', 0, rx('^(?:' + markers.join('|') + ')$', '0', '', true), '每秒的植物与水位');
    const packet = e.arithmetic('concat', pulse, 14, { Separator: ':', TimeFrame: '0' }, '采样与植物预设');
    amounts = [e.unary('regexcomponent', packet, rx('\\A(?:' + ranges.join('|') + ')', 'rate', '', true), '查本次扣水量')];
  } else {
    e.wire(e.unary('signalcheckcomponent', input(1), check('0', '1', '121'), '记录干湿样本'), buffer);
    const pulse = e.unary('regexcomponent', 0, rx('^(?:60|180)$', '0', '', true), '提取每秒的干湿样本');
    if (manual) {
      // Some calibrated presets exceed a memory component's 200 characters.
      const empty = e.memory('', '读取植物预设');
      const params = e.arithmetic('concat', empty, empty, { Separator: e.part(2).properties.Separator, TimeFrame: '0' }, '植物参数与提示查表');
      e.changeInput(10, 'signal_in', params); e.changeInput(11, 'signal_in', params);
      e.changeInput(2, 'signal_in1', divide); e.changeInput(2, 'signal_in2', params);
      e.props(2, { Separator: '' }); e.parameter = params;
      e.remove(tick);
      const packet = e.arithmetic('concat', pulse, params, { Separator: ':', TimeFrame: '0' }, '采样与植物预设');
      amounts = [e.unary('regexcomponent', packet, rx(String.raw`\A(?:60:#\((?<rate>[^,]+),|180:#\([^,]+,(?<rate>[^)]+)\))`, 'rate', '', true), '查本次扣水量')];
    } else {
      const rate = e.part(10).properties;
      e.props(tick, check('60', rate.Output, rate.FalseOutput));
      e.wire(pulse, tick); amounts = [tick];
    }
  }
  // The reset closes the debit path immediately. Write the full value after
  // an in-flight subtraction can finish, then reopen the path.
  const debit = e.add('relaycomponent', { IsOn: 'true' }, '重置期间暂停扣水');
  const stop = e.unary('notcomponent', reset, { ContinuousOutput: 'false' }, '重置优先');
  const resume = e.unary('delaycomponent', reset, { ...DELAY, Delay: '.08', ResetWhenSignalReceived: 'true' }, '恢复扣水');
  e.wire(stop, debit, 'set_state'); e.wire(resume, debit, 'set_state');
  for (const amount of amounts) e.wire(amount, debit, 'signal_in1');
  e.wire(pin(debit, 'signal_out1'), subtract, 'signal_in2');
  e.split(reset, life, 'signal_in', '重置剩余寿命', { Delay: '.05' });
  e.name(life, '剩余寿命'); e.name(divide, '剩余秒数');

  // A tier is sent once its water and debit samples agree. A water switch
  // next to the debit would otherwise spend the headset's cooldown on a tier
  // calculated with the previous life value.
  const previousWater = e.unary('delaycomponent', input(1), { ...DELAY, Delay: '0' }, '上一次水位');
  const waterChanged = e.unary('signalcheckcomponent', input(1), check('0', '', auto ? '8' : '1'), '水位切换');
  e.wire(previousWater, waterChanged, 'set_targetsignal');
  const quiet = auto ? null : e.unary('notcomponent', waterChanged, { ContinuousOutput: 'false' }, '同步提示档位');
  const show = e.unary('delaycomponent', waterChanged, { ...DELAY, Delay: '.14', ResetWhenSignalReceived: 'true' }, '恢复提示');
  if (auto) {
    // Both changes select empty output 8. The delayed value moves the
    // selection to output 9 and clamps there on any repeated resume.
    const switched = e.unary('signalcheckcomponent', input(8), check('1', '8'), '同步植物选择提示');
    const messages = e.add('demultiplexercomponent', selectorSettings(9), '发送当前植物提示');
    e.wire(waterChanged, messages, 'set_output');
    e.wire(switched, messages, 'set_output');
    e.wire(switched, show); e.wire(show, messages, 'move_output');
    e.cut(w => w.from.target === 3 && w.to.target === 4);
    e.wire(3, messages); e.wire(pin(messages, 'signal_out9'), 4);
  } else {
    const messages = e.add('relaycomponent', { IsOn: 'true' }, '发送当前植物提示');
    e.cut(w => w.from.target === 1 && w.to.target === 3);
    e.wire(quiet, messages, 'set_state'); e.wire(show, messages, 'set_state');
    e.wire(1, messages, 'signal_in1'); e.wire(pin(messages, 'signal_out1'), 3);
  }
}

function closeAfterDelay(e, delay, gate, port, action, name) {
  // Status 0 selects the wired input. The other selection leaves it quiet.
  e.clear(gate);
  e.kind(gate, 'multiplexercomponent', selectorSettings(1), name);
  const pulse = e.unary('signalcheckcomponent', delay, check('1', action), '门已持续打开');
  e.wire(input(3), gate, 'set_input');
  e.wire(pulse, gate, 'signal_in0');
  e.cut(w => w.from.target === gate && w.to.target == null);
  e.wire(gate, output(port));
}

function automaticDoor(e) {
  const ocean = e.b.components.length === 11;
  e.remove(ocean ? 3 : 2);
  closeAfterDelay(e, ocean ? 2 : 1, ocean ? 4 : 3, 2, '1', '航行延时关门');
  if (ocean) closeAfterDelay(e, 9, 10, 4, '0', '外海门延时');
  // Continuous status and a one-shot undock event can arrive on opposite
  // sides of Update. Retain the status at the event, and send the original
  // single pulse (an AND TimeFrame > 0 would repeat it).
  const branch = ocean ? 5 : 4;
  e.clear(branch);
  e.kind(branch, 'multiplexercomponent', selectorSettings(0), '分离关门');
  e.wire(input(2), branch, 'set_input');
  e.split(input(5), branch, 'signal_in1', '分离事件缓冲');
  e.cut(w => w.from.target === branch && w.to.target == null);
  e.wire(branch, output(2));
  if (ocean) e.props(1, { TimeFrame: '.02' });
}

function docking(e) {
  // Replace the open branch's competing set_output writers with two
  // persistent state checks on the existing delayed dock pulse.
  e.remove(4, 6);
  // Either sample keeps the OR input fresh. Only the closed state selects
  // the wired input of the next gate.
  const doorSample = e.unary('signalcheckcomponent', input(2), check('0', '1', '2'), '舱门状态采样');
  const currentDoor = e.add('orcomponent', { TimeFrame: '0', Output: '1', FalseOutput: '0' }, '舱门状态有效期');
  const gateDocked = e.add('relaycomponent', { IsOn: 'false' }, '对接状态门控');
  const gateClosed = e.add('multiplexercomponent', selectorSettings(0), '关门状态门控');
  const gateFresh = e.add('relaycomponent', { IsOn: 'false' }, '有效状态门控');
  e.wire(doorSample, currentDoor, 'signal_in1'); e.wire(currentDoor, gateFresh, 'set_state');
  e.wire(input(3), gateDocked, 'set_state'); e.wire(doorSample, gateClosed, 'set_input');
  e.wire(5, gateDocked, 'signal_in1'); e.wire(pin(gateDocked, 'signal_out1'), gateClosed, 'signal_in1');
  e.wire(gateClosed, gateFresh, 'signal_in1'); e.wire(pin(gateFresh, 'signal_out1'), output(2));
  e.props(0, { TimeFrame: '0' });
  e.props(1, { TimeFrame: '0' });
  e.name(0, '已对接时切换'); e.name(1, '启动对接'); e.name(2, '关闭舱门');
  e.name(3, '分离前等待关门'); e.name(5, '对接后等待开门');
}

function sensorAirlock(e) {
  // The button's origin reaches the active relay before its delayed state
  // change, independent of which branch of the button wire is visited first.
  const mode = pin(2, 'state_out');
  e.remove(3, 6, 7, 8, 9, 10);
  const situation = e.concat(input(1), input(2), ':', '舱内外状态');
  const state = e.concat(mode, 4, ':', '手动状态与来源');
  const sample = e.concat(situation, state, ':', '恢复条件采样');
  const restore = e.unary('regexcomponent', sample, rx('^(?:[01]:0:0:0|0:0:0:1)$'), '恢复传感器控制');
  e.wire(restore, 2, 'set_state');
  e.changeInput(11, 'signal_in', input(8));
  e.props(11, { Delay: '.06', ResetWhenSignalReceived: 'true' });
  e.name(11, '舱内按钮切换');
  e.wire(11, 2, 'toggle');
  e.split(5, 2, 'set_state', '舱外按钮缓冲', { Delay: '.03' });
}

function mixedWave(e) {
  // Use a continuous triangle as the common base. Both corrections vanish
  // at the joins, so stale selectors cannot swap two full-scale branches.
  e.bare();
  const x = e.add('oscillator', { OutputType: 'Sawtooth', Frequency: '0.02' }, '50秒波形相位');
  const half = e.memory('50', '百分比幅值');
  const rad = { UseRadians: 'true' };
  const theta = e.arithmetic('multiply', x, e.memory(2 * Math.PI, '一周弧度'), calc(), '基础相角');
  const sine = e.unary('sincomponent', theta, rad, '基础正弦');
  const asin = e.unary('asincomponent', sine, rad, '三角波整形');
  const t = e.arithmetic('multiply', asin, e.memory(100 / Math.PI, '百分比三角波'), calc('-50', '50'), '三角波');
  const m = e.unary('abscomponent', t, {}, '波幅绝对值');
  // 3u-2u²-1 = (1-u)*(2u-1). Bake percent into the correction.
  const subtract = e.arithmetic('subtract', half, m, calc('0', '50'), '三角波余量');
  const crests = e.arithmetic('subtract', m, e.memory('25', '平滑拐点'), calc(), '峰谷距离');
  const lead1 = e.arithmetic('multiply', crests, t, calc(), '峰谷修正方向');
  const lead2 = e.arithmetic('multiply', subtract, e.memory('.0008', '平滑比例'), calc(), '平滑包络');
  const raw = e.arithmetic('multiply', lead1, lead2, calc(), '首尾修正量');
  const middle = e.unary('regexcomponent', x, rx('^0\\.(?:2[5-9]|[3456][0-9]|7[0-4])[0-9]*$', '1', '0'), '中段选择');
  const ends = e.unary('notcomponent', middle, { ContinuousOutput: 'false' }, '首尾选择');
  const outer = e.arithmetic('multiply', raw, ends, calc(), '首尾修正');
  const amp = e.arithmetic('multiply', subtract, e.memory(0.3, '正弦幅度'), calc(), '中段幅度');
  // Keep the original faster oscillator's float32 phase. Computing it from
  // the slower phase accumulates a phase difference across many periods.
  const fast = e.add('oscillator', { OutputType: 'Sine', Frequency: '0.4' }, '中段正弦');
  const swept = e.arithmetic('multiply', fast, amp, calc(), '正弦调幅');
  const inner = e.arithmetic('multiply', swept, middle, calc(), '中段修正');
  const correction = e.arithmetic('adder', outer, inner, calc(), '合成修正');
  const base = e.arithmetic('adder', t, half, calc(), '百分比基础波');
  e.wire(e.arithmetic('adder', base, correction, calc('0', '100'), '负载百分比'), output(0));
}

function fuelTime(e) {
  const any = value => check('unused', value, value);

  // The reactor sends the reading and the change check sees it in the same
  // signal delivery. Pair them before the existing stabilization delay.
  e.cut(w => w.from.target === 3 || w.to.target === 3);
  e.kind(3, 'concatcomponent', { Separator: '@', TimeFrame: '0' }, '燃料变化与读数');
  e.props(0, { Output: '', FalseOutput: '1' });
  e.wire(input(1), 3, 'signal_in1');
  e.wire(0, 3, 'signal_in2');
  const reading = e.unary('regexcomponent', 3, rx('\\A([^@]+)@1\\z', '1', '', true), '读取本次燃料变化');
  e.changeInput(2, 'signal_in', reading);

  // Each timer update either advances the clock or takes one sample and
  // resets the clock. Starting at -step reproduces the old n-1 additions
  // and their float32 rounding over an interval of n updates.
  const step = '7.1428571';
  e.remove(4, 7, 12);
  e.clear(9, 'lock_state');
  e.cut(w => w.from.target === 8 && w.to.target === 22);
  e.props(22, { Value: '0' });
  e.wire(e.memory(step, '计时步长'), 8, 'signal_in1');
  const sample = e.add('demultiplexercomponent', { SelectedConnection: '0', WrapAround: 'false', SkipEmptyConnections: 'false' }, '一次性采样');
  e.wire(8, sample);
  e.wire(pin(sample, 'signal_out0'), 22);
  const captured = pin(sample, 'signal_out1');
  e.wire(e.unary('signalcheckcomponent', captured, any('-' + step), '重置计时起点'), 22);
  e.wire(e.unary('signalcheckcomponent', captured, any('0'), '继续计时'), sample, 'set_output');
  e.wire(e.unary('signalcheckcomponent', 2, any('1'), '稳定后采样'), sample, 'set_output');

  // Latch the fuel reading before the filter can release the sampled
  // interval. Display with the previous mean, then commit the interval.
  e.changeInput(13, 'signal_in', captured);
  e.props(13, { UseCaptureGroup: 'true', ContinuousOutput: 'false', Output: '0', FalseOutput: '' });
  const fuel = e.add('signalcheckcomponent', check('1', ''), '锁存当前燃料');
  e.wire(2, fuel, 'set_output');
  e.wire(e.unary('powcomponent', 13, { Exponent: '0' }, '读取当前燃料'), fuel);
  e.wire(fuel, 14, 'signal_in2');
  const update = e.unary('delaycomponent', 13, { ...DELAY, Delay: '.09' }, '显示后更新累计');
  e.wire(update, 10, 'signal_in1');
  e.wire(e.unary('signalcheckcomponent', update, any('1'), '有效采样加一'), 6, 'signal_in1');
  e.props(18, { TimeFrame: '.04' });
  e.name(5, '采样计数'); e.name(9, '累计时间'); e.name(13, '有效采样区间');
  e.name(18, '分钟与秒'); e.name(22, '当前采样间隔');
}

function chatQueue(e) {
  // The two inputs of the enqueue concat already arrive once between its
  // updates. Extending that window would append some messages twice.
  e.split(6, 3, 'signal_in1', '队列读出缓冲', { Delay: '.02' });
}

function grid(e) {
  configureWindow(e);
}

function blink(e) {
  // Keep each condition local to its lamp. No scan pointer needs to match
  // the pending condition value. The shared oscillator is split
  // through two relays to respect the normal pin limit.
  e.bare();
  const clock = e.add('oscillator', { Frequency: '1', OutputType: 'Square' }, '共用闪灯时钟');
  const banks = Array.from({ length: 2 }, (_, i) => {
    const r = e.add('relaycomponent', { IsOn: 'true' }, '时钟分配 ' + (i + 1));
    e.wire(clock, r, 'signal_in1'); return pin(r, 'signal_out1');
  });
  for (let index = 0; index < 10; index++) {
    const flame = e.add('greatercomponent', { ...latchedBelow(20), Output: '0', FalseOutput: '0' }, '耐久通道 ' + index);
    e.wire(input(index), flame, 'signal_in2');
    e.wire(banks[Math.floor(index / 5)], flame, 'set_output'); e.wire(flame, output(index));
  }
}

function configureWindow(e, time = '.02') {
  for (const c of e.b.components) if (arithmetic.test(c.prefab) || bool.test(c.prefab) || c.prefab === 'concatcomponent') {
    if (Number(c.properties.TimeFrame) === 0) c.properties.TimeFrame = time;
  }
}

function fuelDifferenceExpression() {
  const digitRange = (lo, hi) => lo === hi ? String(lo) : '[' + lo + '-' + hi + ']';
  const eitherOrder = pairs => pairs.concat(pairs.map(pair => pair.toReversed()));
  const lastDigits = pairs => '(?:' + pairs.map(([a, b]) => a + '%.*' + b).join('|') + ')\\z';
  const far = Array.from({ length: 4 }, (_, n) => [n, digitRange(n + 6, 9)]);
  // Within one decade, the shared prefix leaves just the units digits.
  const same = String.raw`0*(?<t>(?:[1-9][0-9]*)?)(?=\d${FUEL_SEPARATOR}0*\k<t>\d\z)(?!${lastDigits(eitherOrder(far))})`;
  function adjacent(reverse) {
    const hundreds = reverse ? 'p' : 'q';
    const close = Array.from({ length: 5 }, (_, n) => [n + 5, digitRange(0, n)]);
    const units = lastDigits(reverse ? close.map(pair => pair.toReversed()) : close);
    const pair = (a, b) => String.raw`${a}\d${FUEL_SEPARATOR}0*${b}\d`;
    const direction = (lo, hi) => reverse ? pair(hi, lo) : pair(lo, hi);
    const common = String.raw`\k<${hundreds}>`;
    const tens = Array.from({ length: 9 }, (_, n) => reverse ? pair(n + 1, common + n) : pair(n, common + (n + 1)));
    const carried = Array.from({ length: 4 }, (_, n) => direction(n * 10 + 9, (n + 1) * 10));
    return String.raw`(?=\d*${units})0*(?:${direction('', '1')}|(?<${hundreds}>[1-3]?)(?:${tens.join('|')})|${carried.join('|')})\z`;
  }
  // Adjacent decades need a carry check. All other pairs differ by over five.
  const integer = String.raw`0*(?:[1-3]?[0-9]?[0-9]|400)`;
  return String.raw`\A(?!${same}|${adjacent(false)}|${adjacent(true)})(?<change>${integer}${FUEL_SEPARATOR}${integer})\z`;
}

function fuelHeatFilter(e) {
  return e.b.wires.find(w => w.from.target == null && w.from.name === 'signal_in2' &&
    w.to.target != null && e.part(w.to.target).prefab === 'regexcomponent').to.target;
}

function fuelPair(e) {
  return e.b.components.find(c => c.prefab === 'concatcomponent' && /^% +-> +$/.test(c.properties.Separator)).id;
}

function filterFuelChange(e, buffered) {
  const pair = fuelPair(e);
  const next = e.b.wires.find(w => w.from.target === pair).to.target;
  if (e.part(next).prefab === 'regexcomponent') {
    if (buffered) {
      const heat = fuelHeatFilter(e);
      const wait = e.split(pair, next, 'signal_in', '换棒提示缓冲');
      e.place(wait, heat);
      e.place(next, heat);
    }
    return;
  }

  // The old relay received the delayed text and a separate subtraction
  // result. Match and capture the message pair itself once.
  const relay = e.b.wires.find(w => w.from.target === next).to.target;
  const matcher = e.b.wires.find(w => w.to.target === relay && w.to.name === 'set_state').from.target;
  const subtract = e.b.wires.find(w => w.to.target === matcher && w.to.name === 'signal_in').from.target;
  const message = e.b.wires.find(w => w.from.target === relay).to;
  e.props(pair, { Separator: FUEL_SEPARATOR });
  e.props(matcher, rx(fuelDifferenceExpression(), 'change', '', true));
  e.remove(subtract, relay);
  if (buffered) {
    e.place(matcher, next, true);
    e.wire(next, matcher);
  } else {
    e.remove(next);
    e.place(matcher, pair);
    e.wire(pair, matcher);
  }
  e.wire(matcher, message);
}

function refineFuelNotice(text, buffered = false) {
  const e = new Edit(text);
  filterFuelChange(e, buffered);
  return e.finish();
}

function refineFuelDetector(text) {
  const e = new Edit(text);
  const [memory, selector, short, stable] = [0, 2, 3, 4];
  assert.equal(e.part(memory).prefab, 'memorycomponent');
  assert.equal(e.part(selector).prefab, 'signalcheckcomponent');
  assert.equal(e.part(short).prefab, 'delaycomponent');
  assert.equal(e.part(stable).prefab, 'delaycomponent');
  const gate = e.b.wires.find(w => w.to.target === stable).from.target;
  const confirm = e.b.components.find(c => c.prefab === 'orcomponent').id;
  assert.equal(e.part(gate).prefab, 'relaycomponent');
  const waitForStable = { ResetWhenSignalReceived: 'false', ResetWhenDifferentSignalReceived: 'true' };
  e.remove(gate);
  e.clear(memory);
  e.clear(selector);
  e.clear(confirm);
  // The short delay and the 1.2 s debounce previously ran consecutively
  // until the input matched its delayed copy. The combined window is 80 ticks.
  e.props(stable, { Delay: '1.34', ...waitForStable });
  e.wire(input(1), stable);

  // A raw reading of 1 selects the short sample, matching the old early
  // unlock. The parallel confirmation waits one extra tick before storing.
  e.kind(selector, 'multiplexercomponent', selectorSettings(0), '1% 取样选择');
  e.wire(input(1), selector, 'set_input');
  e.wire(short, selector, 'signal_in1');
  e.wire(selector, memory);
  e.kind(confirm, 'delaycomponent', { Delay: '1.35', ...waitForStable }, '确认燃料基准');
  e.wire(input(1), confirm);
  e.wire(confirm, memory);
  e.place(confirm, short);
  return e.finish();
}

function bufferOldFuelReading(e) {
  const pair = fuelPair(e);
  const from = e.b.wires.find(w => w.to.target === pair && w.to.name === 'signal_in1').from.target;
  if (e.part(from).prefab === 'delaycomponent') return;
  assert.equal(e.part(from).prefab, 'memorycomponent');
  // A single read buffer holds the old value through the first calculation,
  // including when either of the two writers runs before memory's update.
  e.split(from, pair, 'signal_in1', '换棒旧基准');
}

function rearmFuelRodWarning(e) {
  const heat = fuelHeatFilter(e);
  const { Output, FalseOutput, OutputEmptyCaptureGroup } = e.part(heat).properties;
  if (OutputEmptyCaptureGroup === 'true') return;
  // A successful full-rod match emits an empty capture. That clears Wi-Fi's
  // duplicate suppression without adding a chat message. A shot starts only
  // after the reactor actually sends its first heat reading.
  const fullRods = String.raw`\A(?:3[24689]|4[013568]|5[035]|60)0(?<full>)\z`;
  e.props(heat, { ...rx(fullRods, 'full', FalseOutput || Output, true), OutputEmptyCaptureGroup: 'true' });
}

function repairFuelNoticeTiming(text) {
  const e = new Edit(text);
  bufferOldFuelReading(e);
  rearmFuelRodWarning(e);
  return e.finish();
}

function refineForecastMaximum(text) {
  const e = new Edit(text);
  assert.equal(e.part(29).prefab, 'greatercomponent');
  assert.equal(e.part(30).prefab, 'xorcomponent');
  // This branch runs on positive forecast increments while cooling. Its
  // forecast temperature is positive, so the XOR's zero handling is redundant.
  e.wire(15, 29, 'set_falseoutput');
  e.remove(30);
  return e.finish();
}

function fuelNotice(e) {
  configureWindow(e);
  const stable = e.b.components.some(c => c.prefab === 'delaycomponent' && c.properties.ResetWhenDifferentSignalReceived === 'true');
  if (stable) {
    bufferOldFuelReading(e);
  } else {
    // Stagger the legacy change detector and the baseline writer.
    e.split(input(1), 2, 'signal_in', '待比较的燃料读数', { Delay: '.04' });
    const lockingOr = e.b.wires.find(w => w.to.target === 0 && w.to.name === 'lock_state' && e.part(w.from.target).prefab === 'orcomponent').from.target;
    e.split(lockingOr, 0, 'lock_state', '更新燃料基准', { Delay: '.08' });
  }
  rearmFuelRodWarning(e);
  filterFuelChange(e, !stable);
}

function recipe(relative, text) {
  const e = new Edit(text); let family;
  if (/负载模板\/(?!混合)/.test(relative)) { family = 'wave'; simpleWave(e); }
  else if (/负载模板\/混合/.test(relative)) { family = 'mixed'; mixedWave(e); }
  else if (relative === '杂项/低耐久闪灯.txt') { family = 'blink'; blink(e); }
  else if (relative === '杂项/倒计时.txt') { family = 'countdown'; countdown(e); }
  else if (relative === '杂项/压载舱植物处理.txt') { family = 'ballast'; ballast(e); }
  else if (relative === '杂项/自动放电线圈.txt') { family = 'discharge'; discharge(e); }
  else if (relative === '气闸/自动关门气闸.txt' || relative === '气闸/对接气闸与外海门控制.txt') { family = 'airlock'; automaticDoor(e); }
  else if (relative === '气闸/标准对接舱口.txt') { family = 'docking'; docking(e); }
  else if (relative === '气闸/自动气闸控制器.txt') { family = 'sensorAirlock'; sensorAirlock(e); }
  else if (relative === '反应堆/反应堆燃料提示.txt') { family = 'fuelNotice'; fuelNotice(e); }
  else if (/燃料剩余时间计算/.test(relative)) { family = 'fuelTime'; fuelTime(e); }
  else if (/聊天栏输出器/.test(relative)) { family = 'chatQueue'; chatQueue(e); }
  else if (/^杂项\/两路加法/.test(relative)) { family = 'adder'; configureWindow(e); }
  else if (/电网控制器\.txt$/.test(relative)) { family = 'grid'; grid(e); }
  else if (/植物浇水计时器/.test(relative)) { family = 'plant'; plant(e, /手动/.test(relative) ? 'manual' : /石榴/.test(relative) ? 'pomegranate' : 'automatic'); }
  if (!family) return null;
  if (family === 'wave' || family === 'mixed') {
    e.b.inputNode.labels = {};
    e.b.outputNode.labels = { signal_out0: '负载百分比' };
  }
  const result = e.finish();
  return { ...result, family, parameter: result.map[e.parameter] };
}

module.exports = { Edit, pin, input, output, rx, check, calc, recipe, DELAY, FUEL_SEPARATOR, fuelDifferenceExpression, refineFuelNotice, refineFuelDetector, repairFuelNoticeTiming, refineForecastMaximum };
