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
    if (tokens[i].type === 'td_open') rows.at(-1).push(textOf(tokens[i + 1].children));
  }
  return rows;
}

function grid(id, title, headings, rows) {
  return `<div id="table-${escape(id)}" class="table-scroll farming-table" tabindex="0" role="region" aria-label="${escape(title)}，可横向滚动"><table>
    <caption class="sr-only">${escape(title)}</caption><thead><tr>${headings.map(heading => `<th scope="col">${heading}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function cropRowId(section, name) {
  return `crop-${section}-${localizedText(name)}`;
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
      ${metric('每格加成／满株健康', escape(health))}${metric('每格每秒耗水', escape(water))}${metric('生长系数', escape(speed))}</tr>`;
  }).join('');
  return '<p>从播种算到满株，按水肥、光照、盐度持续合适，周围留空且使用最小兼容箱估算。条长表示游戏时间。槽尺寸 1 可用「小型种植箱」(Small Planter Box)，尺寸 2 要用「大型种植箱」(Large Planter Box)。</p>' +
    grid(label, '十种作物的生长时间与资源用量', ['作物', '至满株的期望时间', '长藤尝试周期', '满株藤格', '每格加成／满株健康', '每格耗水<br>单位/游戏秒', '生长系数'], body) +
    '<p>种下时的生命上限为 100，尚未长藤时也按一格耗水。所有作物每格每游戏秒耗肥 0.0008 单位，舱内活株每格每游戏秒产氧 15 单位。</p>' +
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
  return '<p>从当前阶段满健康算起，水位始终低于 95%、肥料和照度适宜时，每株每游戏秒扣 0.15 点健康。</p>' +
    grid(label, '药材持续缺水时的存活时间', ['药材', '刚种下 0 格', '1 格', '2 格', '3 格'], plainRows(rows)) +
    '<p>括号为按游戏单精度计算的养护轮数，每轮 1 游戏秒。已经受损时，用当前健康点数 ÷ 0.15 估算剩余游戏秒数。</p>';
}

function floodThreshold(label, rows, crops) {
  const totals = new Map(crops.records.map(({id, new: plant}) => [cropNames[id], plant.maxVineTiles]));
  const body = rows.map(([name, vines, max, current, required]) => {
    const count = parseInt(vines, 10);
    const total = totals.get(localizedText(name));
    return `<tr><th scope="row">${escape(name)}</th><td>${bar(count + ' / ' + total + ' 格', 100 * count / total)}</td>
      <td>${escape(max)}</td><td>${escape(current)}</td><td>${escape(required)}</td></tr>`;
  }).join('');
  return '<p>排舱水时箱内水位 100%、盐度 3.5%。按当时健康为上限的 80% 逐轮计算，肥量和光照持续合适，水位降到适宜下限再补水。</p>' +
    grid('满水满盐且当前健康超过-80-时的生长门槛', '满水满盐时能撑到恢复的最少藤格与健康点数',
      ['作物', '至少需要／满株藤格', '该阶段健康上限', '当时 80% 健康', '撑到恢复所需健康（约）'], body) +
    '<p>达到表中格数后，更晚的阶段也都通过了校验。五种药材耐盐、耐过湿，所有阶段都能撑过。</p>';
}

const sections = {
  '生长与资源用量': growth,
  '环境区间与健康变化': environment,
  '结果与产物': products,
  '药用植物持续缺水的致死时间': drought,
  '满水满盐且当前健康超过 80% 时的生长门槛': floodThreshold,
};

export function farmingTable(label, tokens, crops) {
  if (tokens && Object.hasOwn(sections, label)) return sections[label](label, sourceRows(tokens), crops);
}

const materials = { steel: '「钢条」(Steel Bar)', plastic: '「塑料」(Plastic)', fpgacircuit: '「FPGA电路」(FPGA Circuit)', phosphorus: '「磷」(Phosphorus)', copper: '「铜」(Copper)' };
const ingredients = counts => Object.entries(counts).map(([id, n]) => `${materials[id]} × ${n}`).join('、');

export function gardeningRecipes(values) {
  const rows = ['large_planter', 'planter_goggles', 'grow_light'].map(id => {
    const item = values.get(id).new;
    const skills = item.skills ?? { mechanical: item.mechanicalSkill, electrical: item.electricalSkill };
    const skillNames = { mechanical: '「机械工程」(Mechanical Engineering)', medical: '「医疗」(Medical)', electrical: '「电气工程」(Electrical Engineering)' };
    const needed = Object.entries(skills).filter(([, n]) => n !== undefined).map(([key, n]) => skillNames[key] + ' ' + n).join('、');
    const names = { large_planter: '「大型种植箱」(Large Planter Box)', planter_goggles: '「种植箱护目镜」(Planter Goggles)', grow_light: '「生长灯」(Grow Light)' };
    return [names[id], item.basePrice + ' 马克', needed, ingredients(item.ingredients), item.fabricationSeconds + ' 秒', ingredients(item.returns), item.deconstructionSeconds + ' 秒'];
  });
  return '<p>大型箱热修基价 120 → 180 马克，钢条与塑料分别从 2 → 3 份和 1 → 2 份，钢条解构返还 1 → 2 份。</p>' + grid('园艺器材配方', '当前园艺器材的制作与解构', ['新增器材', '基价', '制作技能', '制作材料', '制作时间', '解构所得', '解构时间'], plainRows(rows));
}
