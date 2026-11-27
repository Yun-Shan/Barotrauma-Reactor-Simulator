'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { CircuitSimulator } = require('..');
const selection = require('../tools/apply-library-refinements.cjs');
const analyzer = require('../tools/analyze-library-refinement.cjs');
const candidates = selection.build();

test('watering timers are retired from the current library and preserved among the originals', () => {
  const fs = require('node:fs'), path = require('node:path');
  const paths = require('../tools/blueprint-paths.cjs');
  for (const directory of [paths.simplified, paths.originals]) {
    const watering = fs.readdirSync(path.join(directory, '杂项')).filter(name => name.startsWith('植物浇水计时器'));
    assert.equal(watering.length, directory === paths.simplified ? 0 : 2);
  }
});

test('manual static-table presets retain countdown, reset and spoken warnings after startup', () => {
  const candidate = candidates.find(c => c.family === 'manual-plant');
  for (const plant of selection.plants) for (const phase of ['early', 'late']) {
    const result = selection.manualCheck(candidate, plant, phase, 6000);
    assert.equal(candidate.components, 12);
    assert.ok(result.lastDifferingFrame <= 2, plant.name + ' ' + phase);
    assert.equal(result.maxNumericDifference, 0);
    assert.ok(result.chatMessages[0] > 0, 'Warning path exercised');
    assert.equal(result.sameChatTextSequence, true); assert.equal(result.maxChatFrameShift, 0);
    assert.ok(result.chat[1].every(e => e.sender === 'regexcomponent'));
  }
});

test('airlock state transition just after a button exposes a sustained difference', () => {
  const candidate = candidates.find(c => c.family === 'airlock');
  const p = selection.airlockProfiles().find(p => p.name === 'button-and-state-edge-0-1');
  const result = selection.airlockCheck(candidate, p, 'early');
  assert.ok(result.maximumWindowMs > 150); assert.equal(result.maximumWindowMs, 5000);
});

test('external fuel-time display receives the same valid estimates as the internal display', () => {
  const candidate = candidates.find(c => c.family === 'time');
  const p = analyzer.profiles(candidate, false).find(p => p.name === 'fuel-time-natural-sampling-window');
  const profile = { ...p, frames: 1800 }, seen = [];
  const sim = new CircuitSimulator(candidate.text, { loadMode: 'blueprints', onOutput(e) { if (e.port === 'signal_out1') seen.push(e.value); } });
  for (let f = 1; f <= profile.frames; f++) sim.step(profile.inputs(f));
  assert.ok(seen.some(s => /^\d+:\d+$/.test(s)), 'Estimator produced a display value');
  for (const phase of ['early', 'late']) assert.equal(analyzer.compare(candidate, profile, phase).differingFrames, 0);
});
