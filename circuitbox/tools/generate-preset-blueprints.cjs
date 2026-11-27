#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { CircuitSimulator, writeBlueprint, parseBlueprint, catalog, numeric } = require('..');
const presets = require('../../preset-templates.js');
const gameMath = require('../../game-math.js');
const { Reactor,FuelRod } = require('../../reactor.js');
const { latchedBelow } = require('./blueprint-comparisons.cjs');
const {reactorSignals,sendReactorSignal,commandUseFrame,timingPlan,stepWithReactor,scheduledInputs,measureLatency,referenceController}=require('./blueprint-timing.cjs');
const root = path.resolve(__dirname, '../..');
const libraryPaths = require('./blueprint-paths.cjs');
const directory = path.join(libraryPaths.staging, 'presets');
const hash = value => createHash('sha256').update(value).digest('hex');
const ports = { load:1, fuel:2, power:3, temperature:4 };
const engine = ref => ref?.node;
const timingCache = new Map();
function measuredTiming(v) {
  const options={updateOrder:v.timing?.componentOrder,reactorIndex:v.timing?.reactorIndex??0};
  const key=hash(v.text)+JSON.stringify(options);
  if(!timingCache.has(key))timingCache.set(key,measureLatency(v.text,options));
  return timingCache.get(key);
}

