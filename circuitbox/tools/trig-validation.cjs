'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { oracle, request } = require('./differential.cjs');
const { ABSOLUTE_TOLERANCE, signalValuesEqual } = require('./trace-comparison.cjs');
const N = require('../numeric.js');
const gameMath = require('../../game-math.js');
const sourcePath = path.resolve(__dirname, '../../game-math.js');
const bitsView = new DataView(new ArrayBuffer(4));
const floatBits = value => { bitsView.setFloat32(0, value); return bitsView.getInt32(0); };
const floatFromBits = bits => { bitsView.setInt32(0, bits); return bitsView.getFloat32(0); };
const sha256 = value => createHash('sha256').update(value).digest('hex');
function random(seed) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; }; }

function radianScenarios(samples = 50000, bitSamples = 10000, atan2Frames = 5000) {
  const cases = [];
  const add = (fn, values, distribution) => cases.push({ fn, values, distribution,
    request: request({ components: [{ id: 0, prefab: fn + 'component', properties: { UseRadians: true } }], wires: [] }, 1,
      values.map(value => ({ frame: 1, target: 0, port: 'signal_in', value }))) });
  for (const fn of ['sin','cos','tan','asin','acos','atan']) {
    const range = ['asin','acos'].includes(fn) ? 1 : fn === 'atan' ? 10 : 1800, rand = random(fn === 'atan' ? 54321 : 20261112);
    add(fn, Array.from({ length: samples }, () => String((rand() * 2 - 1) * range)), `seeded uniform [-${range}, ${range}]`);
  }
  const rand = random(112358), values = [];
  while (values.length < bitSamples) {
    const value = floatFromBits(Math.floor(rand() * 4294967296) | 0);
    if (Number.isFinite(value)) values.push(String(value));
  }
  for (const fn of ['sin','cos','tan','atan']) add(fn, values, 'seeded finite float32 bit patterns');
  const pairRandom = random(112358), pairs = Array.from({ length: atan2Frames }, () => ({ x: String((pairRandom() * 2 - 1) * 10), y: String((pairRandom() * 2 - 1) * 10) }));
  cases.push({ fn: 'atan2', values: pairs, distribution: 'seeded x/y in [-10, 10]', request: request({ components: [{ id: 0, prefab: 'atancomponent', properties: { UseRadians: true } }], wires: [] }, atan2Frames,
    pairs.flatMap((pair, i) => [{ frame: i + 1, target: 0, port: 'signal_in_x', value: pair.x }, { frame: i + 1, target: 0, port: 'signal_in_y', value: pair.y }])) });
  return cases;
}

function verifyRadianTrig(onProgress = () => {}) {
  const rows = [];
  for (const scenario of radianScenarios()) {
    const result = oracle([scenario.request])[0]; if (result.error) throw new Error(result.error);
    // Single-input Atan also emits its independent, initial x/y result in Update.
    assert.equal(result.trace.length, scenario.values.length + (scenario.fn === 'atan' ? 1 : 0));
    let exactDifferences = 0, maxAbsoluteError = 0, example;
    for (let i = 0; i < scenario.values.length; i++) {
      const input = scenario.values[i], expectedText = result.trace[i].value, expected = N.parseFloat32(expectedText);
      const actual = scenario.fn === 'atan2' ? gameMath.atan2(N.parseFloat32(input.y), N.parseFloat32(input.x), true) : gameMath[scenario.fn](N.parseFloat32(input), true);
      const actualText = N.formatFloat(actual), error = Math.abs(actual - expected);
      assert.ok(signalValuesEqual(actualText, expectedText), `${scenario.fn} radians: ${JSON.stringify(input)}: ${actualText} vs ${expectedText}`);
      if (!Object.is(actual, expected)) exactDifferences++;
      if (error > maxAbsoluteError) { maxAbsoluteError = error; example = { input, js: actualText, game: expectedText }; }
    }
    rows.push({ function: scenario.fn, units: 'radians', inputDistribution: scenario.distribution, samples: scenario.values.length,
      exactDifferences, maxAbsoluteError, maxErrorExample: example, toleranceFailures: 0 });
    onProgress(`Radian trig passed: ${scenario.fn}, ${scenario.values.length} samples`);
  }
  return { testedImplementation: 'game-math.js', differenceMode: 'radians-only', absoluteTolerance: ABSOLUTE_TOLERANCE,
    comparison: 'absolute error < tolerance', samples: rows.reduce((sum, row) => sum + row.samples, 0),
    maxAbsoluteError: Math.max(...rows.map(row => row.maxAbsoluteError)), cases: rows, failures: 0 };
}

