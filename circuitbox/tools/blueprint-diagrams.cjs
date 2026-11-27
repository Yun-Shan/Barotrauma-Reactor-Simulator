'use strict';

const assert = require('node:assert/strict');

const palette = { signal: '#7ED3E0', setting: '#3296FA', output: '#56D368', timing: '#FFCC66' };
const group = (header, columns, style = 'signal', body = '') => ({ header, columns, color: palette[style], body });

// Each band is read left to right. A column lists its components from top to
// bottom. These are positions on the canvas, independent of the import order.
const controls = [
  [[group('按负载设置涡轮', [[1, 0]], 'setting', '内存填额定功率 ÷ 100。'),
    group('省油裂变公式', [[3, 2], 4], 'output')]],
  [[group('额定功率标定', [0], 'setting', '内存填额定功率 ÷ 50，同时设定满涡轮。')],
   [group('按负载计算目标温度', [1, 2]), group('计算裂变率', [[4, 3], 5], 'output')]],
  [[group('负载目标与温差', [[1, 0], [2, 4], 3]),
    group('温差与变化趋势', [[5, 6], [8, 7]])],
   [group('温控裂变率', [[9, 13], [10, 12], 11, 14], 'output', '内存把涡轮固定在 100%。')]],
  [[group('估计温度与功率的比例', [0, 1, 2], 'setting'),
    group('按温差调节', [3, [5, 4], 9]),
    group('燃料适配与裂变输出', [[6, 7, 8], 10, 11, 12], 'output')]],
  [[group('预测负载所需温度', [2, 3, 4, 5]),
    group('限制温度变化率', [[0, 6], 7, 8], 'timing')],
   [group('识别负载上升', [[12, 9], [13, 10], 11], 'setting', '结合负载变化与燃料热值选择响应速度。'),
    group('动态响应', [[1, 14], [15, 17], [16, 18], 19]),
    group('保护与输出', [[20, 22, 21], 23, 24, 25], 'output')]],
  [[group('估计负载目标温度', [1, 2, 3], 'setting'),
    group('温差与负载趋势', [[0, 5], [8, 4], [9, 6], 7])],
   [group('限制预测调节量', [[10], 11, 12, [13, 14], 15, [16, 17], 18]),
    group('高温保护与输出', [[19, 21, 20], 22, 23, 24], 'output')]]
];

const backupNew = [
  [group('温度与功率比例', [0, 28, [1], 2], 'setting'),
   group('负载预测与上下限', [[5], [6, 3, 4], [11, 7, 9], [8, 10], 12], 'timing')],
  [group('功率与温度反馈', [[25], [26, 27], [13, 16], [14, 17], [15, 18], 19, 20]),
   group('按热值设置裂变', [[21, 22], 23, 24], 'output')]
];
const theory = {
  backup: [[group('负载需求温度', [0, 1, 4], 'setting'),
    group('温差与上一轮目标', [[5, 3], 8, 16, [6, 7], 9, 10], 'timing'),
    group('预测范围与目标选择', [[18, 21], [19, 22], [20, 23], 17])],
  [group('单帧插值温度', [[11, 12], 13, 14, [2], 15]),
   group('涡轮消耗与裂变输出', [[24, 26], [25, 27, 29], 28], 'output')]],
  current: [[group('负载需求温度', [0, 3, 10], 'setting'),
    group('温差与上一轮目标', [[6, 9, 11], [13, 12], 23, 14, [15, 25]], 'timing'),
    group('预测范围与目标选择', [[28, 21], [26, 29], [27, 30, 22], 24, 1])],
  [group('单帧插值温度', [[2, 4, 17], [7, 18], [8, 16], 19, [5], 20]),
   group('涡轮消耗与裂变输出', [[31, 33], [32, 34, 36], 35], 'output')]]
};

function overclock(meta) {
  const ratio = meta.upstream === 'overclock_reactor' ? [[11], 10]
    : meta.fixedSpeedThreshold ? [12, 11, 10] : meta.decimal ? [11, 10] : [[12, 13], 11, 10];
  return [[group(meta.upstream === 'overclock_reactor' ? '目标电压倍率' : '航行与停船倍率', ratio, 'setting'),
    group('功率差与温度反馈', [[0, 2], 1, 3])],
  [group('燃料适配与发电输出', [[5, 7], 4, 6, 8, 9], 'output')]];
}

