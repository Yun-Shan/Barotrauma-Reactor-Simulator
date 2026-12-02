// UI/style.xml supplies the two HUD palettes. Afflictions.xml overrides them
// for electrical shock, the husk afflictions and amputation trauma.
const debuff = [[243, 162, 50], [155, 55, 55], [228, 27, 27]];
const buff = [[66, 170, 73], [110, 168, 118], [154, 213, 163]];
const blue = [[60, 140, 195], [60, 107, 195], [60, 0, 195]];
const trauma = [[255, 178, 102], [255, 140, 26], [204, 85, 0]];

// English terms disambiguate the two afflictions translated as 眩晕.
// The final two columns are MaxStrength and the resolved HUD palette.
const entries = [
  ['electricshock', '被电击', 'Zapped', 100, blue],
  ['burn', '烧伤', 'Burn', 200, debuff],
  ['organdamage', '器官损伤', 'Organ damage', 200, debuff],
  ['stun', '眩晕', 'Stun', 30, debuff],
  ['emp', 'EMP', 'EMP', 100, debuff],
  ['explosiondamage', '深层组织损伤', 'Deep tissue injury', 200, debuff],
  ['psychosisresistance', '精神抗性(精神坚韧)', 'Mental Fortitude', 600, buff],
  ['psychosis', '精神病', 'Psychosis', 100, debuff],
  ['hallucinating', '产生幻觉(眩晕)', 'Vertigo', 100, debuff],
  ['watchersgaze', '独目哨兵的凝视', "Watcher's Gaze", 100, debuff],
  ['paralysis', '麻痹', 'Paralysis', 100, debuff],
  ['paralysisresistance', '麻痹抗性', 'Paralysis Resistance', 800, buff],
  ['amputationtrauma', '截肢创伤', 'Amputation Trauma', 100, trauma],
  ['opiatewithdrawal', '阿片类药物戒断反应', 'Opiate withdrawal', 100, debuff],
  ['chemwithdrawal', '化学戒断(药物戒断)', 'Chem withdrawal', 100, debuff],
  ['huskinfection', '画皮寄生虫感染(画皮感染)', 'Husk infection', 100, blue],
  ['husksymbiosis', '画皮共生体', 'Husk symbiosis', 100, blue],
  ['reaperstax', '死神之税', "Reaper's Tax", 100, debuff],
];
const afflictions = new Map(entries.map(([id, name, , maxStrength, palette]) => [id, { name, maxStrength, palette }]));
const terms = new Map(entries.map(([id, , english]) => [english.toLowerCase(), id]));

export function afflictionForTerm(english) {
  return terms.get(english.toLowerCase());
}

function hudTint({ maxStrength, palette }, strength = maxStrength / 4) {
  const fraction = Math.max(0, Math.min(strength / maxStrength, 1));
  const position = Math.sqrt(fraction) * (palette.length - 1);
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return palette[lower].map((channel, i) => {
    const interpolated = channel + (palette[upper][i] - channel) * (position - lower);
    return Math.trunc(interpolated).toString(16).padStart(2, '0');
  }).join('');
}

export function afflictionLabel(id, base, { version = 'new', strength } = {}) {
  const affliction = afflictions.get(id);
  if (!affliction) throw new Error(`缺少状态效果名称 ${id}`);
  const folder = version === 'old' ? 'afflictions/old' : 'afflictions';
  const color = hudTint(affliction, strength);
  const title = strength === undefined ? '图例按强度上限的 25% 着色' : `按基础强度 ${strength} 着色`;
  return `<span class="affliction-label" title="${title}"><img src="${base}assets/${folder}/${id}.png" style="filter:url(#affliction-rgb-${color})" width="24" height="24" alt="" loading="lazy"><span>${affliction.name}</span></span>`;
}

// One local filter per distinct tint on this page. Scaling the sRGB channels
// matches SpriteBatch's texture multiplication, including the dark artwork.
export function afflictionFilters(content) {
  const colors = new Set(Array.from(content.matchAll(/url\(#affliction-rgb-([0-9a-f]{6})\)/g), match => match[1]));
  if (!colors.size) return '';
  const filters = Array.from(colors, color => {
    const channels = ['R', 'G', 'B'].map((channel, i) => {
      const byte = parseInt(color.slice(i * 2, i * 2 + 2), 16);
      return `<feFunc${channel} type="linear" slope="${byte / 255}"/>`;
    });
    return `<filter id="affliction-rgb-${color}" color-interpolation-filters="sRGB"><feComponentTransfer>${channels.join('')}</feComponentTransfer></filter>`;
  });
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>${filters.join('')}</defs></svg>`;
}
