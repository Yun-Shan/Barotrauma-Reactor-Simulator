import { afflictionLabel } from './afflictions.mjs';
import { count, escape, icon, localizedText } from './render.mjs';

function dataTable(title, headings, rows) {
  return `<div class="table-scroll" tabindex="0" role="region" aria-label="${escape(title)}">
    <table${headings.length === 2 ? ' style="min-width:100%"' : ''}><caption>${escape(title)}</caption>
      <thead><tr>${headings.map(label => `<th scope="col">${escape(label)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([label, ...cells]) => `<tr><th scope="row">${escape(label)}</th>${cells.map(value => `<td>${escape(value)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
}

function disclosure(title, content) {
  return `<details class="reading-notes"><summary>${escape(title)}${icon('chevron')}</summary>${content}</details>`;
}

function ethanol(values) {
  const spec = values.get('ethanol_generator').new;
  return {
    body: `<p>酒精发电机用一个医用酒精(酒精)槽供料，最多向电网输出 <strong>${spec.maximumOutputKw} kW</strong>。它自带电荷，不能从电网充电。</p>` +
      dataTable('燃料、电荷与输出', ['条件', '设备反应'], [
        ['燃料留在槽内', `把电荷设为 ${spec.energyChargePerRefillEffect}（容量上限）。设备自身持续消耗电荷，效果值为 −20`],
        [`设备浸水，或所在舱氧比例低于 ${spec.minimumHullOxygenPercent}%`, `电荷清零，停止供电`],
        ['disable_output 收到信号', '收到字符 0 时允许供电，其他字符串关闭输出'],
        [`设备运行且电荷大于 ${spec.conditionLossRequiresChargeAbove}`, `消耗燃料耐久，效果值为 −${spec.conditionLossEffect}`],
      ]) +
      `<p><code>${spec.ports.powerOutput[0]}</code> 向电网供电。信号端 <code>${spec.ports.signals[0]}</code>、<code>${spec.ports.signals[1]}</code>、<code>${spec.ports.signals[2]}</code> 分别报告设备耐久、负载和输出功率。维修用螺丝刀，要求电气工程 55。</p>`,
  };
}

function intake(values) {
  const flow = values.get('intake_vent').new.maximumFlowPerReceiver;
  const refill = values.get('oxygen_refill_cabinet_and_shelf');
  const consumption = refill.new.fixedOxygenConsumptionFromIntakeVent;
  const { old, new: current } = values.get('r29_ordinary_vent_links');
  return {
    body: `<figure class="mx-panel" style="margin-inline:0"><figcaption><strong>进气通风口从所在舱取氧</strong></figcaption>
      <svg class="mx-plot" viewBox="0 0 380 135" role="img" aria-label="进气通风口有两条供氧路径。进气舱氧比例高于接收舱时，普通排放口才取氧。固定耗氧的柜架只要求来源氧量充足，各取 ${consumption}。">
        <defs><marker id="intake-flow-arrow" viewBox="0 0 7 8" markerWidth="6" markerHeight="6" refX="6" refY="4" orient="auto"><path d="M0 0l7 4-7 4z" fill="var(--teal)"/></marker></defs>
        <g fill="none" stroke="var(--teal)" stroke-width="2">
          <path d="M98 67h33V33h26" marker-end="url(#intake-flow-arrow)"/>
          <path d="M131 67v35h26" marker-end="url(#intake-flow-arrow)"/>
        </g>
        <g fill="var(--surface)" stroke="var(--line-strong)"><rect x="1" y="42" width="97" height="50" rx="5"/><rect x="161" y="6" width="216" height="54" rx="5"/><rect x="161" y="75" width="216" height="54" rx="5"/></g>
        <g fill="var(--text)" font-size="15" text-anchor="middle"><text x="49" y="72">进气通风口</text><text x="269" y="28">普通排放口</text><text x="269" y="98">潜水服柜 / 氧气罐置物架</text></g>
        <g fill="var(--muted)" font-size="14" text-anchor="middle"><text x="269" y="48">进气舱氧比例 ＞ 受气舱氧比例</text><text x="269" y="117">进气舱氧量充足，各取固定量 ${consumption}</text></g>
      </svg>
      <p class="chart-note">每条进气来源的流量上限为 ${count(flow)}。制氧机也可以直接供给排放口和柜架。</p>
    </figure>` +
      dataTable('柜架给气瓶补氧的门槛', ['柜架', '旧版', '新版'], [
        ['「潜水服柜」(Diving Suit Locker)', `潜水服检测柜体电压 > ${refill.old.locker.voltageMustExceed}`, `柜体电压 > ${refill.new.locker.voltageMustExceed} 且有氧流，能补到潜水服内的气瓶`],
        ['三槽「氧气罐置物架」(Oxygen Tank Shelf)', '架体电压 > 0.1', '架体电压 > 0.1 且有氧流，只补有可补氧标签的物品，同架的焊接油箱不再误充'],
      ]) +
      disclosure('旧船自动关联、风口反馈与 R-29 供氧', `<p>进气通风口按物品 ID 或标签搜索本艇及相连潜艇。柜架的 1.15.19.0 迁移项按 <code>oxygengenerator</code> 自动双向关联制氧机。设有自动关联的通风口会在运行时重建关联，手动关联可能被替换。</p>
        <p>氧气排放口和松动的通风口按平滑总氧流播放动画和通风声，停供满 ${values.get('vent_animation_and_audio_flow').new.decayDelaySeconds} 秒才开始回落。前哨站型制氧机的氧气罐槽位图标由 0 个增至 5 个。</p>
        <p>R-29“大块头”的同一台制氧机由 ${old.count} 个普通排放口增至 ${current.count} 个。新增的三处分别位于指挥室（${current.addedEntityIds[0]}）、制氧舱(制氧机)（${current.addedEntityIds[1]}）和医疗舱（${current.addedEntityIds[2]}）。</p>`),
  };
}

function electrical(values) {
  const upgrade = values.get('enhanced_resistors_coverage').new;
  const smoke = values.get('damaged_electrical_devices_smoke_rate');
  return {
    body: dataTable('电力设备的升级、磨损与故障表现', ['设备', '变化'], [
      ['电力分配器', `「强化电阻器」(Enhanced Resistors)原先只作用于 PowerTransfer，现在也覆盖分配器。每级起火概率降低 ${Math.abs(upgrade.fireProbabilityPercentPerLevel)}%，过载电压提高 ${upgrade.overloadVoltagePercentPerLevel}%`],
      ['制氧机、灯', '制氧机在氧流 > 0.1 时触发运行磨损，灯排除通用的有电磨损。部件触发后，活跃磨损会持续约 1 秒'],
      ['接线盒及教程变体、电力分配器、电池(蓄电池)、超级电容器、充电坞站', `故障烟雾由每秒 ${smoke.old} 个粒子降至 ${smoke.new} 个`],
    ]) + '<p>电池现在在每次更新开始时同步电荷。过压提示音可由 <code>ZapSoundTag</code> 指定。</p><p>1.15.38.1 的「矿骡」(Mule)反应堆由 <strong>3,200 → 3,500 kW</strong>。船上各四个「潜水服柜」(Diving Suit Locker)和「氧气罐置物架」(Oxygen Tank Shelf)实例补上供氧组件。</p>',
  };
}

function ammunition(values, base) {
  const emp = values.get('emp_pulse_fuel_box').new;
  const condition = emp.recycleRecipe.with.conditionPercent.join('–');
  const stun = values.get('emp_stun_in_low_ranges');
  const arcs = values.get('discharger_parameters').new;
  return {
    body: `<p>在加工台做 EMP脉冲燃料盒，消耗锂和防弹纤维各 1 份。过载脉冲激光燃料盒消耗摄魂矿束和雷素块各 1 份。两款都可以用铝制作或用旧弹盒补装。</p>` +
      dataTable('完整制作与补装（均需解锁）', ['做法', '额外材料', '武器操作', '耗时'], [
        ['完整制作', '铝 × 1', emp.fullRecipe.weaponsSkill, `${emp.fullRecipe.seconds} 秒`],
        ['补装', `耐久 ${condition}% 的旧弹盒 × 1`, emp.recycleRecipe.weaponsSkill, `${emp.recycleRecipe.seconds} 秒`],
      ]) + `<p class="chart-note">补装接受带 <code>${emp.recycleRecipe.with.tag}</code> 标签的弹盒，默认材料是「脉冲激光燃料盒」(Pulse Laser Fuel Box)。</p>` +
      disclosure('低强度电磁脉冲的眩晕与放电音效', `
        <p>${afflictionLabel('emp', base)} 在两个低强度区间改为每 ${stun.new.intervalSeconds} 秒施加一次${afflictionLabel('stun', base)}，并按最大生命力缩放。</p>
        ${dataTable('低强度电磁脉冲的眩晕基础值', ['EMP 强度区间', '旧版持续施加', `新版每 ${stun.new.intervalSeconds} 秒施加`], [
          ['0–25', stun.old.stunStrengths[0], stun.new.stunStrengths[0]],
          ['25–50', stun.old.stunStrengths[1], stun.new.stunStrengths[1]],
        ])}
        <p>四个强度区间的放电音效都由 <code>Zap</code> 改为 <code>MACHINERY_zap_EMP</code>。</p>`) +
      disclosure('炮塔与放电组件的端口、取电和电弧', `
        <p>普通脉冲激光的发射、蓄力粒子可按标识替换，蓄力粒子加入红色乘色。换装后的装弹器按当前炮塔的弹药和灯光标识取色。</p>
        ${dataTable('炮塔的控制与同步', ['设置或信号', '生效条件与结果'], [
          ['position_out', '更新时可输出炮管实际旋转角（整数）。接线面板能否使用此端口由模板决定'],
          ['ReloadWhenOutOfPower', '连续射击缺少瞬时供电时可进入冷却，避免刚充得一点电就再次尝试开火'],
          ['IsBeingActivelyUsed', '自动开火按炮塔当前是否有人操作判定。最后一条位置指令停止更新时，服务器再同步一次状态'],
          ['AIMaxActiveProjectiles', '单独限制机器人在场弹体数，默认 −1，沿用通用限制'],
        ])}
        <p>放电先运行 <code>OnUse</code>，让本发的耗电和时长修正在取电前生效。随后排除关闭输出或几乎无电的电池，按剩余电荷、单次输出上限及平均份额分摊取电。</p>
        <p><code>DischargeDuration</code> 和 <code>Reload</code> 现在取自模板，旧名 <code>Duration</code> 仍可读入。<code>Range</code> 管分叉距离，主弧的 <code>RaycastRange</code> 默认 ${arcs.mainArcRangeDefault}。三种弧线的默认偏差为 ${arcs.arcVariationDefaults.join('、')}。电弧还能读取本发弹药的距离、穿墙倍率、时长和外观。</p>`),
  };
}

export function powerReading(rawHeading, base, { values }) {
  switch (localizedText(rawHeading)) {
    case '酒精发电机': return ethanol(values);
    case '进气通风口与氧气补充': return intake(values);
    case '电池、分配器与 NPC 船网': return electrical(values);
    case '脉冲激光弹药和充放电': return ammunition(values, base);
    case '无燃料升温修复': return {
      body: '<p>裂变热 = 裂变率 ×（上轮可用燃料 / 100）× 2。额外手动升温由“全额加上”改为取请求升温和裂变热中的较小值。</p>',
    };
    case '水管阀门与泵': return {
      body: '<p>旧船按 1.15.12.0 的迁移规则解锁阀门面板。跨回合时先读回实例、载入组件，再执行生成效果，阀门便能重置上回合未完成的转动。泵的 <code>FlowPercentage</code> 现在检查传入值，再限制在 −100 至 100 并取整。</p>',
    };
    case '引擎和导航控制': return {
      body: '<p>装有炮塔组件的引擎按炮管角度推，计算时也考虑潜艇和引擎的翻转。反推下限同时约束 <code>set_force</code> 和实际推力。桨位偏移按物品比例计算，绘制、粒子和伤害共用这个位置，<code>DisablePropellerParticles</code> 可关闭粒子。</p><p>远控艇重载后，导航终端先识别控制对象。如果尚未收到换能器信号，就等第一台有效换能器传来信号，再把它所在潜艇的当前位置设为保持点。</p>',
    };
    case '状态监控器与声呐': return {
      body: dataTable('墙体、对接艇与站点标记', ['显示位置', '变化'], [
        ['声呐与状态监控器', '墙体轮廓按实际方向绘制。声呐计入旋转和翻转，监控器的墙体贴图计入结构旋转'],
        ['船体视图', '对接艇须同时满足同队、同船种才显示。重建界面时，导航终端上多余的横向偏移已移除'],
        ['声呐站点标记', '有空闲对接口时取其横坐标，忽略前哨站子模块之间的对接口。距离读数移除了开头的 ~'],
      ]),
    };
    default: return undefined;
  }
}
