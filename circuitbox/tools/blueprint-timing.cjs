'use strict';

const assert = require('node:assert/strict');
const { CircuitSimulator,parseBlueprint } = require('..');
const upstream = require('./upstream.json');
// ReactorBase emits power, load and fuel before Reactor reads its commands.
// Temperature follows the second turbine interpolation in Reactor.Update.
const reactorSignals = Object.freeze([
  {key:'power',port:'signal_in3'}, {key:'load',port:'signal_in1'},
  {key:'allHeatPotential',port:'signal_in2'}, {key:'temperature',port:'signal_in4'}
]);
const outputCommands = Object.freeze({signal_out1:'fissionRate',signal_out2:'turbineOutput'});

function reactorInputs(sample,extra = {}) {
  return reactorSignals.map(({key,port})=>({port,value:String(sample[key]),...extra}));
}
function sendReactorSignal(sim,phase,key,value,ports = {}) {
  const signal = reactorSignals.find(e => e.key === key);
  if (!signal) return;
  phase.value = key === 'temperature' ? 'reactor-temperature' : 'reactor-early';
  sim.input(ports[key] ?? signal.port, String(value));
}
function commandUseFrame(frame,phase) {
  return frame + (phase === 'before-reactor' || phase === 'reactor-early' ? 0 : 1);
}
function timingPlan(blueprint,{updateOrder,reactorIndex = 0} = {}) {
  if(typeof blueprint==='string')blueprint=parseBlueprint(blueprint);
  const order=updateOrder || blueprint.components.map(c=>c.id);
  assert.ok(Number.isInteger(reactorIndex)&&reactorIndex>=0&&reactorIndex<=order.length,'Invalid reactor position');
  return {componentOrder:[...order],reactorIndex,
    placementOrder:[...order.slice(0,reactorIndex),'REACTOR',...order.slice(reactorIndex)],
    wireOrder:blueprint.wires.map(w=>({id:w.id,from:w.from,to:w.to})),
    inputOrder:reactorSignals.map(e=>e.key),
    model:'Synchronous ReceiveSignal; power/load/fuel before reactor commands; temperature after the turbine update; coroutine pass after all components'};
}
function stepWithReactor(sim,plan,reactorUpdate,phase = {value:'before-reactor'}) {
  let index=0,updated=false;
  phase.value='before-reactor';
  const update=()=>{assert.equal(updated,false);updated=true;phase.value='reactor';reactorUpdate();phase.value='after-reactor';};
  const result=sim.step([],{
    beforeComponent(box){if(box!==sim)return;if(index===plan.reactorIndex)update();index++;},
    afterComponents(){if(!updated)update();}
  });
  assert.equal(updated,true);return result;
}
function scheduledInputs(sample,frame,plan) {
  const stage=plan.reactorIndex===plan.componentOrder.length ? {afterUpdates:true} : {beforeUpdate:plan.componentOrder[plan.reactorIndex]};
  return reactorInputs(sample,{frame,...stage});
}

