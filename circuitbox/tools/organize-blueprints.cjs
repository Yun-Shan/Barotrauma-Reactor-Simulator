#!/usr/bin/env node
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { parseBlueprint, writeBlueprint, CircuitSimulator, catalog } = require('..');
const paths = require('./blueprint-paths.cjs');
const words = require('./blueprint-labels.cjs');
const diagrams = require('./blueprint-diagrams.cjs');
const cache = path.resolve(__dirname, '../.cache/blueprint-organization');
const snapshot = path.join(cache, 'input');
const metricsFile = path.join(__dirname, 'blueprint-label-metrics.json');
const inputsFile = path.join(paths.reports, 'library-inputs.json');
const hash = x => createHash('sha256').update(x).digest('hex');
const stable = x => Array.isArray(x) ? x.map(stable) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, stable(x[k])])) : x;
const walk = d => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : [];
const read = f => fs.readFileSync(f, 'utf8');
const write = (f, data) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
const pos = value => String(value).split(',').map(Number);
const round = x => Math.round(x);

const upstream = {
  ballast_flora_colored: '杂项/压载舱植物处理.txt',
  default_docking_hatch: '气闸/标准对接舱口.txt', guard_drowner: '气闸/对接气闸与外海门控制.txt',
  self_closing_airlock: '气闸/自动关门气闸.txt', countdown_timer: '杂项/倒计时.txt',
  on_the_blink: '杂项/低耐久闪灯.txt', basic_reactor: '反应堆/基础省油反应堆.txt',
  overclock_auto_reactor: '反应堆/航行自适应超频反应堆.txt', overclock_reactor: '反应堆/超频反应堆.txt',
  auto_discharge_new_style: '杂项/自动放电线圈.txt'
};
const actions = ['标准省油', '标准温控', '云闪旧温控', '露卡温控', 'KB自适应温控', '云闪新自适应温控'];
const loads = [
  ['慢正弦负载', '0.06Hz正弦，范围0～100%。'], ['快正弦负载', '0.1Hz正弦，范围0～100%。'],
  ['方波负载', '0.1Hz方波，在20%与60%间切换。'], ['偏置正弦负载', '0.15Hz正弦，范围20～100%。'],
  ['三角波负载', '0.15Hz三角波，范围20～100%。'], ['正锯齿负载', '0.1Hz正锯齿，范围20～100%，保留三角函数整形。'],
  ['反锯齿负载', '0.1Hz反锯齿，范围20～100%，保留三角函数整形。'], ['混合波负载', '0.02Hz混合波，范围0～100%，组合平缓段与剧烈变化段。']
];

function functional(b, includeAppearance = true) {
  return stable({
    components: b.components.map(({ id, prefab, className, properties, backingItemId, usedResource }) => ({ id, prefab, className, properties, backingItemId, usedResource })),
    wires: includeAppearance ? b.wires : b.wires.map(({ prefab, ...wire }) => wire),
    inputPorts: b.inputPorts, outputPorts: b.outputPorts,
    ...(includeAppearance ? { inputLabels: b.inputNode.labels, outputLabels: b.outputNode.labels } : {}),
  });
}
function semanticHash(text) { return hash(JSON.stringify(functional(parseBlueprint(text)))); }
function circuitHash(text) { return hash(JSON.stringify(functional(parseBlueprint(text), false))); }

