#!/usr/bin/env node
'use strict';

// Preserve the supplied files. Reductions are exported to a separate directory.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { CircuitSimulator, parseBlueprint, writeBlueprint, catalog, numeric } = require('..');
const libraryPaths = require('./blueprint-paths.cjs');
const sourceDirectory = libraryPaths.originals;
const outputDirectory = path.join(libraryPaths.staging, 'saved');
const root = path.resolve(__dirname, '..');
const sha256 = value => createHash('sha256').update(value).digest('hex');
function listFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? listFiles(path.join(directory, entry.name)) : [path.join(directory, entry.name)]).sort();
}
const key = filename => path.relative(sourceDirectory, filename).replaceAll('\\', '/');
const node = (b, id) => { const c = b.components.find(c => c.id === id); assert.ok(c, 'Missing component ' + id); return c; };
const from = (target, name = 'signal_out') => ({ target, name });
function wire(b, source, target, input) { b.wires.push({ from: { ...source }, to: { target, name: input } }); }
function remove(b, ids) {
  b.components = b.components.filter(c => !ids.includes(c.id));
  b.wires = b.wires.filter(w => !ids.includes(w.from.target) && !ids.includes(w.to.target));
}
function moveBefore(b, id, before) {
  const c = node(b, id);
  // Keep the existing object, including its layout and original ID.
  b.components = b.components.filter(c => c.id !== id);
  b.components.splice(b.components.findIndex(c => c.id === before), 0, c);
}
function setPrefab(b, id, prefab, properties) { Object.assign(node(b, id), { prefab, className: catalog[prefab].className, properties }); }
function constantText(b, keep, replacements) {
  // The same empty string clocks both sides; literals are Concat.Separator.
  node(b, keep).properties.Value = '';
  for (const { memory, concat, input, text } of replacements) {
    node(b, concat).properties.Separator = text;
    if (memory !== keep) {
      b.wires = b.wires.filter(w => !(w.from.target === memory && w.to.target === concat && w.to.name === input));
      wire(b, from(keep), concat, input);
    }
  }
  remove(b, [...new Set(replacements.map(r => r.memory))].filter(id => id !== keep));
}
const reductions = {
  '反应堆/反应堆燃料提示.txt': {
    changes: ['四个固定文字内存改为一个空字符串内存，文字逐段移入原串联组件的分隔符；保留每段截断及更新位置。'],
    edit(b) {
      constantText(b, 6, [
        { memory: 6, concat: 1, input: 'signal_in1', text: '反应堆剩余燃料：' },
        { memory: 11, concat: 5, input: 'signal_in2', text: '%' },
        { memory: 13, concat: 15, input: 'signal_in1', text: '反应堆燃料已不足' },
        { memory: 14, concat: 16, input: 'signal_in2', text: '0%，请注意补充燃料！' }
      ]);
    }
  },
  '杂项/植物浇水计时器(石榴爆弹专属).txt': {
    changes: ['两段固定提示文字共用空字符串内存，前后缀移入原串联组件的分隔符。'],
    edit(b) {
      constantText(b, 8, [
        { memory: 9, concat: 5, input: 'signal_in1', text: '距离爆弹石榴枯萎已不足' },
        { memory: 8, concat: 6, input: 'signal_in2', text: '分钟，请及时浇水！' }
      ]);
    }
  },
  '杂项/植物浇水计时器.txt': {
    changes: ['“距离”与消息后缀共用空字符串内存，固定文字移入原串联组件的分隔符。'],
    edit(b) {
      constantText(b, 8, [
        { memory: 9, concat: 10, input: 'signal_in1', text: '距离' },
        { memory: 8, concat: 6, input: 'signal_in2', text: '分钟，请及时浇水！' }
      ]);
    }
  },
  '反应堆/(WIP)反应堆燃料剩余时间计算.txt': {
    changes: ['移除不参与计算、也不连接输出的旧值内存及其独占 OR。', '移除始终开启的中转继电器。', '两个同状态继电器共用一个五路继电器，利用空闲第三路；保留零延迟组件的真实更新位置。'],
    display: [22],
    edit(b) {
      for (const w of b.wires) {
        if (w.from.target === 9 && w.from.name === 'signal_out1') w.from = from(3);
        if (w.to.target === 6 && w.to.name === 'signal_in1') w.to = { target: 19, name: 'signal_in3' };
        if (w.from.target === 6 && w.from.name === 'signal_out1') w.from = from(19, 'signal_out3');
      }
      remove(b, [0, 4, 6, 9]);
    }
  },
  '杂项/(WIP)聊天栏输出器.txt': {
    changes: ['一个动态输出 OR 替代脉冲 OR 与继电器；放在队列内存之后、消息提取之前，读取上一轮振荡器脉冲，保持原出队帧。'],
    edit(b) {
      setPrefab(b, 6, 'orcomponent', { TimeFrame: '0', Output: '', FalseOutput: '' });
      b.wires = b.wires.filter(w => ![6, 7].includes(w.to.target) && w.from.target !== 7);
      for (const w of b.wires) if (w.from.target === 6) w.from.name = 'signal_out';
      wire(b, from(2), 6, 'set_output'); wire(b, from(5), 6, 'signal_in1');
      remove(b, [7]); moveBefore(b, 6, 3);
    }
  },
  '反应堆/理论最优温控反应堆.txt': {
    changes: ['删除目标值的中转内存，将原上一帧内存移到目标值计算之前；保留反馈的一帧年龄与两路分支的原始状态。'],
    edit(b) {
      b.wires = b.wires.filter(w => w.from.target !== 16 && w.to.target !== 16);
      wire(b, from(9), 10, 'signal_in'); remove(b, [16]); moveBefore(b, 10, 9);
    }
  },
  'backup/[WIP]理论最优温控反应堆.txt': {
    changes: ['删除目标值的中转内存，将原上一帧内存放在目标值计算之前，保留原反馈年龄。'],
    edit(b) {
      b.wires = b.wires.filter(w => w.from.target !== 11 && w.to.target !== 11);
      wire(b, from(3), 5, 'signal_in'); remove(b, [11]); moveBefore(b, 5, 3);
    }
  },
  'backup/[WIP]新型温控反应堆 - 副本.txt': {
    changes: ['合并两个常量为 100 的内存，保留原涡轮输出内存的更新位置。'],
    edit(b) {
      for (const w of b.wires) if (w.from.target === 26) w.from.target = 25;
      remove(b, [26]);
    }
  }
};