function measureLatency(blueprint,options = {}) {
  const b=typeof blueprint==='string'?parseBlueprint(blueprint):blueprint,plan=timingPlan(b,options);
  const signals=reactorSignals.map(({key,port})=>({key,port:options.inputPorts?.[key]??port}));
  const used=new Set(b.wires.filter(w=>w.from.target===null).map(w=>w.from.name));
  const sampleFrame=360,frames=sampleFrame+90,base={load:2000,power:2000,temperature:2000,allHeatPotential:80};
  const changes={load:2016,power:2016,temperature:1984,allHeatPotential:100};
  const probes=[];
  for(const {key,port} of signals){
    if(!used.has(port))continue;
    const results=[];
    for(const perturbed of [false,true]){
      const phase={value:'before-reactor'},events=[];
      const sim=new CircuitSimulator(b,{loadMode:options.loadMode??'blueprints',updateOrder:plan.componentOrder,mathBackend:'native',
        onOutput(e){events.push({frame:e.frame,port:e.port,value:e.value,firstUseFrame:commandUseFrame(e.frame,phase.value),phase:phase.value});}});
      for(let frame=1;frame<=frames;frame++)stepWithReactor(sim,plan,()=>{
        const sample={...base};if(perturbed&&frame>=sampleFrame)sample[key]=changes[key];
        for(const {key} of signals)sendReactorSignal(sim,phase,key,sample[key],options.inputPorts);
      },phase);
      results.push(events);
    }
    for(const output of Object.keys(outputCommands)){
      const a=results[0].filter(e=>e.port===output),b=results[1].filter(e=>e.port===output);
      let first=null;
      for(let i=0;i<Math.max(a.length,b.length);i++)if(a[i]?.value!==b[i]?.value||a[i]?.frame!==b[i]?.frame){first=b[i]||a[i];break;}
      if(first){
        assert.ok(first.frame>=sampleFrame,'A future sample changed a past output');
        probes.push({input:port,output,sampleFrame,firstOutputFrame:first.frame,outputPhase:first.phase,
          firstActuatorUseFrame:first.firstUseFrame,firstRateUpdateFrame:first.firstUseFrame+Number(output==='signal_out1'),outputDelayFrames:first.frame-sampleFrame,
          referenceSignalDelayFrames:first.firstUseFrame-sampleFrame-1});
      }else probes.push({input:port,output,sampleFrame,response:'constant, unused, or insensitive at this probe'});
    }
  }
  const referenceSignalDelayFrames={};
  for(const output of Object.keys(outputCommands)){
    const observed=[...new Set(probes.filter(p=>p.output===output&&p.referenceSignalDelayFrames!==undefined).map(p=>p.referenceSignalDelayFrames))];
    assert.ok(observed.every(n=>n>=-1),'Actuator responds before the sample frame');
    referenceSignalDelayFrames[output]=observed.length<=1 ? (observed[0]??0) : null;
  }
  return {...plan,probes,referenceSignalDelayFrames,
    mixedInputAges:Object.values(referenceSignalDelayFrames).some(n=>n===null),
    caution:'Step probes establish response timing in these states, not a proof for every branch. Mixed path ages require an explicit path model, not a single FIFO.'};
}

function referenceController(fn,timing) {
  assert.ok(!timing.mixedInputAges,'Mixed input ages cannot be represented by a uniform reference delay');
  const delays=timing.referenceSignalDelayFrames;
  const same=delays.signal_out1===delays.signal_out2;
  const contexts=same?[{delay:delays.signal_out1,ports:Object.keys(outputCommands),memory:{},queue:[]}]
    : Object.entries(delays).map(([port,delay])=>({delay,ports:[port],memory:{},queue:[]}));
  return {delays,step(reactor,{enqueue = true, early = false} = {}){
    const executions=[];
    for(const ctx of contexts){
      if((ctx.delay<0)!==early)continue;
      if(enqueue)ctx.queue.push({out:{...reactor.signal.out},in:{...reactor.signal.in}});
      if(enqueue&&ctx.queue.length<=ctx.delay)continue;
      const sample=ctx.queue.shift();if(!sample)continue;
      const completed=fn(ctx.memory,sample);
      for(const port of ctx.ports){const key=outputCommands[port],value=sample.in[key];if(!Number.isNaN(value))reactor.signal.in[key]=value;}
      executions.push({ports:ctx.ports,completed});
    }
    return executions;
  }};
}

