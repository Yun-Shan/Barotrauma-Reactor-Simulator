import { escape, icon, localizedText, textOf } from './render.mjs';
import { cropNames } from './catalog.mjs';

// Preserve the release document as the source of the tables, including its
// simulation results, per-crop estimates and rounding.
function sourceRows(tokens) {
  const start = tokens.findIndex(token => token.type === 'tbody_open');
  if (start < 0) throw new Error('种植资料缺少原始参数表');
  const rows = [];
  for (let i = start + 1; i < tokens.length && tokens[i].type !== 'tbody_close'; i++) {
    if (tokens[i].type === 'tr_open') rows.push([]);
    if (tokens[i].type === 'td_open') rows.at(-1).push(localizedText(textOf(tokens[i + 1].children)));
  }
  return rows;
}

function grid(id, title, headings, rows) {
  return `<div id="table-${escape(id)}" class="table-scroll farming-table" tabindex="0" role="region" aria-label="${escape(title)}，可横向滚动"><table>
    <caption class="sr-only">${escape(title)}</caption><thead><tr>${headings.map(heading => `<th scope="col">${heading}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function cropRowId(section, name) {
  return `crop-${section}-${name}`;
}

function pair(main, secondary) {
  return `<b class="farm-main">${escape(main)}</b><small class="farm-sub">${escape(secondary)}</small>`;
}

// A link can land halfway down a table. Keep the selected row readable when
// its column headings have scrolled above the viewport.
function metric(label, html, span = '') {
  return `<td data-farm-label="${escape(label)}"${span}>${html}</td>`;
}

function bar(label, percent) {
  return `<b class="farm-main">${escape(label)}</b><i class="farm-bar" aria-hidden="true" style="--farm-end:${percent}%"></i>`;
}

function durationSeconds(value) {
  const units = { 小时: 3600, 分: 60, 秒: 1 };
  return Array.from(value.matchAll(/(\d+)\s*(小时|分|秒)/g), match => Number(match[1]) * units[match[2]])
    .reduce((sum, next) => sum + next, 0);
}

function growth(label, rows) {
  const longest = Math.max(...rows.map(row => durationSeconds(row[7])));
  const body = rows.map(([name, slot, vines, edge, health, speed, intervals, mature, water]) => {
    const [nominal, actual] = intervals.split('／');
    return `<tr id="${escape(cropRowId('growth', name))}"><th scope="row">${escape(name)}</th>
      ${metric('至满株', bar(mature, 100 * durationSeconds(mature) / longest))}
      ${metric('长藤尝试周期', pair(actual + ' 秒', '名义 ' + nominal + ' 秒'))}
      ${metric('满株藤格', pair(vines + ' 格', '边长 ' + edge + ' 像素 · 槽 ' + slot))}
      ${metric('单格／满株健康', escape(health))}${metric('每格每秒耗水', escape(water))}${metric('生长系数', escape(speed))}</tr>`;
  }).join('');
  return '<p>从播种算到满株，按水肥、光照、盐度持续合适，周围留空且使用最小兼容箱估算。条长表示游戏时间。槽尺寸 1 可用小号箱，尺寸 2 要用大型箱。</p>' +
    grid(label, '十种作物的生长时间与资源用量', ['作物', '至满株的期望时间', '长藤尝试周期', '满株藤格', '单格／满株健康', '每格耗水<br>单位/游戏秒', '生长系数'], body) +
    '<p>新栽时健康上限为一格，耗水也至少算一格。所有作物每格每游戏秒耗肥 0.0008 单位，舱内活株每格每游戏秒产氧 15 单位。</p>' +
    `<details class="reading-notes"><summary>随机分枝与成熟耗时的估算${icon('chevron')}</summary><div class="reading-body"><p>名义间隔等于生长系数的倒数。每个合格轮次累积 1 游戏秒，严格超过该间隔才尝试长藤。第一次生成主茎，此后每次按原有藤格顺序检查，各格尝试分枝的概率为当时可分枝格数的倒数，新格下一次才能分枝。</p><p>估算保留箱体碰撞和相邻格占位。最多 6 格的作物按状态转移计算期望，其余每种模拟 100 万株取平均。四向生长基础权重均为 1，火焰易损系数均为 0。</p></div></details>`;
}

function rangeCell(label, range, losses) {
  const [low, high] = range.replace('%', '').split('–').map(Number);
  return metric(label, `${pair(range, '低／高 ' + losses)}<i class="farm-band" aria-hidden="true" style="--farm-start:${low}%;--farm-end:${high}%"></i>`);
}

function environment(label, rows) {
  const body = rows.map(([name, water, waterLoss, fertilizer, fertilizerLoss, light, lightLoss, salt]) =>
    `<tr id="${escape(cropRowId('environment', name))}"><th scope="row">${escape(name)}</th>
      ${rangeCell('水位', water, waterLoss)}${rangeCell('肥量', fertilizer, fertilizerLoss)}${rangeCell('照度', light, lightLoss)}
      ${metric('满盐时每秒健康增减', escape(salt))}</tr>`).join('');
  return '<p>水、肥、光照三列的色带标出适宜区间，含两端。下方分别是低于和高于区间时每株每游戏秒扣除的健康，多项越界会叠加。</p>' +
    grid(label, '十种作物的适宜区间与每秒健康变化', ['作物', '水位', '肥量', '照度（0–100）', '满盐时每秒<br>健康增减'], body) +
    '<p>满盐按盐度 3.5% 算，盐度较低时按比例增减。环境合适时每株每游戏秒恢复 0.25 点健康，每株每游戏秒吸收 0.005 个盐度百分点。</p>';
}

function products(label, rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row[0])) groups.set(row[0], []);
    groups.get(row[0]).push(row);
  }
  const body = Array.from(groups, ([name, outcomes]) => outcomes.map(([, threshold, chance, product, share, fertilizer], i) => {
    const span = outcomes.length > 1 ? ` rowspan="${outcomes.length}"` : '';
    return `<tr${i ? '' : ` id="${escape(cropRowId('harvest', name))}"`}>${i ? '' :
      `<th scope="${outcomes.length > 1 ? 'rowgroup' : 'row'}"${span}>${escape(name)}</th>${metric('开始计时', escape(threshold), span)}${metric('满株单次结果概率', escape(chance), span)}`}
      ${metric('产物', escape(product))}${metric('低健康 → 满健康', escape(share))}${metric('每件耗肥', escape(fertilizer))}</tr>`;
  }).join('')).join('</tbody><tbody>');
  return '<p>达到藤格门槛才累计结果时间。名义间隔为 10 游戏秒，默认每 11 轮抽一次。未满株时，单次结果概率还要乘当前藤格占满株的比例。</p>' +
    grid(label, '结果门槛、产物权重和耗肥', ['作物', '开始计时', '满株单次<br>结果概率', '抽中后的产物', '低健康 → 满健康<br>品种概率', '每件耗肥<br>单位'], body) +
    '<p>产物要有主茎以外的藤格可放置，每次抽中生成一件。品种概率随健康比例线性变化。十种作物额外抽取种子的概率均为 0%。</p>';
}