const waves = [
  group('正弦 → 负载百分比', [[0, 1], 2, 3], 'output'),
  group('正弦 → 负载百分比', [[0, 1], 2, 3], 'output'),
  group('正弦比较与方波输出', [0, 1], 'output'),
  group('正弦 → 振幅与偏置', [[0, 1], [2, 3], 4], 'output'),
  group('反正弦整形 → 振幅与偏置', [0, [1, 2], [3, 4], 5], 'output'),
  group('正锯齿整形与百分比输出', [0, 1, [2, 3], [4, 5], 6], 'output'),
  group('反锯齿整形与百分比输出', [0, 1, [2, 4], [5, 3], 6], 'output')
];
const mixed = {
  ordered: [[group('50 秒相位与波段选择', [0, 3, [5, 4], [6, 7]], 'setting'),
    group('首尾平滑段与振荡幅度', [[1, 10, 2], [8, 15], [9, 16, 17], [11, 18], [13, 19], [14, 20]]),
    group('合成负载百分比', [[21, 22], 23, 24], 'output')],
  [group('中段正弦振荡', [12], 'signal')]],
  buffered: [[group('相位与基础三角波', [[0, 2], 3, 4, [5, 6], 7], 'setting'),
    group('首尾平滑修正', [[8, 10, 1], [11, 9, 13], [12, 14], [15, 17], 18]),
    group('合成为负载百分比', [[24, 25], 26], 'output')],
  [group('中段振幅与正弦修正', [[16, 19, 21], 20, 22, 23])]]
};

const plants = {
  automatic: [[group('按钮轮选植物', [[16, 14], 19, 15], 'setting', '输入 8 循环选择花盆里的植物。'),
    group('干湿消耗与剩余寿命', [[18, 0, 12], [8, 10], 9], 'timing'),
    group('输出植物名与剩余秒数', [[17, 11], 13], 'output')],
  [group('浇水提示', [[5, 7], [6, 2], 1, 3, 4], 'output', '此处的 Wi-Fi 频道与耳机一致。')]],
  pomegranate: [[group('按水位扣水', [[10, 0, 8], [4, 6], 5], 'timing', '浇水后按输入 7 重置。'),
    group('剩余秒数与浇水提示', [7, [9, 2], 1, 3], 'output', '此处的 Wi-Fi 频道与耳机一致。')]],
  manual: [[group('每秒扣水与浇水重置', [[0, 8], [4, 6], 5], 'timing'),
    group('植物参数与提示查表', [[7, 10], [2, 9], 11], 'setting', '串联的分隔符保存所选植物的整行参数。'),
    group('浇水提示', [1, 3], 'output', '此处的 Wi-Fi 频道与耳机一致。')]],
  pomegranateBuffered: [
    [group('水位取样与每秒扣水量', [14, 13, [0, 11], [15, 12], 4], 'timing'),
     group('浇水重置与剩余寿命', [8, [17, 18, 19], 16, [5, 6]], 'setting')],
    [group('同步水位与提示', [20, 21, [22, 23]]),
     group('剩余秒数与浇水提示', [10, 7, [2, 9], 1, 24, 3], 'output', '此处的 Wi-Fi 频道与耳机一致。')]
  ],
  manualBuffered: [
    [group('按水位采样计时', [14, 13, [0, 11], [15, 12]], 'timing'),
     group('植物参数与提示查表', [16, 17, [9, 10]], 'setting', '将所选植物的整行参数填入串联的分隔符。'),
     group('计算本次扣水量', [18, 19])],
    [group('浇水重置与剩余寿命', [7, [21, 22, 23], 20, [4, 5]], 'timing'),
     group('剩余秒数与浇水提示', [6, [2, 8], 1, 28, 3], 'output', '此处的 Wi-Fi 频道与耳机一致。')],
    [group('同步水位与提示', [24, 25, [26, 27]])]
  ],
  buffered: [[group('按钮轮选植物', [[21, 13], 17, 14], 'setting', '输入 8 循环选择花盆里的植物。'),
    group('每 60 次采样扣水', [[22, 23, 24], [25, 26], [20, 18], 0, [19, 27], 28, 29], 'timing')],
   [group('进出水与切换提示', [[34, 38], 35, [36, 37]], 'timing'),
    group('重置与寿命提交', [[11], [31, 32, 33], [30, 9], 8], 'timing'),
    group('植物名与剩余秒数', [[15, 16], [7, 10], 12], 'output')],
  [group('浇水提示', [[5, 6], 2, 1, 3, 39, 4], 'output', '此处的 Wi-Fi 频道与耳机一致。')]]
};