function orderingCases() {
  const chain={components:[{id:0,prefab:'memorycomponent',properties:{Value:'1'}},{id:1,prefab:'addercomponent'},{id:2,prefab:'addercomponent'}],wires:[
    {id:0,from:{target:null,name:'signal_in1'},to:{target:1,name:'signal_in1'}},
    {id:1,from:{target:0,name:'signal_out'},to:{target:1,name:'signal_in2'}},
    {id:2,from:{target:1,name:'signal_out'},to:{target:2,name:'signal_in1'}},
    {id:3,from:{target:0,name:'signal_out'},to:{target:2,name:'signal_in2'}},
    {id:4,from:{target:2,name:'signal_out'},to:{target:null,name:'signal_out1'}}]};
  const mixed=structuredClone(chain);mixed.wires[3].from={target:null,name:'signal_in4'};
  const history={components:[{id:0,prefab:'memorycomponent',properties:{Value:'0'}},{id:1,prefab:'subtractcomponent'}],wires:[
    {id:0,from:{target:null,name:'signal_in4'},to:{target:0,name:'signal_in'}},
    {id:1,from:{target:null,name:'signal_in4'},to:{target:1,name:'signal_in1'}},
    {id:2,from:{target:0,name:'signal_out'},to:{target:1,name:'signal_in2'}},
    {id:3,from:{target:1,name:'signal_out'},to:{target:null,name:'signal_out1'}}]};
  const setting={components:[{id:0,prefab:'memorycomponent',properties:{Value:'7'}},{id:1,prefab:'signalcheckcomponent',properties:{TargetSignal:'7',Output:'old',FalseOutput:'bad'}}],wires:[
    {id:0,from:{target:0,name:'signal_out'},to:{target:1,name:'set_output'}},
    {id:1,from:{target:0,name:'signal_out'},to:{target:1,name:'signal_in'}},
    {id:2,from:{target:1,name:'signal_out'},to:{target:null,name:'signal_out1'}}]};
  const settingReversed=structuredClone(setting);settingReversed.wires.reverse();
  const overwrite={components:[{id:0,prefab:'memorycomponent',properties:{Value:'1000'}},
    {id:1,prefab:'regexcomponent',properties:{Expression:'^40$',Output:'7',FalseOutput:'',ContinuousOutput:true}},
    {id:2,prefab:'addercomponent'}],wires:[
    {id:0,from:{target:0,name:'signal_out'},to:{target:2,name:'signal_in1'}},
    {id:1,from:{target:null,name:'signal_in1'},to:{target:1,name:'signal_in'}},
    {id:2,from:{target:1,name:'signal_out'},to:{target:2,name:'signal_in1'}},
    {id:3,from:{target:null,name:'signal_in4'},to:{target:2,name:'signal_in2'}},
    {id:4,from:{target:2,name:'signal_out'},to:{target:null,name:'signal_out1'}}]};
  return [
    {name:'forward arithmetic',blueprint:chain,options:{},expectedDelay:0},
    {name:'reversed arithmetic',blueprint:chain,options:{updateOrder:[0,2,1]},expectedDelay:1},
    {name:'whole box before reactor',blueprint:chain,options:{reactorIndex:3},expectedDelay:0},
    {name:'mixed sample ages',blueprint:mixed,options:{reactorIndex:2},mixed:true},
    {name:'memory before source reads previous frame',blueprint:history,options:{reactorIndex:1},expectedDelay:0,firstOutput:'10'},
    {name:'memory after source reads current frame',blueprint:history,options:{},noResponse:true,firstOutput:'0'},
    {name:'set_output wire before trigger wire',blueprint:setting,options:{},firstOutput:'7'},
    {name:'trigger wire before set_output wire',blueprint:settingReversed,options:{},firstOutput:'old'},
    {name:'default writer before conditional overwrite',blueprint:overwrite,options:{},expectedOutput:{frame:2,value:'27'}},
    {name:'late default writer erases conditional overwrite',blueprint:overwrite,options:{updateOrder:[1,0,2]},expectedOutput:{frame:2,value:'1020'}}
  ];
}
function verifyOrderingCases() {
  const {oracle,request}=require('./differential.cjs'),{assertTraceEquivalent}=require('./trace-comparison.cjs');
  return orderingCases().map(c=>{
    const plan=timingPlan(c.blueprint,c.options),inputs=[],actual=[],frames=8;
    const sim=new CircuitSimulator(c.blueprint,{trace:true,updateOrder:plan.componentOrder,mathBackend:'native'});
    for(let frame=1;frame<=frames;frame++){
      const sample={temperature:frame*10,power:2000,load:frame*20,allHeatPotential:80};
      inputs.push(...scheduledInputs(sample,frame,plan));
      stepWithReactor(sim,plan,()=>{for(const e of reactorInputs(sample))sim.input(e.port,e.value);});
      actual.push(...sim.world.trace.map(({time,box,sender,...e})=>e));
    }
    const result=oracle([{...request(c.blueprint,frames,inputs),updateOrder:plan.componentOrder}])[0];assert.ok(!result.error,result.error);
    const stats=assertTraceEquivalent(actual,result.trace,c.name);
    if(c.firstOutput!==undefined)assert.equal(result.trace.find(e=>e.component===null).value,c.firstOutput);
    if(c.expectedOutput)assert.equal(result.trace.find(e=>e.component===null&&e.frame===c.expectedOutput.frame)?.value,c.expectedOutput.value,c.name);
    const measured=measureLatency(c.blueprint,{...c.options,loadMode:'direct'});
    if(c.expectedDelay!==undefined)assert.equal(measured.referenceSignalDelayFrames.signal_out1,c.expectedDelay,c.name);
    if(c.mixed)assert.equal(measured.mixedInputAges,true,c.name);
    if(c.noResponse)assert.ok(measured.probes.every(p=>p.referenceSignalDelayFrames===undefined),c.name);
    return {name:c.name,blueprint:c.blueprint,plan,measured,frames,firstOutput:result.trace.find(e=>e.component===null)?.value,
      checkedOutput:c.expectedOutput,...stats,dllMatched:true};
  });
}
function main() {
  const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
  const {readBlueprintFile}=require('..'),{generate}=require('./generate-preset-blueprints.cjs');
  const libraryPaths=require('./blueprint-paths.cjs');
  const hash=data=>createHash('sha256').update(data).digest('hex'),directory=libraryPaths.simplified;
  const organized=JSON.parse(fs.readFileSync(path.join(libraryPaths.reports,'organization.json'))),generated=generate(),files=[];
  const names=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?names(path.join(dir,e.name)):e.name.endsWith('.txt')?[path.relative(directory,path.join(dir,e.name))]:[]);
  for(const name of names(directory).sort()){
    const metadata=organized.files.find(f=>f.filename==='Blueprints_simplified_blueprints/'+name.replaceAll('\\','/'));
    const filename=path.join(directory,name),b=readBlueprintFile(filename),variant=generated.find(v=>v.filename===metadata?.source);
    const templateGroup=metadata?.meta.template??variant?.group;
    const item={filename:name,sha256:hash(fs.readFileSync(filename)),components:b.components.map(({id,prefab})=>({id,prefab})),
      ...timingPlan(b),intentionalFeedbackWires:variant?.timing.intentionalFeedbackWires||[]};
    if(templateGroup==='action'){
      item.measured=measureLatency(b);assert.equal(item.measured.mixedInputAges,false,name);
    }else if(metadata?.meta.upstream?.startsWith('overclock')){
      item.measured=measureLatency(b);
      item.reference='Compare original and simplified circuits using their actual order; do not replace their mixed-age formulas with one zero-delay JS expression.';
    }
    item.templateGroup=templateGroup;files.push(item);
  }
  const cases=verifyOrderingCases();
  const gameDirectory=process.env.BAROTRAUMA_DIR||'F:/Game/Steam/steamapps/common/Barotrauma';
  const report={generatedAt:new Date().toISOString(),mathBackend:'native',
    gameDllSha256:hash(fs.readFileSync(path.join(gameDirectory,'DedicatedServer.dll'))),
    sourceHashes:Object.fromEntries(['blueprint-timing.cjs','GameOracle.cs','../simulator.js','../components.js'].map(file=>[file,hash(fs.readFileSync(path.join(__dirname,file)))])),
    reactorSource:{commit:upstream.gameCommit,files:[
      {path:'Barotrauma/BarotraumaShared/SharedSource/Items/Components/Machines/ReactorBase.cs',blobSha:'b1f3d28dfca1e7c704bf6eac469fbd37c5ee9dfa',emissionLines:[242,243,244,245]},
      {path:'Barotrauma/BarotraumaShared/SharedSource/Items/Components/Machines/Reactor.cs',blobSha:'7a404c3050d6b1b1e5bc17cd9e75be48c1bbba2f',emissionLines:[221]}
    ]},
    policy:'Preserve item creation order and wire insertion order. Measure when a signal can update the command target and when the target first affects the rate. An early direct output can reach its target in the sample frame; a fission target enters interpolation in the following frame. Mixed input ages require an explicit path model.',
    files,orderingCases:cases,summary:{files:files.length,controlTemplatesMeasured:files.filter(f=>f.templateGroup==='action').length,
      maxPresetReferenceDelay:Math.max(...files.filter(f=>f.templateGroup==='action').flatMap(f=>Object.values(f.measured.referenceSignalDelayFrames))),
      orderingCases:cases.length,dllEventsCompared:cases.reduce((s,c)=>s+c.eventsCompared,0)}};
  fs.mkdirSync(libraryPaths.reports,{recursive:true});fs.writeFileSync(path.join(libraryPaths.reports,'timing-validation.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report.summary,null,2));return report;
}

module.exports={reactorSignals,outputCommands,reactorInputs,sendReactorSignal,commandUseFrame,timingPlan,stepWithReactor,scheduledInputs,measureLatency,referenceController,orderingCases,verifyOrderingCases,main};
if(require.main===module)main();