class Graph {
  constructor(title) { this.title = title; this.nodes = []; this.wires = []; this.constants = new Map(); this.comments = []; }
  input(name) { return { node:null, port:'signal_in' + ports[name] }; }
  node(prefab, properties = {}, label = prefab) {
    const node = { index:this.nodes.length, prefab, properties, label, deps:new Set() };
    this.nodes.push(node); return { node, port:catalog[prefab].outputs[0] };
  }
  connect(ref, target, port, feedback = false) {
    if(ref.sources){for(const source of ref.sources)this.connect(source,target,port,feedback);return;}
    this.wires.push({ from:ref, to:{ node:engine(target), port }, feedback });
    if (engine(ref) && !feedback) engine(target).deps.add(engine(ref));
  }
  constant(value) {
    const key = String(value);
    if (!this.constants.has(key)) this.constants.set(key, this.node('memorycomponent', { Value:key }, 'constant ' + key));
    return this.constants.get(key);
  }
  state(value, label) { return this.node('memorycomponent', { Value:String(value) }, label); }
  write(state, value) {
    this.connect(value, state, 'signal_in', true);
    if (engine(value)) engine(value).deps.add(engine(state));
  }
  capture(value, initial = '0', after) {
    const result = this.node('memorycomponent', { Value:String(initial) }, 'sample current value');
    this.connect(value, result, 'signal_in');
    if (after && engine(after)) engine(result).deps.add(engine(after));
    return result;
  }
  arithmetic(prefab, a, b, min = '-999999', max = '999999', label = prefab) {
    const result = this.node(prefab + 'component', { TimeFrame:'0', ClampMin:String(min), ClampMax:String(max) }, label);
    if (a) this.connect(a, result, 'signal_in1');
    if (b) this.connect(b, result, 'signal_in2');
    return result;
  }
  add(a,b,min,max) { return this.arithmetic('adder', a,b,min,max); }
  sub(a,b,min,max) { return this.arithmetic('subtract', a,b,min,max); }
  mul(a,b,min,max) { return this.arithmetic('multiply', a,b,min,max); }
  div(a,b,min,max) { return this.arithmetic('divide', a,b,min,max); }
  scale(a,b,min,max) { return this.mul(a, this.constant(b),min,max); }
  offset(a,b,min,max) { return this.add(a,this.constant(b),min,max); }
  clamp(a,min,max) { return this.offset(a,0,min,max); }
  unary(prefab, a, properties = {}) {
    const result = this.node(prefab + 'component', properties); this.connect(a,result,'signal_in'); return result;
  }
  gt(a,b,yes = '1',no = '0',properties = {}) {
    const result = this.node('greatercomponent', { TimeFrame:'0', Output:String(yes), FalseOutput:String(no), ...properties }, 'greater');
    if (a) this.connect(a,result,'signal_in1'); if (b) this.connect(b,result,'signal_in2'); return result;
  }
  regex(value, expression, yes = '1', no = '0') {
    const result = this.node('regexcomponent', { Expression:expression, Output:String(yes), FalseOutput:String(no),
      ContinuousOutput:'true', UseCaptureGroup:'false', OutputEmptyCaptureGroup:'false' }, expression);
    this.connect(value,result,'signal_in'); return result;
  }
  check(value, target, yes, no) {
    const result = this.node('signalcheckcomponent', { TargetSignal:String(target), Output:String(yes), FalseOutput:String(no) });
    this.connect(value,result,'signal_in'); return result;
  }
  logic(prefab,a,b,yes = '1',no = '0') {
    const result = this.node(prefab + 'component', { TimeFrame:'0', Output:String(yes), FalseOutput:String(no) });
    this.connect(a,result,'signal_in1'); this.connect(b,result,'signal_in2'); return result;
  }
  ancestor(node, ancestor, visited = new Set()) {
    if (node === ancestor) return true;
    if (visited.has(node)) return false; visited.add(node);
    return [...node.deps].some(dep => this.ancestor(dep,ancestor,visited));
  }
  choose(selector, arms) {
    const mux = this.node('multiplexercomponent', { SelectedConnection:'0', WrapAround:'false', SkipEmptyConnections:'false' }, 'choose branch');
    this.connect(selector,mux,'set_input');
    for (const [index,value] of Object.entries(arms)) {
      let arm = value;
      if (!engine(arm) || this.ancestor(engine(selector),engine(arm))) arm = this.capture(arm,0,selector);
      else engine(arm).deps.add(engine(selector));
      this.connect(arm,mux,'signal_in' + index);
    }
    return mux;
  }
  overwrite(selector, fallback, selected) {
    return this.overwriteAny([selector],fallback,selected);
  }
  overwriteAny(selectors, fallback, selected) {
    // Both writers feed the same downstream arithmetic input. Its Update runs
    // after both; the conditional writer emits nothing in the false branch.
    for(const selector of selectors){
      engine(selector).properties.FalseOutput='';
      this.connect(selected,selector,'set_output');
      engine(selector).deps.add(engine(fallback));
    }
    return {...selectors.at(-1),sources:[fallback,...selectors]};
  }
  heldRatio(ratio, minimum = 0) {
    // The reactor emits nonnegative temperature and power. A suppressed
    // division leaves the comparator's cached reading and output settings.
    const held = minimum > 0
      ? this.gt(null,ratio,minimum,minimum,{ Value1:String(minimum) })
      : this.gt(ratio,null,1,1,{ Value2:'0' });
    this.connect(ratio,held,minimum > 0 ? 'set_falseoutput' : 'set_output');
    return held;
  }
  delayed(value, seconds) {
    const result = this.node('delaycomponent', { Delay:String(seconds), ResetWhenSignalReceived:'false', ResetWhenDifferentSignalReceived:'false' }, 'previous input');
    this.connect(value,result,'signal_in'); return result;
  }
  gated(value, state) {
    const relay = this.node('relaycomponent', { IsOn:'false' }, 'conditional signal');
    this.connect(state,relay,'set_state');
    assert.ok(engine(value), 'Gate data needs an updated producer');
    engine(value).deps.add(engine(state));
    this.connect(value,relay,'signal_in1'); return { node:engine(relay), port:'signal_out1' };
  }
  output(value, port) {
    if(value.sources){for(const source of value.sources)this.output(source,port);return;}
    this.wires.push({ from:value, to:{ node:null, port } });
  }
  oscillator(type, frequency) { return this.node('oscillator', { OutputType:type, Frequency:String(frequency) }, `${type} ${frequency} Hz`); }
  build() {
    const ordered = [], remaining = new Set(this.nodes);
    while (remaining.size) {
      const node = [...remaining].find(n => [...n.deps].every(d => !remaining.has(d)));
      assert.ok(node, this.title + ': scheduling dependency cycle'); ordered.push(node); remaining.delete(node);
    }
    const ids = new Map(ordered.map((n,i)=>[n,i]));
    const levels = new Map(); for (const n of ordered) levels.set(n,n.deps.size ? Math.max(...[...n.deps].map(d=>levels.get(d)))+1 : 0);
    const slots = new Map();
    const components = ordered.map(n => {
      const level = levels.get(n), slot = slots.get(level) || 0; slots.set(level,slot+1);
      return { id:ids.get(n), prefab:n.prefab, className:catalog[n.prefab].className, properties:n.properties, position:{ x:level*400, y:slot*260 } };
    });
    const endpoint = ref => ({ target:ref.node ? ids.get(ref.node) : null, name:ref.port });
    const wires = this.wires.map((w,id)=>({ id, from:endpoint(w.from), to:endpoint(w.to) }));
    const maxLevel = Math.max(...levels.values());
    const labels = components.map((c,i)=>({ id:String(i), color:'#7ED3E0', position:`${c.position.x},${c.position.y+110}`, size:'350,100', header:ordered[i].label, body:'' }));
    labels.push({ id:String(labels.length), color:'#FFCC66', position:'0,-650', size:'1600,500', header:this.title,
      body:'60 Hz. Import into a NEW circuit box AFTER the reactor. Preserve component and wire creation order.\nInputs: in1=load, in2=fuel, in3=power, in4=temperature.\nControl: out1=set_fissionrate, out2=set_turbineoutput.\nLoad generator: out0=percentage to an engine/pump; rated load 5000 kW.\n' + this.comments.join('\n') });
    const blueprint = { components,wires,labels, inputNode:{position:{x:-600,y:0},labels:{signal_in1:'LOAD (kW)',signal_in2:'FUEL',signal_in3:'POWER (kW)',signal_in4:'TEMPERATURE (0..10000)'}},
      outputNode:{position:{x:(maxLevel+1)*400,y:0},labels:{signal_out0:'LOAD PERCENT (5000 kW = 100%)',signal_out1:'SET FISSION RATE',signal_out2:'SET TURBINE OUTPUT'}} };
    const text = writeBlueprint(blueprint), sim = new CircuitSimulator(text,{loadMode:'blueprints'});
    assert.deepEqual(sim.blueprint.importDiagnostics, [], this.title);
    assert.equal(sim.blueprint.wires.length,wires.length,'A generated wire was rejected');
    assert.equal(writeBlueprint(parseBlueprint(text)),text);
    return { text, components:components.length,wires:wires.length, prefabs:components.map(c=>c.prefab),
      timing:{...timingPlan(blueprint),intentionalFeedbackWires:this.wires.flatMap((w,id)=>w.feedback?[{id,from:endpoint(w.from),to:endpoint(w.to)}]:[])} };
  }
}