function simplify(text, relative) {
  const b = parseBlueprint(text), recipe = reductions[relative];
  if (recipe) recipe.edit(b);
  const idMap = Object.fromEntries(b.components.map((c, id) => [c.id, id]));
  b.components.forEach((c, id) => { c.id = id; c.backingItemId = `${id},0`; });
  b.wires.forEach((w, id) => {
    w.id = id;
    for (const ep of [w.from, w.to]) if (ep.target !== null) { assert.ok(Object.hasOwn(idMap, ep.target)); ep.target = idMap[ep.target]; }
    w.backingItemId = w.from.target !== null && w.to.target !== null ? `${id},0` : '';
  });
  const output = recipe ? writeBlueprint(b) : text;
  const sim = new CircuitSimulator(output, { loadMode: 'blueprints' });
  assert.deepEqual(sim.blueprint.importDiagnostics, [], relative);
  assert.equal(sim.blueprint.wires.length, b.wires.length, relative + ' rejected wire');
  assert.deepEqual(parseBlueprint(output).inputNode, parseBlueprint(text).inputNode);
  assert.deepEqual(parseBlueprint(output).outputNode, parseBlueprint(text).outputNode);
  return { text: output, idMap, recipe, components: sim.components.length, wires: sim.blueprint.wires.length };
}

function random(seed) { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32; }
const event = (port, value, extra = {}) => ({ port: typeof port === 'number' ? 'signal_in' + port : port, value: String(value), ...extra });
function reactorPorts(relative) {
  if (!/温控反应堆|双模反应堆|省油公式堆/.test(relative)) return null;
  return /KB/.test(relative) ? { T: 1, P: 2, L: 3, H: 4 } : /LK/.test(relative) ? { T: 1, P: 3, L: 0, H: 2 } : { T: 2, P: 4, L: 1, H: 3 };
}
function profiles(relative, long = false, ports = reactorPorts(relative)) {
  const rng = random(0x79ab12);
  const result = [
    { name: 'idle', frames: 300, inputs: () => [] },
    { name: 'binary-sensors-and-buttons', frames: 2400, inputs(frame) {
      const events = [];
      for (let i = 0; i < 10; i++) if (i < 7 || frame % (i * 5 + 7) === 0) events.push(event(i, frame % (67 + i * 11) < 31 ? 1 : 0));
      return events;
    } },
    { name: 'independent-pulses-strings-and-gaps', frames: 1800, inputs(frame) {
      const values = ['0', '1', '', '-0', '0.0', 'invalid', '2', '-1', '10', 'NaN', '0.51', '0.510001', '1e3', 'a@b', '爆弹石榴'];
      const events = [];
      for (let i = 0; i < 10; i++) if (rng() < (frame < 300 ? .8 : frame < 900 ? .15 : .015)) events.push(event(i, values[Math.floor(rng() * values.length)]));
      return events;
    } }
  ];
  if (ports) {
    result.push({ name: 'reactor-P-L-H-T-steps-and-zero-fuel', frames: 7200, inputs(frame) {
      const mode = Math.floor((frame - 1) / 300), values = {
        T: [0, 50, 1000, 3000, 5049, 5050, 5199, 5200, 5201, 7000, 10000, 2500][mode % 12],
        P: [0, 10, 2000, 3000, 5000, 0, 4500][mode % 7], L: [0, 2000, 5000, 1000, 8000, 3000][mode % 6],
        H: [80, 160, 200, 0, 400, 600][mode % 6]
      };
      return ['P', 'L', 'H', 'T'].map(k => event(ports[k], values[k])).concat(/双模/.test(relative) ? [event(4, mode % 2)] : []);
    } });
    let T = 3500, P = 3000, L = 3000;
    result.push({ name: 'reactor-float32-noise-and-independent-dropouts', frames: 7200, inputs(frame) {
      const rng2 = random(frame * 1729); T = Math.max(0, Math.min(10000, T + (rng2() - .5) * 180));
      P = Math.max(0, Math.min(20000, P + (rng2() - .5) * 250));
      if (frame % 211 === 0) L = rng2() * 12000;
      const values = { T, P, L, H: [80, 160, 600][Math.floor(frame / 613) % 3] };
      return ['P', 'L', 'H', 'T'].filter((k, i) => (frame + i * 97) % 739 < 700)
        .map(k => event(ports[k], numeric.formatFloat(Math.fround(values[k]))));
    } });
  }
  if (/燃料/.test(relative) && !ports) result.push({ name: 'fuel-burning-replacements-and-shutdown', frames: 10800, inputs(frame) {
    const value = frame < 1800 ? 400 - Math.floor(frame / 60) : frame < 2100 ? 0 : frame < 5100 ? 160 - Math.floor((frame - 2100) / 60) : frame < 5400 ? 400 : Math.max(0, 400 - Math.floor((frame - 5400) / 15));
    return [event(1, value), event(2, frame < 1800 ? 600 : frame < 2100 ? 0 : frame < 5100 ? 160 : 600)];
  } });
  if (/燃料剩余时间计算/.test(relative)) result.push({ name: 'fuel-time-legal-active-feedback-fixture', frames: 7200, inputs(frame) {
    // Exercise otherwise dormant estimator paths through legal UI settings.
    // These edits belong to the test fixture, not to the exported blueprint.
    return [event(1, 400 - Math.floor((frame - 1) / 300)), ...(frame === 1 ? [
      { target: 20, property: 'FalseOutput', value: '1' },
      { target: 15, property: 'Value', value: '100' },
      { target: 11, property: 'Value', value: '1' }
    ] : [])];
  } });
  if (/燃料剩余时间计算/.test(relative)) result.push({ name: 'fuel-time-natural-sampling-window', frames: 7200, inputs: frame => [event(1, 400 - Math.floor((frame - 1) / 300))] });
  if (/植物/.test(relative)) result.push({ name: 'watering-dry-warning-reset-and-plant-selection', frames: long ? 260000 : 7200, inputs(frame) {
    return [event(1, frame < 120 ? 1 : frame < 210000 ? 0 : 1),
      ...(frame === 2 || frame === 210001 ? [event(7, 1)] : []),
      ...([60000, 150000, 212000, 212001, 212002, 212003, 212004].includes(frame) ? [event(8, 1)] : [])];
  } });
  if (/植物/.test(relative)) result.push({ name: 'all-plant-warning-boundaries-with-legal-counter-seeds', frames: 4200, inputs(frame) {
    const memory = /石榴爆弹/.test(relative) ? 13 : 15;
    return [event(1, Math.floor(frame / 300) % 2),
      ...(frame >= 180 && (frame - 180) % 720 === 0 ? [{ target: memory, property: 'Value', value: String(19500 - 21.45 * 120) }] : []),
      ...(frame >= 900 && (frame - 900) % 720 === 0 ? [event(8, 1)] : [])];
  } });
  if (/聊天/.test(relative)) result.push({ name: 'wifi-incoming-bursts-queue-overflow-and-delimiters', frames: 7200, inputs(frame) {
    return frame % 127 < 4 ? ['警告' + frame, 'B@C', '', 'D'.repeat(220)].slice(0, frame % 127 + 1).map(value => event('signal_in', value, { target: 0 })) : [];
  } });
  return result;
}

