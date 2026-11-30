# 「潜渊症」(Barotrauma) 1.15.33.2 「免费伙伴更新」(DLC Companion Update)

这次本体更新于 2026 年 11 月 26 日发布。本机 Steam 构建 **26920098**，`Barotrauma.exe` 的数字版本为 **1.15.33.2**。旧原版资源的版本为 **1.13.5.0**。 [Steam 发布公告](https://store.steampowered.com/news/app/602960/view/719048701512778979?l=schinese) · [本机可执行文件](<E:/Game/SteamLibrary/steamapps/common/Barotrauma/Barotrauma.exe>) · [旧原版清单](./content-old/ContentPackages/Vanilla.xml#L3) · [新原版清单](./content-new/ContentPackages/Vanilla.xml#L3)

## 更新说明

- [完整更新](01-完整更新.md)先读战役、设备、战斗、种植以及联机方面的主要变化。
- [电路与信号](02-电路与信号.md)解释比较器的常量回退、七种组件的新脚位、改线与对接反馈。
- [供电与船载设备](03-供电与船载设备.md)解释反应堆每帧顺序、阀门、补氧、引擎和新弹药的配置。
- [种植与自动监测](04-种植与自动监测.md)解释两版的生命扣加、长藤间隔和结果机制，并给出各类作物的阈值及种植箱信号。
- [源码补充与模组接口](05-源码补充与模组接口.md)说明插件、内容包、实体与接线替换、事件动作和编辑器。
- [设备基座与容器分类](06-设备基座与容器分类.md)解释本体换装资格和费用、扩展包用途、柜体标签和多人同步。
- [战役、任务与前哨站](07-战役任务与前哨站.md)说明哨站改造、NPC 船、任务时限与声望，以及各艘原版艇的实装变动。
- [战斗、医疗与装备](08-战斗医疗与装备.md)说明怪物、肢体、武器、用药，以及装备配方和价格。
- [联机、性能与界面](09-联机性能与界面.md)说明进场、同步、可见性及客户端体验修复。
- [Wiki 查阅索引](10-Wiki查阅索引.md)按主题保留查漏时使用的条目入口。
- [港以为家扩展包 (Home & Harbor Expansion)](11-港以为家扩展包.md)说明扩展包的前哨站经营、科研、剧情与新增装备。
- [战役潜艇舱外药用种植选址](12-战役潜艇舱外药用种植选址.md)给出 17 艘可购原版艇的摆放、舱门隔离与补肥站位，以及叠箱共喷容量和产出稳定性。 [机读选址数据](data/exterior-medicinal-growing.json) · [机读叠箱容量与坐标](data/exterior-medicinal-stacks.json)
- [战役潜艇舱外种植预览图](13-战役潜艇舱外种植预览图.md)在 17 艘艇的内置预览图上标出最大叠箱方案的摆放范围、各层高度、箱数和共用喷口。

## 机器数据

从 [data/index.json](data/index.json) 读取版本、计数和各数据集的相对路径。常用入口有 [关键玩法数值](data/gameplay-values.json)、[资源文件变化](data/resources.json)和 [223 条更新日志的专题归属](data/changelog.json)。逐字段记录按物品、角色与任务、世界与界面、本地化和各类船体分开。公开程序改动另见 [源码文件和提交行范围](data/code-files.json)。`origin` 保留日志出处，`evidence` 可定位到发布版本的源码、原版 XML 或船体资源。

每条字段记录以 `element` 和 `field` 标识对象，`old`、`new` 带值及起始行。`null` 侧表示文件或节点不存在。`missingAttribute: true` 表示节点存在但未写该属性，游戏仍可能采用默认值。普通数字和布尔量在 `value` 中以 JSON 原生类型给出，`raw` 保存转换前的文本。信号文本保留字符串。`.sub` 的行号来自解压后的 XML。

## 版本与证据

本地资源引用通过本目录下的 [content-old](./content-old/) 和 [content-new](./content-new/) 访问两套原版资源。Git 忽略这两个本地目录链接。JSON 中的资源路径相对于所在的 JSON 文件，末尾的 `:行号` 标记出处。

两份资源逐文件计算 SHA-256，再按定义标识、XML 字段及解压后的船体结构核对。新快照与当前安装目录的 `Content` 逐文件一致。数据索引收录 **416** 个有实际内容差异的资源文件，并记录跨文件移动的定义。程序差异使用发布提交及它的直接父提交。Steam 公告存档有 **222** 条，本机与公开日志多一条 NPC 工作站限制，共 **223** 条。两份日志的标题均为 `v1.15.30.0`，本机版本取可执行文件的数字版本。 [公开发布提交](https://github.com/FakeFishGames/Barotrauma/commit/f3a7e789eda4d6ad3e338e68af66b3814732591a) · [直接父提交](https://github.com/FakeFishGames/Barotrauma/commit/5332d91fe05e051db61360136b317389b5f5e3f3) · [公开日志](https://github.com/FakeFishGames/Barotrauma/blob/f3a7e789eda4d6ad3e338e68af66b3814732591a/Barotrauma/BarotraumaShared/changelog.txt#L1-L24)

游戏专有名词按 `「官方简中」(游戏原文)` 书写。两版简中译名有变化时写作 `「旧译名/新译名」(游戏原文)`，可在两套原版的简中和英文资源核对。Wiki 用于发现相关分类和可能遗漏的条目。结论以资源和源码的静态复核为依据。 [原版简中词条](./content-new/Texts/SimplifiedChinese/SimplifiedChineseDLCCompanionUpdate.xml) · [原版英文词条](./content-new/Texts/English/EnglishDLCCompanionUpdateFinal.xml)
