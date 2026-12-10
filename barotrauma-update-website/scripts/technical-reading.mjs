import { bars } from './render.mjs';
import { referenceTable } from './reference-table.mjs';

function outpostTaxExample() {
  const population = 8;
  const samples = [126, 200, 240].map(wealth => ({
    label: `财富 ${wealth}`,
    value: Math.floor(Math.min(wealth, 200) * population / 10),
  }));
  return `<h3>${population} 名居民每世界步的税款</h3>${bars(samples, { maximum: 160, unit: ' 马克', ticks: [0, 80, 160] })}
    <p class="chart-note">示例固定人口，仅改变财富。税款取财富与 200 中的较小值，乘当前人口，除以 10 后向下取整。正数先存入站点余额，领取时才转入公款或单人钱包。</p>`;
}

// The adjacent diagrams carry the shared figures. A detail label keeps the
// original passage available for looking up individual items, settings or fixes.
const harbor = {
  '前哨站归属与扩建': {
    body: '<p>站点可由任务或事件赠予，也可认领废弃站点。武力夺站会使原派系立即敌对，并可能招来反攻。声望足够时可替派系认领。玩家离站后仍可远程安排扩建，多人建造需要“管理战役”权限。</p>',
    detail: '闸门与归属限制、可建模块和取消订单的退款',
  },
  '目录布置、设备换装与关联': {
    body: `<p>蓝图可布置在自有站点和潜艇上，滚轮调整前后层次。购买受资金、材料、研究和目录开放条件限制，部分装饰需要派系声望。站内的核反应堆(反应堆)、制氧机和加工台可安装、升级或原地更换，部分替换件需要研究。</p>
      <p>Link Tool 可让加工台或解构仪显示关联柜内的物品，也可连接导航终端和声呐监视器。两端都要符合关联类型和数量限制。</p>`,
  },
  '居民、经济与航运': {
    body: '<p>空床位允许居民迁入。食物、氧气和床位限制人口，居民的技能与幸福度影响产量。玩家站和 NPC 站都会结算资源。地图上的船只运送物资或人员，干预运输会影响站点补给。</p>' + outpostTaxExample(),
    detail: '居民调派、幸福度、工作站配方与邻站贸易',
  },
  '科研、传送与新剧情': {
    body: referenceTable('科研、传送和派系扩张各自的条件', ['项目', '生效条件', '结果'], [
      ['研究等级', '当前关卡或已发现的自有站点有相应工作站在运行，且满足前置项目和剧情要求', '研究点投入所选项目，可解锁设备、模块、升级或配方'],
      ['传送捷径', '剧情已开启传送网络，地点既有前哨站(哨站)又有传送节点', '该地点可使用传送捷径'],
      ['「嫡裔」(The Descendants)扩张', '剧情另行开启派系扩张', '可沿传送节点向较早的生物群系扩张'],
    ]) + '<p>启用扩展包会关闭木星辐射。</p>',
    detail: '更换研究项目、派系扩张与剧情结局',
  },
  '守站、袭击与生物': {
    body: '<p>敌对派系、海盗或附近巢穴的怪物都可能袭击站点，失守可能损失人员和物资。怪物分波进攻，优先攻击站点。对付敌艇时，将其击沉至任务规定的深度即可算作击败。</p>',
    detail: '站点安保、登舰舱、通风口感染与新增生物',
  },
  '舰船、武器和义肢': {
    body: `<p>「嫡裔」(The Descendants)新增四种舰船。Singularity Reactor 的输出随奇点强度上升，遏制会消耗部分输出。失稳持续到逃逸时，设备耐久归零、停机，奇点失去约束。</p>
      <p>蜂群鱼雷可用激光制导，大型鱼雷有破壳、登舰和奇点等弹头。赛博义肢包括内置工具的手臂、水下推进腿和热成像眼部义体。</p>`,
    detail: '派系舰船、推进器、舰载与手持武器、义肢清单',
  },
};

const network = {
  '加入回合和断开连接': {
    body: '<p>中途加入能看到已有目的地、任务和买卖队列。回大厅再加入也能看到服务端的任务结果，包括剧情判定失败的任务。联机开局时，敌对 NPC 潜艇会等待玩家完成装载与同步。</p>',
    detail: '实体事件补发、断线原因与日志权限撤销',
  },
  '联机交互与物品状态': {
    body: `<p>距离<strong>超过服务器交易上限的 90%</strong>时，客户端就会关闭商店。旧版可能直到服务器拒绝交易时才发现离得太远。</p>
      <p>多人回答同一段对话时，迟交答案的玩家也会结束等待。手部受伤造成的瞄准摇晃改按同一输入帧同步，满背包时也能从解构仪取出尸体。</p>`,
    detail: '会话切换、平台回弹、物品库存与船体翻转',
  },
  '物理、AI 和绘制性能': {
    body: '<p>站内 NPC 减少了重复搜查失窃物品和对无关目标作出反应的次数。船员从艇外返回移动中的潜艇、通过气闸后关门时，寻路更稳定。大型遗迹生成的等待也有所缩短。</p>',
    detail: 'NPC 筛选、导线裁剪、场景绘制与载入画面修复',
  },
  '游戏提示、地图界面与文本': {
    body: '<p>手持式物品搜寻器用绿点标出角色位置，对接同队船只时，标记会随平面图缩放。技能说明可在 Tab 界面、人力管理员和死亡提示中查看。对话框遮住背包时，点击不会穿透到物品。</p>',
    detail: '载入与教程提示、角色气泡、缺译回退和按键配置',
  },
  '专服和模组菜单': {
    body: `<p>新增的 <code>packagecount</code> 让客户端能显示服务器列表省略了多少个内容包。模组菜单首次打开就能显示更新，预览图载入失败会有提示，在游戏内安装的扩展包也能正常启用。</p>
      <p><code>ban</code>、<code>banaddress</code>、<code>banip</code> 可在一行填写对象、时长和原因。时长可用小数，<code>0.5h</code> 表示半小时。另增 <code>unbanip</code> 别名与终端的 <code>-simpleio</code> 模式。<a href="modding.html#编辑器与内容载入修复">资源重载与保存文件名修复</a></p>`,
  },
};