function observations(blueprint, relative, idMap) {
  const reverse = Object.fromEntries(Object.entries(idMap).map(([a, b]) => [b, Number(a)]));
  const watched = new Map();
  const add = (source, name) => {
    const k = `${source.target}:${source.name}`;
    if (!watched.has(k)) watched.set(k, []); watched.get(k).push(name);
  };
  for (const c of blueprint.components) if (c.prefab === 'wificomponent') {
    for (const w of blueprint.wires.filter(w => w.to.target === c.id && w.to.name === 'signal_in')) add(w.from, 'wifi:' + reverse[c.id]);
  }
  for (const oldId of reductions[relative]?.display || []) {
    for (const w of blueprint.wires.filter(w => w.to.target === idMap[oldId] && w.to.name === 'signal_in')) add(w.from, 'display:' + oldId);
  }
  return trace => trace.flatMap(e => e.component === null && e.port.startsWith('signal_out')
    ? [{ frame: e.frame, port: e.port, value: e.value, stepsTaken: e.stepsTaken, power: e.power, strength: e.strength, creationTime: e.creationTime }]
    : (watched.get(`${e.component}:${e.port}`) || []).map(port => ({ frame: e.frame, port, value: e.value, stepsTaken: e.stepsTaken, power: e.power, strength: e.strength, creationTime: e.creationTime })));
}
function compare(original, simplified, relative, profile, phase = 'early', trace = false, ignoredPorts = []) {
  const texts = [original, simplified.text], sims = texts.map(text => new CircuitSimulator(text, { loadMode: 'blueprints', trace: true }));
  const identity = Object.fromEntries(parseBlueprint(original).components.map(c => [c.id, c.id]));
  const observers = sims.map((s, i) => observations(s.blueprint, relative, i ? simplified.idMap : identity));
  const hashes = [createHash('sha256'), createHash('sha256')], traces = [[], []];
  let events = 0, firstDifference = null;
  for (let frame = 1; frame <= profile.frames; frame++) {
    const inputs = profile.inputs(frame), outputs = sims.map((sim, i) => {
      const mapped = inputs.map(e => e.target == null || !i ? e : { ...e, target: simplified.idMap[e.target] });
      sim.step(phase === 'early' ? mapped : [], phase === 'late' ? { afterComponents() { for (const e of mapped) {
        if (e.property) sim.setProperty(e.target, e.property, e.value);
        else if (e.target == null) sim.input(e.port, e.value, e);
        else sim.receive(e.target, e.port, e.value, e);
      } } } : {});
      if (trace) traces[i].push(...sim.world.trace.map(({ time, box, sender, ...e }) => e));
      return observers[i](sim.world.trace).filter(e => !ignoredPorts.includes(e.port));
    });
    const json = outputs.map(x => JSON.stringify(x));
    json.forEach((s, i) => hashes[i].update(s + '\n')); events += outputs[0].length;
    if (!firstDifference && json[0] !== json[1]) firstDifference = { frame, original: outputs[0], simplified: outputs[1] };
  }
  return { name: profile.name, phase, frames: profile.frames, events, hashes: hashes.map(h => h.digest('hex')), firstDifference, ...(trace ? { traces } : {}) };
}