function plainRows(rows) {
  return rows.map(([label, ...values]) => `<tr><th scope="row">${escape(label)}</th>${values.map(value => `<td>${escape(value)}</td>`).join('')}</tr>`).join('');
}

function drought(label, rows) {
  return '<p>从当前阶段满健康算起，水位始终低于 99%，肥量和照度合适时，每株每游戏秒扣 0.15 点健康。刚播种和只有主茎时，健康上限相同。</p>' +
    grid(label, '药材持续缺水时的存活时间', ['药材', '刚种下或 1 格', '2 格', '3 格'], plainRows(rows)) +
    '<p>括号为按游戏单精度计算的养护轮数，每轮 1 游戏秒。已经受损时，用当前健康点数 ÷ 0.15 估算剩余游戏秒数。</p>';
}

function floodDuration(label, rows) {
  const atUpperLimit = rows.map(row =>
    row[3].split('／')[1].split(':').reduce((seconds, part) => seconds * 60 + Number(part), 0));
  const longest = Math.max(...atUpperLimit);
  const body = rows.map(([name, water, newlyPlanted, grown], i) => {
    const [lowWater, highWater] = water.split('／');
    const [youngLow, youngHigh] = newlyPlanted.split('／');
    const [grownLow, grownHigh] = grown.split('／');
    return `<tr><th scope="row">${escape(name)}</th><td>${escape(lowWater + ' / ' + highWater)}</td>
      <td>${escape(youngLow)}</td><td>${escape(youngHigh)}</td><td>${escape(grownLow)}</td>
      <td>${bar(grownHigh, 100 * atUpperLimit[i] / longest)}</td></tr>`;
  }).join('');
  return '<p>从 100 单位箱体实际浸水算起。植株起始满健康、无盐，肥量和光照持续合适。达到表中时长后，即使马上排掉舱水、让箱内水盐自然回落，也会枯死。</p>' +
    grid(label, '按播种阶段和初始水位查临界浸水时长', ['作物', '起始水位<br>下限 / 上限', '刚种下<br>由下限起', '刚种下<br>由上限起', '满株<br>由下限起', '满株<br>由上限起'], body) +
    '<p>满株列为分:秒或时:分:秒，取所检验养护时序中最晚的临界值，向上取整到游戏秒。1 步约 0.017 秒，3 步为 0.05 秒。一个模拟步就会灌入约 0.55 单位水，刚种下的普通作物按每游戏秒 0.0015 单位耗水，要约 6 分钟才耗完。</p><p>五种药材从 99% 或 100% 水位开始浸水，都不会因过湿或盐度枯死。</p>';
}