function degreeInputBits(uniformSamples = 50000, bitSamples = 10000) {
  const values = new Set(), add = value => values.add(floatBits(value));
  for (const value of [0,-0,1,-1,Math.PI,-Math.PI,Math.PI/2,-Math.PI/2,Math.PI/4,-Math.PI/4,2 ** -149,-(2 ** -149),N.FLOAT_MAX,-N.FLOAT_MAX,Infinity,-Infinity,NaN]) add(value);
  const boundary = floatBits(Math.fround(N.FLOAT_MAX / (180 / Math.PI)));
  for (let i = -2; i <= 2; i++) { add(floatFromBits(boundary + i)); add(-floatFromBits(boundary + i)); }
  const rand = random(20261112);
  for (let i = 0; i < uniformSamples; i++) add((rand() * 2 - 1) * Math.PI);
  const bitRandom = random(112358);
  for (let i = 0; i < bitSamples; i++) values.add(Math.floor(bitRandom() * 4294967296) | 0);
  return [...values];
}

// Feed the same float32 radians into the actual game-math.js inverse-function
// paths. Mock only the native inverse kernel, leaving conversion code intact.
function controlledRadiansMath(source = fs.readFileSync(sourcePath, 'utf8')) {
  let radians = 0;
  const native = Object.create(Math);
  for (const fn of ['asin','acos','atan','atan2']) native[fn] = () => radians;
  const context = { module: { exports: {} }, Math: native };
  vm.runInNewContext(source, context, { filename: sourcePath });
  return { setRadians(value) { radians = value; }, helpers: context.module.exports };
}

function verifyDegreeConversion(onProgress = () => {}) {
  const inputs = degreeInputBits(), result = oracle([{ mode: 'angleConversions', radianBits: inputs }])[0];
  if (result.error) throw new Error(result.error);
  assert.equal(result.rows.length, inputs.length);
  const controlled = controlledRadiansMath(), methods = ['asin','acos','atan','atan2'];
  let comparisons = 0;
  for (let i = 0; i < inputs.length; i++) {
    const row = result.rows[i], radians = floatFromBits(inputs[i]);
    assert.equal(row.radianBits, inputs[i], 'DLL must receive identical radian bits');
    controlled.setRadians(radians);
    for (const fn of methods) {
      const call = useRadians => fn === 'atan2' ? controlled.helpers.atan2(0, 1, useRadians) : controlled.helpers[fn](0, useRadians);
      assert.ok(Object.is(call(true), radians), fn + ': the two radian float values must be identical');
      const degrees = call(false);
      if (Number.isNaN(degrees)) assert.equal(row.degrees, 'NaN');
      else assert.equal(floatBits(degrees), row.degreeBits, fn + ': identical radians must produce identical degree float bits');
      assert.equal(N.formatFloat(degrees), row.degrees, fn + ': degree strings');
      comparisons++;
    }
  }
  onProgress(`Degree conversion passed: ${inputs.length} identical radian inputs, ${comparisons} exact checks`);
  return { condition: 'Both sides start from the identical float32 radian value; inverse-kernel error is excluded',
    comparison: 'exact float32 bits for non-NaN results, exact formatted strings for all results', toleranceApplied: false,
    mathHelperAssembly: result.mathHelperAssembly, mathHelperDll: result.mathHelperDll, mathHelperDllSha256: sha256(fs.readFileSync(result.mathHelperDll)),
    testedGameMathPaths: methods, distinctRadianInputs: inputs.length, exactDegreeComparisons: comparisons,
    radianBitsSha256: sha256(JSON.stringify(inputs)), mismatches: 0 };
}

function verifyTrigonometry(onProgress) {
  return { gameMathSha256: sha256(fs.readFileSync(sourcePath)), radianDifference: verifyRadianTrig(onProgress), degreeConversion: verifyDegreeConversion(onProgress) };
}
if (require.main === module) {
  try { console.log(JSON.stringify(verifyTrigonometry(message => console.log(message)), null, 2)); }
  catch (error) { console.error(error.stack); process.exitCode = 1; }
}
module.exports = { radianScenarios, degreeInputBits, controlledRadiansMath, verifyRadianTrig, verifyDegreeConversion, verifyTrigonometry };