// Escaped JSON also works on Windows consoles whose input code page is GBK.
const asciiJSON = value => JSON.stringify(value).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
function runDotnet(args, input, maxBuffer = 128 * 1024 * 1024) {
  const r = spawnSync('dotnet', args, { input: input === undefined ? undefined : typeof input === 'string' ? input : asciiJSON(input), encoding: 'utf8', maxBuffer, timeout: 120000 });
  if (r.error) throw r.error; assert.equal(r.status, 0, r.stderr || r.stdout); return r.stdout;
}
function gameChecks(original, simplified, relative, selectedProfiles, addedPorts = []) {
  const { boxInputPorts, boxOutputPorts } = require('../importer.js');
  const { assertTraceEquivalent } = require('./trace-comparison.cjs');
  return selectedProfiles.flatMap(profile => ['early', 'late'].map(phase => {
    const inputs = []; for (let frame = 1; frame <= profile.frames; frame++) inputs.push(...profile.inputs(frame).map(e => ({ ...e, frame })));
    // Replay exactly the same materialized events in JS and in the real DLL.
    const byFrame = new Map(); for (const e of inputs) { if (!byFrame.has(e.frame)) byFrame.set(e.frame, []); byFrame.get(e.frame).push(e); }
    const replay = { name: profile.name, frames: profile.frames, inputs: frame => byFrame.get(frame) || [] };
    const actual = compare(original, simplified, relative, replay, phase, true, addedPorts.map(p => p.output));
    assert.equal(actual.firstDifference, null, relative + ' DLL-profile JS difference');
    const texts = [original, simplified.text], requests = texts.map((text, i) => ({
      mode: 'modImport', text, catalog, frames: profile.frames,
      inputs: inputs.map(e => ({ ...e, ...(i && e.target != null ? { target: simplified.idMap[e.target] } : {}), ...(phase === 'late' ? { afterUpdates: true } : {}) })),
      inputPorts: boxInputPorts, outputPorts: boxOutputPorts,
      modSource: path.join(root, '.cache/blueprints/Blueprints/Lua/load_blueprint.lua'),
      utilitiesSource: path.join(root, '.cache/blueprints/Blueprints/Lua/utilities/utilities.lua')
    }));
    const results = runDotnet([path.join(__dirname, 'bin/Debug/net8.0/GameOracle.dll'), process.env.BAROTRAUMA_DIR || 'F:/Game/Steam/steamapps/common/Barotrauma'],
      requests.map(r => asciiJSON(r)).join('\n') + '\n').trim().split(/\r?\n/).map(line => JSON.parse(line));
    assert.equal(results.length, 2);
    let events = 0, numericToleranceMatches = 0;
    for (let i = 0; i < 2; i++) {
      const result = results[i]; assert.ok(!result.error, result.error); assert.deepEqual(result.diagnostics, [], relative + ' DLL import');
      const stats = assertTraceEquivalent(actual.traces[i], result.simulation.trace, `${relative} ${profile.name} ${phase} ${i}`);
      events += stats.eventsCompared; numericToleranceMatches += stats.numericToleranceMatches;
      assert.equal(result.wires.length, parseBlueprint(texts[i]).wires.length, relative + ' real importer wire count');
    }
    const observers = texts.map((text, i) => observations(new CircuitSimulator(text, { loadMode: 'blueprints' }).blueprint, relative,
      i ? simplified.idMap : Object.fromEntries(parseBlueprint(original).components.map(c => [c.id, c.id]))));
    const observed = results.map((r, i) => observers[i](r.simulation.trace));
    const originalEffects = observed.map(a => a.filter(e => !addedPorts.some(p => p.output === e.port)));
    assert.deepEqual(originalEffects[0], originalEffects[1], relative + ' exact DLL observations');
    for (const p of addedPorts) assert.deepEqual(observed[1].filter(e => e.port === p.output).map(({ frame, value }) => ({ frame, value })),
      inputs.filter(e => e.target == null && e.port === p.input).map(({ frame, value }) => ({ frame, value })), relative + ' immediate added-port forwarding');
    return { name: profile.name, phase, frames: profile.frames, fullTraceEventsComparedToJS: events, numericToleranceMatches,
      exactOriginalVsSimplifiedEvents: originalEffects[0].length, addedOutputEvents: addedPorts.length ? observed[1].length - originalEffects[1].length : 0, inputSha256: sha256(asciiJSON(inputs)) };
  }));
}

function configChecks(variants) {
  const properties = [], unique = new Set(), locations = [];
  for (const v of variants) {
    const b = parseBlueprint(v.text);
    for (const c of b.components) for (const [property, value] of Object.entries(c.properties)) {
      const item = { className: c.className, property, value: String(value) }, k = JSON.stringify(item);
      if (!unique.has(k)) { unique.add(k); properties.push(item); }
      locations.push({ file: v.source, component: c.id, ...item });
    }
  }
  const result = JSON.parse(runDotnet([path.join(root, '.cache/config-check/bin/Debug/net8.0/ConfigRules.dll'), process.env.BAROTRAUMA_DIR || 'F:/Game/Steam/steamapps/common/Barotrauma'], { properties }));
  assert.deepEqual(result.checks.filter(c => !c.legal), [], 'Illegal game configuration');
  const game = process.env.BAROTRAUMA_DIR || 'F:/Game/Steam/steamapps/common/Barotrauma';
  return { ...result, settings: locations.length, distinctSettings: properties.length,
    source: 'Installed DLL editable metadata and float formatter; pinned GUI input, Enter/deselect source rules. Conditional WiFi setting evaluated by its actual DLL IsEditable method; server must permit linking WiFi to chat.',
    checkerSha256: sha256(fs.readFileSync(path.join(__dirname, 'config-check/ConfigRules.cs'))),
    gameDllSha256: sha256(fs.readFileSync(path.join(game, 'DedicatedServer.dll'))), gameCoreDllSha256: sha256(fs.readFileSync(path.join(game, 'BarotraumaCore.dll'))) };
}

