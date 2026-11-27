'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { signalValuesEqual, assertTraceEquivalent } = require('../trace-comparison.cjs');
const { CircuitSimulator } = require('../..');
const event = value => ({ frame: 1, component: 0, port: 'signal_out', value, stepsTaken: 1, source: 'box0/0', power: 0, strength: 1, creationTime: 1 / 60 });

test('numeric acceptance uses strict absolute error below 1e-6', () => {
  assert.equal(signalValuesEqual('0', '0.000000999999'), true);
  assert.equal(signalValuesEqual('0', '0.000001'), false);
  assert.equal(signalValuesEqual('0', '-1e-6'), false);
  assert.equal(signalValuesEqual('0', '0.000001000001'), false);
  assert.equal(signalValuesEqual('1', '1.0000005'), true);
  assert.equal(signalValuesEqual('1', '1.000001'), false);
  assert.equal(signalValuesEqual('100000000', '100000001'), false);
  assert.equal(signalValuesEqual('9007199254740992', '9007199254740993'), false);
  assert.equal(signalValuesEqual('9007199254740992', '9007199254740992.0000005'), true);
  assert.equal(signalValuesEqual('9007199254740992', '9007199254740992.000001'), false);
  assert.equal(signalValuesEqual('0', '1e-99999999999999'), true);
  assert.equal(signalValuesEqual('0.000001', '1e-99999999999999'), true);
  assert.equal(signalValuesEqual('0.000001', '-1e-99999999999999'), false);
  assert.equal(signalValuesEqual('-0', '0'), true);
});
test('empty, malformed, composite and non-finite signals require exact text', () => {
  for (const [a, b] of [['', '0'], [' ', '0'], ['1x', '1'], ['1,0', '1.0000001,0'], ['NaN', 'nan'], ['Infinity', '-Infinity'], ['NaN', '0']]) assert.equal(signalValuesEqual(a, b), false);
  for (const value of ['', null, 'NaN', 'Infinity', '-Infinity', 'not numeric']) assert.equal(signalValuesEqual(value, value), true);
});
test('trace tolerance records numeric differences while keeping timing and routing exact', () => {
  assert.deepEqual(assertTraceEquivalent([event('0.0000005')], [event('0')]), { eventsCompared: 1, numericToleranceMatches: 1, maxAcceptedAbsoluteError: 5e-7 });
  assert.equal(assertTraceEquivalent([event('9007199254740992.0000005')], [event('9007199254740992')]).maxAcceptedAbsoluteError, 5e-7);
  for (const change of [{ frame: 2 }, { port: 'other' }, { source: 'box0/1' }, { creationTime: 1 / 60 + 1e-9 }]) assert.throws(() => assertTraceEquivalent([{ ...event('0.0000005'), ...change }], [event('0')]));
  assert.throws(() => assertTraceEquivalent([event('0.000001')], [event('0')]));
  assert.throws(() => assertTraceEquivalent([], [event('0')]));
  assert.throws(() => assertTraceEquivalent([event('0'), event('1')], [event('1'), event('0')]));
});
test('acceptance tolerance does not change game string equality inside the circuit', () => {
  const sim = new CircuitSimulator({ components: [{ id: 0, prefab: 'equalscomponent' }], wires: [] }, { trace: true });
  sim.step([{ target: 0, port: 'signal_in1', value: '1' }, { target: 0, port: 'signal_in2', value: '1.0000001' }]);
  assert.equal(sim.world.trace[0].value, '0');
});