function fuelNotice(meta, count) {
  const safe = meta.timingSafe;
  const changeText = '燃料差值的绝对值大于 5 个百分点时发送。';
  const samplingText = '0.16 秒用于 1% 取样，1.34 秒形成提示，1.35 秒确认新基准。';
  if (meta.fuelBaselineSnapshot) return [
    [group('燃料取样与确认', [[4], [2, 3], 0, [16, 5]], 'timing', samplingText + '\n0.04 秒延迟给换棒提示保留旧基准。'),
     group('换棒变化提示', [9, 8, 1, 6, 10], 'output', changeText)],
    [group('补充燃料提示', [[12, 7], 11, 13], 'output', '串联的分隔符保存各档提示。')],
    [group('燃料棒数量提示', [14, 15], 'output', '补满 4 棒后重新待命。')]
  ];
  if (!safe && count === 16) return [
    [group('燃料取样与确认', [[4], [2, 3], [0, 5]], 'timing', samplingText),
     group('换棒变化提示', [9, 8, 1, 6, 10], 'output', changeText)],
    [group('补充燃料提示', [[12, 7], 11, 13], 'output', '串联的分隔符保存各档提示。')],
    [group('燃料棒数量提示', [14, 15], 'output')]
  ];
  if (safe && count === 18) return [
    [group('燃料取样与确认', [[4], [2, 3, 17], [0, 5]], 'timing', samplingText),
     group('换棒变化提示', [8, 13, 14, 1, 6, 9], 'output', changeText)],
    [group('补充燃料提示', [[11, 7], 10, 12], 'output', '串联的分隔符保存各档提示。')],
    [group('燃料棒数量提示', [15, 16], 'output')]
  ];
  if (!safe && count === 17) return [
    [group('燃料变化与 1.2 秒稳定等待', [3, [2, 0], [11, 10], 4], 'timing'),
     group('换棒变化提示', [8, 7, 1, 5, 9], 'output', changeText)],
    [group('燃料棒数量提示', [15, 16], 'output'),
     group('补充燃料提示', [[6], 13, 12, 14], 'output', '串联的分隔符保存各档提示。')]
  ];
  if (safe && count === 20) return [
    [group('燃料变化与 1.2 秒稳定等待', [[3, 18], [2, 0], [10, 9], [4, 19]], 'timing'),
     group('换棒变化提示', [7, 14, 15, 1, 5, 8], 'output', changeText)],
    [group('燃料棒数量提示', [16, 17], 'output'),
     group('补充燃料提示', [[6], 12, 11, 13], 'output', '串联的分隔符保存各档提示。')]
  ];
  return [[group('燃料变化与 1.2 秒稳定等待', [[3, ...(safe ? [20] : [])], [2, 0], [10, 9], [4, ...(safe ? [21] : [])]], 'timing'),
    group('换棒变化提示', [[14, 7], [15, 16], 17, 1, 5, 8], 'output', changeText)],
  [group('燃料棒数量提示', [18, 19], 'output'),
   group('补充燃料提示', [[6], 12, 11, 13], 'output', '串联的分隔符保存各档提示。')]];
}

function compactBands(bands, removed) {
  return bands.map(band => band.map(def => ({
    ...def,
    columns: def.columns.map(column => [column].flat().filter(id => !removed.includes(id))
      .map(id => id - removed.filter(other => other < id).length)).filter(column => column.length),
  })));
}

