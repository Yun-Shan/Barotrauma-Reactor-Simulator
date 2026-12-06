import { escape } from './render.mjs';

// Each entry describes the actual capture, including its intrinsic dimensions.
const captures = {
  'comparator-values': [772, 441, '大于组件的固定值', '「值1」和「值2」对应两路输入，可以单独填写，也可以留空。'],
  'comparator-wiring': [555, 433, '大于组件的接线端', 'SET_OUTPUT 改写真输出，SET_FALSEOUTPUT 改写错误输出(假输出)。'],
  'container-button': [675, 225, '中型带窗钢柜', '「编辑容器类型」在物品栏右上角。'],
  'container-types': [652, 732, '容器类型菜单', '图中已勾选「仓储柜」，同一菜单还可选择医疗柜、反应堆柜等类别。'],
  checkpoint: [1633, 1256, '航路终点的检查站', '编辑器全景。潜艇可以对接，船员也可以直接游入检查站。'],
  mule: [1641, 697, '矿骡的舱室与炮塔', '蓝线勾出舱室，黄色弧线标出炮塔射界。'],
  'planter-powered': [513, 661, '通电后的种植箱', '除水分、肥料和盐度外，面板还显示烟草藤的健康和光照状态。'],
  'planter-unpowered': [518, 662, '断电后的种植箱', '仍能读取水分、肥料和盐度。面板底部提示，通电后才会评估植物状态并向护目镜传输数据。'],
  'planter-wiring': [516, 428, '种植箱的接线面板', '电源输入和五个监测输出在同一面板上。'],
  'pomegrenade-panel': [935, 507, '「爆弹石榴」(Pomegrenade)的检查界面', '1.15.33.2 的界面截图。1.15.36.0 的满株健康为 604。'],
  'pomegrenade-mature': [396, 381, '成熟的爆弹石榴', '红褐与黄绿色的枝叶从种植箱上方展开，叶间点缀鲜红的花。'],
  'tobacco-panel': [932, 510, '「烟草藤」(Tobacco Vine)的检查界面', '1.15.33.2 的界面截图。1.15.36.0 的满株健康为 580。'],
  'tobacco-mature': [541, 399, '成熟的烟草藤', '植株枝叶向两侧展开，叶丛间能看到淡紫色的花。'],
  'banana-panel': [935, 505, '「香蕉树」(Banana Tree)的检查界面', '1.15.33.2 的界面截图。1.15.36.0 的满株健康为 472。'],
  'banana-mature': [249, 274, '成熟的香蕉树', '紫色生长灯下的香蕉树，枝叶从种植箱中向上伸展。'],
  'raptor-bane-panel': [929, 504, '「迅猛龙杀手」(Raptor Bane)的检查界面', '1.15.33.2 的界面截图。1.15.36.0 的满株健康为 424。'],
  'raptor-bane-mature': [502, 405, '成熟的迅猛龙杀手', '带刺枝条交错向外伸展，枝头可见粉色花朵。'],
  'salt-vine-panel': [932, 504, '「盐藤」(Salt Vine)的检查界面', '1.15.33.2 的界面截图。1.15.36.0 的满株健康为 478，产物译名为「盐球」(Salt Bulb)。'],
  'salt-vine-mature': [368, 297, '成熟的盐藤', '茎叶铺满种植箱上方，枝间可见黄色的盐木鳞。'],
  'plugin-confirm': [962, 884, '首次启用代码模组', '启用 LuaCsForBarotrauma 时，游戏展示模组提示并要求玩家确认。'],
};

const asset = (id) => `assets/screens/${id}.webp`;
export const screenshotAssets = Object.keys(captures).map(asset);

function figure(id, base) {
  const [width, height, title, description] = captures[id];
  const url = escape(base + asset(id));
  return `<figure class="game-screen">
    <a class="game-screen-image" href="${url}" data-diagram-link data-caption="${escape(title + ' · ' + description)}" aria-label="放大查看${escape(title)}">
      <img src="${url}" alt="" width="${width}" height="${height}" loading="lazy" decoding="async">
      <span class="game-screen-zoom" aria-hidden="true">放大 ↗</span>
    </a>
    <figcaption><strong>${escape(title)}</strong>${id.endsWith('-mature') ? '' : `<span>${escape(description)}</span>`}</figcaption>
  </figure>`;
}

function gallery(base, ...ids) {
  return `<div class="game-screen-grid">${ids.map(id => figure(id, base)).join('')}</div>`;
}

// The profile selector also selects its photographs. Only these crops have a
// matched in-game panel and a mature plant photograph for this release.
const cropCaptures = {
  plant_creepingorangevineseed: 'pomegrenade',
  plant_tobaccovineseed: 'tobacco',
  plant_banana: 'banana',
  plant_raptorbaneseed: 'raptor-bane',
  plant_saltvineseed: 'salt-vine',
};

export function cropScreens(base) {
  return Object.entries(cropCaptures).map(([id, prefix]) =>
    `<div data-crop-screen="${id}">${gallery(base, `${prefix}-panel`, `${prefix}-mature`)}</div>`
  ).join('');
}

function picker(base, name, legend, groups) {
  const items = groups.map(([label, ...ids], index) =>
    `<div class="screen-option"><label><input type="radio" name="${name}"${index === 0 ? ' checked' : ''}> ${escape(label)}</label>
    <div class="screen-variant">${gallery(base, ...ids)}</div></div>`);
  return `<fieldset class="screen-picker"><legend>${escape(legend)}</legend><div class="screen-options">${items.join('')}</div></fieldset>`;
}

export function screenshotSections(key, base = '../') {
  switch (key) {
    case 'circuits':
      return {
        '等于组件equals-component与大于组件greater-component的固定值': gallery(base, 'comparator-values'),
        '可写的错误输出假输出false-output': gallery(base, 'comparator-wiring'),
      };
    case 'equipment':
      return { '大型容器在船内改分类': gallery(base, 'container-button', 'container-types') };
    case 'campaign':
      return {
        '进站离站与站内建设': gallery(base, 'checkpoint'),
        '遭遇艇与原版船只': gallery(base, 'mule'),
      };
    case 'farming':
      return {
        '种植箱与自动照料': picker(base, 'planter-screen', '种植箱供电状态', [
          ['通电', 'planter-powered'], ['断电', 'planter-unpowered'],
        ]),
        '原版种植箱和接线': gallery(base, 'planter-wiring'),
      };
    case 'modding':
      return { '插件生命周期和依赖': gallery(base, 'plugin-confirm') };
    default:
      return {};
  }
}
