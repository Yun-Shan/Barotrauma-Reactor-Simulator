# 1.15.40.0 热修 2 测试版

本机使用 Steam 的 **unstable 测试分支**，构建号 **27422236**。[26 条中文日志](../barotrauma-1.15.40.0/01-完整日志.md)来自游戏随附的 `DLC Companion Update Hotfix 2`。截至 2026 年 12 月 16 日核对时，Steam 上查到的最近两份补丁公告仍是 12 月 9 日的本体 1.15.38.0 和扩展包 1.29.3.0。正式分支玩家可查[上一次本体热修](../barotrauma-1.15.38.1/README.md)和[港以为家扩展包](../barotrauma-1.15.33.2/11-港以为家扩展包.md)。 [本体公告](https://store.steampowered.com/news/app/602960/view/677391697473175591) · [扩展包公告](https://store.steampowered.com/news/app/602960/view/677391697473175587) · [本机构建记录](../barotrauma-1.15.40.0/data/index.json)

## 船员穿潜水服的条件

靠近破口时，即便目标舱室还没升压，AI 船员也可能先去找潜水服。对不免疫水压的船员，游戏会检查目标舱室和与它相通的舱室。只要其中一处通向艇外的开口满足 **`Gap.Open > 0.55`**，就会判定需要潜水服。这里的 55% 是开口的开启程度，和舱内积水比例无关。 [穿戴判断与搜索参数](../barotrauma-1.15.40.0/data/gameplay-values.json) · [游戏日志第 6 行](../barotrauma-1.15.40.0/01-完整日志.md#L6)

例如，泵房外壁的开口达到 60%，泵房和走廊之间只有一道门。门开着时，准备进入走廊的船员也会考虑泵房的破口。门完全关闭后，这条通路就不参与判断。开口恰好为 55% 时，这项检查也不会触发。舱内已有致命水压等情况仍会单独触发穿戴判断。

船员现在能从淹水的舱室为潜水服取氧气罐。在艇外耗尽氧气后难以返回艇内的问题也已修复。 [取氧气罐](../barotrauma-1.15.40.0/01-完整日志.md#L24) · [缺氧返艇](../barotrauma-1.15.40.0/01-完整日志.md#L25) · [客户端核对记录](../barotrauma-1.15.40.0/data/index.json)

## 对接后的维修与堵漏

和中立艇对接后，本艇 AI 船员不会再因为对方设备损坏或船壳漏水，自行登艇维修。即便两船之间能通行，筛选维修和堵漏目标时也要检查艇的所属队伍。这样可以避免船员为修理对方的船而触发登艇冲突。 [任务筛选条件](../barotrauma-1.15.40.0/data/gameplay-values.json) · [游戏日志第 21 行](../barotrauma-1.15.40.0/01-完整日志.md#L21)

## 共用储物柜的加工设备

「加工台」(Fabricator)、「医药加工台」(Medical Fabricator)和「解构仪」(Deconstructor)可以继续关联同一个柜子。在「船坞」(Shipyard)的「自定义」(Customize)页更换其中一台，其他两台会保留。 [换装分组规则](../barotrauma-1.15.40.0/data/gameplay-values.json) · [游戏日志第 17 行](../barotrauma-1.15.40.0/01-完整日志.md#L17)

游戏先检查设备有没有配置联动换装目标。没有配置时，只更换选中的设备。有配置时，才会沿符合标签的关联物件继续查找，并检查另一台设备是否允许替换。单纯共用柜子不会把三台机器编成一组。

「弹药架」(Ammunition Shelf)的物品栏改成 **1 列 3 格**，容量仍为 3 格。沉船里的同类架子继承了这个布局。 [容器字段对照](../barotrauma-1.15.40.0/data/gameplay-values.json) · [游戏日志第 7 行](../barotrauma-1.15.40.0/01-完整日志.md#L7)

## 友军伤害与义肢

关闭「允许友军伤害」后，仍可在健康界面给队友截肢。「骨锯」(Bone Saw)的治疗组件有 10 项状态效果单独忽略这项限制。医疗技能 40 的判定从近战组件移至治疗组件，制作要求仍为 35。 [骨锯组件对照](../barotrauma-1.15.40.0/data/gameplay-values.json) · [友军伤害修复](../barotrauma-1.15.40.0/01-完整日志.md#L13)

AI 船员无法再取用尚未装到身上的义肢内置装备。职业配置指定多件相同义肢时，角色会按配置装上多件。 [义肢装备检查](../barotrauma-1.15.40.0/01-完整日志.md#L14) · [职业配置](../barotrauma-1.15.40.0/01-完整日志.md#L31) · [本版日志](../barotrauma-1.15.40.0/data/changelog.json)

## 哨站救援与生物

哨站与你敌对时，「烟灰人」(Sootman)和其他营救任务的获救者不会随之敌对。宠物和「防御机器人」(Defense Bot)也会停止攻击已戴上手铐的敌人。废弃哨站的任务标记会随目标生物一同移除，包括已被解构的生物。 [营救任务](../barotrauma-1.15.40.0/01-完整日志.md#L15) · [手铐](../barotrauma-1.15.40.0/01-完整日志.md#L16) · [任务标记](../barotrauma-1.15.40.0/01-完整日志.md#L22) · [本版日志](../barotrauma-1.15.40.0/data/changelog.json)

「虾脊螳螂」(Mantis)的隐蔽效果不会在生成前就耗尽。「分形守卫者」(Fractal Guardian)的 `Fractalguardian3` 变体在遗迹内部会忽略房间、门和墙壁这三类攻击目标。 [目标配置对照](../barotrauma-1.15.40.0/data/gameplay-values.json) · [生物修复](../barotrauma-1.15.40.0/01-完整日志.md#L18)

## 哨站对接模块的生成点

四个对接模块合计多了 **7 个人物生成点**。这些点供游戏放置角色，实际人数仍由任务和生成规则决定。各模块的寻路点数量和对接舱口位置均未改变。 [解压后的生成点编号与舱口坐标](../barotrauma-1.15.40.0/data/gameplay-values.json) · [资源指纹](../barotrauma-1.15.40.0/data/resources.json)

| 对接模块 | 1.15.38.1 人物点 | 1.15.40.0 人物点 | 两版寻路点 |
| --- | ---: | ---: | ---: |
| Docking_A1 | 1 | 3 | 53 |
| Docking_A2 | 1 | 3 | 44 |
| Docking_A3 | 1 | 2 | 51 |
| Docking_A4 | 1 | 3 | 63 |

## 联机与模组接口

语音聊天可能导致崩溃的问题已修复。Linux 上通过 Flatpak 安装游戏时，代码模组现在可以加载依赖项。 [语音聊天](../barotrauma-1.15.40.0/01-完整日志.md#L10) · [Flatpak](../barotrauma-1.15.40.0/01-完整日志.md#L28) · [本版日志](../barotrauma-1.15.40.0/data/changelog.json)

角色替换时，若 `SpawnCharacter` 启用了 `TransferInventory`，但新旧角色的槽位数不同，游戏只跳过物品转移并记录警告。旧角色仍会移除，状态、增益和控制权照常转移。 [角色替换](../barotrauma-1.15.40.0/01-完整日志.md#L34) · [本版日志](../barotrauma-1.15.40.0/data/changelog.json)

- `IsLoadedFromSave` 让状态效果区分从存档载入的角色和新建角色。
- `IgnoreFriendlyFireRestrictions` 只作用于设置了该属性的状态效果。
- `CheckLocationAction.RequiredLocationType` 可列出多个地点类型，匹配其中任意一个即可通过类型检查。
- `showitemxml` 也会列出 `ItemExtensions` 添加的组件。
- `SkillSettings.xml` 中的 `OutpostSkills` 从 `farming,hospitality` 改为 `farming;hospitality`，两个标识保持不变。

其余接口与编辑器修复见[模组制作日志](../barotrauma-1.15.40.0/01-完整日志.md#模组制作)。 [配置和程序核对记录](../barotrauma-1.15.40.0/data/gameplay-values.json)

## 版本与核对范围

客户端、专用服务器和原版清单均为 1.15.40.0。穿戴判断、任务筛选和换装规则来自本机客户端程序集的静态核对，未做游戏内联机实测。两个版本各有 2,889 个原版资源文件。上版指纹由首发快照和热修 1 的 69 条差异记录还原，本次共 22 个文件内容变化，其中 13 个为语言文件。 [版本和程序集指纹](../barotrauma-1.15.40.0/data/index.json) · [上版指纹](../barotrauma-1.15.38.1/data/resources.json) · [本版指纹](../barotrauma-1.15.40.0/data/resources.json)

核对穿戴条件可查 `HumanAIController.NeedsDivingGear` 和 `Hull.GetAdjacentHulls`。搜索参数为 5，递归分支共用计数器，不能据此推断所有相隔五道门的舱室都能查到。维修、堵漏和换装分别见 `AIObjectiveRepairItems.IsValidTarget`、`AIObjectiveFixLeaks.IsValidTarget` 和 `UpgradeManager.GetLinkedItemsToSwap`。
