#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { CircuitSimulator,numeric:N } = require('..');
const { oracle,request } = require('./differential.cjs');
const { radianScenarios,verifyDegreeConversion } = require('./trig-validation.cjs');
const { signalValuesEqual } = require('./trace-comparison.cjs');
const { generate,validate } = require('./generate-preset-blueprints.cjs');
const directory = require('./blueprint-paths.cjs').reports;
const hash = data => createHash('sha256').update(data).digest('hex');
const backends = ['native','ucrt'];

function stats() { return {samples:0,exactDifferences:0,toleranceFailures:0,maxAbsoluteError:0}; }
function compareValue(row,actual,expected,input) {
  row.samples++;
  if(actual===expected)return;
  row.exactDifferences++;
  if(!signalValuesEqual(actual,expected))row.toleranceFailures++;
  const error=Math.abs(Number(actual)-Number(expected));
  if(error>row.maxAbsoluteError){row.maxAbsoluteError=error;row.maxErrorExample={input,js:actual,game:expected};}
}
function compareRadianKernels() {
  const rows=[];
  for(const scenario of radianScenarios()){
    const result=oracle([scenario.request])[0];assert.ok(!result.error,result.error);
    assert.equal(result.trace.length,scenario.values.length+(scenario.fn==='atan'?1:0));
    const row={function:scenario.fn,distribution:scenario.distribution,native:stats(),ucrt:stats()};
    for(let i=0;i<scenario.values.length;i++)for(const backend of backends){
      const input=scenario.values[i],m=N.mathBackends[backend];
      const value=scenario.fn==='atan2'?m.atan2(N.parseFloat32(input.y),N.parseFloat32(input.x),true):m[scenario.fn](N.parseFloat32(input),true);
      compareValue(row[backend],N.formatFloat(value),result.trace[i].value,input);
    }
    rows.push(row);console.log('RADIAN',scenario.fn,scenario.distribution,JSON.stringify({native:row.native,ucrt:row.ucrt}));
  }
  return rows;
}
function compareSineOscillator() {
  const rows=[];
  for(const frequency of ['0.02','0.06','0.1','0.15','0.4','13.55']){
    const blueprint={components:[{id:0,prefab:'oscillator',properties:{OutputType:'Sine',Frequency:frequency}}],wires:[]};
    const frames=3600,result=oracle([request(blueprint,frames)])[0];assert.ok(!result.error,result.error);
    const row={frequency,frames,native:stats(),ucrt:stats()};
    for(const backend of backends){
      const sim=new CircuitSimulator(blueprint,{mathBackend:backend,trace:true});
      for(let frame=1;frame<=frames;frame++){
        sim.step();assert.equal(sim.world.trace.length,1);
        compareValue(row[backend],sim.world.trace[0].value,result.trace[frame-1].value,{frame});
      }
    }
    rows.push(row);console.log('OSCILLATOR',frequency,JSON.stringify({native:row.native,ucrt:row.ucrt}));
  }
  return rows;
}
function compactPreset(report) {
  return {mathBackend:report.mathBackend,summary:report.summary,variants:report.variants.map(v=>({
    filename:v.filename,sha256:v.sha256,components:v.components,gameCheck:v.gameCheck,
    maxPowerKwDifference:v.closedLoopChecks&&Math.max(...v.closedLoopChecks.map(c=>c.maxPowerKwDifference)),
    maxMeanPowerKwDifference:v.closedLoopChecks&&Math.max(...v.closedLoopChecks.map(c=>c.meanPowerKwDifference)),
    maxTemperatureSignalDifference:v.closedLoopChecks&&Math.max(...v.closedLoopChecks.map(c=>c.maxTemperatureSignalDifference)),
    maxRawFissionCommandDifference:v.group==='action'?Math.max(...v.checks.map(c=>c.maxFissionAbsoluteError)):undefined,
    waveform:v.group!=='action'?v.checks[0]:undefined
  }))};
}
function aggregate(rows,backend) {
  return {samples:rows.reduce((s,r)=>s+r[backend].samples,0),exactDifferences:rows.reduce((s,r)=>s+r[backend].exactDifferences,0),
    toleranceFailures:rows.reduce((s,r)=>s+r[backend].toleranceFailures,0),maxAbsoluteError:Math.max(...rows.map(r=>r[backend].maxAbsoluteError))};
}
function main() {
  const startedAt=new Date().toISOString(),radians=compareRadianKernels(),oscillators=compareSineOscillator();
  const variants=generate(),presetReports={};
  for(const backend of backends){console.log('PRESETS',backend);presetReports[backend]=validate(variants,true,backend);}
  for(const backend of backends){assert.equal(aggregate(radians,backend).toleranceFailures,0);assert.equal(aggregate(oscillators,backend).toleranceFailures,0);}
  const report={startedAt,completedAt:new Date().toISOString(),defaultMathBackend:N.defaultMathBackend,
    scope:'Only circuit-box math backend changes. Reference preset JavaScript and Reactor physics remain identical for both runs. Same blueprint bytes and input scenarios.',
    replaced:['sin','cos','tan','asin','acos','atan','sine oscillator double sin'],
    retained:['pow','atan2','sqrt','round','basic float32 arithmetic','unit conversions','component scheduling'],
    sourceHashes:Object.fromEntries(['../game-math.js','math.js','ucrt-math.js','numeric.js','components.js','simulator.js'].map(file=>[file,hash(fs.readFileSync(path.resolve(__dirname,'..',file)))])),
    radians,oscillators,degreeConversion:verifyDegreeConversion(message=>console.log(message)),
    presets:Object.fromEntries(backends.map(backend=>[backend,compactPreset(presetReports[backend])])),
    summary:Object.fromEntries(backends.map(backend=>[backend,{
      radians:aggregate(radians,backend),oscillators:aggregate(oscillators,backend),
      presetStrictDLLPasses:presetReports[backend].variants.filter(v=>v.gameCheck.strictSimulatorTolerancePassed).length,
      presetBitIdenticalTraces:presetReports[backend].variants.filter(v=>v.gameCheck.numericToleranceMatches===0).length,
      maxPresetDLLAbsoluteError:Math.max(...presetReports[backend].variants.map(v=>v.gameCheck.maxAcceptedAbsoluteError)),
      ...presetReports[backend].summary
    }]))};
  fs.writeFileSync(path.join(directory,'math-backend-comparison.json'),JSON.stringify(report,null,2)+'\n');
  fs.writeFileSync(path.join(directory,'preset-validation.json'),JSON.stringify(presetReports[N.defaultMathBackend],null,2)+'\n');
  console.log(JSON.stringify(report.summary,null,2));return report;
}
if(require.main===module)main();
module.exports={main};
