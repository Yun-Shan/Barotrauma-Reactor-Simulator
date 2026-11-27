'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { CircuitSimulator, catalog, parseBlueprint, writeBlueprint, numeric } = require('..');
const { boxInputPorts, boxOutputPorts } = require('../importer.js');
const { DotNetRegex } = require('../regex.js');
const paths = require('./blueprint-paths.cjs');
const prior = require('./simplify-saved-blueprints.cjs');
const { airlockProfiles } = require('./apply-library-refinements.cjs');
const { measureLatency } = require('./blueprint-timing.cjs');
const { assertTraceEquivalent } = require('./trace-comparison.cjs');

const game = process.env.BAROTRAUMA_DIR || 'F:/Game/Steam/steamapps/common/Barotrauma';
const cache = path.resolve(__dirname, '../.cache');
const history = path.join(paths.reports, 'history/structural-audit');
const simplified = 'Blueprints_simplified_blueprints/';
const inputFile = path.join(paths.reports, 'library-inputs.json');
const organizationFile = path.join(paths.reports, 'organization.json');
const manifest = path.join(history, 'baselines.json');
const reportFile = path.join(paths.reports, 'structural-audit.json');
const hash = value => createHash('sha256').update(value).digest('hex');
const read = filename => JSON.parse(fs.readFileSync(filename, 'utf8'));
const write = (filename, value) => fs.writeFileSync(filename, JSON.stringify(value, null, 2) + '\n');
const absoluteMaxTimeFrame = '340282346638528859811704183484516925440';
const controllerPorts = { T: 4, P: 3, L: 1, H: 2 };
const backupPorts = { T: 2, P: 4, L: 1, H: 3 };
const input = (port, value, options) => ({ port: 'signal_in' + port, value: String(value), ...options });
const blueprintPaths = {
  airlock: '气闸/自动气闸控制器.txt',
  docking: '气闸/标准对接舱口.txt',
  mixed: '杂项/负载模板/混合波负载.txt',
  oldControl: '反应堆/控制模板/云闪旧温控.txt',
  backup: 'backup/[WIP]理论最优温控反应堆.txt'
};
const selectedKeys = ['airlock', 'docking', 'mixed', 'oldControl'];

function snapshot() {
  if (fs.existsSync(manifest)) return read(manifest);
  const { entries } = read(inputFile), { files } = read(organizationFile);
  const baseline = {
    files: files.map(({ filename, sha256, components }) => ({ filename, sha256, components })),
    entries: Object.fromEntries(Object.entries(blueprintPaths).map(([key, relative]) => {
      const entry = entries.find(e => e.relative === simplified + relative);
      const published = files.find(f => f.filename === entry.relative);
      assert.equal(hash(fs.readFileSync(path.join(paths.root, entry.relative))), published.sha256, relative);
      return [key, entry];
    }))
  };
  fs.mkdirSync(history, { recursive: true });
  write(manifest, baseline);
  return baseline;
}

function node(blueprint, id) {
  const component = blueprint.components.find(c => c.id === id);
  assert.ok(component, `Missing component ${id}`);
  return component;
}

function changeKind(blueprint, id, prefab, properties) {
  Object.assign(node(blueprint, id), { prefab, className: catalog[prefab].className, properties });
}

function remove(blueprint, id) {
  node(blueprint, id);
  blueprint.components = blueprint.components.filter(c => c.id !== id);
  blueprint.wires = blueprint.wires.filter(w => w.from.target !== id && w.to.target !== id);
}

function wire(blueprint, from, to, pin, source = 'signal_out') {
  blueprint.wires.push({ prefab: 'redwire', from: { target: from, name: source }, to: { target: to, name: pin } });
}

const capture = (Expression, Output, FalseOutput = '') => ({
  Expression, Output, FalseOutput, UseCaptureGroup: 'true', OutputEmptyCaptureGroup: 'false', ContinuousOutput: 'false'
});

