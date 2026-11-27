'use strict';
const path = require('node:path');
const root = path.join(__dirname, 'blueprints');
const reports = path.join(__dirname, 'blueprint_reports');
const staging = path.resolve(__dirname, '../.cache/blueprint-build');
const originals = path.join(root, 'Blueprints_saved_blueprints');
const simplified = path.join(root, 'Blueprints_simplified_blueprints');
const retiredWateringTimer = relative => /^Blueprints_simplified_blueprints\/杂项\/植物浇水计时器(?:\([^/]+\)|_时序安全版)?\.txt$/.test(relative.replaceAll('\\', '/'));
const savedSources = [
  'backup/[WIP]新型温控反应堆 - 副本.txt', 'backup/[WIP]新型温控反应堆.txt',
  'backup/[WIP]新型温控反应堆2.txt', 'backup/[WIP]理论最优温控反应堆.txt',
  '反应堆/(WIP)反应堆燃料剩余时间计算.txt', '反应堆/KB温控反应堆.txt',
  '反应堆/LK温控-省油双模反应堆.txt', '反应堆/LK温控反应堆.txt',
  '反应堆/反应堆燃料提示.txt', '反应堆/理论最优温控反应堆.txt', '反应堆/省油公式堆.txt',
  '官船改造/袋鼠号电网控制器.txt', '杂项/(WIP)聊天栏输出器.txt',
  '杂项/植物浇水计时器(石榴爆弹专属).txt', '杂项/植物浇水计时器.txt',
  '气闸/自动气闸控制器.txt', '电网/低压电网控制器.txt'
];
module.exports = { root, reports, staging, originals, simplified, savedSources, retiredWateringTimer };
