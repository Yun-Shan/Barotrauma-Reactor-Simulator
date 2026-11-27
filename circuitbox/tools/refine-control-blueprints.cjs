#!/usr/bin/env node
'use strict';

const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {parseBlueprint}=require('..');
const {generate,closedLoop,validateAction}=require('./generate-preset-blueprints.cjs');
const libraryPaths=require('./blueprint-paths.cjs');
const directory=path.join(libraryPaths.staging,'presets'),reportFile=path.join(libraryPaths.reports,'control-refinement.json');
const hash=value=>createHash('sha256').update(value).digest('hex');

const scenarios=[
  {name:'cold full load',temperature:0,fissionRate:0,turbineOutput:0,loadSteps:[[1,5000]]},
  {name:'warm zero turbine',temperature:45,fissionRate:0,turbineOutput:0,loadSteps:[[1,5000]]},
  {name:'hot zero turbine',temperature:60,fissionRate:0,turbineOutput:0,loadSteps:[[1,5000]]},
  {name:'near-zero cooling with previous-frame power',temperature:0.015,fissionRate:0,turbineOutput:100,loadSteps:[[1,5000]]},
  {name:'shutdown and restart',temperature:45,fissionRate:50,turbineOutput:80,loadSteps:[[1,5000],[1200,0],[3600,5000]]},
  {name:'idle then full load',temperature:0,fissionRate:0,turbineOutput:0,loadSteps:[[1,0],[1200,5000]]},
  {name:'upgraded four rods overload',temperature:45,fissionRate:0,turbineOutput:0,loadSteps:[[1,8000],[2400,0],[3600,5000]],loadIndex:2,upgraded:true}
];
function counts(v){
  const b=parseBlueprint(v.text),count=p=>b.components.filter(c=>c.prefab===p).length;
  return {components:b.components.length,memory:count('memorycomponent'),delay:count('delaycomponent'),
    multiplexer:count('multiplexercomponent'),relay:count('relaycomponent')};
}
function inputProbes(){
  const make=(name,samples)=>({name,frames:samples.length,samples});
  const rows=Array.from({length:600},(_,i)=>({load:3000,allHeatPotential:80,
    temperature:i<120?2500:i<360?4000:2000,power:i<120?0:i<240?4500:i<480?0:4000}));
  const zero=Array.from({length:600},(_,i)=>({load:5000,allHeatPotential:80,
    temperature:i===120?0:3000,power:i===120?100:i===121?0:3000}));
  return [make('P=0 startup and held ratio across gaps',rows),make('one zero temperature with nonzero power',zero)];
}
function main(){
  // Keep the exact prior blueprint bytes in the report, so later rebuilds do
  // not depend on the ignored development snapshot or the old generator.
  const historical=path.join(libraryPaths.reports,'history/control-refinement.json');
  const saved=fs.existsSync(reportFile)?JSON.parse(fs.readFileSync(reportFile)):fs.existsSync(historical)?JSON.parse(fs.readFileSync(historical)):null;
  const snapshot=saved?.baseline||JSON.parse(fs.readFileSync(path.join(__dirname,'../.cache/control-refinement/before.json')));
  const before=snapshot.variants,after=generate().filter(v=>v.group==='action');
  const baseline=saved?.baseline||{generatedAt:snapshot.generatedAt,variants:before,
    priorValidationGeneratedAt:snapshot.validation.generatedAt,
    priorValidationSummary:snapshot.validation.summary,
    priorMathSourceHashes:snapshot.validation.mathSourceHashes};
  const variants=[];
  for(const v of after){
    const old=before.find(b=>b.index===v.index);
    assert.equal(fs.readFileSync(path.join(directory,v.filename),'utf8'),v.text,'Regenerate blueprint files first');
    const checks=[];
    const standard=[...Array.from({length:8},(_,loadIndex)=>({name:'normal load wave '+(loadIndex+1),loadIndex,category:'standard'})),
      ...(v.index>=3?[0,2].map(loadIndex=>({name:'upgraded load wave '+(loadIndex+1),loadIndex,upgraded:true,category:'standard'})):[])];
    // Repeat the normal scenarios with both physical circuits to measure the
    // change from the previous blueprint directly, in addition to the JS source.
    if(v.index>=2)for(const scenario of [...standard,...scenarios.map(s=>({...s,category:'additional'}))]){
      const traces=[[],[]],frames=7200,loadIndex=scenario.loadIndex??0,upgraded=scenario.upgraded??false;
      const results=[old,v].map((variant,i)=>closedLoop(variant,loadIndex,frames,upgraded,'native',
        {...scenario,onFrame:e=>traces[i].push(e.actual)}));
      for(const result of results){assert.equal(result.sourceErrors,0,JSON.stringify(result));
        assert.ok(result.maxPowerKwDifference<=60&&result.meanPowerKwDifference<=10&&result.maxTemperatureSignalDifference<=60,JSON.stringify(result));}
      assert.equal(traces[0].length,frames);assert.equal(traces[1].length,frames);
      const direct={maxPowerKwDifference:0,maxTemperatureSignalDifference:0,meanPowerKwDifference:0};
      for(let i=0;i<frames;i++){
        const p=Math.abs(traces[0][i].power-traces[1][i].power);
        direct.maxPowerKwDifference=Math.max(direct.maxPowerKwDifference,p);direct.meanPowerKwDifference+=p/frames;
        direct.maxTemperatureSignalDifference=Math.max(direct.maxTemperatureSignalDifference,Math.abs(traces[0][i].temperature-traces[1][i].temperature)*100);
      }
      assert.ok(direct.maxPowerKwDifference<=60&&direct.meanPowerKwDifference<=10&&direct.maxTemperatureSignalDifference<=60,JSON.stringify(direct));
      checks.push({scenario:scenario.name,category:scenario.category,configuration:scenario,frames,
        firstFramesBefore:traces[0].slice(0,3),firstFramesAfter:traces[1].slice(0,3),
        beforeVsJS:results[0],afterVsJS:results[1],beforeVsAfter:direct});
    }
    const probes=v.index>=2?inputProbes().map(p=>({name:p.name,frames:p.frames,
      before:validateAction(old,p),after:validateAction(v,p)})):[];
    variants.push({filename:v.filename,index:v.index,beforeSha256:hash(old.text),afterSha256:hash(v.text),
      before:counts(old),after:counts(v),closedLoopChecks:checks,inputProbes:probes});
    console.log('REFINED',v.filename,JSON.stringify({before:counts(old),after:counts(v),
      maxAdditionalCasePowerError:Math.max(0,...checks.filter(c=>c.category==='additional').map(c=>c.afterVsJS.maxPowerKwDifference)),
      maxBeforeAfterPowerError:Math.max(0,...checks.map(c=>c.beforeVsAfter.maxPowerKwDifference))}));
  }
  const total=key=>Object.fromEntries(Object.keys(variants[0][key]).map(field=>[field,variants.reduce((s,v)=>s+v[key][field],0)]));
  const report={generatedAt:new Date().toISOString(),mathBackend:'native',baseline,
    scope:'Refine only six control templates. All circuits use real item/wire order, early reactor P/L/H and late T, and independently measured per-output command timing.',
    approximations:[
      'Old temperature trend uses abs(error/dT)<7. Existing 10000 offset memory resets the regex before division so dT=0 cannot replay a prior match. Float32 threshold rounding can differ.',
      'Ruka initializes the cached floor to .834 rather than 1 until its first valid T/P. The open-loop startup difference is retained in inputProbes.',
      'KB stores the reciprocal T/P and multiplies load. Reciprocal rounding differs from dividing by P/T; a zero ratio resets to 1.',
      'New Yunshan zero ratios reset to 1 immediately, rather than on the following sample. Its AND uses clamped division signals, with zero/near-zero division producing no signal.'
    ],
    rejected:[
      'A self-feedback set_output connection was rejected: CircuitBox.VerifyConnection forbids wiring a component directly to itself.',
      'No plain deletion of either remaining Delay: one stores the preceding temperature, the other distinguishes stable load samples. Removing these changes the controller state.'
    ],
    sourceHashes:Object.fromEntries(['refine-control-blueprints.cjs','generate-preset-blueprints.cjs','blueprint-timing.cjs','../components.js','../simulator.js','../../preset-templates.js'].map(file=>[file,hash(fs.readFileSync(path.join(__dirname,file)))])),
    variants,summary:{before:total('before'),after:total('after'),componentsSaved:total('before').components-total('after').components,
      closedLoopCases:variants.reduce((s,v)=>s+v.closedLoopChecks.length,0),
      closedLoopFramesPerSide:variants.flatMap(v=>v.closedLoopChecks).reduce((s,c)=>s+c.frames,0),
      additionalClosedLoopCases:variants.flatMap(v=>v.closedLoopChecks).filter(c=>c.category==='additional').length,
      maxAdditionalCasePowerError:Math.max(...variants.flatMap(v=>v.closedLoopChecks).filter(c=>c.category==='additional').map(c=>c.afterVsJS.maxPowerKwDifference)),
      maxBeforeAfterPowerError:Math.max(...variants.flatMap(v=>v.closedLoopChecks).map(c=>c.beforeVsAfter.maxPowerKwDifference))}};
  fs.writeFileSync(reportFile,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report.summary,null,2));return report;
}
if(require.main===module)main();
module.exports={scenarios,counts,inputProbes,main};
