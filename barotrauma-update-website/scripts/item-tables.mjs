import { docsArchive } from './catalog.mjs';
import { count, escape } from './render.mjs';
import { pulseAmmo } from './pulse-ammo.mjs';
import { afflictionLabel } from './afflictions.mjs';

function itemLabel(base, item) {
  return `<div class="item-label">
    <img src="${base}assets/items/${escape(item.id)}.png" width="${item.width}" height="${item.height}" alt="" loading="lazy">
    <strong>${escape(item.name)}</strong>
  </div>`;
}

// Row headers stay pinned when a narrow viewport needs to scroll between statistics.
function itemTable(title, columns, items, base) {
  return `<div class="table-scroll item-table-scroll" role="region" aria-label="${escape(title)}" tabindex="0">
    <table><caption class="sr-only">${escape(title)}</caption>
      <thead><tr><th scope="col">物品</th>${columns.map(({ label }) => `<th scope="col">${escape(label)}</th>`).join('')}</tr></thead>
      <tbody>${items.map(item => `<tr><th scope="row">${itemLabel(base, item)}</th>${columns.map(({ cell }) => `<td>${cell(item)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
}

function effects(list, base) {
  return `<dl class="item-effects">${list.map(({ id, strength, note }) =>
    `<div><dt>${afflictionLabel(id, base, { strength })}${note ? `<small>${escape(note)}</small>` : ''}</dt><dd>${escape(strength)}</dd></div>`
  ).join('')}</dl>`;
}

function ammoComparison(name, metrics, items, base) {
  return `<table class="ammo-comparison"><caption class="sr-only">两种新增脉冲激光弹药 · ${escape(name)}</caption>
    <thead><tr><th scope="col">参数</th>${items.map(item => `<th scope="col">${itemLabel(base, item)}</th>`).join('')}</tr></thead>
    <tbody>${metrics.map(({ label, cell }) => `<tr><th scope="row">${escape(label)}</th>${items.map(item => `<td>${cell(item)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>`;
}

export function pulseAmmoTable(values, base) {
  const items = pulseAmmo(values).map(item => ({ ...item, width: 95, height: 78 }));
  const views = [
    { name: '射击参数', note: '发数按满箱 100 耐久计算。只要还剩一点耐久，就能发射最后一发。', columns: [
      { label: '满箱发数', cell: a => `${a.shots} 发` },
      { label: '护甲穿透', cell: a => `${a.penetrationPercent}%` },
      { label: '爆炸半径', cell: a => `${a.rangeMeters} 米` },
      { label: '直击结构伤害', cell: a => a.impactStructure },
      { label: '爆炸结构伤害', cell: a => a.blastStructure },
    ] },
    { name: '命中效果', note: '图标按表中每次命中的基础强度着色。EMP 爆炸忽略遮挡，并可对设备施加电磁脉冲。', columns: [
      { label: '直接命中角色', cell: a => effects(a.impactEffects, base) },
      { label: '爆炸波及角色', cell: a => effects(a.blastEffects, base) },
    ] },
    { name: '设备与地形', note: '数值取自弹体的直击和爆炸配置。“—”表示该弹药未单独设置此项。', columns: [
      { label: '直击物品伤害', cell: a => a.attack.itemDamage },
      { label: '爆炸对设备的 EMP 强度', cell: a => a.attack.deviceEmpStrength ?? '—' },
      { label: '爆炸物品伤害', cell: a => a.attack.explosion?.itemDamage ?? '—' },
      { label: '爆炸地形墙伤害', cell: a => a.attack.explosion?.levelWallDamage ?? '—' },
      { label: '爆炸压载植物群(压载植物)伤害', cell: a => a.attack.explosion?.ballastFloraDamage ?? '—' },
    ] },
    { name: '消耗与装填', note: '倍率以当前炮塔的基础耗电量、最长充能时间和装填时间为准。', columns: [
      { label: '基价（马克）', cell: a => count(a.basePrice) },
      { label: '每发耗耐久', cell: a => a.conditionPerShot },
      { label: '耗电倍率', cell: a => `${a.powerMultiplier}×` },
      { label: '最长充能时间', cell: a => `${a.chargeMultiplier}×` },
      { label: '装填时间', cell: a => `${a.reloadMultiplier}×` },
    ] },
  ];
  return `<section id="pulse-ammo" class="item-reference">
    <h4>两种新增脉冲激光弹药</h4>
    <fieldset class="item-views"><legend class="sr-only">选择弹药参数</legend>
      <div class="item-view-list">${views.map(({ name, columns, note }, index) => `<div class="item-view">
        <label><input type="radio" name="pulse-ammo-view"${index === 0 ? ' checked' : ''}>${escape(name)}</label>
        <div class="item-view-body">
          ${ammoComparison(name, columns, items, base)}
          <p class="item-table-note">${escape(note)}</p>
        </div></div>`).join('')}</div>
    </fieldset>
    <div class="item-reference-sources"><span>原版 1.15.33.2</span><a href="${docsArchive}/03-供电与船载设备.md#脉冲激光pulse-laser弹药和充放电">脉冲激光配置与配方</a><a href="https://barotraumagame.com/wiki/Pulse_Laser#Damage_Values">Wiki 脉冲激光弹药表</a></div>
  </section>`;
}

export function prostheticsTable(config, base) {
  const { prices, woodenLegMovementModifier, hookAimSwayModifier, bikeHornArmExclusive } = config;
  const inventory = [
    ['woodenleg', '「木腿」(Peg Leg)', '腿', prices.woodenLeg, `每条使陆上移动倍率降低 ${Math.abs(woodenLegMovementModifier).toFixed(2)}`],
    ['prostheticbasicleg', '「赛博腿」(Cybernetic Leg)', '腿', prices.cyberneticLeg, '陆上移动倍率与健康原生腿相同'],
    ['hook', '「钩子」(Hook Arm)', '臂', prices.hook, `这只手持物时，瞄准摇晃强度增加 ${hookAimSwayModifier.toFixed(2)}`],
    ['prostheticbasicarm', '「赛博臂」(Cybernetic Arm)', '臂', prices.cyberneticArm, '持物时额外瞄准摇晃为 0'],
    ['prostheticbikehornarm', '「小丑喇叭臂」(Bike Horn Arm)', '臂', prices.bikeHornArm, `同侧手持槽固定装备喇叭，每 ${bikeHornArmExclusive.linkedItemReloadSeconds} 秒可响一次`],
  ];
  const items = inventory.map(([id, name, slot, price, effect]) => ({ id, name, slot, price, effect, width: 64, height: 64 }));
  return `<section id="prosthetic-items" class="item-reference prosthetic-reference"><h4>五种新增义肢的槽位、基价与效果</h4>
    ${itemTable('本体义肢参数', [
      { label: '义肢槽', cell: item => item.slot },
      { label: '基价（马克）', cell: item => count(item.price) },
      { label: '装上后的效果', cell: item => escape(item.effect) },
    ], items, base)}
  </section>`;
}