function closedLoopChecks(original, simplified, relative, ports = reactorPorts(relative)) {
  if (!ports || !simplified.recipe) return [];
  const { Reactor, FuelRod } = require('../../reactor.js');
  const presets = require('../../preset-templates.js');
  const { timingPlan, stepWithReactor, sendReactorSignal, commandUseFrame } = require('./blueprint-timing.cjs');
  const outputPorts = /LK/.test(relative) ? { signal_out0: 'fissionRate', signal_out1: 'turbineOutput' } : { signal_out1: 'fissionRate', signal_out2: 'turbineOutput' };
  const inputPorts = { temperature: 'signal_in' + ports.T, power: 'signal_in' + ports.P,
    load: 'signal_in' + ports.L, allHeatPotential: 'signal_in' + ports.H };
  const cases = [...presets.load.map((p, loadIndex) => ({ name: 'load-wave-' + (loadIndex + 1), loadIndex })),
    { name: 'hot-start', temperature: 75, loadSteps: [[1, 5000], [1800, 0], [3600, 5000]] },
    { name: 'idle-to-full-load', temperature: 0, loadSteps: [[1, 0], [1200, 5000]] },
    { name: 'zero-fuel-shutdown', temperature: 45, rods: [], loadSteps: [[1, 3000]] }];
  return cases.flatMap(scenario => ['early', 'late'].map(phase => {
    const frames = 7200, rods = scenario.rods || (scenario.loadIndex % 3 === 0 ? ['uranium'] : scenario.loadIndex % 3 === 1 ? ['thorium', 'uranium'] : ['fulgurium', 'fulgurium', 'fulgurium', 'fulgurium']);
    const reactors = [0, 1].map(() => {
      const r = new Reactor(5000, .2); r.fuelsContainer = rods.map(n => new FuelRod(n)); r.temperature = scenario.temperature ?? 45;
      r.fissionRate = r.targetFissionRate = r.signal.in.fissionRate = 0; r.turbineOutput = r.targetTurbineOutput = r.signal.in.turbineOutput = 0; return r;
    });
    const commands = [[], []], phases = [{ value: 'before-reactor' }, { value: 'before-reactor' }];
    const sims = [original, simplified.text].map((text, i) => new CircuitSimulator(text, { loadMode: 'blueprints', onOutput(e) {
      const property = outputPorts[e.port]; if (!property) return;
      const value = numeric.parseFloat32(e.value); if (value === undefined) return;
      reactors[i].signal.in[property] = numeric.gameClamp(value, 0, 100);
      commands[i].push({ frame: e.frame, port: e.port, value: e.value, firstUseFrame: commandUseFrame(e.frame, phases[i].value) });
    } }));
    const plans = sims.map(s => timingPlan(s.blueprint, { reactorIndex: phase === 'early' ? 0 : s.components.length }));
    const load = new Function('memory', 'deltaTime', 'output', presets.load[scenario.loadIndex ?? 0].code), memory = {}, output = { load: 0 };
    const stats = { name: scenario.name, phase, frames, rods, maxPowerDifference: 0, maxTemperatureDifference: 0, maxCommandDifference: 0,
      baselineLoadFit: { positiveErrorFrames: 0, negativeErrorFrames: 0, maxPositiveKw: 0, maxNegativeKw: 0, meanPositiveKwOverAllFrames: 0, meanNegativeKwOverAllFrames: 0 } };
    for (let frame = 1; frame <= frames; frame++) {
      load(memory, 1 / 60, output); if (scenario.loadSteps) output.load = scenario.loadSteps.findLast(([start]) => frame >= start)[1];
      commands.forEach(a => { a.length = 0; });
      for (let i = 0; i < 2; i++) stepWithReactor(sims[i], plans[i], () => {
        reactors[i].update(1 / 60, output.load, (key, value) => sendReactorSignal(sims[i], phases[i], key, value, inputPorts));
      }, phases[i]);
      assert.deepEqual(commands[0], commands[1], `${relative} ${scenario.name} ${phase} frame ${frame} command timing`);
      const states = reactors.map(r => ({ temperature: r.temperature, fission: r.fissionRate, turbine: r.turbineOutput,
        targetFission: r.targetFissionRate, targetTurbine: r.targetTurbineOutput, input: r.signal.in, output: r.signal.out, fuel: r.fuelsContainer }));
      assert.deepEqual(states[0], states[1], `${relative} ${scenario.name} ${phase} frame ${frame} reactor state`);
      const fit = stats.baselineLoadFit, error = reactors[0].signal.out.power - reactors[0].signal.out.load;
      if (error > 0) { fit.positiveErrorFrames++; fit.maxPositiveKw = Math.max(fit.maxPositiveKw, error); fit.meanPositiveKwOverAllFrames += error / frames; }
      if (error < 0) { fit.negativeErrorFrames++; fit.maxNegativeKw = Math.min(fit.maxNegativeKw, error); fit.meanNegativeKwOverAllFrames += error / frames; }
    }
    return stats;
  }));
}

function repairXml() {
  const source = 'backup/[WIP]新型温控反应堆 - 副本.xml', filename = path.join(sourceDirectory, source), text = fs.readFileSync(filename, 'utf8'), b = parseBlueprint(text);
  const idMap = Object.fromEntries(b.components.map((c, i) => [c.id, i])), originalOrder = b.components.map(c => c.id);
  b.components.forEach((c, i) => { c.id = i; c.backingItemId = `${i},0`; });
  b.wires.forEach((w, i) => { w.id = i; for (const ep of [w.from, w.to]) if (ep.target != null) ep.target = idMap[ep.target]; w.backingItemId = w.from.target != null && w.to.target != null ? `${i},0` : ''; });
  const repaired = writeBlueprint(b), imported = new CircuitSimulator(repaired, { loadMode: 'blueprints' });
  assert.deepEqual(imported.blueprint.importDiagnostics, []); assert.equal(imported.blueprint.wires.length, 54);
  const faulty = new CircuitSimulator(text, { loadMode: 'blueprints' });
  return { source, sourceSha256: sha256(fs.readFileSync(filename)), output: 'backup/[WIP]新型温控反应堆 - 副本_XML导入修复.txt', outputSha256: sha256(repaired),
    components: b.components.length, originalDeclaredWires: b.wires.length, faultyImportedWires: faulty.blueprint.wires.length, repairedImportedWires: imported.blueprint.wires.length,
    originalComponentOrder: originalOrder, idMap, authorization: 'User explicitly approved a separate repaired TXT on 2026-11-17; original XML retained.',
    scope: 'Remap IDs and all wire endpoints consistently while retaining XML component creation order, wire order, parameters and labels. This restores the declared graph and intentionally differs from the faulty 39-wire import.', text: repaired };
}