const fuelTime = [
  [[group('燃料变化取样', [[1], 0, 3, [2, 4]], 'timing'),
    group('有效间隔', [[7, 22], 8, 13, 12])],
   [group('累计时间与样本数', [[5, 9], [6, 10], 11], 'setting'),
    group('剩余燃料时间', [[21, 19], 20, 14, [15, 16], [17, 23], 18], 'output')]],
  [[group('稳定后锁存本次燃料', [[1], 0, 3, 21, 2, [26, 27]], 'timing'),
    group('验证采样间隔', [[22, 19], 6, [24, 25], 23, [10, 28], 29])],
   [group('累计时间与样本数', [[4, 7], [30, 8], 5, 9], 'setting'),
    group('剩余燃料时间', [[18, 16], 17, 11, [12, 13], [14, 20], 15], 'output')]]
];

function airlock(meta) {
  const safe = meta.timingSafe;
  if (meta.upstream === 'default_docking_hatch') return [
    [group('发起对接与分离', [[0, 1], 3], 'timing'), group('分离前关门', [2], 'output')],
    [safe ? group('对接后开门', [[4, 5, 6], [8, 7], 9, 10], 'output') : group('对接后开门', [[5], 4, 6], 'output')]
  ];
  const guard = meta.upstream === 'guard_drowner';
  const open = guard ? [0, 1] : [0], sea = guard ? [2, 3, ...(safe ? [11] : []), 4] : [1, 2, ...(safe ? [5] : []), 3];
  const split = guard ? safe ? [14, 5] : [5] : safe ? [6, 4] : [4];
  const openDoor = group('对接后开门', open, 'output');
  const closeAtSea = group('航行中延时关门', [[sea[0], sea[1]], ...sea.slice(2)], 'timing');
  const undock = group('分离后关门', split, 'output');
  const bands = [[openDoor], [closeAtSea], [undock]];
  if (guard) bands.push([group('外海门与排水模式', [[6, 7, 8], [9], ...(safe ? [12, 10, 13] : [10])], 'setting')]);
  return bands;
}