function prepare() {
  fs.mkdirSync(cache, { recursive: true });
  if (fs.existsSync(inputsFile)) return;
  if (!fs.existsSync(snapshot)) fs.cpSync(paths.root, snapshot, { recursive: true });
  fs.mkdirSync(paths.reports, { recursive: true });
  const stages = [['saved_simplified', 'saved'], ['notification_simplified', 'notifications'], ['notification_candidates', 'notification-candidates']];
  for (const [old, stage] of stages) if (!fs.existsSync(path.join(paths.staging, stage))) fs.cpSync(path.join(snapshot, old), path.join(paths.staging, stage), { recursive: true });
  for (const f of walk(snapshot).filter(f => /\.json$/.test(f))) {
    const relative = path.relative(snapshot, f);
    write(path.join(paths.reports, 'history', relative), fs.readFileSync(f));
  }
  for (const name of fs.readdirSync(snapshot).filter(n => n.endsWith('.txt'))) {
    const stage = /^preset/.test(name) ? 'presets' : 'starter';
    if (!fs.existsSync(path.join(paths.staging, stage, name))) write(path.join(paths.staging, stage, name), fs.readFileSync(path.join(snapshot, name)));
  }
  if (!fs.existsSync(path.join(__dirname, 'config-check/ConfigRules.cs'))) write(path.join(__dirname, 'config-check/ConfigRules.cs'), fs.readFileSync(path.join(snapshot, 'config-check/ConfigRules.cs')));
  if (!fs.existsSync(metricsFile)) {
    const catFile = path.join(cache, 'catalog.json'); write(catFile, JSON.stringify(catalog));
    const game = process.env.BAROTRAUMA_DIR || 'F:/Game/Steam/steamapps/common/Barotrauma';
    const result = spawnSync('python', [path.join(__dirname, 'blueprint-layout.py'), 'metrics', game, catFile, metricsFile], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  }
}

function plan() {
  if (fs.existsSync(inputsFile)) {
    const saved = JSON.parse(read(inputsFile));
    saved.entries = saved.entries.filter(e => !paths.retiredWateringTimer(e.relative) &&
      (!e.meta.localCopy || fs.existsSync(path.join(paths.root, e.relative))));
    if (!saved.entries.some(e => e.relative === 'Blueprints_saved_blueprints/杂项/自动气闸控制器.txt')) {
      const text = read(path.join(snapshot, 'Blueprints_saved_blueprints/杂项/自动气闸控制器.txt'));
      saved.entries.push({ relative: 'Blueprints_saved_blueprints/杂项/自动气闸控制器.txt', text,
        meta: { relative: 'Blueprints_saved_blueprints/杂项/自动气闸控制器.txt', original: true },
        source: 'Blueprints_saved_blueprints/杂项/自动气闸控制器.txt', sourceSha256: hash(text) });
      saved.omissions = saved.omissions.filter(o => o.source !== 'Blueprints_saved_blueprints/杂项/自动气闸控制器.txt');
      write(inputsFile, JSON.stringify(saved, null, 2));
    }
    return saved;
  }
  const entries = [], omissions = [];
  const add = (relative, text, meta, source) => entries.push({ relative, text, meta: { relative, ...meta }, source, sourceSha256: hash(text) });
  const sourceRoot = path.join(snapshot, 'Blueprints_saved_blueprints');
  for (const f of walk(sourceRoot).filter(f => /\.(txt|xml)$/.test(f))) {
    const relative = path.relative(sourceRoot, f).replaceAll('\\', '/');
    add('Blueprints_saved_blueprints/' + relative, read(f), { original: true }, path.relative(snapshot, f));
  }
  for (const [key, relative] of Object.entries(upstream)) {
    const f = walk(path.resolve(__dirname, '../.cache/blueprints/Blueprints/starter_blueprints')).find(f => path.basename(f) === key + '.txt'); assert.ok(f, key);
    add('Blueprints_saved_blueprints/' + relative, read(f), { original: true, upstream: key }, f);
  }
  add('Blueprints_saved_blueprints/杂项/两路加法.txt', read(path.resolve(__dirname, '../examples/adder.txt')), { original: true }, 'circuitbox/examples/adder.txt');
  const control = JSON.parse(read(path.join(snapshot, 'control-refinement.json')));
  for (const v of control.baseline.variants.filter(v => v.index >= 2)) {
    add('Blueprints_saved_blueprints/反应堆/控制模板/' + actions[v.index] + '.txt', v.text,
      { original: true, generated: true, template: 'action', index: v.index, title: actions[v.index] }, 'control-refinement.json/baseline/' + v.filename);
  }
  const saved = JSON.parse(read(path.join(snapshot, 'saved_simplified/validation.json')));
  const replaced = new Set(['反应堆/反应堆燃料提示.txt', '反应堆/(WIP)反应堆燃料剩余时间计算.txt', '杂项/植物浇水计时器.txt', '杂项/植物浇水计时器(石榴爆弹专属).txt']);
  for (const v of saved.variants) {
    if (!v.savedComponents || replaced.has(v.source)) continue;
    add('Blueprints_simplified_blueprints/' + v.source, read(path.join(paths.staging, 'saved', v.source)), { simplified: true }, 'saved_simplified/' + v.source);
  }
  for (const [relative, file] of [
    ['反应堆/反应堆燃料提示.txt', '反应堆燃料提示.txt'], ['反应堆/(WIP)反应堆燃料剩余时间计算.txt', '(WIP)反应堆燃料剩余时间计算_修复简化版.txt']
  ]) add('Blueprints_simplified_blueprints/' + relative, read(path.join(paths.staging, 'notifications', file)), { simplified: true, notification: true }, 'notification_simplified/' + file);
  add('Blueprints_simplified_blueprints/气闸/自动气闸控制器.txt', read(path.join(paths.staging, 'saved/气闸/自动气闸控制器_对接修复版.txt')), { simplified: true, repaired: true }, 'saved_simplified/气闸/自动气闸控制器_对接修复版.txt');
  omissions.push({ source: 'saved_simplified/backup/[WIP]新型温控反应堆 - 副本_XML导入修复.txt', selected: 'Blueprints_saved_blueprints/backup/[WIP]新型温控反应堆2.txt', reason: '修复导入后的组件更新顺序、配置和接线与此原始TXT一致。' });
  const rootFiles = {
    'on_the_blink_5.txt': ['on_the_blink'], 'default_docking_hatch_8_continuous_bool.txt': ['default_docking_hatch'],
    'guard_drowner_11_continuous_bool.txt': ['guard_drowner'], 'self_closing_airlock_5_continuous_bool.txt': ['self_closing_airlock'],
    'overclock_reactor_12.txt': ['overclock_reactor'], 'overclock_auto_reactor_14.txt': ['overclock_auto_reactor'],
    'overclock_auto_reactor_12_decimal_engine.txt': ['overclock_auto_reactor', true]
  };
  for (const [file, [key, decimal]] of Object.entries(rootFiles)) {
    const relative = decimal ? upstream[key].replace('.txt', '_标准引擎信号版.txt') : upstream[key];
    add('Blueprints_simplified_blueprints/' + relative, read(path.join(paths.staging, 'starter', file)), { simplified: true, upstream: key, decimal }, file);
  }
  for (let i = 0; i < 6; i++) add('Blueprints_simplified_blueprints/反应堆/控制模板/' + actions[i] + '.txt', read(path.join(paths.staging, 'presets/preset_action_' + (i + 1) + '.txt')),
    { simplified: true, generated: true, template: 'action', index: i, title: actions[i] }, 'preset_action_' + (i + 1) + '.txt');
  for (let i = 0; i < 8; i++) add('Blueprints_simplified_blueprints/杂项/负载模板/' + loads[i][0] + '.txt', read(path.join(paths.staging, 'presets/preset_load_' + (i + 1) + '_percent.txt')),
    { simplified: true, generated: true, template: 'load', index: i, title: loads[i][0], wave: loads[i][1] }, 'preset_load_' + (i + 1) + '_percent.txt');
  omissions.push({ source: 'preset_load_6/7_percent_phase_only.txt', selected: 'Blueprints_simplified_blueprints/杂项/负载模板/正锯齿负载.txt + 反锯齿负载.txt', reason: '同波形选用符合三角函数要求的版本。' });
  const result = { entries, omissions }; write(inputsFile, JSON.stringify(result, null, 2)); return result;
}

function typeName(c) {
  const names = { memorycomponent: '内存', concatcomponent: '串联', addercomponent: '加法', subtractcomponent: '减法', multiplycomponent: '乘法', dividecomponent: '除法', regexcomponent: '正则', signalcheckcomponent: '信号检查', oscillator: '振荡器', greatercomponent: '比较', equalscomponent: '相等判断', andcomponent: '与门', orcomponent: '或门', xorcomponent: '异或', notcomponent: '非门', relaycomponent: '继电器', delaycomponent: '延迟', roundcomponent: '取整', ceilcomponent: '向上取整', floorcomponent: '向下取整', sincomponent: '正弦', asincomponent: '反正弦', powcomponent: '幂运算', modulocomponent: '取模', abscomponent: '绝对值', colorcomponent: '颜色', wificomponent: 'Wi-Fi', multiplexercomponent: '输入选择', demultiplexercomponent: '输出选择' };
  return names[c.prefab] || c.prefab.replace('component', '');
}
function textWidth(s, role, metrics) { return [...s].reduce((n, ch) => n + (metrics.advances[role][ch] ?? (ch.charCodeAt(0) > 255 ? role === 'header' ? 32 : 16 : 10)), 0); }
function wrap(text, width, metrics) {
  if (!text) return [];
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const ch of paragraph) { if (line && textWidth(line + ch, 'body', metrics) > width) { lines.push(line); line = ''; } line += ch; }
    lines.push(line);
  }
  return lines;
}
const overlap = (a, b, pad = 0) => a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
const union = rects => ({ x: Math.min(...rects.map(r => r.x)), y: Math.min(...rects.map(r => r.y)),
  w: Math.max(...rects.map(r => r.x + r.w)) - Math.min(...rects.map(r => r.x)), h: Math.max(...rects.map(r => r.y + r.h)) - Math.min(...rects.map(r => r.y)) });
