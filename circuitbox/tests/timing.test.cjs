'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { CircuitSimulator } = require('..');
const { timingPlan,stepWithReactor,measureLatency,referenceController } = require('../tools/blueprint-timing.cjs');

function chain(mixed = false) {
  return {components:[{id:0,prefab:'memorycomponent',properties:{Value:'1'}},{id:1,prefab:'addercomponent'},{id:2,prefab:'addercomponent'}],wires:[
    {id:0,from:{target:null,name:'signal_in1'},to:{target:1,name:'signal_in1'}},
    {id:1,from:{target:0,name:'signal_out'},to:{target:1,name:'signal_in2'}},
    {id:2,from:{target:1,name:'signal_out'},to:{target:2,name:'signal_in1'}},
    {id:3,from:{target:mixed?null:0,name:mixed?'signal_in4':'signal_out'},to:{target:2,name:'signal_in2'}},
    {id:4,from:{target:2,name:'signal_out'},to:{target:null,name:'signal_out1'}}]};
}
test('forward placement has no pipeline delay; reversed arithmetic needs one reference frame',()=>{
  const forward=measureLatency(chain(),{loadMode:'direct'}),reverse=measureLatency(chain(),{loadMode:'direct',updateOrder:[0,2,1]});
  assert.equal(forward.referenceSignalDelayFrames.signal_out1,0);
  assert.equal(reverse.referenceSignalDelayFrames.signal_out1,1);
});
test('a whole box before the reactor emits one frame later but meets the same actuator update',()=>{
  const measured=measureLatency(chain(),{loadMode:'direct',reactorIndex:3});
  const probe=measured.probes.find(p=>p.output==='signal_out1'&&p.referenceSignalDelayFrames!==undefined);
  assert.equal(probe.outputDelayFrames,1);assert.equal(probe.outputPhase,'before-reactor');
  assert.equal(probe.referenceSignalDelayFrames,0);
});
test('mixed input ages are detected rather than hidden by one reference delay',()=>{
  const measured=measureLatency(chain(true),{loadMode:'direct',reactorIndex:2});
  assert.equal(measured.mixedInputAges,true);
  assert.throws(()=>referenceController(()=>{},measured),/Mixed input ages/);
});
test('placing a memory before the source samples the previous value without a Delay',()=>{
  const b={components:[{id:0,prefab:'memorycomponent',properties:{Value:'0'}},{id:1,prefab:'subtractcomponent'}],wires:[
    {id:0,from:{target:null,name:'signal_in4'},to:{target:0,name:'signal_in'}},
    {id:1,from:{target:null,name:'signal_in4'},to:{target:1,name:'signal_in1'}},
    {id:2,from:{target:0,name:'signal_out'},to:{target:1,name:'signal_in2'}},
    {id:3,from:{target:1,name:'signal_out'},to:{target:null,name:'signal_out1'}}]};
  const early=new CircuitSimulator(b),late=new CircuitSimulator(b),a=timingPlan(b,{reactorIndex:1}),z=timingPlan(b);
  for(const value of ['10','15']){
    stepWithReactor(early,a,()=>early.input('signal_in4',value));stepWithReactor(late,z,()=>late.input('signal_in4',value));
  }
  assert.equal(early.lastOutputs.signal_out1,'5');assert.equal(late.lastOutputs.signal_out1,'0');
});
test('reference control applies separately measured output delays',()=>{
  const controller=referenceController((memory,s)=>{memory.n=(memory.n||0)+1;s.in.fissionRate=s.out.load;s.in.turbineOutput=s.out.load*2;},
    {mixedInputAges:false,referenceSignalDelayFrames:{signal_out1:1,signal_out2:0}});
  const reactor={signal:{out:{load:3},in:{fissionRate:0,turbineOutput:0}}};controller.step(reactor);
  assert.deepEqual(reactor.signal.in,{fissionRate:0,turbineOutput:6});reactor.signal.out.load=4;controller.step(reactor);
  assert.deepEqual(reactor.signal.in,{fissionRate:3,turbineOutput:8});
  controller.step(reactor,{enqueue:false});
  assert.deepEqual(reactor.signal.in,{fissionRate:4,turbineOutput:8});
});

test('open-loop comparison follows actuator consumption when the entire box is placed before the reactor',()=>{
  const {controller,validateAction}=require('../tools/generate-preset-blueprints.cjs');
  const variant={...controller(0).build(),index:0},profile={name:'load steps',frames:4,samples:[0,1000,5000,2000].map(load=>
    ({load,power:2000,temperature:2000,allHeatPotential:80}))};
  variant.timing.reactorIndex=variant.components;
  const result=validateAction(variant,profile);
  assert.equal(result.maxFissionAbsoluteError,0);assert.equal(result.maxTurbineAbsoluteError,0);
  assert.equal(result.missingFission,0);assert.equal(result.sourceErrors,0);
  assert.equal(result.actuatorComparisons,profile.frames);
});