function bandsFor(meta, count) {
  const name = meta.relative;
  if (meta.template === 'action') return controls[meta.index];
  if (meta.template === 'load') return meta.index === 7 ? (meta.timingSafe ? mixed.buffered : mixed.ordered) : [[waves[meta.index]]];
  if (/新型温控反应堆/.test(name)) return backupNew;
  if (/理论最优温控反应堆/.test(name)) {
    if (/\/backup\//.test(name)) return theory.backup;
    if (meta.refinement !== 'forecast-maximum') return theory.current;
    const reduced = compactBands(theory.current, [30]);
    reduced[0][2].body = '升温取较低值，降温取较高值。';
    return reduced;
  }
  if (/燃料剩余时间/.test(name)) return fuelTime[Number(!!meta.timingSafe)];
  if (/燃料提示/.test(name)) return fuelNotice(meta, count);
  if (meta.manualPlant) return meta.timingSafe ? plants.manualBuffered : plants.manual;
  if (/植物浇水/.test(name)) {
    if (/石榴/.test(name)) return meta.timingSafe ? plants.pomegranateBuffered : plants.pomegranate;
    if (!meta.timingSafe) return plants.automatic;
    return count === 39 ? compactBands(plants.buffered, [36]) : plants.buffered;
  }
  if (/超频反应堆/.test(name)) return overclock(meta);
  if (/聊天栏输出器/.test(name)) return [[
    group('接收并缓存消息', [8, 0, [2, 4]], 'setting'),
    group('按节奏取出消息', [[6], 3, [1, 5]], 'timing'),
    group('转发到聊天栏', [7], 'output')]];
  if (/自动气闸控制器/.test(name)) return [[
    group('舱内外传感器与对接状态', [[0, 12], 1], 'output')],
  [group('内外按钮与手动开门', [[5, 10], 2, [4, 3]], 'setting'),
   group('恢复传感器控制', [[6, 11], [7, 8], 9], 'timing')]];
  if (/标准对接舱口|外海门控制|自动关门气闸/.test(name)) {
    const removed = meta.timingSafe ? ({
      default_docking_hatch: count === 10 ? [5] : [],
      guard_drowner: count === 13 ? [3, 13] : [],
      self_closing_airlock: count === 6 ? [2] : [],
    }[meta.upstream] || []) : [];
    return removed.length ? compactBands(airlock(meta), removed) : airlock(meta);
  }
  if (/低耐久闪灯/.test(name)) return meta.timingSafe ? [
    [group('共用闪灯时钟', [0, [1, 2]], 'setting')],
    [group('同编号输入 → 同编号灯', [[3, 4, 5, 6, 7, 8, 9, 10, 11, 12]], 'output')]
  ] : [[group('轮询耐久与分发闪灯', [[2, 3], [0, 1], 4], 'output')]];
  if (/压载舱植物/.test(name)) return [[group('灯光与排水状态', [[0, 3, 4], 2], 'output'),
    group('导航控制与排水开关', [5, 1], 'setting', '开关置 0 时排水。')]];
  if (/倒计时/.test(name)) {
    if (count === 5) return [[group('按钮重置', [0], 'setting', '检查器填起始秒数加 1。'),
      group('每秒递减', [[2, 1], [4, 3]], 'timing')]];
    return [[group('按钮重置与秒数', [[0, 1]], 'setting', '检查器填起始秒数加 1。'),
      group('每秒递减并提交', count === 7 ? [2, 6, 3, [4, 5]] : [[2], [5, 7], 3, [4, 6]], 'timing')]];
  }
  if (/自动放电线圈/.test(name)) return [[group('传感器门控与放电', [[1, 0], 2], 'output')]];
  if (/两路加法/.test(name)) return [[group('两路数值相加', [0], 'output')]];
  if (/袋鼠号/.test(name)) return [[group('恒压与超压切换', [[1, 9], 0], 'setting')],
    [group('计算低压电网分配比例', [[2, 3], [4, 10], 6, [5, 8], 7], 'output', '分配器按 5% 取档。')]];
  if (/低压电网/.test(name)) return [[group('低压电网比例与偏差', [[4, 0], [1, 5], 2], 'setting', '常用目标值为 0.51。'),
    group('充电速度积分', [[3, 6]], 'output', '加法器的结果下限控制最低充电速率。')]];
  assert.fail('Missing diagram for ' + name);
}

const componentGap = 72;
const groupGap = 96;
const rowGap = 116;
const margin = 26;

function pin(node, name, output) {
  const names = output ? node.outputPins : node.inputPins;
  const index = names.indexOf(name);
  assert.ok(index >= 0, node.title + ' has no ' + name);
  return [output ? node.x + node.w + 8 : node.x - 8,
    node.y + 48 + (node.h - 48) / 2 + 32 * (index + .5 - names.length / 2)];
}

function wirePath(wire, byId) {
  const { id, from, to, prefab } = wire;
  const bezier = (a, b, c, t) => (1 - t) ** 2 * a + 2 * (1 - t) * t * b + t ** 2 * c;
  const start = from.target ?? 'inputNode', end = to.target ?? 'outputNode';
  const a = pin(byId.get(start), from.name, true), z = pin(byId.get(end), to.name, false);
  // CircuitBoxWireRenderer joins two quadratic curves. Backward wires
  // leave each connector horizontally and turn at the middle height.
  const backward = z[0] - a[0] <= 32;
  const midX = (a[0] + z[0]) / 2, midY = (a[1] + z[1]) / 2;
  const first = backward ? [a[0] + 16, a[1]] : a;
  const last = backward ? [z[0] - 16, z[1]] : z;
  const controlA = backward ? [first[0], midY] : [midX, a[1]];
  const controlZ = backward ? [last[0], midY] : [midX, z[1]];
  const mid = [midX, midY], points = [a];
  for (const [begin, control, finish] of [[first, controlA, mid], [mid, controlZ, last]]) {
    for (let i = 0; i <= 9; i++) points.push(begin.map((p, axis) => bezier(p, control[axis], finish[axis], i / 9)));
  }
  points.push(z);
  return { id, start, end, prefab, points };
}

function wirePaths(blueprint, nodes) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  return blueprint.wires.map(wire => wirePath(wire, byId));
}

