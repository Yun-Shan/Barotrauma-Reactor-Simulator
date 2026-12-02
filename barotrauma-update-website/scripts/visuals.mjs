import { cropNames, openingTypes, resourceStates, topics } from './catalog.mjs';
import { bars, compare, count, escape, panel, topicUrl } from './render.mjs';
import { pulseAmmoTable } from './item-tables.mjs';
import { referenceTable } from './reference-table.mjs';

const grid = (...panels) => `<div class="chart-grid">${panels.join('')}</div>`;
const note = (text) => `<p class="chart-note">${escape(text)}</p>`;
const chartTable = (title, data, options, description) => panel(title, bars(data, options) + (description ? note(description) : ''));
const planterReadings = {
  'water_%': '水量占容量的百分比',
  'fertilizer_%': '肥量占容量的百分比',
  salinity: '盐度百分比，保留两位小数',
  light: '照度，范围 0–100',
  'health_%': '最低植株健康百分比，空箱发 100',
};

function comparisonFrom(values, id, label, unit, field, href) {
  const { old, new: updated } = values.get(id);
  return { label, unit, href, old: field ? old[field] : old, current: field ? updated[field] : updated };
}

export function highlights(model, base = './') {
  const prices = [
    ['diving_suit', '潜水服', 'basePrice', 'combat', '潜水装备堆叠与制作'],
    ['pet_food_base_price', '宠物食物', null, 'combat', '宠物掉落与船员收纳'],
    ['azimuth_base_price', '方位角级', null, 'campaign', '遭遇艇与原版船只'],
  ];
  return compare('潜水服、宠物食物与方位角级的基价', prices.map(([id, label, field, key, anchor]) =>
    comparisonFrom(model.values, id, label, ' 马克', field, `${topicUrl(key, base)}#${anchor}`)));
}

function topicEntryCounts(topicCounts, base) {
  const data = topics
    .filter(({ chart }) => chart)
    .map(({ key, chart }) => ({ label: chart, value: topicCounts.get(key), href: topicUrl(key, base) }))
    .sort((left, right) => right.value - left.value);
  const maximum = Math.ceil(data[0].value / 10) * 10;
  return chartTable('原版日志按专题统计', data, { maximum, unit: ' 条', ticks: Array.from({ length: maximum / 10 + 1 }, (_, index) => index * 10) });
}

function rangeCell([low, high], unit) {
  return `<td>${low}–${high}${unit}<div class="range-lane" aria-hidden="true"><span style="--start:${low}%;--length:${high - low}%"></span></div></td>`;
}

function medicinalRanges(crops) {
  const medicinal = crops.records.filter(crop => crop.old.growable === false);
  return panel('新增药用作物的种植条件', `
    <p>五种药材都需要 99–100% 水位。肥量按箱体容量计，照度范围为 0–100。</p>
    <table class="comparison"><caption class="sr-only">水位达标时，各药材的适宜肥量和照度</caption>
      <thead><tr><th scope="col">药用作物</th><th scope="col">肥量</th><th scope="col">照度</th></tr></thead>
      <tbody>${medicinal.map(({ id, new: crop }) => `<tr><th scope="row">${escape(cropNames[id])}</th>
        ${rangeCell(crop.fertilizerPercent, '%')}${rangeCell(crop.light ?? [0, 100], '')}</tr>`).join('')}</tbody>
    </table>
    <a class="text-link" href="#环境区间与健康变化">十种作物的环境区间和越界伤害</a>`);
}

function vesselBars(ships, base) {
  const sorted = [...ships].sort((left, right) => right.maximum - left.maximum || left.localizedName.localeCompare(right.localizedName, 'zh-CN'));
  const maximum = sorted[0].maximum;
  return panel('各艇同一喷口能覆盖的种植箱数', `
    <p>两列都含原箱。调整喷口后，取同一开口旁同时通过施肥与产物附着检查的最大箱组。</p>
    <p class="chart-note"><span class="legend teal"></span> 原喷口（箱） <span class="legend amber"></span> 调整后的喷口（箱）</p>
    <div class="vessel-bar-columns">
      ${Object.entries(openingTypes).map(([group, label]) => `<section><h4>${label}</h4><ul class="vessel-bars">
        ${sorted.filter((ship) => ship.group === group).map((ship) => `<li>
          <a href="${topicUrl('vessels', base)}#${encodeURIComponent(ship.anchor)}">
            <span>${escape(ship.localizedName)}</span>
            <span class="vessel-pair" aria-hidden="true">
              <span style="--amount:${ship.marked / maximum * 100}%"></span>
              <span style="--amount:${ship.maximum / maximum * 100}%"></span>
            </span>
            <strong><span class="sr-only">原喷口</span>${ship.marked}<span aria-hidden="true"> → </span><span class="sr-only">箱，调整后</span>${ship.maximum}<span class="sr-only">箱</span></strong>
          </a>
        </li>`).join('')}
      </ul></section>`).join('')}
    </div>
    <p class="chart-note">箱宽 64 单位。两端箱心相距 63 时，共用喷口只有 1 单位的横向余量，不含端点。</p>`, 'vessel-bar-panel');
}