function commonFuel(g, heat80, heatOther, turbine80, turbineOther, temperatureLimit, hotFactor) {
  const fuel = g.input('fuel'), temperature = g.input('temperature');
  const heat = g.check(fuel,80,heat80,heatOther);
  const turbine = g.check(fuel,80,turbine80,turbineOther);
  const factor = g.gt(null,temperature,2,hotFactor,latchedBelow(temperatureLimit));
  g.output(turbine,'signal_out2'); return { heat,fuel,factor };
}
function controller(index) {
  const g = new Graph(presets.action[index].name);
  const L = g.input('load'), T = g.input('temperature'), H = g.input('fuel');
  if (index === 0) {
    const turbine = g.div(L,g.constant(50),undefined,100);
    g.output(turbine,'signal_out2');
    g.output(g.div(g.scale(turbine,75),H),'signal_out1');
  } else if (index === 1) {
    const oneHundred = g.constant(100);
    const need = g.div(L,oneHundred,undefined,50);
    g.output(oneHundred,'signal_out2');
    g.output(g.div(g.scale(g.add(need,oneHundred),50),H),'signal_out1');
  } else if (index === 2) {
    const previous = g.delayed(T,0.04);
    const need = g.clamp(L,0,5000), error = g.sub(need,T);
    const difference = g.sub(previous,T), ratio=g.div(error,difference);
    // |error / dT| < 7 is the original 7*|dT| > |error| test. The existing
    // offset constant resets the regex before Divide, so dT=0 means false.
    const reset=g.constant(10000);engine(ratio).deps.add(engine(reset));
    const trending = g.regex(reset,'^-?(?:[0-6](?:\\.[0-9]+)?|[1-9](?:\\.[0-9]+)?E-[0-9]+)$');
    g.connect(ratio,trending,'signal_in');
    const hot = g.gt(T,null,1,'',{ Value2:'4999' });
    const sign = g.gt(error,null,1000,-1000);
    const correction = g.overwriteAny([trending,hot],sign,error);
    const numerator = g.offset(g.add(T,correction),10000);
    g.output(g.constant(100),'signal_out2');
    g.output(g.div(numerator,g.scale(H,2)),'signal_out1');
    g.comments.push('Default correction writes first; trend and hot regexes overwrite it before the adder. No Mux, branch Memory, Abs chain or OR. The 10000 constant resets the trend regex before the ratio update.');
  } else if (index === 3) {
    // The comparator retains the last ratio and applies the lower bound.
    // Startup before the first valid ratio uses .834 instead of the script's 1.
    const ratio = g.div(T,g.input('power'),0,1);
    const lower = g.heldRatio(ratio,0.834);
    const target = g.mul(lower,L);
    const difference = g.sub(target,T,-999,999);
    const small = g.regex(difference,'^\\-?(?:\\d\\d?|1[0,1]\\d)(\\..+)?$');
    const sign = g.gt(difference,null,1150,-1150);
    const correction = g.overwrite(small,sign,difference);
    const { heat,fuel,factor:heatFactor } = commonFuel(g,8500,9909,85,99.1,5200,10000);
    g.output(g.div(g.div(g.add(g.add(T,correction),heat),fuel),heatFactor),'signal_out1');
    g.comments.push('Retains the source regex and the 9909 heat constant (not 9910).');
    g.comments.push('Continuous ratio regex replaces the factor Memory. Startup P=0 uses .834 until the first ratio. Default sign writes before the small-error regex; no Mux or branch Memory.');
  } else if (index === 4) {
    const fixed = g.state(0,'rate-limited target, previous frame');
    const transfer = g.state(0,'transfer state, previous frame');
    const ratio = g.div(T,g.input('power'));
    const factor = g.heldRatio(ratio);
    const need = g.mul(L,factor,0,5000);
    const doubled = g.add(need,need), rawTarget = g.sub(doubled,T);
    const limited = g.add(fixed,g.sub(rawTarget,fixed,-16.7,16.7)); g.write(fixed,limited);
    const fast = g.div(H,g.constant(4500));
    const der = g.gt(null,H,0,0.6);
    g.connect(fast,der,'set_output');
    const stable = g.delayed(L,0.04); engine(stable).properties.ResetWhenDifferentSignalReceived='true';
    engine(stable).deps.add(engine(der));
    const latch = g.check(stable,'',999999,999999);g.connect(latch,der,'signal_in1',true);
    const ds = g.mul(der,g.sub(limited,transfer));
    const nextState = g.add(ds,transfer); g.write(transfer,nextState);
    const outputTemperature = g.add(g.scale(ds,61),transfer);
    const { heat,fuel,factor:heatFactor } = commonFuel(g,8600,9904,86,99.04,5050,999999);
    g.output(g.div(g.div(g.add(outputTemperature,heat),fuel),heatFactor),'signal_out1');
    g.comments.push('The template latches its derivative mode after the first equal-load pair; this behavior is retained.');
    g.comments.push('Store T/P in the regex and multiply load; zero ratios reset to 1. Fuel clocks the derivative comparator; 999999 latches its comparison input. No factor Memory, power gate or Relay.');
  } else if (index === 5) {
    const lastNeed = g.state(0,'previous load target');
    const factor = g.heldRatio(g.div(T,g.input('power')));
    const need = g.mul(factor,L,0,5000);
    g.write(lastNeed,need);
    const error = g.sub(need,T,-50,50);
    const outputTemperature = g.add(T,g.scale(error,20.000004));
    const needDifference = g.sub(need,lastNeed);
    const round = g.unary('round',needDifference);
    const forecastDiff = g.mul(g.div(g.constant(6000),H),round);
    const forecast = g.add(need,forecastDiff);
    // Clamp signs into numeric zero/nonzero values for AND. Division suppresses
    // zero F and sub-1e-4 error; signed-zero false positives only select delta=0.
    const opposite = g.div(forecastDiff,error,undefined,0);
    const delta = g.sub(forecast,outputTemperature);
    const improves = g.div(delta,forecastDiff,0);
    const selectedDelta = g.logic('and',opposite,improves,0,0); g.connect(delta,selectedDelta,'set_output');
    const corrected = g.add(outputTemperature,selectedDelta);
    const { heat,fuel,factor:heatFactor } = commonFuel(g,8500,9910,85,99.1,5200,10000);
    const rate = g.div(g.div(g.add(corrected,heat),fuel),heatFactor);
    g.output(rate,'signal_out1');
    g.comments.push('Folded outputTemperature = T + 20.000004 * clamp(need-T,-50,50). Native Round and continuous zero outputs replace JS midpoint/early-return details.');
    g.comments.push('The ratio regex retains T/P; zero ratios reset to 1 immediately. Divide clamps directly gate AND, eliminating two Greater components.');
  }
  return g;
}