// Length inside a rectangle, using the same segments drawn by the preview.
function coveredLength(points, rect, padding = 0) {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const first = points[i - 1], last = points[i];
    let entrance = 0, exit = 1;
    for (let axis = 0; axis < 2; axis++) {
      const lo = (axis === 0 ? rect.x : rect.y) - padding;
      const hi = lo + (axis === 0 ? rect.w : rect.h) + 2 * padding;
      const delta = last[axis] - first[axis];
      if (delta === 0) {
        if (first[axis] < lo || first[axis] > hi) exit = -1;
        continue;
      }
      const min = (lo - first[axis]) / delta, max = (hi - first[axis]) / delta;
      entrance = Math.max(entrance, Math.min(min, max));
      exit = Math.min(exit, Math.max(min, max));
    }
    if (exit > entrance) length += (exit - entrance) * Math.hypot(last[0] - first[0], last[1] - first[1]);
  }
  return length;
}

function subjectObstructions(path, nodes) {
  const bounds = path.points.reduce((r, [x, y]) => ({
    xmin: Math.min(r.xmin, x), xmax: Math.max(r.xmax, x), ymin: Math.min(r.ymin, y), ymax: Math.max(r.ymax, y),
  }), { xmin: Infinity, xmax: -Infinity, ymin: Infinity, ymax: -Infinity });
  return nodes.filter(n => n.id !== path.start && n.id !== path.end &&
    n.x < bounds.xmax + 5 && n.x + n.w > bounds.xmin - 5 &&
    n.y < bounds.ymax + 5 && n.y + n.h > bounds.ymin - 5)
    .map(n => coveredLength(path.points, n, 5)).filter(n => n > 0);
}

function routeScore(blueprint, nodes, names, wires = blueprint.wires) {
  return wires.reduce((cost, wire) => {
    const path = wirePath(wire, nodes), a = path.points[0], z = path.points.at(-1);
    const blocked = subjectObstructions(path, [...nodes.values()]);
    const textCost = names.reduce((sum, n) => {
      const length = coveredLength(path.points, n, 4);
      return sum + (length > 0 ? 3 + length / 40 : 0);
    }, 0);
    return cost + (Math.abs(z[0] - a[0]) + Math.abs(z[1] - a[1])) / 900 +
      blocked.reduce((sum, length) => sum + 9 + length / 80, 0) + textCost;
  }, 0);
}

