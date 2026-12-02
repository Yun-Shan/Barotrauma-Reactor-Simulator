import { bars, compare, escape, figures, icon, panel, topicUrl } from './render.mjs';
import { gameRepository } from './catalog.mjs';
import { prostheticsTable } from './item-tables.mjs';
import { afflictionLabel } from './afflictions.mjs';

function matrix(title, headers, rows) {
  return panel(title, `<div class="table-scroll" tabindex="0" role="region" aria-label="${escape(title)}"><table>
    <caption class="sr-only">${escape(title)}</caption>
    <thead><tr>${headers.map((text) => `<th scope="col">${escape(text)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([name, ...cells]) => `<tr><th scope="row">${escape(name)}</th>${cells.map((text) => `<td>${escape(text)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`);
}

function medicalStatuses(base) {
  const resistance = panel('新增抵抗与免疫的两种状态', `<p class="resistance-source">${afflictionLabel('psychosisresistance', base)}<strong>抵抗上限 75%</strong></p>
    <dl class="resistance-targets">
      <div><dt>原有</dt><dd>${afflictionLabel('psychosis', base)}</dd></div>
      <div><dt>新增</dt><dd>${afflictionLabel('hallucinating', base)}${afflictionLabel('watchersgaze', base)}</dd></div>
    </dl><p>“稳稳当当”天赋的免疫范围也扩大到这三种状态。</p>`);
  const revisions = panel('麻痹与麻痹抗性更换图标', `<table class="status-icon-revisions">
    <thead><tr><th scope="col">更新前</th><th scope="col">更新后</th></tr></thead>
    <tbody>${['paralysis', 'paralysisresistance'].map((id) => `<tr><td>${afflictionLabel(id, base, { version: 'old' })}</td><td>${afflictionLabel(id, base)}</td></tr>`).join('')}</tbody>
  </table>`);
  return resistance + revisions;
}

function smokingEffects(base) {
  const changes = [
    ['船长的烟斗(舰长的烟斗)', 'watchersgaze', 0, 5],
    ['雪茄', 'psychosis', 6, 5],
    ['雪茄', 'opiatewithdrawal', 0, 4],
    ['雪茄', 'chemwithdrawal', 0, 4],
  ];
  return panel('烟斗与雪茄每秒消减的状态点数', `<div class="table-scroll smoking-effects" tabindex="0" role="region" aria-label="烟具的状态减量">
    <table><thead><tr><th scope="col">状态与烟具</th><th scope="col">每秒<br>更新前 → 更新后</th><th scope="col">新版半份<br>12.5 秒</th><th scope="col">新版整份<br>25 秒</th></tr></thead>
    <tbody>${changes.map(([item, id, before, rate]) => `<tr>
      <th scope="row">${afflictionLabel(id, base)}<small>${escape(item)}</small></th>
      <td>${before} → <b>${rate}</b></td><td>${rate * 12.5}</td><td>${rate * 25}</td>
    </tr>`).join('')}</tbody></table></div>
    <p class="chart-note">按住瞄准，每秒消耗 4 点烟丝或雪茄耐久。各状态最低扣到 0。</p>`);
}

function sectionLinks(items, base) {
  return `<div class="reference-links">${items.map(([key, anchor, label]) =>
    `<a href="${topicUrl(key, base)}${anchor ? '#' + encodeURIComponent(anchor) : ''}">${escape(label)}</a>`
  ).join('')}</div>`;
}

function damageChart(values) {
  const enemies = [['hammerhead_structure_attack', '锤头煞'], ['golden_hammerhead_structure_attack', '金色锤头煞']];
  const rows = enemies.flatMap(([id, name]) => [['directStructureDamage', '直接'], ['explosionStructureDamage', '范围']].map(([field, type]) => {
    const entry = values.get(id);
    return { label: name + ' · ' + type, old: entry.old[field], next: entry.new[field] };
  }));
  const max = Math.max(...rows.flatMap(({ old, next }) => [old, next]));
  return panel('两种锤头煞的破壁伤害', `<p class="chart-note"><span class="legend amber"></span> 更新前 <span class="legend teal"></span> 更新后 · 结构伤害</p>
    <ul class="damage-bars">${rows.map(({ label, old, next }) => `<li><span>${label}</span><div aria-hidden="true"><i style="--w:${old/max*100}%"></i><i style="--w:${next/max*100}%"></i></div><b>${old} → ${next}</b></li>`).join('')}</ul>`);
}

function missionSteps(values) {
  const expiry = values.get('random_mission_event_expiry').new;
  const recovery = values.get('faction_reputation_recovery').new;
  return panel('任务到期与低声望恢复', `<p>部分货运、打捞、猎怪和巢穴任务解锁后，经过 ${expiry} 个世界步便从可接列表移除。留在接任务的地点或正在执行时暂停计时。任务自带时限时，以任务为准。</p>
    <p>四个原版派系各自计算声望。低于 −50 时，每个世界步回升 1 点，直到 −50。</p>
    <div class="world-demo" data-world-demo data-expiry="${expiry}" data-limit="${recovery.recoverUpTo}" data-increment="${recovery.incrementPerWorldStep}">
    <label>距任务解锁 <input type="range" min="0" max="5" value="0" step="1" aria-label="任务解锁后经过的世界步"><output data-world-step>0 世界步</output></label>
    <div class="world-readouts"><div><span>随机解锁任务</span><strong data-world-mission>还剩 ${expiry} 步</strong></div><div><span>派系声望（起始 −53）</span><strong data-world-reputation>−53</strong></div></div>
    <p class="chart-note">示例从离开接取地点起算，任务尚未接取。</p>
    <noscript>第 3 步时，示例任务过期，声望回到 −50。</noscript></div>`);
}

function mapZones() {
  const source = `${gameRepository}/f3a7e789eda4d6ad3e338e68af66b3814732591a/Barotrauma/BarotraumaShared/SharedSource/Map/Levels`;
  return panel('关卡两端的生成限制', `<div class="guide-map-grid">
    <figure><figcaption>普通压载植物群(压载植物)孢子与 7 种 web 物件</figcaption>
      <svg viewBox="0 0 260 148" role="img" aria-label="关卡剖面示意，起点和终点通道各有一圈沿线段延伸的排除区域">
        <rect class="map-water" width="260" height="148"/><g class="map-buffer"><path d="M3 70 32 51"/><path d="m229 94 28 -20"/></g>
        <g class="map-channel"><path d="M3 70 32 51"/><path d="m229 94 28 -20"/></g>
        <path class="map-measure" d="M32 51 84 51m-1 -3v6"/>
        <text x="79" y="42">20% 图宽</text><text x="12" y="95">起点通道</text><text x="191" y="121">终点通道</text>
      </svg><p>从最近的起点或终点通道线段量起，距离小于图宽 20% 的点排除。</p>
    </figure>
    <figure><figcaption>渊洋的压电水晶</figcaption>
      <svg viewBox="0 0 260 148" role="img" aria-label="关卡横截面示意，高于起点的左侧四分之一与右侧四分之一被排除，低处仍可作为候选">
        <rect class="map-water" width="260" height="148"/><g class="map-excluded"><rect width="65" height="76"/><rect x="195" width="65" height="76"/></g>
        <path class="map-measure" d="M0 76h260"/><circle cx="23" cy="76" r="3" fill="currentColor"/>
        <text x="32" y="44" text-anchor="middle">25%</text><text x="228" y="44" text-anchor="middle">25%</text><text x="130" y="44" text-anchor="middle">50%</text>
        <text x="14" y="97">起点高度</text><text x="130" y="124" text-anchor="middle">此高度以下仍可候选</text>
      </svg><p>高于起点时，排除地图两端各 25% 的位置。其余仍按矿物生成条件筛选。</p>
    </figure></div><p class="guide-map-key"><i></i>排除候选位置 <i></i>继续筛选</p>
    <details class="citations"><summary>查看生成判定${icon('chevron')}</summary><p><a href="${source}/LevelObjects/LevelObjectManager.cs#L159-L174">普通物件筛选</a> · <a href="${source}/Level.cs#L3757-L3767">点到通道线段的距离</a> · <a href="${source}/Level.cs#L2796-L2801">固定数量矿物筛选</a></p></details>`);
}

function boardingClock() {
  const moments = [
    [0, '刚登船', '第一次警告'], [10, '10 秒', '仍是第一次警告'],
    [11, '11 秒', '已超过 10 秒，再次警告'], [20, '20 秒', '仍是第二次警告'],
    [21, '21 秒', '已超过 20 秒，遭遇艇转为敌对'],
  ];
  return panel('中立遭遇艇的登船警告', `<fieldset class="boarding-clock"><legend>累计登船时间</legend>
    <div class="boarding-times">${moments.map(([second, label], index) =>
      `<label><input type="radio" name="boarding-elapsed" value="${second}"${index === 0 ? ' checked' : ''}> ${label}</label>`).join('')}</div>
    <div class="boarding-track" aria-hidden="true"><i></i></div>
    <div class="boarding-ticks" aria-hidden="true"><span>登船</span><span>10 秒</span><span>20 秒</span></div>
    <div class="boarding-result" aria-live="polite">${moments.map(([second, label, result]) =>
      `<span data-second="${second}"><b>${label}</b> · ${result}</span>`).join('')}</div>
    </fieldset><p class="chart-note">只在限制登船的中立艇上计时。最后一名玩家离船时暂停，再登船时接着计。</p>`);
}

function limbSlots() {
  return panel('义肢槽与缺失部位', `<div class="limb-chart">
    <svg viewBox="0 0 350 220" role="img" aria-label="人体正面示意，左、右臂槽分别恢复同侧前臂和手，左、右腿槽分别恢复同侧小腿和脚">
      <circle class="limb-torso" cx="175" cy="32" r="16"/>
      <path class="limb-torso" d="M155 53 Q175 47 195 53 L193 93 187 118 163 118 157 93Z"/>
      <g class="limb-native"><path d="m155 61-14 32m54-32 14 32M166 119l-8 33m26-33 8 33"/></g>
      <g class="limb-replaced"><path d="m139 99-9 24-3 8m84-32 9 24 3 8M157 158l-4 33-10 4m50-37 4 33 10 4"/></g>
      <g class="limb-leader"><path d="M131 119h-11l-8-12H71m148 12h11l8-12h41M154 177h-20l-12-10H71m125 10h20l12-10h51"/></g>
      <g class="limb-label"><text x="13" y="103">右臂槽</text><text x="337" y="103" text-anchor="end">左臂槽</text><text x="13" y="164">右腿槽</text><text x="337" y="164" text-anchor="end">左腿槽</text></g>
    </svg>
    <dl><div><dt>手臂</dt><dd>前臂 ＋ 手</dd></div><div><dt>腿</dt><dd>小腿 ＋ 脚</dd></div></dl>
    </div><p class="chart-note">同侧的两个部位都缺失时，可在健康界面安装。义肢手计入治疗和拖拽所需的手数。</p>`);
}

function workShift() {
  return panel('站点扩建与工期', `<p>自有站点可加装接口兼容的模块。下单需满足资金、材料和研究要求。已建和待建模块合计最多 30 个，各类另有上限。</p>
    <div class="shift-caption"><strong>默认工期 4 个班次</strong><span>1 世界步 = 1 工作班次</span></div>
    <ol class="shift-track">${['还剩 3 班','还剩 2 班','还剩 1 班','建成'].map((status,i) =>
      `<li><small>第 ${i+1} 班后</small><b>${status}</b></li>`).join('')}</ol>
    <p class="chart-note">各模块可自定工期。世界步也推进生产和科研，离站时会跳过本回合已实时结算的设备。</p>`);
}

function legComparison(values) {
  const modifier = values.get('prosthetics').new.woodenLegMovementModifier;
  return panel('木腿的陆上移动倍率', bars([0,1,2].map((n) => ({
    label: n ? n + ' 条木腿' : '健康原生腿', value: 100 * (1 + n * modifier), color: n ? 'amber' : 'teal'
  })), { maximum: 100, unit: '%' }) + '<p class="chart-note">其余条件相同时，赛博腿保持 100%。游泳有独立的速度属性。</p>');
}

export function guideVisuals(key, { values, ships }, base) {
  const oldNew = (id, label, unit = '', field) => {
    const entry = values.get(id);
    return { label, unit, old: field ? entry.old?.[field] : entry.old, current: field ? entry.new[field] : entry.new };
  };
  switch (key) {
    case 'overview': return {
      '电路、供电和船载设备': sectionLinks([
        ['circuits', '等于组件equals-component与大于组件greater-component的固定值', '比较器的固定输入'],
        ['power', '帧内顺序', '涡轮响应曲线与信号顺序'],
        ['power', '进气通风口intake-vent与氧气补充', '柜架给气瓶补氧的条件'],
      ], base),
      '前哨站、换装和航行': sectionLinks([
        ['equipment', '本体战役能换什么', '船厂(船坞)设备换装'],
        ['equipment', '大型容器在船内改分类', '货柜分类与联机权限'],
        ['campaign', '遭遇艇与原版船只', '中立艇登船限制与矿骡'],
        ['harbor', '前哨站归属与扩建', '自有站点的扩建（扩展包）'],
      ], base),
      '种植': sectionLinks([
        ['farming', '新版植物参数', '十种作物的水肥与光照'],
        ['sites', '同一个喷口能同时补肥的箱数', '各艇共用喷口的箱数'],
        ['vessels', '', '17 艘潜艇的摆箱标注图'],
      ], base),
      '战斗、医疗和物品': sectionLinks([
        ['combat', 'prosthetic-items', '五种本体义肢的价格与效果'],
        ['combat', '怪物行为与破壁伤害', '锤头煞的破壁伤害'],
        ['power', 'pulse-ammo', '两种新脉冲激光弹药'],
        ['combat', '烟具怎样按时间结算', '烟斗与雪茄的状态减量'],
      ], base),
      '联机、性能和模组': sectionLinks([
        ['network', '加入回合和断开连接', '中途加入的回合同步'],
        ['network', '物理ai-和绘制性能', '离屏角色的物理计算'],
        ['modding', '插件生命周期和依赖', '代码模组的加载与依赖'],
      ], base),
    };
    case 'equipment': return {
      '本体战役能换什么': `<p>原有的同尺寸炮位换装移至船厂(船坞)的“自定义”页。这里还可在合格的安装位互换加工台、医药加工台和解构仪，基价各 3,000 马克，实际收费按当地机械服务价格和联动安装位数计算。</p>
        <p>清单或船图中选定的换装在离站载入潜艇时生效。同一位置买过的设备可免费装回，卸下设备会留下基价为 0 的设备基座。玩家艇的大型设备位不能换装制氧机。</p>`,
      '扩展包的设备布置和前哨站换装': matrix('安装位置与换装入口', ['位置', '入口', '可做的改动'], [
        ['玩家艇的合格安装位', '本体 · 船厂(船坞)“自定义”', '换装已有设备位上的加工设备'],
        ['自有潜艇或前哨站', '港以为家 · 设备和装饰目录', '购买蓝图，再选择布置位置'],
        ['自有前哨站的设备位', '港以为家 · 站内换装面板', '检查权限、价格和研究后，在当前关卡替换设备'],
      ]),
      '大型容器在船内改分类': `<p>在同队潜艇或哨站打开可操作的柜子，选择“编辑容器类型”。默认每个容器至少 8 格才显示入口，单格内能叠多少件不影响判定。</p>` +
        matrix('玩家艇可选的 16 种柜体分类', ['用途', '可选分类'], [
          ['日常储存', '居住舱柜、储存柜(仓储柜)、补给柜、食物容器'],
          ['工程与潜水', '工程柜、反应堆柜、矿物柜、潜水用具柜、潜水服容器'],
          ['武器与医疗', '武器柜、安全武器柜、医疗柜、毒物柜、医疗素材柜'],
          ['种植与捕鱼', '植物容器、鱼类容器'],
        ]) + '<p>新增的食物容器、鱼类容器在哨站也可选。可多选或清空可编辑项。选一两类时柜上直接显示名称，三类以上显示“多用途”，指向标题可看全部。</p>' +
        matrix('多人修改分类的权限', ['服务器情况', '可修改分类的玩家'], [
          ['通常情况', '服务器所有者，或有“管理战役”权限的玩家'],
          ['只有一名客户端，或所有者与持权者均未连接', '能操作该柜子的玩家'],
          ['所有者或持权者在线，但其中无人有存活且可行动的角色', '开局满 60 秒后，能操作该柜子的玩家'],
        ]),
    };
    case 'campaign': return {
      '进站、离站与站内建设': `<p>离站时一并检查玩家艇和相连的同类艇。非湿舱的总进水量达到这些舱总体积的 <strong>25%</strong>，或船内有活着的敌对生物，都会提示确认。宠物、害虫和友军除外。两项警告可同时出现，确认后仍可离站。</p>`,
      '守备、权限与失窃': compare('站内失窃与拔除植物的声望扣分', [
        oldNew('theft_reputation_penalty_per_item_maximum', '带走一件失窃物的扣分上限', ' 点'),
        oldNew('uproot_plant_reputation_penalty', '拔除站内植物', ' 点'),
      ]),
      '遭遇艇与原版船只': boardingClock(),
      '任务时限、奖励与声望': missionSteps(values),
      '关卡、沉船与剧情': mapZones(),
    };
    case 'combat': return {
      '怪物行为与破壁伤害': damageChart(values),
      '武器、爆炸与伤害归属': compare('罐装炮弹与霰弹破片的改动', [
        oldNew('canister_railgun_shell', '轨道炮罐装弹(罐装轨道炮弹)每发射出的弹丸', ' 枚', 'projectilesActuallyLaunched'),
        oldNew('canister_railgun_shell', '补装配方接受的旧弹壳最高耐久', '%', 'recycleMaximumConditionPercent'),
        { label: '霰弹破片弹药箱(霰弹破片弹箱)标准破片的断肢概率参数', old: '40%', current: '20%' },
      ]) + sectionLinks([['power', 'pulse-ammo', 'EMP 与过载脉冲弹药的命中效果和消耗']], base),
      '断肢与义肢': limbSlots() + prostheticsTable(values.get('prosthetics').new, base),
      '原生肢体与普通义肢': legComparison(values),
      '用药、状态和烟具': medicalStatuses(base),
      '烟具怎样按时间结算': smokingEffects(base),
      '潜水装备、堆叠与制作': compare('潜水服、工具与爆弹石榴精华', [
        oldNew('diving_suit', '潜水服基价', ' 马克', 'basePrice'),
        oldNew('basic_tools_stack_limit', '螺丝刀、扳手、潜水刀和万用工具在普通容器中每格的上限', ' 件', 'normalContainer'),
        { label: '爆弹石榴精华解构耗时', old: 30, current: 5, unit: ' 秒' },
        { label: '每份精华解构产物', old: '2 份爆弹石榴', current: '无' },
      ]),
    };
    case 'network': return {
      '物理、AI 和绘制性能': matrix('角色物理简化的距离（游戏距离单位）', ['版本', '默认距离', '判定条件'], [
        ['旧版', '进入 12,500，恢复 11,250', '进入门槛为完整禁用距离 25,000 的一半，恢复门槛再乘 0.9'],
        ['新版', '室内基准 2,000，室外基准 10,000', '服务端看最近玩家，客户端还考虑镜头。简化后保留主碰撞体'],
      ]) + '<p>镜头外可另设距离，默认 −1 表示关闭此项。设为正数后，进入简化状态的门槛为该值的 1.5 倍。</p>',
      '专服和模组菜单': matrix('Steam 专服描述的分段上限', ['重复字符示例', '每个字符的 UTF-8 长度', '新版每段最多容纳'], [
        ['A', '1 字节', '127 个'], ['潜', '3 字节', '42 个'], ['🌊', '4 字节', '31 个'],
      ]) + '<p>每段上限从 127 个 UTF-16 代码单元改为 127 个 UTF-8 字节，保留完整字符。描述变短时会清除多出的尾段。</p>',
    };
    case 'modding': return {
      '设备替换如何处理关联和接线': `<p>运行中换装时，用新模板的尺寸和 <code>SwapOrigin</code> 对齐安装点，再按类型和同类序号迁移组件属性。实例覆盖值与标有 <code>TransferToSwappedItem</code> 的属性分别处理。</p>
        <p>电线按端口序号接回。新面板若调换端口顺序，原线就可能接到另一种功能上。缺少对应序号时会记录警告。炮塔换装弹器只沿物品关联查找，以免误换同一电网上的设备。</p>`,
      '物品关联、舱门和编辑器': panel('编辑器的关联线', '<div class="link-colors"><span><i></i>浅绿 · 允许关联</span><span><i></i>红 · 模板不允许关联</span><span><i></i>紫 · 允许关联并排显示</span></div>'),
      '插件生命周期和依赖': `<p>含原生 DLL 的包需单独确认启用。联机时可核对版本，从 Steam 创意工坊安装所需模组。服务器不分发代码文件。</p>
        <p><code>Below</code> 先加载依赖，当前包可覆盖它。<code>Above</code> 先加载当前包。</p>` +
        matrix('插件入口 IBarotraumaPlugin', ['方法', '调用时机与用途'], [
          ['Init', '内容加载前初始化插件，可在此注册物品组件和事件动作等类型'],
          ['OnContentLoaded', '内容加载后处理已注册的资源'],
          ['Dispose', '释放插件实例'],
        ]),
      '任务、事件与可配置目标': matrix('任务解锁和事件生成的配置', ['作用对象', '条件', '范围或默认值'], [
        ['解锁任务的目标地点', '地图进度', '可指定 0–100% 中的一段'],
        ['解锁任务的目标地点', '最大距离', '默认无上限'],
        ['事件生成', '最低玩家数', '默认 0，旁观和挂机玩家不计数'],
        ['事件生成', '游戏模式', '可限制为仅在联机时生效'],
      ]),
    };
    case 'harbor': return {
      '前哨站归属与扩建': workShift(),
    };
    case 'sites': return {
      '舱室边界、船壳与操作站位': matrix('舱外箱位的三个条件', ['船体结构', '对摆箱和采收的影响'], [
        ['舱室（Hull）', '箱体要完全落在舱室矩形之外'],
        ['船壳碰撞体', '开口和封墙决定角色能否游过、喷口能否瞄准'],
        ['艇体背景板', '产物落点要有同艇可附着的背景板，才能随艇移动'],
      ]),
      '封墙后的采收': matrix('鮣鱼级与座头鲸级的封墙采收路线', ['艇型与箱数', '封墙后的工程舱或夹层', '已核验的采收路线'], [
        ['鮣鱼级 · 61 箱', '两层船壳之间仍可从外海进入', '从外海绕过小艇，游入夹层'],
        ['座头鲸级 · 47 箱', '工程舱仍有水', '在工程舱贴底游动，可从舱内收全'],
        ['座头鲸级 · 47 箱', '工程舱已排干', '重新切开第 2 节墙，进水后采收'],
      ]),
      '核验范围和坐标': panel('各艇最大箱组的组件复验', figures([
        { label: '原版潜艇', value: ships.length, unit: ' 艘' },
        { label: '养到满株', value: 4180, unit: ' 株' },
        { label: '产出附着与随艇移动', value: 55152, unit: ' 次' },
      ]) + '<p class="chart-note">复验用原版组件与船体几何重放站位。实际游动、手持动画和鼠标瞄准仍以游戏画面为准。</p>'),
    };
    default: return {};
  }
}
