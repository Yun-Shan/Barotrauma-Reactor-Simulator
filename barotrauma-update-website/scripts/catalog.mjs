export const releaseDate = '2026-11-26';
export const previewVersion = '1.15.40.0';
export const previewDirectory = `barotrauma-${previewVersion}`;
export const hotfixVersion = '1.15.38.1';
export const hotfixDirectory = `barotrauma-${hotfixVersion}`;
export const steamAnnouncement = 'https://store.steampowered.com/news/app/602960/view/719048701512778979?l=schinese';
export const harborAnnouncement = 'https://store.steampowered.com/news/group/1738300/view/698783137904197732';
export const docsArchive = 'https://github.com/Yun-Shan/Barotrauma-Reactor-Simulator/blob/c3f438fdade03d5f2ccf437db88ccb8ba68cda02/docs/barotrauma-1.15.33.2';
export const gameRepository = 'https://github.com/FakeFishGames/Barotrauma/blob';

export const topics = [
  { key: 'hotfix2', file: `../${previewDirectory}/README.md`, name: `${previewVersion} 热修 2 测试版`, blurb: '船员会在舱压升高前穿上潜水服。与中立艇对接后，船员也不再擅自登艇维修。' },
  { key: 'hotfix', file: `../${hotfixDirectory}/README.md`, name: `${hotfixVersion} 热修 1`, blurb: '反应堆涡轮、按键灯色、种植修复，以及日志未展开的船体变更。' },
  { key: 'overview', file: '01-完整更新.md', name: '玩法速览', blurb: `免费伙伴更新、热修 1 和 ${previewVersion} 测试版的玩法变化。` },
  { key: 'circuits', file: '02-电路与信号.md', name: '电路与信号', chart: '电路与信号', blurb: '等于组件和大于组件可预设两路输入。七种元件新增接线端，可改写错误输出(假输出)。' },
  { key: 'power', file: '03-供电与船载设备.md', name: '供电与船载设备', chart: '供电与设备', blurb: '反应堆先发功率、后发温度。柜架给气瓶补氧须有电、有氧流。' },
  { key: 'farming', file: '04-种植与自动监测.md', name: '种植与自动监测', chart: '种植与监测', blurb: '原版十种作物的水肥、光照和健康参数，以及热修后的清空、机器人照料与产出。' },
  { key: 'equipment', file: '06-设备基座与容器分类.md', name: '设备基座与容器分类', chart: '设备与容器', blurb: '更换加工设备、恢复换装前的自定义值，并为船上的大型容器调整分类。' },
  { key: 'campaign', file: '07-战役任务与前哨站.md', name: '战役、任务与前哨站', chart: '战役与前哨站', blurb: '检查站可对接或游入。航线上新增运输艇与矿艇遭遇，矿骡开放购买。' },
  { key: 'combat', file: '08-战斗医疗与装备.md', name: '战斗、医疗与装备', chart: '战斗与装备', blurb: '重击可能使活着的角色断肢，义肢按左右侧安装。' },
  { key: 'network', file: '09-联机性能与界面.md', name: '联机、性能与界面', chart: '联机与性能', blurb: '中途加入回合可看到已有目的地、任务和买卖队列。远处角色的物理简化改按室内、室外分别判定。' },
  { key: 'modding', file: '05-源码补充与模组接口.md', name: '源码与模组接口', chart: '源码与模组', blurb: '设备替换时的接线顺序、DLL 插件的加载与停用，以及模组可覆盖的物品和事件配置。' },
  { key: 'harbor', file: '11-港以为家扩展包.md', name: '「港以为家扩展包」(Home & Harbor Expansion)', blurb: '1.29.3.1 热修涵盖反应堆、哨站管理和水培。主菜单启用后需开启新战役。' },
  { key: 'wiki', file: '10-Wiki查阅索引.md', name: 'Wiki 条目索引', blurb: '按游戏系统查找本次更新涉及的 Wiki 条目。' },
  { key: 'sources', file: 'README.md', name: '版本、来源与数据', blurb: '测试分支与公开补丁的版本、资源指纹、数值和译名。' },
];

export const topicGroups = [
  { name: '出航与整备', keys: ['hotfix2', 'hotfix', 'overview', 'campaign', 'equipment', 'combat'] },
  { name: '船上工程', keys: ['circuits', 'power'] },
  { name: '种植与采收', keys: ['farming'] },
  { name: '扩展与联机', keys: ['harbor', 'network', 'modding'] },
  { name: '查阅资料', keys: ['wiki', 'sources'] },
];

export const resourceStates = { added: '新增', modified: '修改', removed: '移除' };

export const cropNames = {
  plant_creepingorangevineseed: '爆弹石榴',
  plant_tobaccovineseed: '烟草藤',
  plant_saltvineseed: '盐藤',
  plant_raptorbaneseed: '迅猛龙杀手',
  plant_banana: '香蕉树',
  plant_fiberplant: '活性纤维植物',
  plant_elastinplant: '弹性纤维植物',
  plant_aquaticpoppy: '水生罂粟',
  plant_yeastshroom: '水生酵母菌',
  plant_slimebacteria: '史莱姆变形细菌',
};

const cropEnglishNames = {
  plant_creepingorangevineseed: 'Pomegrenade',
  plant_tobaccovineseed: 'Tobacco Vine',
  plant_saltvineseed: 'Salt Vine',
  plant_raptorbaneseed: 'Raptor Bane',
  plant_banana: 'Banana Tree',
  plant_fiberplant: 'Fiber Plant',
  plant_elastinplant: 'Elastin Plant',
  plant_aquaticpoppy: 'Aquatic Poppy',
  plant_yeastshroom: 'Sea Yeast Shroom',
  plant_slimebacteria: 'Slime Bacteria',
};

export const cropLabel = id => `「${cropNames[id]}」(${cropEnglishNames[id]})`;