function verifyXmlRepair(repair) {
  const { boxInputPorts, boxOutputPorts } = require('../importer.js');
  const { assertTraceEquivalent } = require('./trace-comparison.cjs');
  const text = fs.readFileSync(path.join(sourceDirectory, repair.source), 'utf8'), original = parseBlueprint(text);
  const profile = profiles('backup/[WIP]新型温控反应堆 - 副本.txt').find(p => p.name.startsWith('reactor-P'));
  const inputs = []; for (let frame = 1; frame <= 1200; frame++) inputs.push(...profile.inputs(frame).map(e => ({ ...e, frame })));
  const importedRequest = (text, frames) => ({ mode: 'modImport', text, catalog, frames, inputs: frames ? inputs : [], inputPorts: boxInputPorts, outputPorts: boxOutputPorts,
    modSource: path.join(root, '.cache/blueprints/Blueprints/Lua/load_blueprint.lua'), utilitiesSource: path.join(root, '.cache/blueprints/Blueprints/Lua/utilities/utilities.lua') });
  const requests = [importedRequest(text, 0), { ...original, components: original.components.map(c => ({ ...catalog[c.prefab], ...c })), frames: 1200, inputs }, importedRequest(repair.text, 1200)];
  const results = runDotnet([path.join(__dirname, 'bin/Debug/net8.0/GameOracle.dll'), process.env.BAROTRAUMA_DIR || 'F:/Game/Steam/steamapps/common/Barotrauma'],
    requests.map(r => asciiJSON(r)).join('\n') + '\n').trim().split(/\r?\n/).map(s => JSON.parse(s));
  assert.equal(results.length, 3); for (const r of results) assert.ok(!r.error, r.error);
  assert.equal(results[0].wires.length, 39); assert.equal(results[2].wires.length, 54); assert.deepEqual(results[2].diagnostics, []);
  const normalize = e => ({ ...e, component: e.component == null ? null : repair.idMap[e.component],
    source: typeof e.source === 'string' && /^box0\/\d+$/.test(e.source) ? 'box0/' + repair.idMap[e.source.split('/')[1]] : e.source });
  const intended = results[1].trace.map(normalize), repaired = results[2].simulation.trace;
  assert.deepEqual(intended, repaired, 'XML repair changed the intended graph update or wire order');
  const sim = new CircuitSimulator(repair.text, { loadMode: 'blueprints', trace: true }), actual = [];
  const timeline = new Map(); for (const e of inputs) { if (!timeline.has(e.frame)) timeline.set(e.frame, []); timeline.get(e.frame).push(e); }
  for (let frame = 1; frame <= 1200; frame++) { sim.step(timeline.get(frame) || []); actual.push(...sim.world.trace.map(({ time, box, sender, ...e }) => e)); }
  const js = assertTraceEquivalent(actual, repaired, 'XML repair simulator/DLL');
  return { frames: 1200, faultyImportedWires: results[0].wires.length, repairedImportedWires: results[2].wires.length, intendedGraphVsRepair: 'Exact complete DLL signal trace after ID normalization',
    exactDllTraceEvents: intended.length, simulatorVsDll: js, inputSha256: sha256(asciiJSON(inputs)) };
}

function fuelDisplayRepair() {
  const source = '反应堆/(WIP)反应堆燃料剩余时间计算.txt', original = fs.readFileSync(path.join(sourceDirectory, source), 'utf8');
  const reduced = simplify(original, source), b = parseBlueprint(reduced.text), baseline = parseBlueprint(original);
  node(b, reduced.idMap[24]).properties.Modulus = '60'; node(baseline, 24).properties.Modulus = '60';
  const expression = '^2\\d\\d\\d+(?:\\.\\d+)?$';
  node(b, reduced.idMap[20]).properties.Expression = expression; node(baseline, 20).properties.Expression = expression;
  const text = writeBlueprint(b);
  return { ...reduced, source, output: '反应堆/(WIP)反应堆燃料剩余时间计算_修复简化版.txt', text, baseline: writeBlueprint(baseline),
    sourceSha256: sha256(original), outputSha256: sha256(text), originalComponents: baseline.components.length,
    scope: 'Two user-approved corrections on the 28-component reduction: seconds modulus 10 -> 60 and optional decimal fraction in the existing timer-filter regex. Existing threshold, relay polarity, estimation and rounding rules retained.',
    authorization: 'User requested 生成修复简化版 and explicitly approved 一并修复正则的小数匹配 on 2026-11-17.',
    example: { inputSeconds: 137, originalDisplay: '2:7', repairedDisplay: '2:17', timerValue: '2014.2905', originalTimerMatch: false, repairedTimerMatch: true } };
}

function airlockProposals() {
  return ['杂项/自动气闸控制器.txt', '气闸/自动气闸控制器.txt'].map(source => {
    const filename = path.join(sourceDirectory, source.startsWith('杂项/') ? '气闸/自动气闸控制器.txt' : source);
    const original = fs.readFileSync(filename, 'utf8'), reduced = simplify(original, source), b = parseBlueprint(reduced.text);
    wire(b, from(null, 'signal_in4'), null, 'signal_out2');
    b.wires.forEach((w, i) => { w.id = i; w.backingItemId = w.from.target != null && w.to.target != null ? `${i},0` : ''; });
    const text = writeBlueprint(b), imported = new CircuitSimulator(text, { loadMode: 'blueprints' });
    assert.deepEqual(imported.blueprint.importDiagnostics, []); assert.equal(imported.blueprint.wires.length, 29);
    return { ...reduced, source, baseline: original, output: source.replace('.txt', '_对接修复版.txt'), text,
      sourceSha256: sha256(original), outputSha256: sha256(text), originalComponents: b.components.length,
      scope: 'One virtual wire forwards navigation toggle_docking from signal_in4 to signal_out2 for DockingPort.toggle. Existing manual-door control is preserved. No added components.' };
  });
}