function buildCandidates(entries = snapshot().entries) {
  return Object.fromEntries(Object.entries(entries).map(([key, entry]) => {
    const baseline = parseBlueprint(entry.text), blueprint = parseBlueprint(entry.text);
    let roles = [], order = [], cards = [], dropRoles = [], groupHeaderPadding;
    if (key === 'airlock') {
      node(blueprint, 3).properties.Separator = ':1:';
      remove(blueprint, 7);
      Object.assign(node(blueprint, 8).properties, capture('(?<=\\A0:)(1)(?=:0\\z)', '2'));
      wire(blueprint, 3, 8, 'signal_in');
      wire(blueprint, 3, 8, 'set_output');
      wire(blueprint, 6, 8, 'set_output');
      roles = [[3, '模式与舱外状态'], [4, '按钮来源'], [6, '舱内恢复条件'], [8, '自动恢复触发']];
      order = [[2, 3], [4, 6], [3, 6], [6, 8]];
      groupHeaderPadding = { '恢复传感器控制': 152 };
    } else if (key === 'docking') {
      const doorState = node(blueprint, 5);
      blueprint.components.splice(blueprint.components.indexOf(doorState), 1);
      blueprint.components.splice(blueprint.components.indexOf(node(blueprint, 4)), 0, doorState);
      remove(blueprint, 7);
      blueprint.wires = blueprint.wires.filter(w => w.from.target !== 5 && w.to.target !== 5 && w.to.target !== 6);
      changeKind(blueprint, 5, 'concatcomponent', { Separator: ':1:', TimeFrame: '0' });
      changeKind(blueprint, 6, 'regexcomponent', capture('\\A(?=0?:(?<1>1):1\\z)', '2'));
      wire(blueprint, null, 5, 'signal_in1', 'signal_in2');
      wire(blueprint, null, 5, 'signal_in2', 'signal_in3');
      wire(blueprint, 5, 6, 'signal_in');
      wire(blueprint, 5, 6, 'set_output');
      wire(blueprint, 4, 6, 'set_output');
      wire(blueprint, 6, null, 'signal_out2');
      roles = [[5, '舱门与对接状态'], [4, '对接开门等待'], [6, '对接后开门']];
      order = [[5, 4], [4, 6]];
      groupHeaderPadding = { '分离控制': 152, '打开舱口': 152 };
      cards = [{ header: '对接开门接线', body: '输入4接对接舱口的 on_dock，输出2接舱门的 toggle。开门等待时间由“对接开门等待”的延迟设置。' }];
    } else if (key === 'mixed') {
      remove(blueprint, 2);
      const selector = node(blueprint, 3);
      blueprint.components.splice(blueprint.components.indexOf(selector), 1);
      blueprint.components.splice(blueprint.components.indexOf(node(blueprint, 7)) + 1, 0, selector);
      // q = 4 × phase. Both middle quarters use the same branch. Only
      // q >= 1 contributes a captured digit; tiny scientific values use 0.
      Object.assign(selector.properties, capture('\\A(?<slot>[123])(?:\\.[0-9]+)?\\z', 'slot', '0'));
      wire(blueprint, 7, 3, 'signal_in');
      wire(blueprint, 15, 22, 'signal_in2');
      roles = [[7, '四倍相位'], [3, '波段选择'], [22, '波形分段']];
    } else if (key === 'oldControl') {
      remove(blueprint, 13);
      changeKind(blueprint, 14, 'addercomponent', node(blueprint, 14).properties);
      wire(blueprint, null, 14, 'signal_in2', 'signal_in2');
    } else if (key === 'backup') {
      remove(blueprint, 21);
      node(blueprint, 22).properties.TimeFrame = absoluteMaxTimeFrame;
      wire(blueprint, 15, 22, 'signal_in1');
      wire(blueprint, 15, 22, 'set_output');
      roles = [[15, '插值温度'], [22, '上界比较与保持']];
      dropRoles = [23, 24];
      order = [[15, 22], [18, 22]];
      cards = [{ header: '插值温度保持', body: '“上界比较与保持”使用最近一次有效插值参与比较。手动搭建时，将它的时间框架设为：\n' + absoluteMaxTimeFrame }];
    } else throw new Error(`Unknown candidate ${key}`);

    const idMap = Object.fromEntries(blueprint.components.map((c, i) => [c.id, i]));
    const fromSource = entry.meta.componentMap || Object.fromEntries(baseline.components.map(c => [c.id, c.id]));
    const componentMap = Object.fromEntries(Object.entries(fromSource).filter(([, id]) => idMap[id] != null).map(([id, before]) => [id, idMap[before]]));
    const toSource = id => Number(Object.keys(fromSource).find(source => fromSource[source] === id));
    const extraRoles = (entry.meta.extraRoles || []).filter(([id]) => componentMap[id] != null && !dropRoles.includes(id));
    const extraTimingPairs = (entry.meta.extraTimingPairs || []).filter(([a, b]) => componentMap[a] != null && componentMap[b] != null);
    extraRoles.push(...roles.map(([id, title]) => [toSource(id), title]));
    extraTimingPairs.push(...order.map(([a, b]) => [toSource(a), toSource(b)]));
    const meta = { ...entry.meta, componentMap, extraRoles, extraTimingPairs, additionalCards: cards, structuralAudit: key, groupHeaderPadding };
    for (const component of blueprint.components) {
      component.id = idMap[component.id];
      component.backingItemId = `${component.id},0`;
    }
    blueprint.wires.forEach((w, id) => {
      for (const end of [w.from, w.to]) if (end.target != null) {
        assert.ok(idMap[end.target] != null);
        end.target = idMap[end.target];
      }
      w.id = id;
      w.backingItemId = w.from.target != null && w.to.target != null ? `${id},0` : '';
    });
    const text = writeBlueprint(blueprint);
    return [key, { key, relative: blueprintPaths[key], entry, text, idMap, meta, baseline: entry.text, before: baseline.components.length, after: blueprint.components.length }];
  }));
}

