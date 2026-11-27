#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { readBlueprintFile } = require('..');
const game = process.env.BAROTRAUMA_DIR || 'F:/Game/Steam/steamapps/common/Barotrauma';
const libraryPaths = require('./blueprint-paths.cjs');
const directory = libraryPaths.simplified, cache = path.resolve(__dirname,'../.cache/config-check');
const source = path.join(__dirname,'config-check/ConfigRules.cs');
const hash = value => createHash('sha256').update(value).digest('hex');
const upstream = require('./upstream.json');
function run(args,input) {
  const r=spawnSync('dotnet',args,{input,encoding:'utf8',maxBuffer:32*1024*1024,timeout:120000});
  if(r.error)throw r.error;assert.equal(r.status,0,r.stderr||r.stdout);return r.stdout;
}
function main() {
  fs.mkdirSync(cache,{recursive:true});
  const project=path.join(cache,'ConfigRules.csproj');
  fs.writeFileSync(project,`<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net8.0</TargetFramework><ImplicitUsings>enable</ImplicitUsings><Nullable>enable</Nullable><EnableDefaultCompileItems>false</EnableDefaultCompileItems></PropertyGroup><ItemGroup><Compile Include="${source.replaceAll('&','&amp;')}" /></ItemGroup></Project>`);
  run(['build',project,'--nologo','--verbosity','quiet']);
  const properties=[], unique=new Map(), files=[];
  const names = dir => fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?names(path.join(dir,e.name)):e.name.endsWith('.txt')?[path.relative(directory,path.join(dir,e.name))]:[]);
  for(const name of names(directory).sort()){
    const filename=path.join(directory,name), b=readBlueprintFile(filename);let count=0;
    for(const c of b.components)for(const [property,value] of Object.entries(c.properties)){
      const item={className:c.className,property,value:String(value)},key=JSON.stringify(item);
      if(!unique.has(key)){unique.set(key,properties.length);properties.push(item);}count++;
    }
    files.push({filename:name,sha256:hash(fs.readFileSync(filename)),components:b.components.length,propertySettings:count});
  }
  const probes=[
    {className:'AdderComponent',property:'ClampMax',value:'3.4028235E+38'},
    {className:'DivideComponent',property:'ClampMin',value:'0.834'},
    {className:'DelayComponent',property:'Delay',value:'0.033333335'}
  ];
  const result=JSON.parse(run([path.join(cache,'bin/Debug/net8.0/ConfigRules.dll'),game],JSON.stringify({properties:[...properties,...probes]})));
  assert.equal(result.gameVersion,upstream.gameVersion);
  const checks=result.checks.slice(0,properties.length), rejectedExamples=result.checks.slice(properties.length);
  const invalid=checks.filter(c=>!c.legal);
  const report={generatedAt:new Date().toISOString(),profile:'Installed DLL InGameEditable metadata + actual DLL float Format; pinned GUI source text filter, Enter/deselect and OnValueChanged inspection. No game process or GUI launched.',
    ...result,checks,rejectedExamples,files,gameDllSha256:hash(fs.readFileSync(path.join(game,'DedicatedServer.dll'))),
    gameCoreDllSha256:hash(fs.readFileSync(path.join(game,'BarotraumaCore.dll'))),checkerSourceSha256:hash(fs.readFileSync(source)),
    sources:[
      ['Barotrauma/BarotraumaClient/ClientSource/GUI/GUINumberInput.cs','6b1ad9b5093b5d44f0259fffa69dc9ef21682481'],
      ['Barotrauma/BarotraumaClient/ClientSource/GUI/GUITextBox.cs','b51a62dcea5d9bfae06f2943dc3dddf49a9cc204'],
      ['Barotrauma/BarotraumaClient/ClientSource/Serialization/SerializableEntityEditor.cs','11ecdad88490bd92c6289a74d235ea2266592749'],
      ['Barotrauma/BarotraumaShared/SharedSource/Serialization/Editable/Editable.cs','9ac4888309d1bd4056cd2c19417922c49bbeab8b'],
      ['Barotrauma/BarotraumaShared/SharedSource/Serialization/Editable/ConditionallyEditable.cs','019c4e890b187b60dad6911778f8de37f68018ab']
    ].map(([file,gitBlobSha])=>({file,gitBlobSha,url:`https://github.com/FakeFishGames/Barotrauma/blob/${upstream.gameCommit}/${file}`})),
    summary:{files:files.length,componentInstances:files.reduce((s,f)=>s+f.components,0),propertySettings:files.reduce((s,f)=>s+f.propertySettings,0),distinctSettings:checks.length,illegalSettings:invalid.length}};
  fs.mkdirSync(libraryPaths.reports,{recursive:true});fs.writeFileSync(path.join(libraryPaths.reports,'config-validation.json'),JSON.stringify(report,null,2)+'\n');
  assert.equal(invalid.length,0,JSON.stringify(invalid,null,2));
  assert.ok(rejectedExamples.every(p=>!p.legal),'Legality checker did not reject known invalid GUI inputs');
  console.log(JSON.stringify(report.summary,null,2));return report;
}
if(require.main===module)main();
module.exports={main};
