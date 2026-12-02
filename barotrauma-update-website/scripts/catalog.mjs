export const releaseDate = '2026-11-26';
export const steamAnnouncement = 'https://store.steampowered.com/news/app/602960/view/719048701512778979?l=schinese';
export const docsArchive = 'https://github.com/Yun-Shan/Barotrauma-Reactor-Simulator/blob/c3f438fdade03d5f2ccf437db88ccb8ba68cda02/docs/barotrauma-1.15.33.2';
export const gameRepository = 'https://github.com/FakeFishGames/Barotrauma/blob';

export const topics = [
  { key: 'overview', file: '01-完整更新.md', name: '玩法速览', blurb: '1.13.5.0 → 1.15.33.2' },
  { key: 'circuits', file: '02-电路与信号.md', name: '电路与信号', chart: '电路与信号', blurb: '等于组件和大于组件可预设两路输入。七种元件新增接线端，可改写错误输出(假输出)。' },
  { key: 'power', file: '03-供电与船载设备.md', name: '供电与船载设备', chart: '供电与设备', blurb: '反应堆先发功率、后发温度。柜架给气瓶补氧须有电、有氧流。' },
  { key: 'farming', file: '04-种植与自动监测.md', name: '种植与自动监测', chart: '种植与监测', blurb: '可种作物从 5 种增至 10 种。箱内水位与植株健康分开计算。' },
  { key: 'equipment', file: '06-设备基座与容器分类.md', name: '设备基座与容器分类', chart: '设备与容器', blurb: '本体战役可在船厂(船坞)更换三种加工设备，也可在船内为大型容器勾选收纳类别。' },
  { key: 'campaign', file: '07-战役任务与前哨站.md', name: '战役、任务与前哨站', chart: '战役与前哨站', blurb: '检查站可对接或游入。航线上新增运输艇与矿艇遭遇，矿骡开放购买。' },
  { key: 'combat', file: '08-战斗医疗与装备.md', name: '战斗、医疗与装备', chart: '战斗与装备', blurb: '重击可能使活着的角色断肢，义肢按左右侧安装。' },
  { key: 'network', file: '09-联机性能与界面.md', name: '联机、性能与界面', chart: '联机与性能', blurb: '中途加入回合可看到已有目的地、任务和买卖队列。远处角色的物理简化改按室内、室外分别判定。' },
  { key: 'modding', file: '05-源码补充与模组接口.md', name: '源码与模组接口', chart: '源码与模组', blurb: '设备替换时的接线顺序、DLL 插件的加载与停用，以及模组可覆盖的物品和事件配置。' },
  { key: 'harbor', file: '11-港以为家扩展包.md', name: '港以为家扩展包', blurb: '扩展包 1.27.0.2 需开启新战役。' },
  { key: 'sites', file: '12-战役潜艇舱外药用种植选址.md', name: '舱外种植选址', blurb: '17 艘原版战役艇各有一处通过附着检查的药材种植点。逐艇列出隔离门、箱位和同一喷口能补肥的箱数。' },
  { key: 'vessels', file: '13-战役潜艇舱外种植预览图.md', name: '潜艇种植标注图', blurb: '按艇名查找舱外种植点。每张图列出各层箱心坐标，并标出共用喷口和药材可拾取的范围。' },
  { key: 'wiki', file: '10-Wiki查阅索引.md', name: 'Wiki 条目索引', blurb: '按游戏系统查找本次更新涉及的 Wiki 条目。' },
  { key: 'sources', file: 'README.md', name: '版本、来源与数据', blurb: '资源对照采用 1.13.5.0 和 1.15.33.2 两份原版快照。可按路径查询 416 个变更文件和对应的逐字段记录。' },
];

export const topicGroups = [
  { name: '出航与整备', keys: ['overview', 'campaign', 'equipment', 'combat'] },
  { name: '船上工程', keys: ['circuits', 'power'] },
  { name: '种植与采收', keys: ['farming', 'sites', 'vessels'] },
  { name: '扩展与联机', keys: ['harbor', 'network', 'modding'] },
  { name: '查阅资料', keys: ['wiki', 'sources'] },
];

export const resourceStates = { added: '新增', modified: '修改', removed: '移除' };
export const openingTypes = { door: '原装外门', cut: '切穿墙段' };

export const cropNames = {
  plant_creepingorangevineseed: '爆弹石榴',
  plant_tobaccovineseed: '烟草藤',
  plant_saltvineseed: '盐藤',
  plant_raptorbaneseed: '迅猛龙杀手',
  plant_banana: '香蕉树',
  plant_fiberplant: '活性纤维植物',
  plant_elastinplant: '弹性纤维植物',
  plant_aquaticpoppy: '水培罂粟',
  plant_yeastshroom: '水生酵母菌',
  plant_slimebacteria: '史莱姆变形细菌',
};
