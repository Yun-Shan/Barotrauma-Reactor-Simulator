// Barotrauma 1.15.33.2, Content/Items/Weapons/pulselaser.xml.
// Effects and structure damage are per beam or per explosion, before mitigation.
const ammoEffects = [
  {
    // Bolt: lines 278–309. Box: lines 311–359. Its blast bypasses cover
    // and applies empstrength=1 to susceptible equipment.
    key: 'emp_pulse_fuel_box',
    name: 'EMP脉冲燃料盒',
    impactEffects: [
      { id: 'electricshock', strength: 100 },
      { id: 'burn', strength: 10 },
      { id: 'organdamage', strength: 10 },
      { id: 'stun', strength: 0.2 },
    ],
    blastEffects: [
      { id: 'emp', strength: 30, note: '按最大生命力缩放' },
      { id: 'emp', strength: 20, note: '固定强度' },
      { id: 'stun', strength: 3 },
    ],
  },
  {
    // Bolt: lines 361–393. Box: lines 395–442.
    key: 'overcharged_pulse_fuel_box',
    name: '过载脉冲激光燃料盒',
    impactEffects: [
      { id: 'explosiondamage', strength: 60 },
      { id: 'stun', strength: 2 },
    ],
    blastEffects: [
      { id: 'burn', strength: 150 },
      { id: 'explosiondamage', strength: 100, note: '按肢体数均摊' },
      { id: 'stun', strength: 6 },
    ],
  },
];

export function pulseAmmo(values) {
  return ammoEffects.map(({ key, ...effects }) => {
    const entry = values.get(key);
    if (entry?.old !== null || !entry.new) throw new Error(`新增弹药缺少版本差异记录 ${key}`);
    const { itemId, basePrice, conditionPerShot, multipliers, attack } = entry.new;
    return {
      ...effects, id: itemId, basePrice, conditionPerShot, attack,
      // The original container can fire once more from its last positive fraction.
      shots: Math.ceil(100 / conditionPerShot),
      powerMultiplier: multipliers.power,
      chargeMultiplier: multipliers.maxChargeTime,
      reloadMultiplier: multipliers.reloadTime,
      penetrationPercent: attack.penetration * 100,
      impactStructure: attack.structureDamage,
      blastStructure: attack.explosion?.structureDamage ?? 0,
      rangeMeters: (attack.explosion?.range ?? attack.explosionRange) / 100,
    };
  });
}