function floodFormula(label, rows) {
  return '<p>原版单槽箱排水后，肥量与光照合适，水位降到适宜下限再补水。将当前健康记为 H，健康上限记为 M，超过水位上限的百分点记为 E（水位合适时填 0），盐度记为 S（2% 填 2）。</p>' +
    grid(label, '过湿与盐度叠加时能否撑到恢复', ['作物', '过湿除数 K', '估计能撑到恢复的条件'], plainRows(rows)) +
    `<details class="reading-notes"><summary>逐轮校验与自然退盐的边界${icon('chevron')}</summary><div class="reading-body"><p>公式按自然退盐估算，盐藤仅计过湿期间的盐度回复。健康若以百分比显示，乘最大健康即为点数。</p><p>每游戏秒先按当前盐度调整健康，限制在 0 至上限之间，再扣 0.005 个盐度百分点。盐度从至少 0.05% 跌破该值时清零。用扣水前的水位算过湿伤害，用降盐后的盐度检查恢复，合格则回复 0.25 点，再判断是否枯死。仍活且合格即已撑过，否则扣本轮用水继续。若有实际淡水补入，可按补水量另算稀释。</p></div></details>`;
}

function floodThreshold(label, rows, crops) {
  const totals = new Map(crops.records.map(({id, new: plant}) => [cropNames[id], plant.fullyGrownHealth / plant.healthPerVine]));
  const body = rows.map(([name, max, vines, current, required]) => {
    const count = parseInt(vines, 10);
    const total = totals.get(name);
    return `<tr><th scope="row">${escape(name)}</th><td>${bar(count + ' / ' + total + ' 格', 100 * count / total)}</td>
      <td>${escape(max)}</td><td>${escape(current)}</td><td>${escape(required)}</td></tr>`;
  }).join('');
  return '<p>排舱水时箱内水位 100%、盐度 3.5%。按当时健康为上限的 80% 逐轮计算，肥量和光照持续合适，水位降到适宜下限再补水。</p>' +
    grid('满水满盐且当前健康超过-80-时的生长门槛', '满水满盐时能撑到恢复的最少藤格与健康点数',
      ['作物', '至少需要／满株藤格', '该阶段健康上限', '当时 80% 健康', '撑到恢复所需健康（约）'], body) +
    '<p>达到表中格数后，更晚的阶段也都通过了校验。盐藤在 16 格、80% 健康时只比临界值高约 0.09 点。五种药材耐盐、耐过湿，所有阶段都能撑过。</p>';
}

const sections = {
  '生长与资源用量': growth,
  '环境区间与健康变化': environment,
  '结果与产物': products,
  '药用植物持续缺水的致死时间': drought,
  '排水后仍会枯死的浸水时长': floodDuration,
  '同时有过湿和盐度时的恢复判断': floodFormula,
  '满水满盐且当前健康超过 80% 时的生长门槛': floodThreshold,
};

export function farmingTable(label, tokens, crops) {
  if (tokens && Object.hasOwn(sections, label)) return sections[label](label, sourceRows(tokens), crops);
}

const materials = { steel: '钢筋', plastic: '塑料', fpgacircuit: 'FPGA电路', phosphorus: '磷', copper: '铜' };
const ingredients = counts => Object.entries(counts).map(([id, n]) => `${materials[id]} × ${n}`).join('、');

export function gardeningRecipes(values) {
  const rows = ['large_planter', 'planter_goggles', 'grow_light'].map(id => {
    const item = values.get(id).new;
    const skills = item.skills ?? { mechanical: item.mechanicalSkill, electrical: item.electricalSkill };
    const skillNames = { mechanical: '机械工程', medical: '医疗水平(医疗)', electrical: '电气工程' };
    const needed = Object.entries(skills).filter(([, n]) => n !== undefined).map(([key, n]) => skillNames[key] + ' ' + n).join('、');
    const names = { large_planter: '大型种植箱', planter_goggles: '种植箱护目镜', grow_light: '生长灯' };
    return [names[id], item.basePrice + ' 马克', needed, ingredients(item.ingredients), item.fabricationSeconds + ' 秒', ingredients(item.returns), item.deconstructionSeconds + ' 秒'];
  });
  return grid('园艺器材配方', '三种新增园艺器材的制作与解构', ['新增器材', '基价', '制作技能', '制作材料', '制作时间', '解构所得', '解构时间'], plainRows(rows));
}