function complexPercent(g) {
  const x = g.oscillator('Sawtooth',0.02);
  const quarter = g.regex(x,'^0\\.(?:2[5-9]|[3-9])[0-9]*$'), threeQuarters = g.regex(x,'^0\\.(?:7[5-9]|[89])[0-9]*$',2,0);
  const selector = g.add(quarter,threeQuarters);
  const first = g.mul(g.unary('pow',x,{Exponent:'2'}),g.sub(g.constant(48),g.scale(x,128)));
  const t = g.scale(g.sub(x,g.constant(0.25)),2);
  const doubleT = g.add(t,t), main = g.sub(g.constant(1),doubleT);
  const amplitude = g.scale(g.sub(g.constant(1),g.unary('abs',main)),0.3);
  // sin(20*pi*(2*x-.5)) = sin(40*pi*x): a synchronized .4 Hz sine saves two nodes.
  const oscillation = g.oscillator('Sine',0.4);
  const middle = g.add(main,g.mul(amplitude,oscillation));
  const tailT = g.sub(doubleT,g.constant(2));
  // In the tail branch selector=3, so it also supplies that branch's constant.
  const tail = g.sub(g.mul(g.unary('pow',tailT,{Exponent:'2'}),g.sub(selector,g.add(tailT,tailT))),g.constant(1));
  return g.offset(g.scale(g.choose(selector,{0:first,1:middle,3:tail}),50),50);
}
function loadGenerator(index, phaseOnly = false) {
  const g = new Graph(presets.load[index].name + ' percent / 5000 kW');
  let result;
  if (index === 0 || index === 1) {
    result = g.offset(g.scale(g.oscillator('Sine',index === 0 ? 0.06 : 0.1),50),50);
  } else if (index === 2) {
    result = g.gt(g.oscillator('Sine',0.1),null,60,20);
  } else if (index === 3) {
    result = g.offset(g.scale(g.oscillator('Sine',0.15),40),60);
  } else if (index === 4) {
    const wave = g.unary('asin',g.oscillator('Sine',0.15),{UseRadians:'true'});
    result = g.offset(g.scale(wave,80/Math.PI),60);
  } else if (index === 5 || index === 6) {
    let phase = g.oscillator('Sawtooth',0.1);
    if (!phaseOnly) {
      // On 0<=phase<1<pi/2, asin(sin(phase))=phase.
      phase = g.unary('asin',g.unary('sin',phase,{UseRadians:'true'}),{UseRadians:'true'});
      g.comments.push('Trig form: asin(sin(phase)) on [0,1), then scale to percent. A phase-only companion removes both trig nodes.');
    }
    result = index === 5 ? g.offset(g.scale(phase,80),20) : g.sub(g.constant(100),g.scale(phase,80));
  } else result = complexPercent(g);
  if (/^(adder|subtract|multiply|divide)component$/.test(engine(result).prefab)) {
    Object.assign(engine(result).properties,{ClampMin:'0',ClampMax:'100'});
  }
  g.output(result,'signal_out0'); return g;
}

function generate() {
  return [
    ...presets.action.map((p,index)=>({group:'action',index,title:p.name,filename:`preset_action_${index+1}.txt`,...controller(index).build()})),
    ...presets.load.map((p,index)=>({group:'load',index,title:p.name,filename:`preset_load_${index+1}_percent.txt`,...loadGenerator(index).build()})),
    ...[5,6].map(index=>({group:'load-phase-only',index,title:presets.load[index].name,filename:`preset_load_${index+1}_percent_phase_only.txt`,...loadGenerator(index,true).build()}))
  ];
}

