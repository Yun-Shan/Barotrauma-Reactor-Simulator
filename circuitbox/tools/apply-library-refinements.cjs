#!/usr/bin/env node
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { CircuitSimulator, parseBlueprint, writeBlueprint, catalog } = require('..');
const paths = require('./blueprint-paths.cjs');
const analyzer = require('./analyze-library-refinement.cjs');
const prior = require('./simplify-saved-blueprints.cjs');
const notification = require('./refine-notification-blueprints.cjs');
const cache = path.resolve(__dirname, '../.cache/library-selection');
const history = path.join(paths.reports, 'history/library-refinement');
const hash = value => createHash('sha256').update(value).digest('hex');
const plants = [
  ['爆弹石榴', '5.85', '21.45'], ['盐木磷', '8.424', '18.824'], ['烟草芽', '2.769', '22.269'],
  ['香蕉', '7.8', '18.2'], ['猛龙杀手', '3.72', '27.72']
].map(([name, dry, wet]) => ({ name, dry, wet, value: `[${name},${dry},${wet}]` }));
const walk = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(directory, e.name)) : [path.join(directory, e.name)]);
function snapshot() {
  fs.mkdirSync(history, { recursive: true }); fs.mkdirSync(cache, { recursive: true });
  for (const filename of ['library-inputs.json', 'organization.json', 'config-validation.json', 'timing-validation.json']) {
    const destination = path.join(history, filename);
    if (!fs.existsSync(destination)) fs.copyFileSync(path.join(paths.reports, filename), destination);
  }
  const filename = path.join(history, 'baselines.json');
  if (!fs.existsSync(filename)) {
    const files = Object.fromEntries(walk(paths.simplified).filter(f => f.endsWith('.txt')).map(f => {
      const text = fs.readFileSync(f, 'utf8'); return [path.relative(paths.simplified, f).replaceAll('\\', '/'), { text, sha256: hash(text) }];
    }));
    fs.writeFileSync(filename, JSON.stringify({ generatedAt: new Date().toISOString(), files }, null, 2));
  }
  return JSON.parse(fs.readFileSync(filename, 'utf8'));
}
function compact(b) {
  const map = Object.fromEntries(b.components.map((c, i) => [c.id, i]));
  b.components.forEach((c, i) => { c.id = i; c.backingItemId = `${i},0`; });
  b.wires.forEach((w, i) => {
    w.id = i; for (const e of [w.from, w.to]) if (e.target != null) e.target = map[e.target];
    w.backingItemId = w.from.target != null && w.to.target != null ? `${i},0` : '';
  });
  return { text: writeBlueprint(b), map, components: b.components.length };
}
function legacyManualPlant(text) {
  const b = parseBlueprint(text), removed = [15, 16, 19];
  b.components = b.components.filter(c => !removed.includes(c.id));
  b.wires = b.wires.filter(w => !removed.includes(w.from.target) && !removed.includes(w.to.target));
  b.components.find(c => c.id === 14).properties.Value = plants[1].value;
  b.components.find(c => c.id === 10).properties.Value = '19500';
  for (const to of [17, 18]) b.wires.push({ from: { target: 14, name: 'signal_out' }, to: { target: to, name: 'signal_in' } });
  delete b.inputNode.labels.signal_in8;
  b.outputNode.labels.signal_out1 = '植物名称'; b.outputNode.labels.signal_out2 = '剩余存活秒数';
  b.labels = [];
  return { id: 'manual_plant', family: 'manual-plant', relative: '杂项/植物浇水计时器(手动通用版).txt', baselineText: text,
    baselineComponents: 20, ...compact(b), intended: 'manual-single-parameter', plants };
}
function manualParameters(plant) {
  return `#(${plant.dry},${plant.wet})#` + Array.from({ length: 7 }, (_, i) => `[${i}:距离${plant.name}枯萎已不足${i}分钟，请及时浇水！]`).join('') + '#';
}
function manualPlant(text, stoneText) {
  stoneText ??= snapshot().files['杂项/植物浇水计时器(石榴爆弹专属).txt'].text;
  const b = parseBlueprint(stoneText);
  b.components.find(c => c.id === 2).properties.Separator = manualParameters(plants[1]);
  const minute = b.components.find(c => c.id === 1);
  minute.properties.Expression = minute.properties.Expression.replaceAll('[^#]*#', '[^#]*#\\([^#]*\\)#');
  Object.assign(b.components.find(c => c.id === 10), { prefab: 'regexcomponent', className: catalog.regexcomponent.className,
    properties: { Expression: '(?<=#\\()[^,()]+(?=,([^()]+)\\))', Output: '0', FalseOutput: '', ContinuousOutput: 'true', UseCaptureGroup: 'true', OutputEmptyCaptureGroup: 'false' } });
  b.components.push({ id: 11, prefab: 'regexcomponent', className: catalog.regexcomponent.className, position: { x: 0, y: 0 }, backingItemId: '11,0', usedResource: minute.usedResource,
    properties: { Expression: '(?<=\\[0:距离).+?(?=枯萎已不足0分钟)', Output: '0', FalseOutput: '', ContinuousOutput: 'true', UseCaptureGroup: 'true', OutputEmptyCaptureGroup: 'false' } });
  b.wires.find(w => w.from.target == null && w.from.name === 'signal_in1' && w.to.target === 10).to.name = 'set_output';
  const wire = (a, z, pin) => b.wires.push({ from: { target: a, name: 'signal_out' }, to: { target: z, name: pin } });
  wire(6, 2, 'signal_in1'); wire(2, 10, 'signal_in'); wire(2, 11, 'signal_in'); wire(11, null, 'signal_out1');
  b.wires.forEach((w, i) => { w.id = i; w.backingItemId = w.from.target != null && w.to.target != null ? `${i},0` : ''; });
  b.labels = []; b.outputNode.labels.signal_out1 = '植物名称'; b.outputNode.labels.signal_out2 = '剩余存活秒数';
  const map = { 0: 0, 1: 1, 2: 2, 4: 3, 8: 4, 9: 5, 10: 6, 11: 7, 12: 8, 13: 9, 17: 11, 18: 10 };
  return { id: 'manual_plant_static_table', family: 'manual-plant', relative: '杂项/植物浇水计时器(手动通用版).txt', baselineText: text,
    baselineComponents: 20, text: writeBlueprint(b), map, components: 12, intended: 'static-table-single-parameter', plants };
}
function manualMetadata(c) {
  return { manualPlant: true, manualPlantFormat: 'static-table', componentMap: c.map, refinement: c.id,
    plants: plants.map(p => ({ ...p, value: manualParameters(p) })),
    extraRoles: [[0, '1Hz计时'], [8, '每秒消耗'], [11, '剩余秒数'], [12, '浇水后重置'], [2, '植物参数与提示查表']],
    extraTimingPairs: [[0, 8], [8, 9], [9, 10], [2, 10], [10, 11], [11, 18], [18, 17]] };
}
function warmManualRegex(candidates) {
  const { DotNetRegex } = require('../regex');
  for (const c of candidates) {
    const b = parseBlueprint(c.text), table = b.components.find(n => n.id === 2).properties.Separator;
    for (const id of [1, 10, 11]) {
      const regex = new DotNetRegex(b.components.find(n => n.id === id).properties.Expression);
      for (let i = 0; i < 1000; i++) regex.match(String(i % 360) + table + '19500');
    }
  }
}
function build() {
  const baseline = snapshot(), existing = analyzer.candidates();
  const selected = ['mixed_table_cubic', 'backup_shadowed_choice', 'time_external_display', 'airlock_false_output'].map(id => {
    const c = existing.find(c => c.id === id); assert.equal(hash(c.baselineText), baseline.files[c.relative].sha256); return c;
  });
  selected.push(manualPlant(baseline.files['杂项/植物浇水计时器.txt'].text));
  for (const c of selected) fs.writeFileSync(path.join(cache, c.id + '.txt'), c.text);
  return selected;
}
function airlockProfiles() {
  const profiles = [];
  for (let initial = 0; initial < 8; initial++) for (const edge of [-2, -1, 0, 1, 2]) {
    profiles.push({ name: `button-and-state-edge-${initial}-${edge}`, frames: 1800, inputs(f) {
      const change = f >= 300 + edge;
      return [{ port: 'signal_in1', value: String((initial & 1) ^ +change) },
        { port: 'signal_in2', value: String((initial >> 1 & 1) ^ +(f >= 600 + edge)) },
        { port: 'signal_in3', value: String((initial >> 2 & 1) ^ +(f >= 900 + edge)) },
        ...([300, 600, 900, 1200, 1201].includes(f) ? [{ port: 'signal_in8', value: '1' }] : []),
        ...([150, 750, 1350].includes(f) ? [{ port: 'signal_in7', value: '1' }] : [])];
    } });
  }
  for (let seed = 1; seed <= 4; seed++) {
    let s = seed, states = [0, 0, 0], nextButton = 180;
    const rng = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const timeline = new Map();
    for (let f = 1; f <= 36000; f++) {
      if (f % 47 === 0 && rng() < .4) states[Math.floor(rng() * 2)] ^= 1;
      if (f % 3600 === 0) states[2] ^= 1;
      const events = states.map((v, i) => ({ port: 'signal_in' + (i + 1), value: String(v) }));
      if (f === nextButton) { events.push({ port: rng() < .35 ? 'signal_in7' : 'signal_in8', value: '1' }); nextButton += 180 + Math.floor(rng() * 420); }
      timeline.set(f, events);
    }
    profiles.push({ name: 'ten-minute-default-buttons-' + seed, frames: 36000, inputs: f => timeline.get(f) });
  }
  return profiles;
}
function airlockCheck(c, p, phase) {
  const result = analyzer.compare(c, p, phase), sims = [c.baselineText, c.text].map(text => new CircuitSimulator(text, { loadMode: 'blueprints' }));
  let different = false, start = 0; const windows = [], values = [undefined, undefined];
  const buttonFrames = [];
  for (let frame = 1; frame <= p.frames; frame++) {
    const events = p.inputs(frame); if (events.some(e => ['signal_in7', 'signal_in8'].includes(e.port))) buttonFrames.push(frame);
    for (let side = 0; side < 2; side++) {
      const outputs = sims[side].step(phase === 'early' ? events : [], phase === 'late' ? { afterComponents() { for (const e of events) sims[side].input(e.port, e.value); } } : {});
      for (const e of outputs) if (e.port === 'signal_out1') values[side] = e.value;
    }
    const now = values[0] !== values[1];
    if (now && !different) start = frame;
    if (!now && different) windows.push({ start, frames: frame - start });
    different = now;
  }
  if (different) windows.push({ start, frames: p.frames + 1 - start });
  const nearButton = windows.every(w => buttonFrames.some(f => w.start >= f && w.start - f <= 9));
  return { ...result, windows, nearButton, maximumWindowMs: Math.max(0, ...windows.map(w => w.frames)) * 1000 / 60,
    differingTimePercent: windows.reduce((s, w) => s + w.frames, 0) / p.frames * 100 };
}
function manualFixture(c, plant, frames = 12000) {
  const archive = path.join(paths.reports, 'history/manual-plant-17/baseline.json');
  const baselineText = fs.existsSync(archive) ? JSON.parse(fs.readFileSync(archive, 'utf8')).text : legacyManualPlant(c.baselineText).text;
  const configured = text => {
    const b = parseBlueprint(text);
    b.components.find(n => n.id === 14).properties.Value = plant.value;
    b.components.find(n => n.id === 10).properties.Value = '19500';
    return writeBlueprint(b);
  };
  const candidate = parseBlueprint(c.text); candidate.components.find(n => n.id === 2).properties.Separator = manualParameters(plant);
  const p = { name: 'manual-' + plant.name, frames, inputs(f) {
    const wet = Math.floor(f / 1800) % 2;
    return [{ port: 'signal_in1', value: String(wet) },
      ...(f === 897 || f === 4197 ? [{ target: 10, property: 'Value', value: String(Number(wet ? plant.wet : plant.dry) * 359.25) }] : []),
      ...([5400, 8400].includes(f) ? [{ port: 'signal_in7', value: '1' }] : [])];
  } };
  const map = { 0: 0, 1: 1, 2: 2, 4: 3, 8: 4, 9: 5, 10: 6, 11: 7, 12: 8, 13: 9, 15: 11, 16: 10 };
  return { candidate: { ...c, family: 'chat', baselineText: configured(baselineText), text: writeBlueprint(candidate), map }, profile: p };
}
function manualCheck(c, plant, phase, frames = 12000) {
  const fixture = manualFixture(c, plant, frames), result = analyzer.compare(fixture.candidate, fixture.profile, phase);
  return result;
}
function playerSource(c, entry) {
  const old = parseBlueprint(entry.text), b = parseBlueprint(c.text);
  const inverse = Object.fromEntries(Object.entries(c.map).map(([a, z]) => [z, Number(a)]));
  for (const n of b.components) n.position = old.components.find(n => n.id === inverse[n.id]).position;
  b.labels = c.family === 'manual-plant' ? [] : old.labels.filter(l => !(c.id === 'backup_shadowed_choice' && l.id === '12'));
  if (c.family === 'time') b.outputNode.labels.signal_out1 = '剩余燃料时间（分钟:秒）';
  return writeBlueprint(b);
}
function publish(candidates, report) {
  const current = JSON.parse(fs.readFileSync(path.join(paths.reports, 'library-inputs.json'), 'utf8'));
  assert.ok(current.entries.every(entry => !entry.meta.structuralAudit), 'The structural audit supersedes this batch. Rebuild from the current library inputs with organize-blueprints.cjs.');
  assertManualChecks(report);
  assert.ok(report.game?.length >= 14, 'Run DLL validation before publishing');
  for (const c of candidates) assert.equal(hash(c.text), report.candidateHashes[c.id]);
  const original = JSON.parse(fs.readFileSync(path.join(history, 'library-inputs.json'), 'utf8'));
  const approved = candidates.filter(c => c.family !== 'airlock' || report.airlockAcceptable);
  const manualSource = original.entries.find(e => e.relative === 'Blueprints_simplified_blueprints/杂项/植物浇水计时器.txt');
  for (const c of approved) {
    const relative = 'Blueprints_simplified_blueprints/' + c.relative;
    const entry = c.family === 'manual-plant' ? structuredClone(manualSource) : original.entries.find(e => e.relative === relative);
    entry.text = playerSource(c, entry); entry.relative = relative;
    entry.meta = { ...entry.meta, relative, componentMap: c.map, refinement: c.id };
    if (c.family === 'manual-plant') {
      Object.assign(entry.meta, manualMetadata(c));
      original.entries.push(entry);
    }
    if (c.family === 'time') entry.meta.externalDisplay = true;
    if (c.id === 'backup_shadowed_choice') {
      entry.meta.extraRoles = [[19, '调节温度选择'], [20, '预测方向选择'], [21, '下界比较'], [23, '插值温度转发'], [24, '上界比较']];
      entry.meta.extraTimingPairs = [[20, 21], [20, 23], [20, 24], [21, 22], [24, 25]];
    }
    entry.predecessor = { source: entry.source, sourceSha256: entry.sourceSha256 };
    entry.source = 'library-refinement/' + c.id; entry.sourceSha256 = hash(entry.text);
    c.playerSourceSha256 = hash(entry.text);
  }
  const organizer = require('./organize-blueprints.cjs'), metrics = JSON.parse(fs.readFileSync(path.join(__dirname, 'blueprint-label-metrics.json'), 'utf8'));
  for (const entry of original.entries) organizer.annotate(entry, metrics);
  fs.writeFileSync(path.join(paths.reports, 'library-inputs.json'), JSON.stringify(original, null, 2));
  const organization = organizer.main(['--render']);
  const historical = snapshot();
  for (const [relative, previous] of Object.entries(historical.files)) if (!approved.some(c => c.relative === relative)) {
    assert.equal(hash(fs.readFileSync(path.join(paths.simplified, relative))), previous.sha256, 'Unchanged selected blueprint: ' + relative);
  }
  report.selected = approved.map(c => ({ id: c.id, relative: c.relative, components: c.components, map: c.map, sourceSha256: c.playerSourceSha256,
    sha256: hash(fs.readFileSync(path.join(paths.simplified, c.relative))) }));
  report.organization = organization.summary;
  report.publisherSha256 = hash(fs.readFileSync(__filename));
  fs.writeFileSync(path.join(paths.reports, 'library-selection.json'), JSON.stringify(report, null, 2));
  return report;
}
function assertManualChecks(report) {
  assert.ok(report.manualChecks.every(c => c.lastDifferingFrame <= 2 && c.maxNumericDifference === 0 && c.sameChatTextSequence && c.chatMessages[0] > 0 && c.maxChatFrameShift === 0), 'Manual plant difference');
}
function publishManual(c, report) {
  assertManualChecks(report); assert.equal(hash(c.text), report.candidateHashes[c.id]);
  assert.equal(report.game.length, 10); assert.equal(report.configuration.checks.filter(c => !c.legal).length, 0);
  const entriesFile = path.join(paths.reports, 'library-inputs.json'), inputs = JSON.parse(fs.readFileSync(entriesFile, 'utf8'));
  const previous = JSON.parse(fs.readFileSync(path.join(paths.reports, 'organization.json'), 'utf8'));
  const relative = 'Blueprints_simplified_blueprints/' + c.relative, entry = inputs.entries.find(e => e.relative === relative);
  assert.ok(!entry.meta.plantClockCalibration, 'The plant clock calibration supersedes this historical selection. Rebuild with organize-blueprints.cjs.');
  const source = JSON.parse(fs.readFileSync(path.join(history, 'library-inputs.json'), 'utf8')).entries.find(e => e.relative === 'Blueprints_simplified_blueprints/杂项/植物浇水计时器.txt');
  entry.predecessor = { source: entry.source, sourceSha256: entry.sourceSha256 };
  entry.text = playerSource(c, source); Object.assign(entry.meta, manualMetadata(c));
  entry.source = 'library-refinement/' + c.id; entry.sourceSha256 = hash(entry.text);
  const organizer = require('./organize-blueprints.cjs'), metrics = JSON.parse(fs.readFileSync(path.join(__dirname, 'blueprint-label-metrics.json'), 'utf8'));
  organizer.annotate(entry, metrics);
  fs.writeFileSync(entriesFile, JSON.stringify(inputs, null, 2));
  const organization = organizer.main(['--render']);
  for (const f of previous.files) if (f.filename !== relative) assert.equal(hash(fs.readFileSync(path.join(paths.root, f.filename))), f.sha256, f.filename);
  report.selected = { relative: c.relative, components: 12, sha256: hash(fs.readFileSync(path.join(paths.simplified, c.relative))), sourceSha256: entry.sourceSha256 };
  report.organization = organization.summary;
  fs.writeFileSync(path.join(paths.reports, 'manual-plant-selection.json'), JSON.stringify(report, null, 2));
  return report;
}
function validateManual(apply = false) {
  const c = build().find(c => c.family === 'manual-plant'), fixtures = plants.map(p => manualFixture(c, p));
  warmManualRegex(fixtures.map(f => f.candidate));
  const manualChecks = [], game = [];
  for (let i = 0; i < plants.length; i++) for (const phase of ['early', 'late']) {
    const check = manualCheck(c, plants[i], phase); manualChecks.push(check);
    console.log(JSON.stringify({ plant: plants[i].name, phase, lastDifference: check.lastDifferingFrame, max: check.maxNumericDifference, sameChat: check.sameChatTextSequence }));
    game.push(analyzer.dllCheck(fixtures[i].candidate, { ...fixtures[i].profile, frames: 1800 }, phase));
  }
  const report = { generatedAt: new Date().toISOString(), generatorSha256: hash(fs.readFileSync(__filename)), candidateHashes: { [c.id]: hash(c.text) },
    manualChecks, game, configuration: notification.configurations(fixtures.map(f => f.candidate)), acceptedChanges: ['first two startup frames', 'chat sender becomes RegExFindComponent'] };
  fs.writeFileSync(path.join(cache, 'manual-12-validation.json'), JSON.stringify(report, null, 2));
  if (apply) publishManual(c, report);
  return report;
}
function main() {
  if (process.argv.includes('--manual-only')) return validateManual(process.argv.includes('--apply'));
  const candidates = build(), airlock = candidates.find(c => c.family === 'airlock'), checks = [];
  for (const p of airlockProfiles()) for (const phase of ['early', 'late']) {
    const check = airlockCheck(airlock, p, phase); checks.push(check);
    if (check.maximumWindowMs > 150 || !check.nearButton) console.log(JSON.stringify({ name: p.name, phase, maximumWindowMs: check.maximumWindowMs, nearButton: check.nearButton, windows: check.windows.slice(0, 8) }));
  }
  const airlockAcceptable = checks.every(c => c.maximumWindowMs <= 150 && c.nearButton);
  const manual = candidates.find(c => c.family === 'manual-plant'), manualChecks = [];
  warmManualRegex(plants.map(p => manualFixture(manual, p).candidate));
  for (const plant of plants) for (const phase of ['early', 'late']) {
    const check = manualCheck(manual, plant, phase); manualChecks.push(check);
    console.log(JSON.stringify({ manual: plant.name, phase, max: check.maxNumericDifference, sameChat: check.sameChatTextSequence, shift: check.maxChatFrameShift }));
  }
  const configuration = notification.configurations([...candidates, ...plants.map(p => manualFixture(manual, p).candidate)]), game = [];
  if (process.argv.includes('--dll')) {
    for (const plant of plants) for (const phase of ['early', 'late']) {
      const f = manualFixture(manual, plant, 1800), check = analyzer.dllCheck(f.candidate, f.profile, phase); game.push(check);
      console.log(JSON.stringify({ dll: plant.name, phase, frames: check.frames, events: check.events }));
    }
    const time = candidates.find(c => c.family === 'time');
    for (const p of analyzer.profiles(time, false).filter(p => /fuel-time-(?:natural|legal-active)/.test(p.name))) for (const phase of ['early', 'late']) {
      const check = analyzer.dllCheck(time, { ...p, frames: 1800 }, phase); game.push(check);
      console.log(JSON.stringify({ dll: p.name, phase, frames: check.frames, events: check.events }));
    }
    const edge = airlockProfiles().find(p => p.name === 'button-and-state-edge-0-1');
    for (const phase of ['early', 'late']) game.push(analyzer.dllCheck(airlock, edge, phase));
  }
  const report = { generatedAt: new Date().toISOString(), generatorSha256: hash(fs.readFileSync(__filename)),
    candidateHashes: Object.fromEntries(candidates.map(c => [c.id, hash(c.text)])), airlockAcceptable, airlockChecks: checks, manualChecks, configuration, game };
  fs.writeFileSync(path.join(cache, 'validation.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ airlockAcceptable, cases: checks.length, maxMs: Math.max(...checks.map(c => c.maximumWindowMs)) }));
  if (process.argv.includes('--apply')) publish(candidates, report);
  return report;
}
if (require.main === module) main();
module.exports = { snapshot, build, manualPlant, legacyManualPlant, manualParameters, manualMetadata, warmManualRegex, plants, airlockProfiles, airlockCheck,
  manualFixture, manualCheck, playerSource, publish, publishManual, validateManual, main, cache, history };
