'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { radianScenarios, degreeInputBits, controlledRadiansMath } = require('../trig-validation.cjs');
const { mathCases } = require('../verify.cjs');

test('trig difference scenarios use radians for every function including atan2', () => {
  const cases = radianScenarios(16, 16, 8);
  assert.deepEqual([...new Set(cases.map(c => c.fn))].sort(), ['acos','asin','atan','atan2','cos','sin','tan']);
  for (const scenario of cases) assert.equal(scenario.request.components[0].properties.UseRadians, true);
  for (const scenario of mathCases()) if (scenario.components[0].className === 'TrigonometricFunctionComponent') assert.equal(scenario.components[0].properties.UseRadians, true);
});
test('degree conversion samples preserve signed zero and cover float extremes', () => {
  const bits = new Set(degreeInputBits(32, 16));
  for (const value of [0, -2147483648, 1, -2147483647, 2139095039, -8388609, 2139095040, -8388608]) assert.ok(bits.has(value), 'Missing float32 bit pattern ' + value);
});
test('identical controlled radians pass through the real helper conversion paths', () => {
  const controlled = controlledRadiansMath(), radians = -3.0454635620117188;
  controlled.setRadians(radians);
  for (const fn of ['asin','acos','atan','atan2']) {
    const call = useRadians => fn === 'atan2' ? controlled.helpers.atan2(0, 1, useRadians) : controlled.helpers[fn](0, useRadians);
    assert.ok(Object.is(call(true), radians));
    // Captured from installed MathHelper.ToDegrees(float), without trig error.
    assert.equal(call(false), -174.49220275878906);
  }
  controlled.setRadians(-0); assert.ok(Object.is(controlled.helpers.atan(0, false), -0));
});
test('degree equality requires identical radians rather than merely a small radian difference', () => {
  const controlled = controlledRadiansMath();
  controlled.setRadians(1); const a = controlled.helpers.atan(0, false);
  controlled.setRadians(1.0000001192092896); const b = controlled.helpers.atan(0, false);
  assert.ok(Math.abs(a - b) > 1e-6);
});