function improveRoutes(blueprint, nodes, bands, groups, geometry, fitPorts) {
  const names = () => groups.flatMap(({ rect, header, lines }) => [
    { x: rect.x + 8, y: rect.y + 8, w: geometry.width(header), h: 32 },
    ...lines.map((line, i) => ({ x: rect.x + 8, y: rect.y + 56 + i * 24, w: geometry.bodyWidth(line), h: 18 })),
  ]);
  const maxRight = Math.max(...bands.map(b => b.right));
  function choose(candidates, update, evaluate) {
    let best = candidates[0], score = evaluate();
    for (const candidate of candidates.slice(1)) {
      update(candidate);
      const next = evaluate();
      if (next + .001 < score) { best = candidate; score = next; }
    }
    update(best);
  }
  for (const band of bands.filter(b => b.right < maxRight - 96)) {
    const span = maxRight - band.right;
    choose([0, .25, .5, .75, 1].map(n => Math.round(span * n)), x => {
      const dx = x - band.offset;
      band.offset = x;
      for (const g of band.groups) {
        g.rect.x += dx;
        for (const id of g.componentIds) nodes.get(id).x += dx;
      }
      fitPorts();
    }, () => routeScore(blueprint, nodes, names()));
  }
  for (const g of groups) {
    for (const column of g.columns) {
      const slack = Math.round(g.rect.y + g.rect.h - margin - Math.max(...column.map(n => n.y + n.h)));
      const offsets = slack < 28 ? [0] : [0, .25, .5, .75, 1].map(n => Math.round(slack * n));
      // Keep channel stacks and pairs of like components in their named order.
      const orders = column.length === 2 && column[0].title !== column[1].title ? [column, column.toReversed()] : [column];
      const placements = orders.flatMap(order => offsets.map(offset => ({ order, offset })));
      if (placements.length === 1) continue;
      const start = column[0].y;
      choose(placements, ({ order, offset }) => {
        let y = start + offset;
        for (const node of order) { node.y = y; y += node.h + componentGap; }
        fitPorts();
      }, () => routeScore(blueprint, nodes, names()));
    }
  }
  // Fit the edge rails against the actual pin rows, including wires
  // that pass straight between input and output.
  for (const id of ['inputNode', 'outputNode']) {
    const node = nodes.get(id), y = node.y;
    const portWires = blueprint.wires.filter(w => w[id === 'inputNode' ? 'from' : 'to'].target === null);
    if (portWires.length) choose([0, -64, 64, -128, 128, -256, 256, -384, 384].map(d => y + d), top => { node.y = top; },
      () => routeScore(blueprint, nodes, names(), portWires));
  }
  if (blueprint.wires.some(w => w.from.target == null && w.to.target == null)) {
    const terminals = [nodes.get('inputNode'), nodes.get('outputNode')];
    const start = terminals.map(node => node.y);
    const external = blueprint.wires.filter(w => w.from.target == null || w.to.target == null);
    choose([0, -128, 128, -256, 256, -384, 384], offset => {
      terminals.forEach((node, i) => { node.y = start[i] + offset; });
    }, () => routeScore(blueprint, nodes, names(), external));
  }
  for (const { rect } of groups) {
    const originalTop = rect.y, originalHeight = rect.h;
    choose([0, 16, 32, 48], rise => {
      rect.y = originalTop - rise;
      rect.h = originalHeight + rise;
    }, () => routeScore(blueprint, nodes, names()));
  }
}

function arrange(blueprint, meta, geometry) {
  const bands = bandsFor(meta, blueprint.components.length);
  const nodes = new Map(geometry.nodes.map(node => [node.id, node]));
  const groups = [];
  const placedBands = [];
  const seen = new Set();
  let y = 0;
  for (const band of bands) {
    const firstGroup = groups.length;
    let x = 0, bandBottom = y;
    for (const definition of band) {
      const { header, color, body } = definition;
      let left = x + margin, bottom = y;
      const columns = definition.columns.map(value => [value].flat().map(id => {
        assert.ok(nodes.has(id) && !seen.has(id), meta.relative + ' duplicate or missing component ' + id);
        seen.add(id);
        return nodes.get(id);
      }));
      const lineWidth = Math.max(320, definition.columns.length * 335);
      const lines = geometry.wrap(body, lineWidth - 24);
      const lead = 48 + (body ? 18 + lines.length * 24 : 0);
      for (const column of columns) {
        const width = Math.max(...column.map(node => node.w));
        let top = y + lead + margin;
        for (const node of column) {
          node.x = left + (width - node.w) / 2;
          node.y = top;
          top += node.h + componentGap;
          bottom = Math.max(bottom, top - componentGap + margin);
        }
        left += width + componentGap;
      }
      const rect = { x, y, w: Math.max(left - x - componentGap + margin, lineWidth, geometry.width(header) + 30), h: bottom - y };
      groups.push({ rect, componentIds: columns.flat().map(node => node.id), header, body, color, columns, lines });
      x += rect.w + groupGap;
      bandBottom = Math.max(bandBottom, bottom);
    }
    placedBands.push({ groups: groups.slice(firstGroup), right: x - groupGap, offset: 0 });
    y = bandBottom + rowGap;
  }
  assert.equal(seen.size, blueprint.components.length, meta.relative + ' uncovered components');
  const input = nodes.get('inputNode'), output = nodes.get('outputNode');
  const right = Math.max(...groups.map(g => g.rect.x + g.rect.w));
  input.x = -input.w - 192;
  output.x = right + 192;
  const fitPorts = () => {
    for (const [port, direction] of [[input, 'from'], [output, 'to']]) {
      const adjacent = blueprint.wires.filter(wire => wire[direction].target === null).map(wire => {
        const isInput = direction === 'from';
        const edge = wire[isInput ? 'to' : 'from'];
        const neighbor = nodes.get(edge.target);
        return neighbor ? pin(neighbor, edge.name, !isInput)[1] - pin({ ...port, y: 0 }, wire[direction].name, isInput)[1] : null;
      }).filter(value => value !== null).sort((a, b) => a - b);
      port.y = adjacent.length ? adjacent[Math.floor(adjacent.length * .5)] : 0;
    }
  };
  fitPorts();
  improveRoutes(blueprint, nodes, placedBands, groups, geometry, fitPorts);
  const left = Math.min(...geometry.nodes.map(node => node.x));
  const bottom = Math.max(...geometry.nodes.map(node => node.y + node.h));
  const dx = Math.round(-(left + output.x + output.w) / 2);
  const dy = Math.round(-bottom / 2);
  for (const node of geometry.nodes) {
    node.x += dx;
    node.y += dy;
    const target = node.type === 'component' ? blueprint.components.find(c => c.id === node.id) : blueprint[node.id];
    target.position = { x: Math.round(node.x + node.w / 2), y: Math.round(-(node.y + 48 + (node.h - 48) / 2)) };
  }
  for (const g of groups) { g.rect.x += dx; g.rect.y += dy; }
  return groups.map(({ rect, componentIds, header, body, color }) => ({ rect, componentIds, header, body, color }));
}