export function topicVisuals(key, model, base) {
  const { resources, topicCounts } = model;
  const perTopic = {
    vessels: () => note(`原装外门 ${model.ships.filter(ship => ship.group === 'door').length} 艘，切墙 ${model.ships.filter(ship => ship.group === 'cut').length} 艘。已验证箱数含原箱。`),
    sources: () => grid(topicEntryCounts(topicCounts, base), chartTable('两份原版快照的资源文件差异', Object.entries(resourceStates).map(([state, label]) => ({
      label, value: resources.counts[state], color: state === 'modified' ? 'teal' : 'amber', href: `#resource-index-${state}`,
    })), { unit: ' 个文件' }, '每个有实际内容差异的文件计一次。一个文件可以包含多项游戏改动。')),
  };
  return perTopic[key]?.() ?? '';
}

export function sectionVisuals(key, model, base) {
  const { values, crops } = model;
  const { new: smallPlanter } = values.get('small_planter');
  if (key === 'farming') return {
    '水肥区间与光照阈值': medicinalRanges(crops),
    '原版种植箱和接线': panel('种植箱的五个输出端', `
      <dl class="port-matrix">${smallPlanter.outputs.map(port => `<div><dt><code>${escape(port)}</code></dt><dd>${escape(planterReadings[port])}</dd></div>`).join('')}</dl>
      ${note(`小号和大型种植箱的额定功率均为 ${smallPlanter.powerKw} kW，最低电压为 ${smallPlanter.minimumVoltage}。断电时五路信号停发，手动浇水和施肥仍可进行。`)}`),
  };
  if (key === 'sites') {
    const chartFor = (group) => chartTable(`${openingTypes[group]} · 关门后仍连通的舱室面积占比`, model.ships
      .filter((ship) => ship.group === group)
      .sort((a, b) => a.exposedAreaPercent - b.exposedAreaPercent)
      .map((ship) => ({ label: ship.localizedName, value: ship.exposedAreaPercent, href: `${topicUrl('vessels', base)}#${encodeURIComponent(ship.anchor)}` })),
      { maximum: 25, ticks: ['0%', '5%', '10%', '15%', '20%', '25%'], unit: '%' },
      '先关逐艇表指定的隔离门，再按仍与开口相通的舱室矩形面积估算，占全艇舱室总面积的比例。估算计入水传感器直接打开的排水通路。');
    return {
      '可以用原装外门': chartFor('door'),
      '需要切穿一段墙': chartFor('cut'),
      '同一个喷口能同时补肥的箱数': vesselBars(model.ships, base),
    };
  }
  if (key === 'power') {
    return {
      '脉冲激光pulse-laser弹药和充放电': pulseAmmoTable(values, base),
    };
  }
  if (key === 'campaign') {
    const id = 'outpost_module_counts';
    const groups = { ordinary: '普通站', mining: '矿站', research: '研究站', military: '军事站', city: '城市' };
    return {
      '进站离站与站内建设': compare('前哨站生成时的模块数', Object.entries(groups).map(([field, label]) => comparisonFrom(values, id, label, ' 个', field))),
      '遭遇艇与原版船只': referenceTable('原版潜艇的价格、船体与设备变化', ['潜艇', '本次变化'], [
        ['矿骡', `新增一级运输艇，建议 2–4 人。基价 ${count(values.get('mule').new.basePrice)} 马克，任务货舱容量 ${values.get('mule').new.missionCargoCapacity}。`],
        ['方位角级', `基价 ${count(values.get('azimuth_base_price').old)} → ${count(values.get('azimuth_base_price').new)} 马克。`],
        ['儒艮级、逆戟鲸级、座头鲸级', '各新增 NPC 变体。多段外壳有 300 点结构生命，艏部各有一段为 450 点。NPC 优先处理漏水。'],
        ['女武神级', '上方引擎更容易接近，矩形 Y 坐标由 58 改为 51。'],
        ['提丰级', '禁闭室新增一个排放口，可供四人呼吸。深水炸弹改为垂直向下，安装角约 30° → 0°，限制角约 120.76° → 90°。'],
        ['R-29“大块头”', '指挥室、制氧舱(制氧机)和医疗舱接入供氧。'],
      ]),
    };
  }
  return {};
}