const modding = {
  '设备替换如何处理关联和接线': {
    body: '<p>用 <code>BlockedSubmarineTypes</code> 可限制替换件适用的船种。物件和船种检查通过后，已购替换件直接通过，未购替换件再走插件判定。<a href="equipment.html#本体战役能换什么">船厂(船坞)可换的设备与安装费</a></p>',
    detail: '自定义页筛选、替换回调、容器初始物品与联网实体 ID',
  },
  '物品关联、舱门和编辑器': {
    body: '<p>用 <code>ShowLinks</code> 控制编辑器里的关联线。游戏中物件是否显示、是否更新，由下列字段区分。</p>' +
      referenceTable('隐藏、停用与关联隐藏', ['字段', '作用'], [
        ['HiddenInGame', '隐藏物件，物件仍会更新'],
        ['IsDisabled', '隐藏并停用物件或结构。若是舱门，同时关闭门的物理体与关联开口'],
        ['IsHiddenByLinkedEntity', '标记这个实体因关联对象而隐藏'],
      ], { codeLabels: true }),
    detail: '双向关联、关系保存、旧船种与站点任务权限',
  },
  '插件生命周期和依赖': {
    body: '<p>同一运行目标、平台和依赖组合只能匹配一份主程序集，可另带辅助程序集。资源路径里的 <code>%ModDir:依赖标识%</code> 引用依赖包。可选依赖允许缺失，<code>FileGroup</code> 可按依赖是否存在选用文件。</p>',
    detail: '依赖匹配和条件语法、组件注册、HarmonyX 与同步默认值',
  },
  '内容扩展和触发效果': {
    body: '<p><code>ItemExtensions</code> 按物品 ID 或标签给已有物品追加组件。一个物品同时匹配多个条件时，同一扩展仍只应用一次。</p>' +
      referenceTable('覆盖来源与目标组件的查找路径', ['配置', '按什么顺序查找'], [
        ['StatusEffectOverride', '设备自身的内容物 → 关联设备的内容物。取首个同标识的效果，覆盖后不再递归查找'],
        ['AttackOverride', '同样先查自身内容物，再查关联设备的内容物。放电组件可读取这种攻击覆盖'],
        ['LinkedItemComponent', '从当前设备出发 → 关联设备 → 指定的组件'],
        ['ParentLinkedItemComponent', '从物品出发 → 所在容器 → 容器关联的设备 → 指定的组件。例如装弹器内的物品可选中关联炮塔的组件'],
      ], { codeLabels: true }) + '<p>两种组件目标都用 <code>TargetItemComponent</code> 指定组件类型。</p>',
    detail: '物品 ID 缺省值、舱内外筛选、生成偏移、触发器施力与维修工具',
  },
  '任务、事件与可配置目标': {
    body: '<p>潜艇遭遇可分别配置行为、胜败条件和随船货物。任务脚本用 <code>ExpireAfter</code> 设置期限，事件用 <code>MinPlayerCount</code> 设置最低人数。角色标签和事件日志均可跨回合保留。</p>',
    detail: '遭遇类型、出售门槛、事件动作、群体选敌与断肢上限',
  },
  '编辑器与内容载入修复': {
    body: `<ul><li>潜艇编辑器保留缺氧、人工智能核心舱和进水警告的屏蔽设置，测试站点模块时保留标签。角色编辑器(人物编辑器)重载时会检查精灵是否有效。</li>
      <li>保存内容包或物品组合时会处理名称末尾的点和空格。缺图或地点肖像缺失时，记录异常后继续载入。</li>
      <li>横向生物精灵爬梯时会停用游姿补偿。使用 <code>RandomMovement</code> 的炮塔在 <code>AimDelay=0</code> 时不再抖动。</li></ul>`,
  },
  '本体与扩展包': {
    body: '<p>《港以为家》与本体同次发布，采用独立插件、版本和日志。扩展包的 <code>SingularityReactor</code> 继承本体新增的 <code>ReactorBase</code>。<a href="harbor.html">《港以为家》的站点、科研与装备</a></p>',
  },
};

const topics = { harbor, network, modding };

export function technicalReading(topicKey, rawHeading) {
  const sections = topics[topicKey];
  return sections && Object.hasOwn(sections, rawHeading) ? sections[rawHeading] : undefined;
}