function playerSource(candidate) {
  const blueprint = parseBlueprint(candidate.text);
  const part = id => node(blueprint, candidate.idMap[id]);
  const place = (id, x, y) => { part(id).position = { x, y }; };
  const frame = (header, ids) => {
    const label = blueprint.labels.find(l => l.header === header);
    assert.ok(label, header);
    const points = ids.map(id => part(id).position);
    const left = Math.min(...points.map(p => p.x)), right = Math.max(...points.map(p => p.x));
    const bottom = Math.min(...points.map(p => p.y)), top = Math.max(...points.map(p => p.y));
    Object.assign(label, { position: `${(left + right) / 2},${(top + bottom) / 2}`, size: `${right - left + 128},${top - bottom + 128}` });
    return label;
  };
  if (candidate.key === 'airlock') {
    for (const [id, x, y] of [
      [0, -1000, 655], [13, -380, 655], [1, 736, 655],
      [3, -950, 125], [4, -950, -225], [6, -390, -225], [8, -390, 125],
      [5, -950, -670], [11, -950, -1020], [2, 333, -485],
      [12, -405, -920], [9, 144, -920], [10, 713, -920]
    ]) place(id, x, y);
    frame('传感器自动开关门', [0]);
    frame('对接时强制开门', [13]);
    frame('输出传感器信号or强制开门', [1]).header = '舱门状态输出';
    const opening = frame('强制开门时按潜艇内按钮可恢复传感器控制', [9, 10, 12]);
    Object.assign(opening, { header: '舱内按钮恢复自动', body: '舱内按钮可在手动开门时恢复传感器控制。' });
    const manual = frame('强制开门', [5, 11]);
    Object.assign(manual, { header: '内外开门按钮', body: '两个按钮分别取得舱内与舱外的手动开门控制权。' });
    frame('强制开门状态', [2]);
    frame('满足条件后恢复传感器控制', [3, 4, 6, 8]);
    blueprint.labels.find(l => l.header === '功能说明').position = '1160,365';
  } else if (candidate.key === 'docking') {
    for (const [id, x, y] of [
      [0, -370, 420], [2, 210, 420], [3, 790, 420], [1, 328, -170],
      [5, -360, -610], [4, 210, -610], [6, 780, -610]
    ]) place(id, x, y);
    frame('Undocking', [0, 2, 3]);
    frame('Docking', [1, 4, 5, 6]);
    frame('Close Hatch', [2]);
    frame('Open Hatch', [4, 5, 6]);
    blueprint.outputNode.position.x = 1144;
  }
  return writeBlueprint(blueprint);
}

function configuration(candidates) {
  const distinct = new Map();
  for (const candidate of candidates) for (const component of parseBlueprint(candidate.text).components) {
    for (const [property, value] of Object.entries(component.properties)) {
      const setting = { className: component.className, property, value: String(value) }, key = JSON.stringify(setting);
      if (!distinct.has(key)) distinct.set(key, { setting, files: [] });
      const files = distinct.get(key).files;
      if (!files.includes(candidate.key)) files.push(candidate.key);
    }
  }
  const data = [...distinct.values()];
  const result = JSON.parse(dotnet(path.join(cache, 'config-check/bin/Debug/net8.0/ConfigRules.dll'), ascii({ properties: data.map(d => d.setting) })));
  return { ...result, checks: result.checks.map((check, i) => ({ ...check, files: data[i].files })) };
}

