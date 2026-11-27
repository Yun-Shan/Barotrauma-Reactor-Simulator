'use strict';

const assert = require('node:assert/strict');
const { Reactor } = require('../../reactor.js');
const { oracle } = require('./differential.cjs');
const upstream = require('./upstream.json');

const ports = {
  power: 'power_value_out',
  load: 'load_value_out',
  allHeatPotential: 'fuel_out',
  fuelRodDurabilityRate: 'fuel_percentage_left',
  temperature: 'temperature_out',
};
const fields = ['temperature', 'fissionRate', 'turbineOutput', 'targetFissionRate', 'targetTurbineOutput', 'correctTurbineOutput', 'temperatureBoost'];

function verifyReactor() {
  const cases = [
    { name: 'cold zero fuel with manual boost', maxPowerOutput: 5000, temperatureBoost: 25 },
    { name: 'warm fuel exchange', maxPowerOutput: 5000, temperature: 45, fissionRate: 40, turbineOutput: 40, targetFissionRate: 45, targetTurbineOutput: 50 },
    { name: 'hot idle then overload', maxPowerOutput: 3498, temperature: 70, fissionRate: 20, turbineOutput: 80, targetFissionRate: 80, targetTurbineOutput: 30 },
  ].map(({ name, maxPowerOutput, ...state }, index) => ({
    mode: 'reactorTiming', name, initial: { maxPowerOutput, ...state },
    steps: Array.from({ length: 600 }, (_, n) => {
      const part = Math.floor(n / 120);
      return {
        load: [0, 1000.5, 4100, 7130, 300][(part + index) % 5],
        fuel: [0, 80, 160, 600, 0][(part + index) % 5],
        trigger: [null, 'fuel_out', 'temperature_out'][n % 3],
        fission: { value: String(50 + 45 * Math.sin(n / 25)) },
        turbine: { value: String(50 + 50 * Math.cos(n / 30)) },
      };
    }),
  }));
  const results = oracle(cases);
  const summary = [];
  for (const [index, test] of cases.entries()) {
    const result = results[index];
    assert.ok(!result.error, result.error);
    assert.equal(result.version, upstream.gameVersion);
    const { maxPowerOutput, ...state } = test.initial;
    const reactor = Object.assign(new Reactor(maxPowerOutput, 0), state);
    const trace = [];
    for (const [i, step] of test.steps.entries()) {
      reactor.getAllHeatPotential = () => step.fuel;
      const apply = () => {
        reactor.signal.in.fissionRate = Number(step.fission.value);
        reactor.signal.in.turbineOutput = Number(step.turbine.value);
      };
      if (!step.trigger) apply();
      reactor.update(1 / 60, step.load, (key, value) => {
        const port = ports[key];
        trace.push([i + 1, port, String(value)]);
        if (port === step.trigger) apply();
      });
      const actual = fields.map(field => reactor[field]);
      assert.deepEqual(actual, result.rows[i], test.name + ' frame ' + (i + 1));
    }
    assert.deepEqual(trace, result.trace.filter(e => e.port !== 'meltdown_warning').map(e => [e.frame, e.port, e.value]), test.name);
    summary.push({ name: test.name, frames: test.steps.length, signalsCompared: trace.length });
  }
  return summary;
}

if (require.main === module) console.log(JSON.stringify(verifyReactor(), null, 2));
module.exports = { verifyReactor };
