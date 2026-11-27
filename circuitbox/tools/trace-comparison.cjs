'use strict';

const assert = require('node:assert/strict');
const ABSOLUTE_TOLERANCE = 1e-6;
const comparisonPolicy = Object.freeze({ absoluteNumericTolerance: ABSOLUTE_TOLERANCE, comparison: 'absolute error < tolerance',
  appliesTo: 'finite numeric signal values', nonNumericValues: 'exact', nonFiniteValues: 'exact', eventOrderAndMetadata: 'exact' });

function decimalSignal(value) {
  if (typeof value !== 'string') return undefined;
  const match = /^[\t\n\v\f\r ]*([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?[\t\n\v\f\r ]*$/.exec(value);
  if (!match || !Number.isFinite(Number(value))) return undefined;
  const fraction = match[3] ?? match[4] ?? '';
  return { coefficient: (match[1] === '-' ? -1n : 1n) * BigInt((match[2] || '0') + fraction),
    exponent: BigInt(match[5] || '0') - BigInt(fraction.length), number: Number(value) };
}
const digits = term => (term.coefficient < 0n ? -term.coefficient : term.coefficient).toString().length;
// Compare decimal texts exactly: Number("1.000001") - 1 rounds slightly
// below 1e-6, and Number also loses unit differences above 2^53.
function decimalSumSign(input) {
  let terms = input.filter(t => t.coefficient !== 0n);
  while (terms.length > 1) {
    terms.sort((a, b) => { const delta = b.exponent + BigInt(digits(b)) - a.exponent - BigInt(digits(a)); return delta < 0n ? -1 : delta > 0n ? 1 : 0; });
    const [a, b, ...rest] = terms;
    const orderGap = a.exponent + BigInt(digits(a)) - b.exponent - BigInt(digits(b));
    // There are at most three terms. This leading term dominates the sum
    // without allocating powers for arbitrarily tiny decimal exponents.
    if (orderGap >= 2n) return a.coefficient < 0n ? -1 : 1;
    const exponent = a.exponent < b.exponent ? a.exponent : b.exponent;
    const coefficient = a.coefficient * 10n ** (a.exponent - exponent) + b.coefficient * 10n ** (b.exponent - exponent);
    terms = [...rest, ...(coefficient === 0n ? [] : [{ coefficient, exponent }])];
  }
  return terms.length ? terms[0].coefficient < 0n ? -1 : 1 : 0;
}
function finiteSignalValue(value) { return decimalSignal(value)?.number; }
function signalValuesEqual(actual, expected, tolerance = ABSOLUTE_TOLERANCE) {
  if (actual === expected) return true;
  const a = decimalSignal(actual), b = decimalSignal(expected), t = decimalSignal(String(tolerance));
  if (!a || !b || !t || t.coefficient <= 0n) return false;
  const difference = [a, { coefficient: -b.coefficient, exponent: b.exponent }];
  return decimalSumSign([...difference, t]) > 0 && decimalSumSign([...difference, { coefficient: -t.coefficient, exponent: t.exponent }]) < 0;
}
function signalAbsoluteError(actual, expected) {
  const a = decimalSignal(actual), b = decimalSignal(expected), gap = a.exponent > b.exponent ? a.exponent - b.exponent : b.exponent - a.exponent;
  if (gap > BigInt(Math.max(digits(a), digits(b)) + 18)) return Math.abs(a.number - b.number);
  const exponent = a.exponent < b.exponent ? a.exponent : b.exponent;
  const coefficient = a.coefficient * 10n ** (a.exponent - exponent) - b.coefficient * 10n ** (b.exponent - exponent);
  return Math.abs(Number(coefficient + 'e' + exponent));
}
function assertTraceEquivalent(actual, expected, context = '', tolerance = ABSOLUTE_TOLERANCE) {
  assert.equal(actual.length, expected.length, `${context}: signal event count`);
  const stats = { eventsCompared: actual.length, numericToleranceMatches: 0, maxAcceptedAbsoluteError: 0 };
  for (let i = 0; i < actual.length; i++) {
    const { value: a, ...aMetadata } = actual[i], { value: b, ...bMetadata } = expected[i];
    try {
      assert.deepEqual(aMetadata, bMetadata, `${context}: event ${i} metadata`);
      assert.ok(signalValuesEqual(a, b, tolerance), `${context}: event ${i} signal ${JSON.stringify(a)} differs from ${JSON.stringify(b)} by at least ${tolerance}, or is non-numeric`);
    } catch (error) { error.eventIndex = i; throw error; }
    if (a !== b) {
      stats.numericToleranceMatches++;
      stats.maxAcceptedAbsoluteError = Math.max(stats.maxAcceptedAbsoluteError, signalAbsoluteError(a, b));
    }
  }
  return stats;
}

module.exports = { ABSOLUTE_TOLERANCE, comparisonPolicy, finiteSignalValue, signalValuesEqual, assertTraceEquivalent };