function rectLabel(label) { const [x, y] = pos(label.position), [w, h] = pos(label.size); return { x: x - w / 2, y: -y - h / 2 - 48, w, h: h + 48 }; }
function labelAt(header, body, rect, color = '#7ED3E0') { return { id: '', color, position: `${round(rect.x + rect.w / 2)},${round(-(rect.y + 48 + (rect.h - 48) / 2))}`, size: `${round(rect.w)},${round(rect.h - 48)}`, header, body }; }
function nodeRects(b, metrics) {
  const components = b.components.map(c => {
    const m = metrics.components[c.prefab]; assert.ok(m, c.prefab);
    return { type: 'component', id: c.id, x: c.position.x - m.width / 2, y: -c.position.y - m.height / 2 - 48, w: m.width, h: m.height + 48,
      title: typeName(c), inputs: m.connectorLabels['SimplifiedChinese/inputs'], outputs: m.connectorLabels['SimplifiedChinese/outputs'],
      inputPins: catalog[c.prefab].inputs, outputPins: catalog[c.prefab].outputs };
  });
  for (const [key, prefix, title] of [['inputNode', 'signal_in', '输入'], ['outputNode', 'signal_out', '输出']]) {
    const node = b[key], labels = Array.from({ length: 10 }, (_, i) => node.labels[prefix + i] || (i + ''));
    const w = Math.ceil(116 + 1.25 * Math.max(...labels.map(s => textWidth(s, 'body', metrics))));
    const pins = labels.map((_, i) => prefix + i);
    components.push({ type: 'port', id: key, x: node.position.x - w / 2, y: -node.position.y - 192 - 48, w, h: 432, title,
      inputs: key === 'outputNode' ? labels : [], outputs: key === 'inputNode' ? labels : [],
      inputPins: key === 'outputNode' ? pins : [], outputPins: key === 'inputNode' ? pins : [] });
  }
  return components;
}
function placementNotes(entry, b, groups, nodes) {
  const { meta } = entry;
  const mapId = id => meta.componentMap ? meta.componentMap[id] : id;
  const order = new Map(b.components.map((c, index) => [c.id, index]));
  const rules = new Map(), messages = new Set();
  const actor = id => {
    const group = groups.find(g => g.componentIds.includes(id));
    const node = nodes.find(n => n.id === id);
    const matches = nodes.filter(n => group.componentIds.includes(n.id) && n.title === node.title)
      .sort((a, z) => a.x - z.x || a.y - z.y);
    let position = '';
    if (matches.length > 1) {
      if (matches.length === 2) {
        position = Math.abs(matches[0].x - matches[1].x) < 80
          ? (node === matches[0] ? '上方' : '下方')
          : (node === matches[0] ? '左侧' : '右侧');
      } else position = '从左到右、同列从上到下第' + (matches.indexOf(node) + 1) + '个';
    }
    return '“' + group.header + '”' + position + node.title;
  };
  const before = (a, z, describe = true) => {
    assert.ok(order.get(a) < order.get(z), entry.relative + ' invalid placement note');
    const key = a + ':' + z;
    rules.set(key, { before: a, after: z });
    if (describe) messages.add('先放' + actor(a) + '，再放' + actor(z) + '。');
  };
  const beforeSource = (a, z) => before(mapId(a), mapId(z));
  const byOrder = (a, z) => order.get(a) < order.get(z) ? before(a, z) : before(z, a);
  if (meta.timingSafe) {
    if (/标准对接舱口|自动关门气闸|外海门控制/.test(entry.relative))
      messages.add('状态线使用设备的 state_out，发出默认 0/1。');
    if (meta.refinement === 'buffered-countdown') {
      before(1, 3);
      before(3, 4);
    }
    return { timingRules: [...rules.values()], messages: [...messages] };
  }
  if (meta.generated) {
    const place = b.components.map(c => c.id);
    for (let i = 1; i < place.length; i++) rules.set(place[i - 1], { before: place[i - 1], after: place[i] });
    if (meta.template === 'action') messages.add('先放反应堆，再放电路盒。暂停更新后导入，再恢复运行。');
    if (meta.template === 'load' && meta.index === 7) messages.add('暂停更新后导入，让相位和正弦振荡器一起开始。');
    // Each row contains the complete order for the corresponding stage, or
    // consecutive steps when several stages interleave.
    messages.add('手动搭建时按以下顺序依次放置。');
    let last;
    for (const id of place) {
      const group = groups.find(g => g.componentIds.includes(id));
      const name = actor(id);
      if (last?.group === group && last.text.length + name.length < 126) {
        last.text += ' → ' + name.slice(name.indexOf('”') + 1);
      } else {
        if (last) messages.add(last.text);
        last = { group, text: name };
      }
    }
    if (last) messages.add(last.text);
  } else {
    for (const w of b.wires.filter(w => w.from.target != null && w.to.target != null)) {
      const from = w.from.target, to = w.to.target;
      const reciprocalMemory = w.to.name === 'signal_in' && b.components[order.get(to)].prefab === 'memorycomponent' &&
        b.wires.some(other => other.from.target === to && other.to.target === from);
      if (reciprocalMemory || /^(?:set_output|set_falseoutput|set_input)$/.test(w.to.name)) byOrder(from, to);
    }
    if (meta.notification && /燃料剩余时间/.test(entry.relative))
      for (const pair of [[12, 13], [13, 23], [10, 11], [4, 9], [10, 22], [22, 23]]) beforeSource(...pair);
    if (meta.notification && /植物浇水/.test(entry.relative)) {
      beforeSource(1, 2);
      if (meta.manualPlantFormat !== 'static-table') {
        beforeSource(2, 3);
        if (!/石榴/.test(entry.relative)) { beforeSource(6, 7); beforeSource(7, 17); }
      }
    }
    if (meta.notification && /燃料提示/.test(entry.relative) && !meta.fuelBaselineSnapshot) {
      if (b.components.length === 16) {
        for (const [a, z] of [[0, 3], [3, 4], [4, 5], [8, 9], [11, 12], [12, 13]]) before(a, z, false);
        messages.add('燃料取样与确认先放内存，再按 1.35 秒 → 0.16 秒 → 1.34 秒放置延迟。');
        messages.add('换棒变化提示先放正则，再放左侧串联。');
        messages.add('补充燃料提示按 正则 → 串联 → Wi-Fi 放置。');
      } else {
        for (const pair of [[0, 2], [2, 3], [3, 4]]) before(...pair);
        if (b.components.length === 17) {
          before(12, 13);
          before(13, 14);
          before(7, 8);
        } else {
          before(11, 12);
          before(12, 13);
        }
      }
    }
    if (/聊天栏输出器/.test(entry.relative)) for (const pair of [[1, 2], [3, 5], [5, 6]]) before(...pair);
    if (/理论最优温控反应堆/.test(entry.relative)) {
      const isBackup = /\/backup\//.test(entry.relative);
      const ids = isBackup ? [5, 3] : [10, 9];
      const v = JSON.parse(read(path.join(paths.reports, 'history/saved_simplified/validation.json'))).variants
        .find(v => v.source === entry.relative.replace(/^Blueprints_simplified_blueprints\//, ''));
      byOrder(...ids.map(id => mapId(v.idMap[id])));
    }
    for (const [a, z] of meta.extraTimingPairs || []) beforeSource(a, z);
    if (/^(?:default_docking_hatch|guard_drowner|self_closing_airlock)$/.test(meta.upstream || '') || meta.structuralAudit === 'airlock')
      messages.add('先放舱门、对接舱口及传感器，再放电路盒。');
  }
  const bySender = Map.groupBy(b.wires.filter(w => w.from.target != null && w.to.target != null), w => w.from.target);
  for (const wires of bySender.values()) for (const config of wires.filter(w => /^(?:set_output|set_falseoutput|set_input|lock_state)$/.test(w.to.name))) {
    const trigger = wires.find(w => w.to.target === config.to.target && /^signal_in/.test(w.to.name));
    if (!trigger) continue;
    const [first, second] = [config, trigger].sort((a, z) => b.wires.indexOf(a) - b.wires.indexOf(z));
    messages.add(actor(config.from.target) + '接' + actor(config.to.target) +
      '时，先接 ' + first.to.name + '，再接 ' + second.to.name + '。');
  }
  return { timingRules: [...rules.values()], messages: [...messages] };
}

function previewLabel(label, metrics) {
  const rect = rectLabel(label);
  return { ...rect, type: 'label', color: label.color, header: label.header, lines: wrap(label.body, rect.w - 24, metrics) };
}

function previewEntry(filename, text, metrics, reference = false) {
  const parsed = parseBlueprint(text);
  const imported = new CircuitSimulator(text, { loadMode: 'blueprints' }).blueprint;
  const nodes = nodeRects(imported, metrics);
  const labels = parsed.labels.filter(l => !reference || !/^(Description|Blueprints)$/.test(l.header));
  return {
    preview: (reference ? '原图/' : '') + filename.replace(/^Blueprints_[^/]+\//, '').replace(/\.txt$/, ''),
    objects: [...labels.map(l => previewLabel(l, metrics)), ...nodes],
    wires: diagrams.wirePaths(imported, nodes),
  };
}

function annotate(entry, metrics) {
  const b = parseBlueprint(entry.text), original = functional(b, false);
  const beforeImport = new CircuitSimulator(entry.text, { loadMode: 'blueprints' });
  if (entry.meta.original || entry.meta.localCopy) {
    return { text: entry.text, objects: [], groups: [], timingRules: [], graphSha256: semanticHash(entry.text),
      importedWires: beforeImport.blueprint.wires.length, labels: b.labels.length, components: b.components.length, wires: b.wires.length,
      playerTexts: b.labels.map(l => l.header + '\n' + l.body) };
  }
  words.labelPorts(b, entry.meta);
  const nodes = nodeRects(b, metrics);
  const groups = diagrams.arrange(b, entry.meta, {
    nodes, wrap: (text, width) => wrap(text, width, metrics), width: text => textWidth(text, 'header', metrics),
    bodyWidth: text => textWidth(text, 'body', metrics),
  });
  diagrams.colorGeneratedWires(b, entry.meta, groups);
  const bounds = union([...nodes, ...groups.map(g => g.rect)]);
  const note = words.notes(entry.meta), palette = diagrams.palette;
  const all = groups.map(g => labelAt(g.header, g.body, g.rect, g.color));
  const cards = [];
  const makeCard = (title, body, x, y, width, color) => {
    const w = Math.max(width, textWidth(title, 'header', metrics) + 28);
    const h = 48 + 24 + wrap(body, w - 24, metrics).length * 24;
    const rect = { x, y, w, h };
    all.push(labelAt(title, body, rect, color));
    cards.push(rect);
    return rect;
  };
  const installWidth = Math.max(720, Math.min(1020, bounds.w * .43));
  const credits = [...new Set(b.labels.filter(l => l.header === 'Description').flatMap(l => l.body.match(/云闪|露卡|Lammert/g) || []))];
  const combineSettings = !!note.extra && bounds.w < 1780;
  const installText = [note.body, combineSettings ? note.extra : '', credits.length ? '设计 ' + credits.join('、') : ''].filter(Boolean).join('\n');
  const settingsWidth = 820;
  const lineCount = Math.max(wrap(installText, installWidth - 24, metrics).length,
    combineSettings ? 0 : wrap(note.extra || '', settingsWidth - 24, metrics).length);
  const title = makeCard(note.title, installText, bounds.x, bounds.y - 148 - lineCount * 24, installWidth, palette.output);
  // Align the tops of related settings beside the installation card.
  if (note.extra && !combineSettings) {
    const layout = entry.meta.manualPlant ? '植物参数设置' : /手动校准/.test(note.extra) ? '手动校准' : '使用与设置';
    makeCard(layout, note.extra, title.x + title.w + 48, title.y, settingsWidth, palette.setting);
  }
  const settings = [...(note.extraCards || []), ...(entry.meta.additionalCards || [])];
  if (settings.length) {
    let x = bounds.x;
    for (const card of settings) {
      const rect = makeCard(card.header, card.body, x, bounds.y + bounds.h + 76, 940, palette.setting);
      x += rect.w + 48;
    }
  }
  if (note.cards?.length) {
    const group = groups.find(g => g.componentIds.includes(entry.meta.componentMap
      ? entry.meta.componentMap[note.parameterComponent] : note.parameterComponent));
    assert.ok(group, entry.relative + ' missing setting group');
    const y = Math.max(bounds.y + bounds.h + 76, ...cards.map(c => c.y + c.h + 40));
    const rowWidth = note.cards.length * 650 + (note.cards.length - 1) * 36;
    let x = Math.max(bounds.x, Math.min(group.rect.x, bounds.x + bounds.w - rowWidth));
    for (const card of note.cards) {
      const rect = makeCard(card.header, card.body, x, y, 650, palette.setting);
      x += rect.w + 36;
    }
  }

  const { timingRules, messages } = placementNotes(entry, b, groups, nodes);
  if (messages.length) {
    const chunks = [];
    let text = '';
    for (const line of messages) {
      if (text.length + line.length + 1 > 240) { chunks.push(text); text = ''; }
      text = text ? text + '\n' + line : line;
    }
    if (text) chunks.push(text);
    const columns = Math.min(3, Math.max(1, Math.floor((bounds.w + 48) / 1000)));
    const width = Math.max(910, Math.min(1190, (bounds.w - (columns - 1) * 48) / columns));
    let top = Math.max(bounds.y + bounds.h + 76, ...cards.map(c => c.y + c.h + 42));
    let bottom = top;
    chunks.forEach((chunk, i) => {
      const header = '放置与接线顺序' + (chunks.length > 1 ? ' ' + (i + 1) : '');
      const rect = makeCard(header, chunk, bounds.x + i % columns * (width + 48), top, width, palette.timing);
      bottom = Math.max(bottom, rect.y + rect.h + 36);
      if ((i + 1) % columns === 0) top = bottom;
    });
  }

  b.labels = all.map((l, i) => ({ ...l, id: String(i) }));
  for (const l of b.labels) {
    assert.ok(l.header.length <= 255 && l.body.length <= 255, entry.relative + ' label too long');
    assert.ok(pos(l.position).every(p => Math.abs(p) <= 4096), entry.relative + ' label outside playable area');
  }
  const objects = [...b.labels.map(l => previewLabel(l, metrics)), ...nodeRects(b, metrics)];
  const placedNodes = objects.filter(o => o.type !== 'label');
  for (const n of placedNodes) {
    assert.ok(n.x >= -4096 && n.x + n.w <= 4096 && n.y >= -4096 && n.y + n.h <= 4096, entry.relative + ' component outside playable area');
    assert.ok(!placedNodes.some(other => n !== other && overlap(n, other, 8)), entry.relative + ' overlapping components');
    assert.ok(!cards.some(card => overlap(n, card, 8)), entry.relative + ' note covering a component');
  }
  for (const card of cards) assert.ok(!cards.some(other => card !== other && overlap(card, other, 8)), entry.relative + ' overlapping notes');
  for (const g of groups) for (const n of placedNodes) {
    if (g.componentIds.includes(n.id)) {
      assert.ok(n.x >= g.rect.x && n.y >= g.rect.y + 48 && n.x + n.w <= g.rect.x + g.rect.w && n.y + n.h <= g.rect.y + g.rect.h,
        entry.relative + ' incomplete frame ' + g.header);
    } else assert.ok(!overlap(n, g.rect, 4), entry.relative + ' unrelated node in ' + g.header);
  }
  const text = writeBlueprint(b);
  assert.deepEqual(functional(parseBlueprint(text), false), original, entry.relative + ' functional edit');
  const afterImport = new CircuitSimulator(text, { loadMode: 'blueprints' });
  assert.deepEqual(functional(afterImport.blueprint, false), functional(beforeImport.blueprint, false), entry.relative + ' import changed');
  return { text, objects, groups, timingRules, graphSha256: semanticHash(text), importedWires: afterImport.blueprint.wires.length,
    labels: b.labels.length, components: b.components.length, wires: b.wires.length, playerTexts: b.labels.map(l => l.header + '\n' + l.body) };
}
function prune(keep, removable) {
  const library = path.resolve(paths.root);
  for (const f of walk(library)) {
    const absolute = path.resolve(f); assert.ok(absolute.startsWith(library + path.sep));
    if (!keep.has(absolute)) { assert.ok(removable.has(absolute), 'Unrecognized file retained: ' + absolute); fs.unlinkSync(absolute); }
  }
  const removeEmpty = dir => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) {
      const child = path.resolve(dir, e.name); assert.ok(child.startsWith(library + path.sep)); removeEmpty(child);
      if (!fs.readdirSync(child).length) fs.rmdirSync(child);
    }
  }; removeEmpty(library);
}
function main(args = process.argv.slice(2)) {
  assert.ok(args.every(a => ['--check', '--render'].includes(a)));
  prepare();
  const previousFile = path.join(paths.reports, 'organization.json');
  const previous = fs.existsSync(previousFile) ? JSON.parse(read(previousFile)) : null;
  const removable = new Set([...walk(snapshot).map(f => path.resolve(paths.root, path.relative(snapshot, f))), ...(previous?.files || []).map(f => path.resolve(paths.root, f.filename))]);
  const metrics = JSON.parse(read(metricsFile)), { entries, omissions } = plan(), keep = new Set(), files = [];
  const layouts = entries.map(entry => ({ entry, result: annotate(entry, metrics) }));
  for (const { entry: e, result } of layouts) {
    const destination = path.join(paths.root, e.relative);
    if (args.includes('--check')) assert.equal(read(destination), result.text, e.relative);
    else if (!fs.existsSync(destination) || read(destination) !== result.text) write(destination, result.text);
    keep.add(path.resolve(destination));
    files.push({ filename: e.relative, source: e.source, sourceSha256: e.sourceSha256, sha256: hash(result.text), graphSha256: result.graphSha256, circuitSha256: circuitHash(result.text),
      components: result.components, wires: result.wires, importedWires: result.importedWires, labels: result.labels, meta: e.meta,
      groups: result.groups, timingRules: result.timingRules, objects: result.objects, playerTexts: result.playerTexts });
  }
  if (args.includes('--check')) assert.deepEqual(walk(paths.root).map(f => path.resolve(f)).sort(), [...keep].sort());
  else prune(keep, removable);
  const summary = { originals: files.filter(f => f.meta.original).length, simplified: files.filter(f => f.meta.simplified).length, blueprints: files.length,
    originalBytesPreserved: files.filter(f => f.meta.original && f.sha256 === f.sourceSha256).length,
    labels: files.reduce((n, f) => n + f.labels, 0), framedGroups: files.reduce((n, f) => n + f.groups.length, 0), functionalChanges: 0 };
  const report = { generatedAt: new Date().toISOString(), summary, sourceGeometry: metricsFile, omissions,
    retainedVariants: [{ files: ['反应堆/航行自适应超频反应堆.txt', '反应堆/航行自适应超频反应堆_标准引擎信号版.txt'], reason: '阈值由内存或比较器固定值提供，两种接法的首次比较时点不同。' },
      { files: ['backup/[WIP]新型温控反应堆 - 副本.txt', 'backup/[WIP]新型温控反应堆2.txt'], reason: '组件创建顺序与反馈更新时间不同。' }], files };
  if (!args.includes('--check')) write(path.join(paths.reports, 'organization.json'), JSON.stringify(report, null, 2));
  if (args.includes('--render')) {
    render(entries.map(e => ({ ...e, text: read(path.join(paths.root, e.relative)) })), metrics);
  }
  console.log(JSON.stringify(summary)); return report;
}
function render(entries, metrics) {
  const references = /\/(?:LK温控反应堆|LK温控-省油双模反应堆|反应堆燃料提示|省油公式堆|植物浇水计时器)\.txt$/;
  const files = entries.filter(e => e.meta.simplified || (e.meta.original && references.test(e.relative)))
    .map(e => previewEntry(e.relative, e.text, metrics, !!e.meta.original));
  const sheet = path.join(cache, 'preview.json');
  write(sheet, JSON.stringify({ files }));
  const game = process.env.BAROTRAUMA_DIR || 'F:/Game/Steam/steamapps/common/Barotrauma';
  const r = spawnSync('python', [path.join(__dirname, 'blueprint-layout.py'), 'render', game, sheet, path.join(cache, 'previews')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}
if (require.main === module) main();
module.exports = { main, plan, annotate, render, semanticHash, circuitHash, functional, paths };
