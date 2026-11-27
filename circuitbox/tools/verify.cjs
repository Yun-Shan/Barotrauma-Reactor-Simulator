'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { oracle, request, simulate, buildCases } = require('./differential.cjs');
const { fetchFixtures } = require('./fetch-fixtures.cjs');
const { verifyModImports, savedBlueprints, savedBlueprintsDir } = require('./mod-validation.cjs');
const { assertTraceEquivalent, comparisonPolicy } = require('./trace-comparison.cjs');
const { verifyTrigonometry } = require('./trig-validation.cjs');
const { verifyReactor } = require('./reactor-validation.cjs');
const { parseBlueprint, writeBlueprint, numeric: N, catalog } = require('..');
const { DotNetRegex } = require('../regex.js');
const upstream = require('./upstream.json');
const root = path.resolve(__dirname, '..');
const gameDir = process.env.BAROTRAUMA_DIR || 'F:\\Game\\Steam\\steamapps\\common\\Barotrauma';
function exec(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', cwd: path.dirname(root), maxBuffer: 16 * 1024 * 1024, timeout: 120000 });
  if (result.error) throw result.error;
  if (result.status) throw new Error(result.stderr || result.stdout);
  return result.stdout;
}
function random(seed) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; }; }
function mathCases() {
  const rand = random(42), cases = [];
  for (const prefab of ['sincomponent','coscomponent','tancomponent','asincomponent','acoscomponent','atancomponent','powcomponent','squarerootcomponent']) for (const UseRadians of /^(pow|squareroot)/.test(prefab) ? [false,true] : [true]) {
    const inputs = [];
    for (let frame = 1; frame <= 2000; frame++) {
      if (prefab === 'powcomponent') inputs.push({ frame, target: 0, port: 'set_exponent', value: String((rand() - 0.2) * 5) });
      inputs.push({ frame, target: 0, port: 'signal_in', value: String(prefab.startsWith('asin') || prefab.startsWith('acos') ? rand() * 2 - 1 : rand() * 3600 - 1800) });
    }
    cases.push({ name: `${prefab} random ${UseRadians}`, ...request({ components: [{ id: 0, prefab, properties: { UseRadians } }], wires: [] }, 2000, inputs) });
  }
  const bitRand = random(1122), view = new DataView(new ArrayBuffer(4)), inputs = [];
  for (let frame = 1; frame <= 6000; frame++) {
    view.setUint32(0, Math.floor(bitRand() * 4294967296)); const value = view.getFloat32(0);
    if (Number.isFinite(value)) inputs.push({ frame, target: 0, port: 'signal_in', value: String(value) });
  }
  for (const prefab of ['sincomponent','coscomponent','tancomponent','atancomponent']) cases.push({ name: `${prefab} float bit patterns`, ...request({ components: [{ id: 0, prefab, properties: { UseRadians: true } }], wires: [] }, 6000, inputs) });
  const small = random(54321), atanInputs = [{ frame: 1, target: 0, port: 'signal_in', value: '-2.8053869493305683' }];
  for (let i = 0; i < 2000; i++) atanInputs.push({ frame: 1, target: 0, port: 'signal_in', value: String((small() * 2 - 1) * 10) });
  cases.push({ name: 'atancomponent small-domain boundaries radians', ...request({ components: [{ id: 0, prefab: 'atancomponent', properties: { UseRadians: true } }], wires: [] }, 1, atanInputs) });
  return cases;
}
function numberValues() {
  const values = ['\u00a01\u00a0','\u00a0NaN\u00a0','1\0 ','1 \0','1.000000059604644775390625000001','-0','1e8','1e9','1e-4','1e-5','\ufeffNaN'];
  const rand = random(12345678), view = new DataView(new ArrayBuffer(4));
  for (let i = 0; i < 20000; i++) { view.setUint32(0, Math.floor(rand() * 4294967296)); const v = view.getFloat32(0); if (Number.isFinite(v)) values.push(String(v)); }
  for (const a of ['',' ','+','-','- ','¤','¤ ','¤- ','-¤ ','(','( ','(¤ ','+¤','¤¤']) for (const b of ['1','1,2','1,,','1.2','1,2.5','.5','NaN','Infinity','1e-3']) for (const c of ['',' ','-',' -','- ','¤',' ¤',')',' )',')¤','¤)','-¤','\0','\0 ']) values.push(a + b + c);
  return values;
}
function regexCases() {
  const patterns = ['|a','a|','(a)|(b)','(?<name>a)(b)','(?<1>a)(b)','(?<2>a)(b)','(?<5>a)(b)(?<name>c)','(a)+','(?<x>a)+','(?<x>a)(?<x>b)',
    '^(?<open>a)+(?<-open>b)+(?(open)(?!))$','(?<open>a)+(?<tail-open>b)+','(?(?=(a))\\1|b)','(?i:a)B','a.(?s)b','[a-z-[aeiou]]+','(?<=a(b+))c','(?<=(a+)(b+))c',
    '\\1','\\10','a{2}{2}','[\\p{Lu}]+','(?i)[\\p{Lu}]+','\\A\\w+\\z','(?<中文>a)','(a)?(?(1)b|c)','(?>a|ab)c','(?n)(a)(?<x>b)','[a-]','[]a]','[^]a]',
    '(?(missing)a|b)','(?(1)a|b)','(?<0>a)','(?<999999999999999999>a)','a{2147483648}','[a-[b]c]','[a-\\d]','[a-z-[b]-[c]]','(?<a>a)\\k<a>',
    '(?<a>a)(?<-a>b)(?(a)c|d)','(?<A>a)(?<B-A>b)','(?<A>a).*(?<B-A>b)','(?<A>a)(?<=.(?<B-A>.))','(a|ab)+?','(a?)*','(())*','a{0,3}?','(?(?=a)a|b)','(?(?<=a)b|c)',
    '(?<5>a)\\5','(a)\\10','(?i)[^a]','(?i)[a-z]','(?i)[\\p{Lu}]','(?x)a # comment\n b','(?x)a\u00a0b','[a-z-[aeiou]]*','[a-[b]]','(?n)(a)(?<z>b)','(?<a>a)+\\k<a>','(?<a>)(?(a)b|c)','(?i:a)(?-i:b)','(?im-sx:a.$)','(?<-a>b)',
    '(?i)σ','(?i)i','\\p{IsArabic}+','\\p{IsGreekandCoptic}+','\\p{IsCJKUnifiedIdeographs}+','(?(a+)a|b)'];
  const inputs = ['', 'a','aa','b','abc','abbc','aaabbc','aabb','AAb','abc\n','a\nb','é中1_','aba','c','aaabbd','abbbd','aaaab','a b','a\u00a0b','中文','Σ','σ','ς','İ','ı','عربي','missinga'];
  return patterns.flatMap(pattern => inputs.map(input => ({ pattern, input })));
}
function compareLua(blueprint, result) {
  if (result.error) throw new Error(result.error);
  const dict = table => Array.isArray(table) && !table.length ? {} : table;
  assert.deepEqual(result[2].map(c => ({ id: Number(c.id), prefab: c.item, className: c.class.name, properties: dict(c.class.attributes), position: c.position })),
    blueprint.components.map(c => ({ id: c.id, prefab: c.prefab, className: c.className, properties: c.properties, position: c.position })));
  assert.deepEqual(result[3].map(w => ({ id: Number(w.id), prefab: w.prefab, from: { name: w.from.name, target: w.from.target == null ? null : Number(w.from.target) }, to: { name: w.to.name, target: w.to.target == null ? null : Number(w.to.target) } })),
    blueprint.wires.map(w => ({ id: w.id, prefab: w.prefab, from: w.from, to: w.to })));
  assert.deepEqual(dict(result[0]), blueprint.inputNode.labels); assert.deepEqual(dict(result[1]), blueprint.outputNode.labels);
  assert.deepEqual(result[5], blueprint.inputNode.position); assert.deepEqual(result[6], blueprint.outputNode.position);
  assert.deepEqual(result[4].map(l => [Number(l.id), l.header, l.body, l.color, l.position, l.size]), blueprint.labels.map(l => [Number(l.id), l.header, l.body, l.color,
    { x: Number(l.position.split(',')[0]), y: Number(l.position.split(',')[1]) }, { width: Number(l.size.split(',')[0]), height: Number(l.size.split(',')[1]) }]));
}
async function verify() {
  await fetchFixtures();
  exec('dotnet', ['build', 'circuitbox/tools/GameOracle.csproj', '--nologo', '-v', 'quiet', '-p:GameDir=' + gameDir]);
  const tests = [path.join(path.dirname(root), 'tests'), path.join(root, 'tests'), path.join(__dirname, 'tests')].flatMap(dir => fs.readdirSync(dir).filter(f => f.endsWith('.test.cjs')).map(f => path.join(dir, f)));
  const unitOutput = exec(process.execPath, ['--require', path.join(root, 'tests/helpers/regex-warmup.cjs'), '--test', '--test-concurrency=1', ...tests]);
  const cases = [...buildCases(), ...mathCases()], results = oracle(cases);
  assert.equal(results[0].version, upstream.gameVersion, 'Installed game must match the pinned verification version');
  let events = 0, numericToleranceMatches = 0, maxAcceptedAbsoluteError = 0;
  for (let i = 0; i < cases.length; i++) {
    const expected = results[i]; if (expected.error) throw new Error(cases[i].name + ': ' + expected.error);
    const actual = simulate(cases[i]);
    try {
      const stats = assertTraceEquivalent(actual, expected.trace, cases[i].name);
      numericToleranceMatches += stats.numericToleranceMatches;
      maxAcceptedAbsoluteError = Math.max(maxAcceptedAbsoluteError, stats.maxAcceptedAbsoluteError);
    }
    catch (error) {
      fs.writeFileSync(path.join(root, '.cache/verification-failure.json'), JSON.stringify({ case: cases[i], actual, expected }, null, 2));
      const index = error.eventIndex ?? Math.min(actual.length, expected.trace.length);
      throw new Error(cases[i].name + ': trace mismatch at event ' + index + '\n' + JSON.stringify({ actual: actual[index], expected: expected.trace[index] }));
    }
    events += expected.trace.length;
  }
  const numbers = numberValues(), numericResults = oracle([{ mode: 'numbers', values: numbers }])[0];
  for (const row of numericResults) {
    const value = N.parseFloat32(row.text), any = N.parseAnyFloat(row.text);
    assert.equal(value !== undefined, row.valid, 'Float parse ' + JSON.stringify(row.text));
    if (row.valid) assert.equal(N.formatFloat(value), row.formatted, row.text);
    assert.equal(any !== undefined, row.any, 'Any parse ' + JSON.stringify(row.text));
    if (row.any) assert.equal(N.formatFloat(any), row.anyFormatted, row.text);
  }
  const regex = regexCases(), regexResults = oracle([{ mode: 'regex', cases: regex }])[0];
  for (let i = 0; i < regex.length; i++) {
    const expected = regexResults[i], context = JSON.stringify(regex[i]);
    if (expected.error) { assert.throws(() => new DotNetRegex(regex[i].pattern).match(regex[i].input), undefined, context); continue; }
    const actual = new DotNetRegex(regex[i].pattern).match(regex[i].input);
    assert.equal(actual.success, expected.success, context);
    if (actual.success) assert.deepEqual({ success: true, index: actual.index, length: actual.length, groups: Object.fromEntries(actual.groups) }, expected, context);
  }
  const modSource = path.join(root, '.cache/blueprints/Blueprints/Lua/load_blueprint.lua');
  const texts = upstream.files.filter(f => f.path.endsWith('.txt')).flatMap(file => {
    const original = fs.readFileSync(path.join(root, '.cache/blueprints', file.path), 'utf8');
    const blueprint = parseBlueprint(original); assert.equal(writeBlueprint(blueprint), original);
    return [original, writeBlueprint(blueprint, { canonical: true })];
  });
  texts.push(fs.readFileSync(path.join(root, 'examples/adder.txt'), 'utf8'));
  const modResults = oracle(texts.map(text => ({ mode: 'blueprint', modSource, text })));
  for (let i = 0; i < texts.length; i++) compareLua(parseBlueprint(texts[i]), modResults[i]);
  const trigonometryValidation = verifyTrigonometry(message => console.log(message));
  const reactorTimingValidation = verifyReactor();
  const modImportValidation = verifyModImports(message => console.log(message));
  const hashes = {};
  for (const file of ['DedicatedServer.dll','Barotrauma.dll','BarotraumaCore.dll']) hashes[file] = createHash('sha256').update(fs.readFileSync(path.join(gameDir, file))).digest('hex');
  const report = { verifiedAt: new Date().toISOString(), gameVersion: results[0].version, gameDllSha256: hashes,
    gameSourceCommit: upstream.gameCommit, blueprintsCommit: upstream.blueprintsCommit,
    componentPrefabs: Object.keys(catalog).length, circuitScenarios: cases.length, signalEventsCompared: events, numericConversionsCompared: numbers.length,
    regexMatchesCompared: regex.length, originalModParserChecks: texts.length, repositoryUnitTests: Number(/(?:tests|tests:)\s+(\d+)/.exec(unitOutput)?.[1] || 0),
    runtime: process.version, mathProfile: 'game-math.js / JavaScript Math; float32 components, double sine oscillator', comparisonPolicy, numericToleranceMatches, maxAcceptedAbsoluteError, trigonometryValidation, reactorTimingValidation, modImportValidation, failures: 0 };
  fs.writeFileSync(path.join(root, 'verification.json'), JSON.stringify(report, null, 2) + '\n'); console.log(JSON.stringify(report, null, 2));
}
if (require.main === module) verify().catch(error => { console.error(error.stack); process.exitCode = 1; });
module.exports = { verify, mathCases, numberValues, regexCases, savedBlueprints, savedBlueprintsDir };
