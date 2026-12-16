# 「潜渊症」(Barotrauma) 1.15.38.1 热修详解

2026 年 12 月 10 日核对的本机 Steam 构建为 **27259409**，客户端、专用服务器和原版清单均为 **1.15.38.1**。本机日志与公开发布提交 `de22774` 全文一致，仍使用 `DLC Companion Update Hotfix 1`，共 **76 条**。Steam 新闻的标题为 **1.15.38.0**，下文采用本机可执行文件的数字版本。此前记录的 **1.15.36.0** 属于同名热修，1.15.38.1 把日志重排为改动、种植、多人游戏、修复、模组制作五部分，并增加 **16 条**。 [完整热修日志](../barotrauma-1.15.38.1/01-完整日志.md) · [官方发布提交](https://github.com/FakeFishGames/Barotrauma/commit/de22774ea772087b3d97247454d5c374cb83a01f) · [Steam 公告](https://store.steampowered.com/news/app/602960/view/677391697473175591)

## 电路、灯光与设备

- 「按键」(Button)、「按键门」(Door with Buttons)、「按键带窗门」(Windowed Door with Buttons)和「按键舱口」(Hatch with Buttons)现在可在游戏中编辑按键灯色。`AllowInGameEditing` 从关闭改为开启，模板带有旧实例的升级条目。三个门模板的两侧按键灯都开放编辑，对接状态灯继续使用原有设定。潜艇编辑器的灯数上限也跳过仅绘制贴图的灯。
- 「生长灯」(Grow Light)的接线面板移除了 `set_color`。当前只提供 `power`、`toggle`、`set_state`，原版模板也未开放游戏内灯色编辑。这一项来自 XML，对应首发网站上的灯色接线演示已退役。
- NPC 遭遇艇的接线面板默认为锁定。任务载入时会锁本艇及与其连接的艇上各设备的 `ConnectionPanel`，因此只比对船体文件里原先储存的锁定标志会漏算。脚本任务可用 `LockConnectionPanels` 控制，默认开启。已有接线仍可工作。原版玩家购买的「逆戟鲸级」(Orca)与 NPC 版本分别储存。
- 「正则表达式查找组件」(RegEx Find Component)的手输表达式会保留反斜杠。现在可以直接输入字符序列 `\n` 来匹配换行。复制旧存档中的表达式时，以编辑框显示的实际内容为准。
- 「潜水服柜」(Diving Suit Locker)与三槽「氧气罐置物架」(Oxygen Tank Shelf)可用连接目标中，`oxygenerator` 修正为 `oxygengenerator`。前者是「制氧机」(Oxygen Generator)的物品标识，后者是其配置中用于连接匹配的标签。连接「进气通风口」(Intake Vent)仍属同一套补氧机制。这项差异见原版 XML。
- 换装后再换回同种设备会恢复该设备先前的自定义参数，例如「加工台」(Fabricator)的加工速度和「制氧机」(Oxygen Generator)的制氧量。炮塔探照范围和「反应堆」(Nuclear Reactor)输出等则修复了重复叠加升级的问题。组件状态按物品模板标识分别保存，装回时先恢复这一组状态，再应用允许跨设备继承的属性。传递和加载升级属性时先读升级前的原值，再依据升级等级计算。 [首发的换装功能](../barotrauma-1.15.33.2/06-设备基座与容器分类.md)
- 「反应堆」(Nuclear Reactor)的涡轮从每轮调节 **2 次恢复为 1 次**。后段收到的接线目标要等下一轮才影响实际裂变和涡轮。本轮依然先发功率、负载和燃料，再发温度、过热告警。以每秒 60 轮、目标固定且从 0% 调至 100% 为例，经过 1 游戏秒，涡轮实际值从上版的 **86.7%** 变为 **63.5%**。机器人值守时也优先处理符合维修条件且已损坏的反应堆。 [帧内顺序](../barotrauma-1.15.33.2/03-供电与船载设备.md#帧内顺序) · [反应堆源码](https://github.com/FakeFishGames/Barotrauma/blob/de22774ea772087b3d97247454d5c374cb83a01f/Barotrauma/BarotraumaShared/SharedSource/Items/Components/Machines/Reactor.cs#L150-L222)
- 「矿骡」(Mule)的「反应堆」(Nuclear Reactor)额定最大输出 **3,200 → 3,500 kW**。已安装的 4 个「潜水服柜」(Diving Suit Locker)与 4 个三槽「氧气罐置物架」(Oxygen Tank Shelf)实例补上供氧组件。5 个「或组件」(Or Component)和 1 个「与组件」(And Component)的面板补上 `set_falseoutput`，另有 1 个「探照灯」(Searchlight)补上 `set_state`。这是船体资源层的变化。 [船载设备](../barotrauma-1.15.33.2/03-供电与船载设备.md#电池分配器与-npc-船网) · [逐项数值](../barotrauma-1.15.38.1/data/gameplay-values.json)
- 「操作武器」(Operate Weapons)的控制器筛选由 `periscope` 扩大到同时识别 `nonswappableperiscope`。炮塔修复对哨站的队伍检查反转。拾取一叠物品时，隐藏的物品（如船体里隐藏的「线缆」(Wire)）会留在原位。 [炮塔源码](https://github.com/FakeFishGames/Barotrauma/blob/de22774ea772087b3d97247454d5c374cb83a01f/Barotrauma/BarotraumaShared/SharedSource/Items/Components/Turret.cs)

## 园艺与采收

- 刚种下、尚无藤格的原版作物满生命现在为 **100**。上限按 `max(100 + 每格生命 × 现有藤格数, 10)` 计算。旧版按 `每格生命 × max(现有藤格数, 1)` 计算。因此第一格长出时现在也会提高上限，并延续原有生命比例。
- 五种药用作物的缺水下限由 **99% 降至 95%**。100 单位满箱时，两格普通药用作物每轮耗水 **1.8**，无补水可连续通过 **3** 轮水位检查。三格满株的「水生罂粟」(Aquatic Poppy)耗水由每秒 **1.8 → 0.9**，满箱可通过 **6** 轮。药材仍会在面板百分比四舍五入之前按实际水量结算。
- 「水生罂粟」(Aquatic Poppy)的藤格上限 **2 → 3**、生长速度 **0.0011 → 0.00167**、长藤尝试间隔 **910 → 599 游戏秒**、每格耗水 **0.9 → 0.3**、每格生命加成 **90 → 60**，满株生命 **180 → 280**。原版资源也调整了外观和产物物理体，`radius` **30 → 22**、`width` **30 → 5**。
- 「盐藤」(Salt Vine)水位高于 **55%** 时每游戏秒扣除的生命从 **0.162 → 0.081**。盐度仍能为它恢复生命，水过多仍会暂停长藤。「烟草藤」(Tobacco Vine)的花与叶也调整了着色。
- 「清空」(Empty)只把水、肥料和盐度归零，箱内作物继续保留。要撤掉作物可用「拔除」(Uproot)。排掉别人种植箱里的水肥盐仍会触发与拔株相同的归属反应。播种、拔株或清空后检查面板保持打开。最新版简中提示也已明确写出会保留作物。
- 「大型种植箱」(Large Planter Box)基价 **120 → 180 马克**，制作材料由 **2** 份「钢条」(Steel Bar)与 **1** 份「塑料」(Plastic)提高到 **3** 份与 **2** 份，解构返还的钢条由 **1 → 2**。它现在启用 `GrabWhenSelected`。两种箱的通电指示灯现在检查 `HasLivingPlant`，箱中有未枯死且健康大于零的作物才亮。「小型种植箱」(Small Planter Box)贴图裁切 **128×128 → 107×106**。两种箱解构时，原本获取钢条和塑料分别要求输入箱体至少有 **50%**、**100%** 耐久。现在移除了这两项门槛，有效的箱体可按新配方解构。

[种植与自动监测](../barotrauma-1.15.33.2/04-种植与自动监测.md#药用产物掉落)

## 战役、船员与联机

- 民用 NPC 船员默认忽略派系敌对，军艇不再因原先的目标判定攻击民船。登船限制及遇袭反击仍分别判定。从艇外用手持武器或爆炸物造成伤害时，NPC 船员也会反应。帮 NPC 潜艇打怪时，船上得至少有一名船员存活，且无船员将玩家队标为敌对，才可能获得该派系的援护声望。
- 成功带离出发哨站的失窃物现在可保留，即使回合结束时携带者仍在艇外。多人战役的客户端按服务器战役状态更新已从哨站取走的物品。信标站受损也不会再错误扣除关卡初次载入时的哨站派系声望。
- 还原情境指令「为设备补充燃料」(Refuel Devices)。原版 `refuelitems` 移除了 `hidden="true"`，对象仍由 `refuelableitem` 标签匹配。机器船员在收纳物品时的卡路径、炮塔隔墙探知目标和无手角色执意走梯也有修复。
- 玩家版「逆戟鲸级」(Orca)有两个「机械师」(Mechanic)出生点补上 `id_mechanic`，最新版也为 NPC 版的机械师点补上 `id_mechanic_npc`。五套原版前哨站地形配置将入口、出口的横坐标由 **0.4、0.6 → 0.5、0.5**。关卡生成会预留哨站的进出空间，并处理异星废墟阻塞主通道的情况。战役接近可游入的检查点时，可以在有译文的语言中看到新提示。当前简中资源尚无本提示。
- 最新的八个原版对接模块各加了一个「岗哨」(Guardpost)，供启用扩展包的哨站管理使用。部分模块重排通道、门灯和布线。六个农场模块的小型箱实例由 **64×64 → 53×53**，部分接线与装饰位置也随之调整。
- 「烟灰人」(Sootman)的越狱事件新增撤离指令。起火后，玩家船员的机器人会随剧情撤向潜艇指挥区，**120 秒**后撤销该指令。哨站宿舍的「橱柜」(Cabinets)补上 `container` 标签。这两项见事件和哨站 XML。
- 服务器列表上限 **500 → 1,250**，优先列出玩家较多的服务器，并滤掉无所有者的服务器。中途加入时同步回合已用时间，客户端显示的工作班次进度随之对齐。客户端执行 `gameversion` 时在本地回报版本。浏览器还会标记开启 DLC 的房间。 [联机与界面](../barotrauma-1.15.33.2/09-联机性能与界面.md)
- 事件强度计算新增小型敌人门槛。战斗强度低于 **20** 的敌对 AI 不会进入该项统计，防止大量「锤头煞幼体」(Hammerhead Spawn)或「群食者」(Swarm Feeder)压住后续事件。带指定沉船的任务会按稳定次序选择沉船，修复客户端任务列表尚未同步排序时可能选出不同沉船的问题。 [关卡生成源码](https://github.com/FakeFishGames/Barotrauma/blob/de22774ea772087b3d97247454d5c374cb83a01f/Barotrauma/BarotraumaShared/SharedSource/Map/Levels/Level.cs) · [事件强度源码](https://github.com/FakeFishGames/Barotrauma/blob/de22774ea772087b3d97247454d5c374cb83a01f/Barotrauma/BarotraumaShared/SharedSource/Events/EventManager.cs#L1078-L1118)
- 医疗机器人报告新发现的轻伤时新增回合时间门槛。回合要开始超过 **5 游戏秒**，识别到的轻伤才会触发语音。 [医疗 AI 源码](https://github.com/FakeFishGames/Barotrauma/blob/de22774ea772087b3d97247454d5c374cb83a01f/Barotrauma/BarotraumaShared/SharedSource/Characters/AI/Objectives/AIObjectiveRescueAll.cs#L43-L79)

## 义肢、编辑器与模组

- 「木腿」(Peg Leg)和「钩子」(Hook Arm)由原版无配方变为可在「加工台」(Fabricator)制作。两者都需要「医疗」(Medical) **30**，耗时 **15 秒**。木腿用 **1** 份「钢条」(Steel Bar)与 **1** 份「塑料」(Plastic)，钩子用 **2** 份钢条。两种均可在 **10 秒**解构为 **1** 份钢条。原版「钩子」(Hook Arm)和「木腿」(Peg Leg)的英文显示名也已修正。
- 断肢现在考虑减免后的伤害。断肢角色仍可发生画皮转化。读取单人存档时，自带内部物品的装备不再因此被转入行李袋。义肢贴图可设 `HideLimb`，职业预置义肢可用 `equip="true"`，以断肢为目标的 `OnSevered` 可以施加状态。
- 「战斗潜水服」(Combat Diving Suit)和「带鳍潜水服」(Slipsuit)解构返还的「钛铝合金」(Titanium-Aluminum Alloy)各由 **2 → 1**，「深渊潜水服」(Abyss Diving Suit)由 **3 → 2**。资源中的「快速修复者」(Quickfixer)标为增益，诊所不会再把它列入可治疗状态。 [战斗与装备](../barotrauma-1.15.33.2/08-战斗医疗与装备.md)
- 修复对接口所在图层开关导致的崩溃，以及关闭后重开图层恢复了禁用碰撞的问题。事件新增难度检查位置、NPC 对话战役元数据条件和可由状态效果设置的 `IsCriminal`。插件的托管程序集和原生库从自身内容包目录加载，已签名插件的原生库也需计入签名。 [模组与配置](../barotrauma-1.15.33.2/05-源码补充与模组接口.md)

## 扩展包与版本资料

同批公开的「港以为家扩展包」(Home & Harbor Expansion)清单和日志均为 **1.29.3.1**，清单要求本体 **1.15.38.1**。扩展包的设备、哨站和研究修复已汇入专题。本机 `DLC` 目录为空，扩展包一节以官方清单、日志和源码为依据。 [扩展包专题](../barotrauma-1.15.33.2/11-港以为家扩展包.md) · [公开扩展包清单](https://github.com/FakeFishGames/Barotrauma/blob/de22774ea772087b3d97247454d5c374cb83a01f/DLC/Home%20%26%20Harbor/SharedSource/filelist.xml#L1-L3)

当前简中资源将「水培罂粟」(Aquatic Poppy)改为「水生罂粟」(Aquatic Poppy)，「小号种植箱」(Small Planter Box)改为「小型种植箱」(Small Planter Box)，「烟鬼」(Sootman)改为「烟灰人」(Sootman)。扩展包的本体介绍使用「嫡裔」(The Descendants)。 [简中译名对照](../barotrauma-1.15.38.1/data/localization.json)

热修对照用首发 **1.15.33.2** 的 `Content - New` 和本机 **1.15.38.1** 的 `Content`。两侧各 **2,889 个文件**，有 **69 个同路径文件**的 SHA-256 改变。与上次核对的 **1.15.36.0** 指纹相比，有 **37 个同路径文件**变化。上一版的 XML 值按留存快照或归档差异核对，船体解压后查设备、接线和出生点。 [首发到当前的资源指纹](../barotrauma-1.15.38.1/data/resources.json) · [上次核对到当前的资源指纹](../barotrauma-1.15.38.1/data/resources-from-1.15.36.0.json) · [逐项数值](../barotrauma-1.15.38.1/data/gameplay-values.json) · [简中改名对照](../barotrauma-1.15.38.1/data/localization.json)

内置日志另保留标题为 **1.15.34.1** 的首发正文。与原归档的 223 条正文相比，只有「为设备补充燃料」(Refuel Devices)条目的示例由「反应堆」(Nuclear Reactor)改为「酒精发电机」(Ethanol Power Generator)。首发归档继续保留原行号。 [首发更新档案](../barotrauma-1.15.33.2/README.md) · [当前公开日志](https://github.com/FakeFishGames/Barotrauma/blob/de22774ea772087b3d97247454d5c374cb83a01f/Barotrauma/BarotraumaShared/changelog.txt) · [热修版本索引](../barotrauma-1.15.38.1/data/index.json)