function validateEffectFix(fix, withGame, addedPorts = []) {
  const checks = [];
  for (const p of profiles(fix.source)) for (const phase of ['early', 'late']) {
    const c = compare(fix.baseline, fix, fix.source, p, phase, false, addedPorts.map(p => p.output));
    assert.equal(c.firstDifference, null, fix.output + ' ' + p.name + ' ' + phase); checks.push(c);
  }
  const selection = profiles(fix.source).filter(p => /fuel-burning|fuel-time-|binary-sensors/.test(p.name));
  const game = withGame ? gameChecks(fix.baseline, fix, fix.source, selection.map(p => ({ ...p, frames: /fuel-burning/.test(p.name) ? 5700 : /fuel-time-/.test(p.name) ? 1800 : 1200 })), addedPorts) : undefined;
  for (const c of checks.filter(c => c.name === 'fuel-time-natural-sampling-window' || c.name === 'fuel-time-legal-active-feedback-fixture')) assert.ok(c.events > 0, fix.output + ' estimator path not exercised');
  for (const c of game || []) if (/fuel-time-/.test(c.name)) assert.ok(c.exactOriginalVsSimplifiedEvents > 0, fix.output + ' DLL estimator path not exercised');
  return { source: fix.source, output: fix.output, sourceSha256: fix.sourceSha256, outputSha256: fix.outputSha256, originalComponents: fix.originalComponents,
    sourceAliases: fix.sourceAliases, simplifiedComponents: fix.components, scope: fix.scope, authorization: fix.authorization, example: fix.example, checks, gameChecks: game };
}

function buildHelpers(withGame) {
  const directory = path.join(root, '.cache/config-check'); fs.mkdirSync(directory, { recursive: true });
  const source = path.join(__dirname, 'config-check/ConfigRules.cs'), project = path.join(directory, 'ConfigRules.csproj');
  fs.writeFileSync(project, `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net8.0</TargetFramework><EnableDefaultCompileItems>false</EnableDefaultCompileItems><ImplicitUsings>enable</ImplicitUsings><Nullable>enable</Nullable></PropertyGroup><ItemGroup><Compile Include="${source.replaceAll('&', '&amp;')}" /></ItemGroup></Project>`);
  runDotnet(['build', project, '--nologo', '-v', 'quiet']);
  if (withGame) runDotnet(['build', path.join(__dirname, 'GameOracle.csproj'), '--nologo', '-v', 'quiet']);
}

function exportFile(relative, text, check) {
  const filename = path.join(outputDirectory, relative);
  if (check) assert.equal(fs.readFileSync(filename, 'utf8'), text, relative + ' differs from the verified generated file');
  else { fs.mkdirSync(path.dirname(filename), { recursive: true }); fs.writeFileSync(filename, text); }
}