function compile(code, args) { return new Function('gameMath',`return function(${args}){${code}\n;return true;}`)(gameMath); }
function physicalSamples(actionIndex,loadIndex,frames = 3600) {
  const reactor = new Reactor(5000,0.2);
  const rodNames = loadIndex % 3 === 0 ? ['uranium'] : loadIndex % 3 === 1 ? ['thorium','uranium'] : ['fulgurium','fulgurium','fulgurium','fulgurium'];
  reactor.fuelsContainer = rodNames.map(n=>new FuelRod(n));
  reactor.temperature = loadIndex % 2 ? 45 : 0;
  reactor.fissionRate = reactor.targetFissionRate = reactor.signal.in.fissionRate = 50;
  reactor.turbineOutput = reactor.targetTurbineOutput = reactor.signal.in.turbineOutput = 80;
  const action = compile(presets.action[actionIndex].code,'memory,signal');
  const load = compile(presets.load[loadIndex].code,'memory,deltaTime,output');
  const actionMemory = {},loadMemory = {},output = {load:0},samples = [];
  let sourceErrors = 0;
  for (let frame = 1; frame <= frames; frame++) {
    load(loadMemory,1/60,output); reactor.update(1/60,output.load);
    samples.push({...reactor.signal.out});
    try { action(actionMemory,reactor.signal); } catch { sourceErrors++; }
  }
  return { name:`physical-load-${loadIndex+1}`, frames,samples,sourceErrors };
}
function syntheticSamples(frames = 2400) {
  const samples = [];
  for (let frame = 1; frame <= frames; frame++) {
    const block = Math.floor((frame-1)/300), temperature = [0,4000,4999,5000,5049,5050,5199,5200][block%8] + frame % 3;
    samples.push({load:[0,1000,3000,5000,8000][Math.floor(frame/100)%5], power:frame%127===0 ? 0 : [0,2000,4000,5000][block%4],
      temperature,allHeatPotential:[80,100,160,600][block%4],fuelRodDurabilityRate:100});
  }
  return {name:'integer-boundaries-and-power-zero',frames,samples,sourceErrors:0};
}
function validateAction(variant,profile,mathBackend = numeric.defaultMathBackend) {
  const timing=measuredTiming(variant),phase={value:'before-reactor'};
  const reference={signal:{out:{},in:{fissionRate:0,turbineOutput:0}}},actual={fissionRate:0,turbineOutput:0};
  const ref=referenceController(compile(presets.action[variant.index].code,'memory,signal'),timing);
  const expectedFission=new Set(),actualFission=new Set();
  const sim = new CircuitSimulator(variant.text,{loadMode:'blueprints',mathBackend,updateOrder:timing.componentOrder,onOutput(event){
    if(event.port==='signal_out1'){
      actual.fissionRate=Number(event.value);
      actualFission.add(commandUseFrame(event.frame,phase.value));
    }
    if(event.port==='signal_out2')actual.turbineOutput=Number(event.value);
  }});
  const maxDelay=Math.max(...Object.values(ref.delays)),simulatedFrames=profile.frames+maxDelay+1;
  const stats = { profile:profile.name,frames:profile.frames,sourceErrors:0,missingFission:0,extraFission:0,multipleOutputs:0,
    reactorIndex:timing.reactorIndex,referenceSignalDelayFrames:ref.delays,simulatedFrames,actuatorComparisons:0,
    maxFissionAbsoluteError:0,maxTurbineAbsoluteError:0,rateDifferencesAbove0001:0,firstDifference:null };
  for (let frame=1;frame<=simulatedFrames;frame++) {
    let events;
    try {events=stepWithReactor(sim,timing,()=>{
      const sample = profile.samples[frame-1];
      if(sample) {
        reference.signal.out=sample;
        for(const {key} of reactorSignals) {
          if(key!=='temperature')sendReactorSignal(sim,phase,key,sample[key]);
        }
        const executions=ref.step(reference,{early:true});
        if(executions.some(e=>e.completed&&e.ports.includes('signal_out1')))expectedFission.add(frame);
      }
      // Reactor samples the commands after the early signals and before temperature.
      if(frame>1){
        stats.actuatorComparisons++;
        const diff=Math.abs(actual.fissionRate-reference.signal.in.fissionRate);
        stats.maxFissionAbsoluteError=Math.max(stats.maxFissionAbsoluteError,diff);
        stats.maxTurbineAbsoluteError=Math.max(stats.maxTurbineAbsoluteError,Math.abs(actual.turbineOutput-reference.signal.in.turbineOutput));
        if(diff>0.0001){stats.rateDifferencesAbove0001++;stats.firstDifference||={actuatorFrame:frame,
          sample:profile.samples[Math.min(frame-2,profile.samples.length-1)],expected:reference.signal.in.fissionRate,actual:actual.fissionRate};}
      }
      if(frame<=profile.frames+maxDelay){
        const executions=ref.step(reference,{enqueue:frame<=profile.frames});
        if(executions.some(e=>e.completed&&e.ports.includes('signal_out1')))expectedFission.add(frame+1);
      }
      if(sample)sendReactorSignal(sim,phase,'temperature',sample.temperature);
    },phase);}catch(error){stats.sourceErrors++;stats.sourceError=error.message;break;}
    for(const port of ['signal_out1','signal_out2']) if(events.filter(e=>e.port===port).length>1)stats.multipleOutputs++;
  }
  for(const frame of expectedFission)if(frame<=simulatedFrames&&!actualFission.has(frame))stats.missingFission++;
  for(const frame of actualFission)if(frame>1&&frame<=simulatedFrames&&!expectedFission.has(frame))stats.extraFission++;
  return stats;
}
function validateLoad(variant,frames = 7200,mathBackend = numeric.defaultMathBackend) {
  const sim = new CircuitSimulator(variant.text,{loadMode:'blueprints',mathBackend}), memory = {},output = {load:0};
  const fn = compile(presets.load[variant.index].code,'memory,deltaTime,output');
  const stats = {frames,maxPercentagePointError:0,maxErrorAllowingOneFrameShift:0,maxSmoothPercentagePointError:0,maxJumpFrameDifference:0,
    meanPercentagePointError:0,minPercent:Infinity,maxPercent:-Infinity,missingFrames:0,firstLargeDifference:null};
  const expectedValues=[],actualValues=[];
  for(let frame=1;frame<=frames;frame++) {
    fn(memory,1/60,output); const events=sim.step().filter(e=>e.port==='signal_out0');
    if(events.length!==1)stats.missingFrames++;
    const actual=Number(sim.lastOutputs.signal_out0),expected=output.load/50,error=Math.abs(actual-expected);
    expectedValues.push(expected);actualValues.push(actual);
    stats.maxPercentagePointError=Math.max(stats.maxPercentagePointError,error);stats.meanPercentagePointError+=error/frames;
    stats.minPercent=Math.min(stats.minPercent,actual);stats.maxPercent=Math.max(stats.maxPercent,actual);
    if(error>0.1&&!stats.firstLargeDifference)stats.firstLargeDifference={frame,expected,actual};
  }
  for(let i=0;i<frames;i++)stats.maxErrorAllowingOneFrameShift=Math.max(stats.maxErrorAllowingOneFrameShift,
    Math.min(...[-1,0,1].filter(d=>i+d>=0&&i+d<frames).map(d=>Math.abs(actualValues[i]-expectedValues[i+d]))));
  const edges=values=>values.flatMap((v,i)=>i>0&&Math.abs(v-values[i-1])>1?[i]:[]);
  const expectedEdges=edges(expectedValues),actualEdges=edges(actualValues),allEdges=[...expectedEdges,...actualEdges];
  for(const [a,b] of [[expectedEdges,actualEdges],[actualEdges,expectedEdges]])for(const i of a)if(i>1&&i<frames-2){
    stats.maxJumpFrameDifference=Math.max(stats.maxJumpFrameDifference,b.length?Math.min(...b.map(j=>Math.abs(i-j))):Infinity);
  }
  for(let i=0;i<frames;i++)if(!allEdges.some(j=>Math.abs(i-j)<=1))stats.maxSmoothPercentagePointError=Math.max(stats.maxSmoothPercentagePointError,Math.abs(actualValues[i]-expectedValues[i]));
  return stats;
}
function closedLoop(variant,loadIndex,frames = 7200,upgraded = false,mathBackend = numeric.defaultMathBackend,scenario = {}) {
  const reference = new Reactor(5000,0.2),actual = new Reactor(5000,0.2);
  const rods = loadIndex%3===0 ? ['uranium'] : loadIndex%3===1 ? ['thorium','uranium'] : ['fulgurium','fulgurium','fulgurium','fulgurium'];
  for(const reactor of [reference,actual]) {
    reactor.fuelsContainer=rods.map(n=>new FuelRod(n)); reactor.temperature=scenario.temperature??(loadIndex%2 ? 45 : 0);
    reactor.fissionRate=reactor.targetFissionRate=reactor.signal.in.fissionRate=scenario.fissionRate??50;
    reactor.turbineOutput=reactor.targetTurbineOutput=reactor.signal.in.turbineOutput=scenario.turbineOutput??80;
    if(upgraded){reactor.hasTalentEngineerBuzzing=true;reactor.upgradeLevelIncreaseReactorOutput=3;}
  }
  const fn = compile(presets.action[variant.index].code,'memory,signal'),timing=measuredTiming(variant);
  const ref=referenceController(fn,timing),phase={value:'before-reactor'};
  const sim = new CircuitSimulator(variant.text,{loadMode:'blueprints',mathBackend,updateOrder:timing.componentOrder,onOutput(event){
    if(event.port==='signal_out1')actual.signal.in.fissionRate=Number(event.value);
    if(event.port==='signal_out2')actual.signal.in.turbineOutput=Number(event.value);
  }});
  const load = compile(presets.load[loadIndex].code,'memory,deltaTime,output'),loadMemory={},output={load:0};
  const stats={loadPreset:loadIndex+1,frames,upgraded,sourceErrors:0,maxTemperatureSignalDifference:0,maxPowerKwDifference:0,
    scenario:scenario.name,
    meanPowerKwDifference:0,rmsPowerKwDifference:0,framesPowerDifferenceAbove50Kw:0,longestRunAbove50Kw:0,
    referenceSignalDelayFrames:ref.delays,reactorIndex:timing.reactorIndex,
    maxActualFissionDifference:0,maxFissionTargetDifference:0,maxCommandDifference:0};
  let run = 0;
  for(let frame=1;frame<=frames;frame++){
    load(loadMemory,1/60,output);
    if(scenario.loadSteps){const step=scenario.loadSteps.findLast(([start])=>frame>=start);if(step)output.load=step[1];}
    try{stepWithReactor(sim,timing,()=>{
      reference.update(1/60,output.load,key=>{
        if(key==='fuelRodDurabilityRate')ref.step(reference,{early:true});
      });
      actual.update(1/60,output.load,(key,value)=>sendReactorSignal(sim,phase,key,value));
      ref.step(reference);
    },phase);}catch(error){stats.sourceErrors++;stats.sourceError=error.message;stats.stoppedAtFrame=frame;break;}
    stats.maxTemperatureSignalDifference=Math.max(stats.maxTemperatureSignalDifference,Math.abs(reference.temperature-actual.temperature)*100);
    const powerDifference=Math.abs(reference.signal.out.power-actual.signal.out.power);
    if(powerDifference>stats.maxPowerKwDifference)stats.maxPowerExample={frame,reference:{...reference.signal.out},actual:{...actual.signal.out}};
    stats.maxPowerKwDifference=Math.max(stats.maxPowerKwDifference,powerDifference);
    stats.meanPowerKwDifference+=powerDifference/frames; stats.rmsPowerKwDifference+=powerDifference*powerDifference/frames;
    if(powerDifference>50){stats.framesPowerDifferenceAbove50Kw++;run++;stats.longestRunAbove50Kw=Math.max(stats.longestRunAbove50Kw,run);}else run=0;
    stats.maxActualFissionDifference=Math.max(stats.maxActualFissionDifference,Math.abs(reference.fissionRate-actual.fissionRate));
    stats.maxFissionTargetDifference=Math.max(stats.maxFissionTargetDifference,Math.abs(reference.targetFissionRate-actual.targetFissionRate));
    stats.maxCommandDifference=Math.max(stats.maxCommandDifference,Math.abs(reference.signal.in.fissionRate-actual.signal.in.fissionRate));
    scenario.onFrame?.({frame,actual:{temperature:actual.temperature,power:actual.signal.out.power,
      fissionRate:actual.fissionRate,turbineOutput:actual.turbineOutput},reference:{temperature:reference.temperature,power:reference.signal.out.power}});
  }
  stats.rmsPowerKwDifference=Math.sqrt(stats.rmsPowerKwDifference);
  return stats;
}
function validateGame(v,mathBackend = numeric.defaultMathBackend) {
  const {oracle}=require('./differential.cjs'),{assertTraceEquivalent}=require('./trace-comparison.cjs');
  const {boxInputPorts,boxOutputPorts}=require('../importer.js');
  const samples=v.group==='action'?syntheticSamples().samples.filter((_,i)=>i%4===0):[];
  const frames=v.group==='action'?samples.length:v.index===7?3600:1200;
  const plan=v.group==='action'?measuredTiming(v):timingPlan(v.text);
  assert.deepEqual(plan.componentOrder,timingPlan(v.text).componentOrder,'Write the intended item order into the blueprint before DLL import');
  const inputs=samples.flatMap((sample,i)=>scheduledInputs(sample,i+1,plan));
  const req={mode:'modImport',text:v.text,catalog,inputPorts:boxInputPorts,outputPorts:boxOutputPorts,frames,inputs,
    modSource:path.join(root,'circuitbox/.cache/blueprints/Blueprints/Lua/load_blueprint.lua'),
    utilitiesSource:path.join(root,'circuitbox/.cache/blueprints/Blueprints/Lua/utilities/utilities.lua')};
  const result=oracle([req])[0];assert.ok(!result.error,result.error);assert.deepEqual(result.diagnostics,[],v.filename);
  const sim=new CircuitSimulator(v.text,{loadMode:'blueprints',trace:true,mathBackend,updateOrder:plan.componentOrder}),trace=[];
  const timeline=new Map();for(const e of inputs){if(!timeline.has(e.frame))timeline.set(e.frame,[]);timeline.get(e.frame).push(e);}
  for(let frame=1;frame<=frames;frame++){
    if(v.group==='action')stepWithReactor(sim,plan,()=>{
      for(const event of timeline.get(frame)||[])sim.input(event.port,event.value);
    });else sim.step();
    trace.push(...sim.world.trace.map(({time,box,sender,...e})=>e));
  }
  const stats=assertTraceEquivalent(trace,result.simulation.trace,v.filename,0.0001);
  let strictSimulatorTolerancePassed=true;
  try{assertTraceEquivalent(trace,result.simulation.trace,v.filename);}catch{strictSimulatorTolerancePassed=false;}
  return {frames,inputEvents:inputs.length,acceptedWires:result.wires.length,propertyWrites:result.propertyWrites.length,
    reactorIndex:plan.reactorIndex,inputOrder:plan.inputOrder,absoluteNumericTolerance:0.0001,strictSimulatorTolerancePassed,...stats};
}
function validate(variants,game = false,mathBackend = numeric.defaultMathBackend) {
  const report={generatedAt:new Date().toISOString(),presetSourceSha256:hash(fs.readFileSync(path.join(root,'preset-templates.js'))),
    mathBackend,mathSourceHashes:Object.fromEntries(['numeric.js','math.js','ucrt-math.js','../game-math.js'].map(file=>[file,hash(fs.readFileSync(path.join(root,'circuitbox',file)))])),
    timingSourceHashes:Object.fromEntries(['tools/blueprint-timing.cjs','tools/generate-preset-blueprints.cjs','simulator.js','tools/GameOracle.cs'].map(file=>[file,hash(fs.readFileSync(path.join(root,'circuitbox',file)))])),
    ratedLoadKw:5000,outputUnit:'percent; 100 percent is 5000 kW',scope:'6 action presets, 8 load presets, 2 phase-only sawtooth companions',
    acceptance:{control:'120 second closed-loop comparisons; explicit reactor position, real Reactor signal emission order, immediate actuator delivery; JS reference FIFO set from measured actuator delays. Max power error <= 60 kW, mean error <= 10 kW, temperature signal error <= 60',
      load:'Output 0..100%; max smooth amplitude error <= .1 percentage point; each discontinuity within one frame. Discontinuity windows excluded from smooth-amplitude metric. Float phase drift measured for 120 seconds.',
      claims:'Smallest verified constructions found here, not a proof of a global lower bound. Stateful script branches can differ at float32 boundaries; raw setpoint differences are recorded, not hidden.'},variants:[]};
  for(const v of variants){
    const result={...Object.fromEntries(Object.entries(v).filter(([k])=>!['text','prefabs'].includes(k))),sha256:hash(v.text)};
    if(v.group==='action') {
      result.timing=measuredTiming(v);assert.equal(result.timing.mixedInputAges,false,v.filename+' mixed input ages');
      result.checks=[syntheticSamples(),...presets.load.map((_,i)=>physicalSamples(v.index,i))].map(p=>validateAction(v,p,mathBackend));
      result.closedLoopChecks=presets.load.map((_,i)=>closedLoop(v,i,7200,false,mathBackend));
      if(v.index>=3)result.closedLoopChecks.push(closedLoop(v,0,7200,true,mathBackend),closedLoop(v,2,7200,true,mathBackend));
      for(const c of result.checks){assert.equal(c.sourceErrors,0,v.filename);assert.equal(c.missingFission,0,v.filename);assert.equal(c.multipleOutputs,0,v.filename);}
      for(const c of result.closedLoopChecks){
        assert.equal(c.sourceErrors,0,v.filename);
        assert.ok(c.maxPowerKwDifference<=60 && c.meanPowerKwDifference<=10 && c.maxTemperatureSignalDifference<=60,`${v.filename}: ${JSON.stringify(c)}`);
      }
    }
    else{
      result.checks=[validateLoad(v,7200,mathBackend)];const c=result.checks[0];
      assert.equal(c.missingFrames,0,v.filename);assert.ok(c.minPercent>=0&&c.maxPercent<=100,v.filename);
      assert.ok(c.maxSmoothPercentagePointError<=0.1 && c.maxJumpFrameDifference<=1,v.filename+' waveform difference: '+JSON.stringify(c));
    }
    if(game)result.gameCheck=validateGame(v,mathBackend);
    report.variants.push(result);
    console.log('VALIDATE',v.filename,JSON.stringify({maxPowerKwDifference:result.closedLoopChecks&&Math.max(...result.closedLoopChecks.map(c=>c.maxPowerKwDifference)),
      maxLoadDifference:result.checks[0].maxSmoothPercentagePointError,game:result.gameCheck}));
  }
  report.summary={blueprints:variants.length,controlTemplates:6,loadTemplates:8,phaseOnlyCompanions:2,
    controlOpenLoopFrames:report.variants.flatMap(v=>v.group==='action'?v.checks:[]).reduce((s,c)=>s+c.frames,0),
    controlOpenLoopSimulatedFrames:report.variants.flatMap(v=>v.group==='action'?v.checks:[]).reduce((s,c)=>s+c.simulatedFrames,0),
    controlClosedLoopFrames:report.variants.flatMap(v=>v.closedLoopChecks||[]).reduce((s,c)=>s+c.frames,0),
    maxClosedLoopPowerKwDifference:Math.max(...report.variants.flatMap(v=>v.closedLoopChecks||[]).map(c=>c.maxPowerKwDifference)),
    maxClosedLoopTemperatureSignalDifference:Math.max(...report.variants.flatMap(v=>v.closedLoopChecks||[]).map(c=>c.maxTemperatureSignalDifference)),
    maxLoadErrorAllowingOneFrameShift:Math.max(...report.variants.filter(v=>v.group!=='action').map(v=>v.checks[0].maxErrorAllowingOneFrameShift)),
    maxSmoothLoadPercentagePointError:Math.max(...report.variants.filter(v=>v.group!=='action').map(v=>v.checks[0].maxSmoothPercentagePointError)),
    maxLoadDiscontinuityFrameDifference:Math.max(...report.variants.filter(v=>v.group!=='action').map(v=>v.checks[0].maxJumpFrameDifference)),
    gameFullSignalEventsCompared:report.variants.reduce((s,v)=>s+(v.gameCheck?.eventsCompared||0),0)};
  if(game){const gameDirectory=process.env.BAROTRAUMA_DIR||'F:/Game/Steam/steamapps/common/Barotrauma';report.gameDllSha256=hash(fs.readFileSync(path.join(gameDirectory,'DedicatedServer.dll')));}
  return report;
}

function main(args = process.argv.slice(2)) {
  assert.ok(args.every(a=>['--check','--validate','--dll'].includes(a)),'Usage: node circuitbox/tools/generate-preset-blueprints.cjs [--check] [--validate] [--dll]');
  const variants = generate(); fs.mkdirSync(directory,{recursive:true});
  for (const v of variants) {
    if (args.includes('--check')) assert.equal(fs.readFileSync(path.join(directory,v.filename),'utf8'),v.text,v.filename);
    else fs.writeFileSync(path.join(directory,v.filename),v.text);
    console.log(v.filename,v.components,'components',v.wires,'wires');
  }
  if(args.includes('--validate')||args.includes('--dll')){
    const report=validate(variants,args.includes('--dll'));
    if(!args.includes('--check')){fs.mkdirSync(libraryPaths.reports,{recursive:true});fs.writeFileSync(path.join(libraryPaths.reports,'preset-validation.json'),JSON.stringify(report,null,2)+'\n');}
    console.log(JSON.stringify(report.summary,null,2));
  }
  return variants;
}
if (require.main === module) main();
module.exports = { Graph,controller,loadGenerator,generate,main,validateAction,validateLoad,physicalSamples,syntheticSamples,closedLoop,validate,validateGame };