function colorGeneratedWires(b, meta, groups) {
  if (meta.fixedSpeedThreshold) {
    const inputColors = ['wire', 'bluewire', 'orangewire', 'redwire', 'greenwire', 'brownwire'];
    for (const w of b.wires) {
      if (w.from.target == null) w.prefab = inputColors[Number(w.from.name.at(-1))] ?? 'wire';
      else if (w.from.target === 11 || w.from.target === 12) w.prefab = 'brownwire';
      else if (w.from.target === 4) w.prefab = 'bluewire';
      else if (w.to.name === 'signal_out1') w.prefab = 'orangewire';
      else w.prefab = 'wire';
    }
    return;
  }
  if (/燃料提示/.test(meta.relative) && (meta.fuelBaselineSnapshot || b.components.length === (meta.timingSafe ? 18 : 16))) {
    const sampling = new Map([[0, 'brownwire'], [2, 'bluewire'], [3, 'brownwire'], [4, 'bluewire'],
      [5, 'orangewire'], [7, 'wire'], [17, 'brownwire']]);
    if (meta.fuelBaselineSnapshot) sampling.set(16, 'brownwire');
    for (const w of b.wires) {
      if (w.from.target == null) w.prefab = w.from.name === 'signal_in1' ? 'bluewire' : 'greenwire';
      else w.prefab = sampling.get(w.from.target) || w.prefab;
    }
    return;
  }
  if (!meta.template || b.wires.length < 9 || new Set(b.wires.map(w => w.prefab)).size !== 1) return;
  const inputs = ['wire', 'bluewire', 'orangewire', 'greenwire', 'redwire'];
  const stageColors = ['wire', 'bluewire', 'greenwire', 'orangewire'];
  const componentStage = new Map(groups.flatMap((g, index) => g.componentIds.map(id => [id, index])));
  for (const wires of Map.groupBy(b.wires, w => w.from.target + ':' + w.from.name).values()) {
    const { from } = wires[0], external = wires.find(w => w.to.target == null);
    const color = from.target == null ? inputs[Number(from.name.at(-1))] || 'wire' :
      external ? ({ signal_out0: 'greenwire', signal_out1: 'orangewire', signal_out2: 'bluewire' }[external.to.name] || 'wire') :
        stageColors[componentStage.get(from.target) % stageColors.length];
    for (const w of wires) w.prefab = color;
  }
}

module.exports = { arrange, palette, wirePaths, colorGeneratedWires, coveredLength, subjectObstructions };