function main(args = process.argv.slice(2)) {
  assert.ok(args.every(a => ['--long', '--dll', '--check'].includes(a) || a.startsWith('--only=')), 'Usage: simplify-saved-blueprints.cjs [--long] [--dll] [--check] [--only=substring]');
  buildHelpers(args.includes('--dll'));
  const long = args.includes('--long'), only = args.find(a => a.startsWith('--only='))?.slice(7);
  const variants = [], outputs = [];
  for (const filename of libraryPaths.savedSources.map(f => path.join(sourceDirectory, f))) {
    const relative = key(filename); if (only && !relative.includes(only)) continue;
    const text = fs.readFileSync(filename, 'utf8'), simplified = simplify(text, relative);
    const checks = [];
    for (const profile of profiles(relative, long)) for (const phase of ['early', 'late']) {
      const check = compare(text, simplified, relative, profile, phase);
      assert.equal(check.firstDifference, null, `${relative} ${profile.name} ${phase}: ${JSON.stringify(check.firstDifference)}`);
      if (profile.name === 'fuel-time-legal-active-feedback-fixture') assert.ok(check.events > 0, 'Dormant fuel estimator path not exercised');
      checks.push(check);
    }
    const entry = { source: relative, sourceSha256: sha256(fs.readFileSync(filename)), outputSha256: sha256(simplified.text), originalComponents: parseBlueprint(text).components.length,
      simplifiedComponents: simplified.components, savedComponents: parseBlueprint(text).components.length - simplified.components,
      changes: simplified.recipe?.changes || ['未找到通过当前等效验证的减件方案，保持原样。'], idMap: simplified.idMap, checks };
    variants.push(entry);
    outputs.push({ source: relative, text: simplified.text });
    if (args.includes('--dll')) {
      const available = profiles(relative), selection = available.filter(p => /reactor-P|fuel-burning|fuel-time-|wifi-incoming|all-plant-warning/.test(p.name));
      if (!selection.length) selection.push(available.find(p => p.name === 'binary-sensors-and-buttons'));
      entry.gameChecks = gameChecks(text, simplified, relative, selection.map(p => ({ ...p, frames: /fuel-burning/.test(p.name) ? 5700 : /fuel-time-/.test(p.name) ? 1800 : /all-plant-warning/.test(p.name) ? 4200 : 600 })));
      for (const c of entry.gameChecks.filter(c => c.name === 'fuel-time-legal-active-feedback-fixture')) assert.ok(c.exactOriginalVsSimplifiedEvents > 0);
    }
    entry.closedLoopChecks = closedLoopChecks(text, simplified, relative);
    exportFile(relative, simplified.text, args.includes('--check'));
    console.log(`PASS ${relative}: ${entry.originalComponents} -> ${entry.simplifiedComponents}; ${checks.reduce((n, c) => n + c.frames, 0)} frames/side`);
  }
  let xmlRepair;
  const effectFixes = [];
  if (!only) {
    const repaired = repairXml(); if (args.includes('--dll')) repaired.gameCheck = verifyXmlRepair(repaired);
    outputs.push({ source: repaired.output, text: repaired.text });
    exportFile(repaired.output, repaired.text, args.includes('--check'));
    xmlRepair = Object.fromEntries(Object.entries(repaired).filter(([name]) => name !== 'text'));
    console.log('REPAIRED XML: 39 -> 54 accepted wires; 30 components; original retained');
    const display = fuelDisplayRepair();
    effectFixes.push(validateEffectFix(display, args.includes('--dll')));
    outputs.push({ source: display.output, text: display.text });
    exportFile(display.output, display.text, args.includes('--check'));
    console.log('REPAIRED fuel time: 32 -> 28 components; seconds modulus 10 -> 60; floating timer regex');
    const airlocks = airlockProposals();
    const runtimeGraph = f => {
      const b = new CircuitSimulator(f.baseline, { loadMode: 'blueprints' }).blueprint;
      return { components: b.components.map(({ id, prefab, className, properties }) => ({ id, prefab, className, properties })), wires: b.wires.map(({ from, to }) => ({ from, to })) };
    };
    assert.deepEqual(runtimeGraph(airlocks[0]), runtimeGraph(airlocks[1]), 'The two original airlock circuits diverged');
    const airlock = airlocks.find(a => a.source.startsWith('气闸/'));
    airlock.sourceAliases = airlocks.map(a => ({ source: a.source, sourceSha256: a.sourceSha256 }));
    airlock.authorization = 'User requested the missing docking feature after being shown its disconnected ports, then requested one shared result instead of two duplicate files on 2026-11-17. The direct-wire plan and successful DLL verification were explained before export.';
    effectFixes.push(validateEffectFix(airlock, args.includes('--dll'), [{ input: 'signal_in4', output: 'signal_out2' }]));
    outputs.push({ source: airlock.output, text: airlock.text });
    exportFile(airlock.output, airlock.text, args.includes('--check'));
    console.log('REPAIRED airlock docking: one shared file; 14 components, 28 -> 29 wires');
  }
  const report = { generatedAt: new Date().toISOString(), mathBackend: numeric.defaultMathBackend,
    policy: { loadMode: 'blueprints', framesPerSecond: 60, inputTiming: ['before every component', 'after every component, before coroutine update'],
      values: 'Exact strings. No numeric tolerance between original and simplified.', observations: ['All box output events', 'Each original wifi transmitter payload', 'Final fuel-time display memory writes'],
      preserved: ['per-frame event order', 'port', 'value', 'stepsTaken', 'power', 'strength', 'creationTime'], ignored: ['component identity after renumbering'],
      closedLoop: 'Original and reduced circuits drive independent JS reactors at their actual update positions. P/L/H precede command processing; T follows the second turbine interpolation.' },
    sourceHashes: Object.fromEntries(['simplify-saved-blueprints.cjs', '../importer.js', '../simulator.js', '../components.js', '../../reactor.js', '../../preset-templates.js', 'GameOracle.cs', 'ModImport.cs'].map(f => [f, sha256(fs.readFileSync(path.join(__dirname, f)))])),
    sources: [
      { path: 'Serialization/Editable/ConditionallyEditable.cs', blob: 'd93e0bc970cedeff8855a25986943c8bee6ec6bb' },
      { path: 'Items/Components/Machines/Steering.cs', blob: 'd7130f5342e1d9158046f0075dd6a3533e40a962' },
      { path: 'Items/Components/DockingPort.cs', blob: 'be801e1eb106983ce1eb69498ad69eb04418eb32' }
    ].map(s => ({ ...s, url: 'https://github.com/FakeFishGames/Barotrauma/blob/5332d91fe05e051db61360136b317389b5f5e3f3/Barotrauma/BarotraumaShared/SharedSource/' + s.path })),
    rejected: [
      { idea: 'Replace Greater/XOR branch selection by a sum of two supposedly exclusive arms', source: 'backup/[WIP]新型温控反应堆.txt',
        reason: 'Startup, cached branch ages and literal-zero truth rules make the arms overlap or suppress differently.',
        counterexample: { profile: 'reactor-T-P-L-H-steps-and-zero-fuel', phase: 'early', frame: 301, originalFissionSignal: '22.031254', trialFissionSignal: '34.53125' } },
      { idea: 'Replace the delayed airlock button-state logic with a direct Relay.toggle',
        reason: 'The existing Delay and wire order distinguish recent automatic/manual state transitions and rapid button events. A Boolean truth table alone does not establish equal timing; retained.' },
      { idea: 'Fold constant divides/multiplies and rearrange float32 reactor formulas',
        reason: 'Would change rounding, clamping or division-no-output conditions. The delivered equivalent files use exact signal strings, so these reductions were not adopted.' }
    ],
    xmlRepair, effectFixes, variants, configuration: configChecks(outputs), summary: { files: variants.length, reducedFiles: variants.filter(v => v.savedComponents > 0).length, originalComponents: variants.reduce((n, v) => n + v.originalComponents, 0),
      simplifiedComponents: variants.reduce((n, v) => n + v.simplifiedComponents, 0), savedComponents: variants.reduce((n, v) => n + v.savedComponents, 0),
      equivalentFramesPerSide: variants.flatMap(v => v.checks).reduce((n, c) => n + c.frames, 0),
      closedLoopCases: variants.flatMap(v => v.closedLoopChecks).length,
      closedLoopFramesPerSide: variants.flatMap(v => v.closedLoopChecks).reduce((n, c) => n + c.frames, 0),
      maxClosedLoopPowerDifference: Math.max(0, ...variants.flatMap(v => v.closedLoopChecks).map(c => c.maxPowerDifference)),
      maxClosedLoopTemperatureDifference: Math.max(0, ...variants.flatMap(v => v.closedLoopChecks).map(c => c.maxTemperatureDifference)),
      fullDllSignalEventsComparedToJS: variants.flatMap(v => v.gameChecks || []).reduce((n, c) => n + c.fullTraceEventsComparedToJS, 0),
      exportedTxtFiles: outputs.length } };
  if (!only && !args.includes('--check')) fs.writeFileSync(path.join(outputDirectory, 'validation.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report.summary)); return report;
}
if (require.main === module) main();
module.exports = { simplify, reductions, listFiles, profiles, observations, compare, gameChecks, closedLoopChecks, repairXml, verifyXmlRepair,
  fuelDisplayRepair, airlockProposals, validateEffectFix, main, sourceDirectory, outputDirectory };