function ports(candidate) {
  const simulator = new CircuitSimulator(candidate.text, { loadMode: 'blueprints' });
  assert.deepEqual(simulator.blueprint.importDiagnostics, [], candidate.relative);
  const wires = simulator.blueprint.wires, sizes = new Map();
  for (const { from, to } of wires) for (const endpoint of [from, to]) if (endpoint.target != null) {
    const name = `${endpoint.target}:${endpoint.name}`;
    sizes.set(name, (sizes.get(name) || 0) + 1);
  }
  const maximumPhysicalWiresPerPin = Math.max(0, ...sizes.values());
  assert.ok(maximumPhysicalWiresPerPin <= 5, `${candidate.relative} ${maximumPhysicalWiresPerPin} wires on one pin`);
  return { wires: wires.length, maximumPhysicalWiresPerPin };
}

const ascii = value => JSON.stringify(value).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
function dotnet(binary, request) {
  const result = spawnSync('dotnet', [binary, game], { input: request, encoding: 'utf8', maxBuffer: 160 * 1024 * 1024, timeout: 120000 });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function mapInputs(candidate, events, side) {
  if (side === 0) return events;
  return events.flatMap(e => e.target == null ? [e] : candidate.idMap[e.target] == null ? [] : [{ ...e, target: candidate.idMap[e.target] }]);
}

function boundary(candidate, trace) {
  return trace.flatMap(e => {
    if (e.component != null || !e.port.startsWith('signal_out')) return [];
    if (candidate.key === 'docking' && e.port === 'signal_out2') return e.value === '0' ? [] : [{ frame: e.frame, port: e.port, action: 'toggle' }];
    return [{ frame: e.frame, port: e.port, value: e.value, stepsTaken: e.stepsTaken, power: e.power, strength: e.strength, creationTime: e.creationTime }];
  });
}

function replay(candidate, profile, phase, fullTrace = false) {
  const sims = [candidate.baseline, candidate.text].map(text => new CircuitSimulator(text, { loadMode: 'blueprints', trace: true }));
  const hashes = sims.map(() => createHash('sha256')), traces = [[], []], inputs = [];
  const result = { name: profile.name, phase, frames: profile.frames, observed: [0, 0], toggles: [0, 0], zerosOnOut2: [0, 0], differingFrames: 0, firstDifference: null };
  for (let frame = 1; frame <= profile.frames; frame++) {
    const events = profile.inputs(frame);
    if (fullTrace) inputs.push(...events.map(e => ({ ...e, frame, ...(phase === 'late' ? { afterUpdates: true } : {}) })));
    const rows = sims.map((sim, side) => {
      const mapped = mapInputs(candidate, events, side);
      sim.step(phase === 'early' ? mapped : [], phase === 'late' ? { afterComponents() {
        for (const e of mapped) {
          if (e.property) sim.setProperty(e.target, e.property, e.value);
          else if (e.target == null) sim.input(e.port, e.value, e);
          else sim.receive(e.target, e.port, e.value, e);
        }
      } } : {});
      if (fullTrace) traces[side].push(...sim.world.trace.map(({ time, box, sender, ...event }) => event));
      if (candidate.key === 'docking') result.zerosOnOut2[side] += sim.world.trace.filter(e => e.component == null && e.port === 'signal_out2' && e.value === '0').length;
      const outputs = boundary(candidate, sim.world.trace);
      result.observed[side] += outputs.length;
      result.toggles[side] += outputs.filter(e => e.action === 'toggle').length;
      const json = JSON.stringify(outputs);
      hashes[side].update(json + '\n');
      return json;
    });
    if (rows[0] !== rows[1]) {
      result.differingFrames++;
      result.firstDifference ||= { frame, before: JSON.parse(rows[0]), after: JSON.parse(rows[1]) };
    }
  }
  return { ...result, hashes: hashes.map(h => h.digest('hex')), ...(fullTrace ? { traces, inputs } : {}) };
}

function dllCheck(candidate, profile, phase, expectDifference = false) {
  const { traces, inputs, ...result } = replay(candidate, profile, phase, true);
  assert.equal(result.firstDifference !== null, expectDifference, ascii(result.firstDifference));
  const requests = [candidate.baseline, candidate.text].map((text, side) => ({
    mode: 'modImport', text, catalog, frames: profile.frames, inputPorts: boxInputPorts, outputPorts: boxOutputPorts,
    inputs: mapInputs(candidate, inputs, side),
    modSource: path.join(cache, 'blueprints/Blueprints/Lua/load_blueprint.lua'),
    utilitiesSource: path.join(cache, 'blueprints/Blueprints/Lua/utilities/utilities.lua')
  }));
  const rows = dotnet(path.join(__dirname, 'bin/Debug/net8.0/GameOracle.dll'), requests.map(ascii).join('\n') + '\n').trim().split(/\r?\n/).map(line => JSON.parse(line));
  assert.equal(rows.length, 2);
  const comparisons = rows.map((row, side) => {
    assert.ok(!row.error, row.error);
    assert.deepEqual(row.diagnostics, []);
    const simulator = new CircuitSimulator(requests[side].text, { loadMode: 'blueprints' });
    assert.equal(row.wires.length, simulator.blueprint.wires.length);
    const label = `${candidate.key} ${profile.name} ${phase} ${side}`;
    const stats = assertTraceEquivalent(traces[side], row.simulation.trace, label);
    return { ...stats, importedWires: row.wires.length };
  });
  const observed = rows.map(row => boundary(candidate, row.simulation.trace));
  const hashes = observed.map(events => hash(JSON.stringify(events)));
  assert.equal(hashes[0] !== hashes[1], expectDifference, `${candidate.key} ${profile.name} ${phase} DLL output`);
  return { ...result, gameVersion: rows[0].simulation.version, comparisons, dllBoundarySha256: hashes[0], inputSha256: hash(ascii(inputs)),
    ...(expectDifference ? { dllBoundaryHashes: hashes } : { exactBoundaryEvents: observed[0].length }) };
}

function dockingProfiles() {
  const cases = [];
  for (const shift of [-2, -1, 0, 1, 2]) for (const gaps of [false, true]) cases.push({
    name: `physical-docking-and-door-edges-${shift}-${gaps ? 'gaps' : 'continuous'}`, frames: 1320, inputs(frame) {
      const doorClosed = frame < 160 + shift || frame >= 390 + shift && frame < 760 + shift || frame >= 1000 + shift;
      const docked = frame >= 100 && frame < 540 + shift || frame >= 750 && frame < 1150 + shift;
      const door = doorClosed ? (gaps && frame % 2 === 0 ? '' : '0') : '1';
      const doorAvailable = !gaps || ![160, 810, 811].includes(frame);
      return [input(1, +([99, 503, 748, 1105].includes(frame))), ...(doorAvailable ? [input(2, door)] : []), input(3, +docked),
        ...([100, 750].includes(frame) ? [input(4, '1')] : []), ...([540 + shift, 1150 + shift].includes(frame) ? [input(5, '1')] : [])];
    }
  });
  cases.push({ name: 'zero-clock-interruption-and-overlapping-door-toggles', frames: 1500, inputs(frame) {
    const stage = Math.floor((frame - 1) / 300), local = (frame - 1) % 300 + 1;
    const door = stage === 2 && local >= 159 && local <= 161 ? '1' : stage === 3 ? '' : '0';
    const triggers = local === 100 ? [input(4, stage === 0 ? 0 : 1)] : local === 130 && stage === 1 ? [input(4, 0)] : [];
    return [input(1, +(local === 160 && stage === 2)), ...(stage === 4 && local >= 158 && local <= 162 ? [] : [input(2, door)]),
      input(3, +(local >= 99)), ...triggers, ...([160, 161, 162].includes(local) ? [input(5, 1)] : [])];
  } });
  return cases;
}

function profiles(candidate, thorough = false) {
  if (candidate.key === 'mixed') return [{ name: 'native-mixed-wave', frames: thorough ? 108000 : 7200, inputs: () => [] }];
  if (candidate.key === 'docking') return dockingProfiles();
  const cases = prior.profiles(candidate.relative, false,
    candidate.key === 'oldControl' ? controllerPorts : candidate.key === 'backup' ? backupPorts : undefined);
  if (candidate.key === 'airlock') return [...cases, ...airlockProfiles().slice(0, thorough ? 44 : 5),
    { name: 'automatic-restore-requires-same-update-samples', frames: 1020, inputs(frame) {
      const edge = frame % 170, mode = Math.floor(frame / 170);
      return [...(edge < 61 || edge >= 100 || mode % 2 === 0 ? [input(1, edge < 21 ? 1 : 0)] : []),
        ...(edge < 55 || edge >= 101 || mode % 2 === 1 ? [input(2, +(edge < 55))] : []), input(3, 0),
        ...(edge === 20 ? [input(mode % 2 === 0 ? 7 : 8, 1)] : []), ...(edge === 150 ? [input(4, 1)] : [])];
    } }];
  if (candidate.key === 'backup') cases.push({ name: 'held-interpolation-across-input-dropout', frames: 3600, inputs(frame) {
    const values = [input(2, 3500), input(4, 2500), input(1, frame < 300 ? 5000 : 1800), input(3, 80)];
    return frame < 301 || frame >= 3500 ? values : [input(3, 80)];
  } });
  return cases;
}

function backupReloadCheck(candidate, useDll) {
  const inputs = (load) => Object.entries({ T: 1000, P: 2500, L: load, H: 80 })
    .flatMap(([key, value]) => value == null ? [] : [input(backupPorts[key], value)]);
  const saved = [candidate.baseline, candidate.text].map(text => {
    const sim = new CircuitSimulator(text, { loadMode: 'blueprints' });
    for (let frame = 1; frame <= 64; frame++) sim.step(inputs(5000 + frame / 2));
    const blueprint = parseBlueprint(text);
    for (const c of blueprint.components) for (const property of ['Value', 'SelectedConnection', 'Output', 'FalseOutput']) {
      if (Object.hasOwn(c.properties, property)) c.properties[property] = String(sim.getComponent(c.id).properties[property]);
    }
    return writeBlueprint(blueprint);
  });
  const reloaded = { ...candidate, baseline: saved[0], text: saved[1] };
  const immediate = { name: 'reload-with-complete-reactor-input', frames: 16, inputs: () => inputs(5033) };
  const delayed = { name: 'reload-with-delayed-reactor-load', frames: 16, inputs: frame => inputs(frame <= 4 ? null : 5033) };
  const normal = replay(reloaded, immediate, 'early');
  const gap = useDll ? dllCheck(reloaded, delayed, 'early', true) : replay(reloaded, delayed, 'early');
  assert.equal(normal.firstDifference, null);
  assert.ok(gap.firstDifference, 'The comparison cache cannot reinitialize from the saved output');
  return { normal, gap };
}

function phaseBoundaryCheck(candidate) {
  const blueprint = parseBlueprint(candidate.text), component = blueprint.components.find(c => c.prefab === 'regexcomponent');
  const regex = new DotNetRegex(component.properties.Expression);
  const floats = new Float32Array(1), bits = new Uint32Array(floats.buffer), offsets = [-2, -1, 0, 1, 2];
  const phases = [0, 2 ** -149, Math.fround(2e-31), 2 ** -23, Math.fround(0.00001), Math.fround(0.0001)];
  for (const center of [0.25, 0.5, 0.75, 1]) {
    floats[0] = center;
    const base = bits[0];
    for (const offset of offsets) {
      bits[0] = base + offset;
      if (floats[0] < 1) phases.push(floats[0]);
    }
  }
  return phases.map(phase => {
    const text = numeric.formatFloat(Math.fround(phase * 4));
    const actual = regex.match(text).groups?.get('slot') || component.properties.FalseOutput;
    assert.equal(actual, String(Math.floor(phase * 4)), text);
    return { phase, text, slot: actual };
  });
}

function warm(candidate) {
  for (const text of [candidate.baseline, candidate.text]) for (const c of parseBlueprint(text).components) {
    if (c.prefab !== 'regexcomponent') continue;
    const regex = new DotNetRegex(c.properties.Expression);
    for (let i = 0; i < 1200; i++) regex.match(['0', '1', '00', '0:1:0', '0:1:1', '0.2499#', '0.0002999', '3.45678', '-1', '9999'][i % 10]);
  }
}

function controllerTiming(candidate) {
  const ports = candidate.key === 'backup' ? backupPorts : controllerPorts;
  const inputPorts = { temperature: input(ports.T, '').port, power: input(ports.P, '').port,
    load: input(ports.L, '').port, allHeatPotential: input(ports.H, '').port };
  return ['early', 'late'].map(phase => {
    const [before, after] = [candidate.baseline, candidate.text].map(text => {
      const blueprint = parseBlueprint(text);
      const measured = measureLatency(blueprint, { inputPorts, reactorIndex: phase === 'early' ? 0 : blueprint.components.length });
      const { probes, referenceSignalDelayFrames, mixedInputAges } = measured;
      return { probes, referenceSignalDelayFrames, mixedInputAges };
    });
    assert.deepEqual(after, before, candidate.relative + ' signal latency');
    return { phase, ...after };
  });
}

function publish(candidates, baseline, report) {
  assert.ok(report.thorough && report.useDll && report.closedLoop);
  assert.deepEqual(candidates.map(c => c.key).sort(), Object.keys(blueprintPaths).sort());
  assert.ok(report.configuration.checks.length && report.configuration.checks.every(check => check.legal));
  const adopted = candidates.filter(c => selectedKeys.includes(c.key));
  const rejected = report.results.find(r => r.key === 'backup');
  assert.ok(rejected.reload.gap.firstDifference && rejected.reload.gap.comparisons.length === 2);
  for (const c of adopted) {
    const r = report.results.find(r => r.key === c.key);
    assert.equal(r.candidateSha256, hash(c.text));
    assert.ok(r.replay.length && r.replay.every(x => x.differingFrames === 0));
    assert.ok(r.dll.length && r.dll.every(x => x.comparisons.length === 2 && x.differingFrames === 0));
    if (c.key === 'docking') assert.ok(r.dll.some(x => x.toggles[0] > 0));
    if (c.key === 'mixed') assert.ok(r.dll.some(x => x.frames >= 3600) && r.phaseBoundaries.length >= 20);
    if (c.key === 'oldControl') assert.ok(r.closedLoop.length === 22 && r.timing.length === 2);
  }

  const organizer = require('./organize-blueprints.cjs');
  const metrics = read(path.join(__dirname, 'blueprint-label-metrics.json'));
  const library = read(inputFile), existing = read(organizationFile);
  const changed = new Map(adopted.map(c => [simplified + c.relative, c]));
  const tested = new Map(candidates.map(c => [c.key, organizer.semanticHash(c.text)]));
  const outputs = new Map();
  assert.equal(library.entries.length, baseline.files.length);
  for (const entry of library.entries) {
    const previous = baseline.files.find(f => f.filename === entry.relative), candidate = changed.get(entry.relative);
    const current = existing.files.find(f => f.filename === entry.relative);
    const currentHash = hash(fs.readFileSync(path.join(paths.root, entry.relative)));
    assert.equal(currentHash, current.sha256, entry.relative);
    if (candidate) {
      const atBaseline = currentHash === previous.sha256 && entry.text === candidate.baseline;
      const sameGraph = current.meta.structuralAudit === candidate.key && organizer.semanticHash(entry.text) === tested.get(candidate.key);
      assert.ok(atBaseline || sameGraph, entry.relative);
      const text = playerSource(candidate);
      assert.equal(organizer.semanticHash(text), tested.get(candidate.key), entry.relative + ' player layout changed the circuit');
      if (atBaseline) entry.predecessor = { source: entry.source, sourceSha256: entry.sourceSha256 };
      Object.assign(entry, { source: 'structural-audit/' + candidate.key, sourceSha256: hash(text), text, meta: candidate.meta });
    } else if (!entry.meta.plantClockCalibration) assert.equal(currentHash, previous.sha256, entry.relative);
    const annotated = organizer.annotate(entry, metrics);
    const sha256 = hash(annotated.text);
    assert.equal(annotated.components, candidate ? candidate.after : previous.components, entry.relative);
    if (candidate) assert.equal(annotated.graphSha256, tested.get(candidate.key), entry.relative);
    else assert.equal(sha256, currentHash, entry.relative);
    outputs.set(entry.relative, sha256);
  }
  write(inputFile, library);
  const organization = organizer.main(['--render']);
  for (const file of organization.files) assert.equal(file.sha256, outputs.get(file.filename), file.filename);
  assert.equal(organization.summary.originalBytesPreserved, 34);
  report.selected = organization.files.filter(f => changed.has(f.filename)).map(f => ({ filename: f.filename, components: f.components,
    effectiveWires: f.importedWires, graphSha256: f.graphSha256, sourceSha256: f.sourceSha256, sha256: f.sha256 }));
  report.library = { originals: organization.summary.originals, simplified: organization.summary.simplified, untouched: organization.files.length - changed.size,
    beforeComponents: baseline.files.filter(f => f.filename.startsWith(simplified)).reduce((n, f) => n + f.components, 0),
    afterComponents: organization.files.filter(f => f.meta.simplified).reduce((n, f) => n + f.components, 0) };
  write(reportFile, report);
  console.log(JSON.stringify(report.library));
}

function main(args = process.argv.slice(2)) {
  const thorough = args.includes('--full'), useDll = args.includes('--dll'), closedLoop = args.includes('--closed-loop');
  const requested = args.filter(arg => !arg.startsWith('--'));
  assert.ok(args.every(a => ['--full', '--dll', '--closed-loop', '--apply'].includes(a) || Object.hasOwn(blueprintPaths, a)));
  if (args.includes('--apply')) assert.ok(thorough && useDll && closedLoop && !requested.length, '--apply requires --full --dll --closed-loop');
  const baseline = snapshot(), candidates = Object.values(buildCandidates(baseline.entries)).filter(c => !requested.length || requested.includes(c.key));
  assert.ok(candidates.length);
  const staging = path.join(cache, 'structural-audit');
  fs.mkdirSync(staging, { recursive: true });
  const configurationReport = configuration(candidates), results = [];
  for (const candidate of candidates) {
    const bad = configurationReport.checks.filter(c => !c.legal && c.files.includes(candidate.key));
    const result = { key: candidate.key, relative: candidate.relative, before: candidate.before, after: candidate.after,
      beforeSha256: hash(candidate.baseline), candidateSha256: hash(candidate.text), idMap: candidate.idMap, ports: ports(candidate), invalidConfiguration: bad };
    results.push(result);
    fs.writeFileSync(path.join(staging, candidate.key + '.txt'), candidate.text);
    if (bad.length) { console.log(ascii({ key: candidate.key, bad })); continue; }
    warm(candidate);
    const cases = profiles(candidate, thorough);
    result.replay = cases.flatMap(profile => (candidate.key === 'mixed' ? ['early'] : ['early', 'late']).map(phase => replay(candidate, profile, phase)));
    if (candidate.key === 'mixed') result.phaseBoundaries = phaseBoundaryCheck(candidate);
    const differences = result.replay.filter(r => r.firstDifference);
    console.log(JSON.stringify({ key: candidate.key, components: `${candidate.before}->${candidate.after}`, cases: result.replay.length, differences: differences.slice(0, 2) }));
    if (differences.length) continue;
    if (useDll) {
      const indexes = { airlock: [1, 2, cases.length - 1], docking: [0, 5, 9, cases.length - 1], mixed: [0], oldControl: [2, 3, 4], backup: [2, 3, cases.length - 1] }[candidate.key];
      result.dll = indexes.flatMap(index => (candidate.key === 'mixed' ? ['early'] : ['early', 'late']).map(phase => {
        const profile = cases[index];
        const frameLimit = candidate.key === 'mixed' || candidate.key === 'backup' && index === cases.length - 1 ? 3600 : 1800;
        const check = dllCheck(candidate, { ...profile, frames: Math.min(profile.frames, frameLimit) }, phase);
        console.log(JSON.stringify({ key: candidate.key, dll: check.name, phase, frames: check.frames, events: check.exactBoundaryEvents }));
        return check;
      }));
    }
    if (candidate.key === 'backup') {
      result.reload = backupReloadCheck(candidate, useDll);
      console.log(JSON.stringify({ key: candidate.key, adopted: false, reload: result.reload.gap.firstDifference }));
    }
    if (closedLoop && ['oldControl', 'backup'].includes(candidate.key)) {
      result.timing = controllerTiming(candidate);
      result.closedLoop = prior.closedLoopChecks(candidate.baseline, { text: candidate.text, recipe: true }, candidate.relative,
        candidate.key === 'backup' ? backupPorts : controllerPorts);
      console.log(JSON.stringify({ key: candidate.key, closedLoop: result.closedLoop.length }));
    }
  }
  const report = { generatedAt: new Date().toISOString(), thorough, useDll, closedLoop, mathBackend: numeric.defaultMathBackend,
    mathSha256: hash(fs.readFileSync(path.resolve(__dirname, '../../game-math.js'))),
    parametersSha256: hash(fs.readFileSync(path.resolve(__dirname, '../../preset-templates.js'))),
    dllSha256: hash(fs.readFileSync(path.join(game, 'DedicatedServer.dll'))), configuration: configurationReport, results };
  write(path.join(staging, 'audit' + (requested.length ? '-' + requested.join('-') : '') + '.json'), report);
  if (args.includes('--apply')) publish(candidates, baseline, report);
  return report;
}

if (require.main === module) main();
module.exports = { buildCandidates, playerSource, profiles, replay, configuration, ports, dllCheck, snapshot, publish, main };
