'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {CircuitSimulator}=require('..');
const {Graph}=require('../tools/generate-preset-blueprints.cjs');
const {timingPlan,stepWithReactor,reactorInputs}=require('../tools/blueprint-timing.cjs');
function setup(g){const built=g.build(),sim=new CircuitSimulator(built.text,{loadMode:'blueprints'});return {sim,plan:timingPlan(sim.blueprint)};}
function step(context,values){stepWithReactor(context.sim,context.plan,()=>{
  for(const e of reactorInputs({temperature:0,power:0,load:0,allHeatPotential:80,...values}))context.sim.input(e.port,e.value);
});return context.sim.lastOutputs.signal_out1;}

test('conditional overwrite selects this sample and restores the fallback on the next false sample',()=>{
  const g=new Graph('overwrite regression'),condition=g.regex(g.input('load'),'^1$');
  const chosen=g.overwrite(condition,g.constant(1000),g.input('temperature'));
  g.output(g.add(chosen,g.constant(0)),'signal_out1');const c=setup(g);
  assert.equal(step(c,{load:0,temperature:5}),'1000');
  assert.equal(step(c,{load:1,temperature:7}),'7');
  assert.equal(step(c,{load:0,temperature:8}),'1000');
});

test('the fixed comparator retains the clamped factor across zero-power frames',()=>{
  const g=new Graph('retained ratio regression'),ratio=g.div(g.input('temperature'),g.input('power'),0,1);
  const held=g.heldRatio(ratio,0.834);
  g.output(held,'signal_out1');const c=setup(g);
  assert.equal(step(c,{temperature:2500,power:0}),'0.834');
  assert.equal(step(c,{temperature:4000,power:4500}),'0.8888889');
  assert.equal(step(c,{temperature:3000,power:0}),'0.8888889');
  assert.equal(step(c,{temperature:2000,power:4000}),'0.834');
  assert.equal(step(c,{temperature:2500,power:0}),'0.834');
});

test('clamped sign signals gate a correction through zero, negative zero and suppressed division',()=>{
  const g=new Graph('sign gate regression'),forecast=g.input('power'),error=g.input('load'),delta=g.input('temperature');
  const opposite=g.div(forecast,error,undefined,0),improves=g.div(delta,forecast,0);
  const selected=g.logic('and',opposite,improves,0,0);g.connect(delta,selected,'set_output');g.output(selected,'signal_out1');const c=setup(g);
  for(const [power,load,temperature,expected]of [[-10,3,-7,'-7'],[10,-3,7,'7'],[10,3,7,'0'],['-0',3,-7,'0'],
    [-10,3,0,'0'],[-10,0,-7,'0'],[-10,0.00001,-7,'0'],[-10,0.00011,-7,'-7']]){
    assert.equal(step(c,{power,load,temperature}),expected,JSON.stringify({power,load,temperature}));
  }
});

test('trend reset prevents a zero divisor from replaying the last regex match',()=>{
  const g=new Graph('trend reset regression'),reset=g.constant(10000),ratio=g.div(g.input('load'),g.input('temperature'));
  ratio.node.deps.add(reset.node);
  const trend=g.regex(reset,'^-?(?:[0-6](?:\\.[0-9]+)?|[1-9](?:\\.[0-9]+)?E-[0-9]+)$');g.connect(ratio,trend,'signal_in');g.output(trend,'signal_out1');const c=setup(g);
  for(const [load,temperature,expected]of [[6,1,'1'],[6,0,'0'],[14,2,'0'],[-13,2,'1'],[0.00001,1,'1'],[0,1,'1'],[0,0,'0']])
    assert.equal(step(c,{load,temperature}),expected,JSON.stringify({load,temperature}));
});
