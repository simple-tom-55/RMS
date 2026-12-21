import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoUsers, seedState } from '../shared/seed.mjs';
import { applyAction } from '../shared/domain.mjs';
import { workspace, writeAction } from '../client/demoTransport.mjs';

const opened=Date.parse('2026-09-01T12:00:00.000Z');
const key='rms-demo-v1';

// A previously saved sample from before procedure and result attributes.
function requirementOnly() {
  const state=JSON.parse(JSON.stringify(seedState(opened,false),function(key,value) {
    if(['testAttributes','runAttributes','testAttributeDefinitions','runAttributeDefinitions'].includes(key)) return;
    if((key==='attributes'||key==='attributeDefinitions')&&(this.testId||this.steps||this.snapshot?.steps)) return;
    return value;
  }));
  assert.equal(state.history.pop().itemId,'ATL-R001');
  delete state.reports;
  delete state.reportFiles;
  state.version--;
  assert.equal(state.version,96);
  return state;
}

// Reproduce the original fixture without the six definition events or fields.
function legacy() {
  const s=requirementOnly();
  s.history.splice(1,6);
  s.version-=6;
  assert.equal(s.version,90);
  s.projects[0]=structuredClone(s.history[0].snapshot);
  for(const entry of s.history) {
    delete entry.attributeDefinitions;
    delete entry.snapshot.attributes;
  }
  for(const baseline of s.baselines) {
    delete baseline.attributeDefinitions;
    for(const r of baseline.requirements) delete r.attributes;
  }
  for(const r of s.requirements) delete r.attributes;
  return s;
}

function cache(t,state,userId='u3') {
  const data=new Map([[key,JSON.stringify({state,userId})]]);
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),
  }});
  t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;});
  return ()=>JSON.parse(data.get(key));
}

test('an untouched demo gets all Atlas examples once at the original dates and profile',async t=>{
  const saved=cache(t,legacy());
  const first=await workspace();
  assert.equal(first.user.id,'u3');
  assert.equal(first.volatile,false);
  assert.deepEqual(first.state,seedState(opened));
  assert.deepEqual(saved(),{state:first.state,userId:'u3'});
  assert.deepEqual((await workspace()).state,first.state);
  const next=await writeAction({type:'comment',itemId:'ATL-001',text:'New review'},first);
  assert.deepEqual((await workspace()).state,next);
});

test('edited demos get only logged definitions with no changes to existing work',async t=>{
  let state=legacy();
  const requirement=state.requirements[0];
  const edit=action=>{state=applyAction(state,action,demoUsers[1],demoUsers);};
  edit({type:'updateRequirement',id:requirement.id,revision:requirement.revision,
    data:{...requirement,title:'Custom sampling'}});
  edit({type:'comment',itemId:requirement.id,text:'Leave this comment intact.'});
  edit({type:'baseline',projectId:'ATL',name:'Team review'});
  const saved=cache(t,state,'u2');
  const first=await workspace();
  const next=first.state;
  assert.deepEqual(next.projects[0].attributes,seedState(opened).projects[0].attributes);
  assert.equal(next.version,state.version+6);
  assert.deepEqual(next.history.slice(state.history.length).map(h=>h.itemId),Array(6).fill('ATL'));
  assert.deepEqual(next.history.slice(0,state.history.length),state.history);
  assert.deepEqual(next.projects.slice(1),state.projects.slice(1));
  for(const collection of ['requirements','tests','comments','runs','baselines']) {
    assert.deepEqual(next[collection],state[collection]);
  }
  assert.deepEqual(saved(),{state:next,userId:'u2'});
  assert.deepEqual((await workspace()).state,next);
});

test('custom definitions, existing values and lookalike projects are left alone',async t=>{
  const custom=applyAction(legacy(),{type:'saveAttribute',projectId:'ATL',
    data:{kind:'text',name:'Notebook ID'}},demoUsers[1],demoUsers);
  const values=legacy();
  values.requirements[0].attributes={'ATL-A001':'Local value'};
  const other=legacy();
  other.history[1].snapshot.title='Different project data';
  const saved=cache(t,custom);
  for(const state of [custom,values,other]) {
    localStorage.setItem(key,JSON.stringify({state,userId:'u3'}));
    assert.deepEqual((await workspace()).state,state);
    assert.deepEqual(saved().state,state);
  }
});

test('a browser with storage disabled retains changes for the session',async t=>{
  const offline=await import('../client/demoTransport.mjs?blocked');
  cache(t,legacy());
  localStorage.getItem=()=>{throw Error('Storage disabled');};
  const first=await offline.workspace();
  assert.equal(first.volatile,true);
  const next=await offline.writeAction({type:'comment',itemId:'ATL-004',text:'Offline review'},first);
  assert.deepEqual((await offline.workspace()).state,next);
});

test('an untouched requirement-only demo receives per-execution evidence, including its historical baseline',async t=>{
  const old=requirementOnly();
  const saved=cache(t,old,'u2');
  const {state,user}=await workspace();
  assert.equal(user.id,'u2');
  assert.deepEqual(state,seedState(opened));
  assert.deepEqual(saved().state,state);
  assert.equal(state.version,old.version+5);
  assert.deepEqual(state.reports[0].runIds,[state.runs.find(r=>r.testId==='ATL-T003').id]);
  const battery=state.tests.find(item=>item.id==='ATL-T003');
  const result=state.runs.find(item=>item.testId===battery.id);
  assert.equal(battery.attributes['ATL-TA002'],'test_battery_reserve');
  assert.match(battery.attributes['ATL-TA001'],/gitlab\.example\.org.*battery_reserve\.md$/);
  assert.equal(result.result,'Failed');
  assert.equal(result.attributes['ATL-RA002'],'LAB-0321');
  assert.equal(result.attributes['ATL-RA001'],'s3://rms-example-evidence/atlas/ATL-T003/LAB-0321/');
  assert.deepEqual(result.requirementRevisions,{'ATL-003':1});
  const retries=state.runs.filter(r=>r.testId==='ATL-T008');
  assert.deepEqual(retries.map(r=>r.result),['Failed','Passed']);
  assert.notEqual(retries[0].attributes['ATL-RA001'],retries[1].attributes['ATL-RA001']);
  assert.notEqual(retries[0].attributes['ATL-RA002'],retries[1].attributes['ATL-RA002']);
  assert.deepEqual(state.baselines[0].runs.find(r=>r.testId==='ATL-T008'),retries[0]);
});

test('a customized requirement-only demo keeps its own procedures, results and history verbatim',async t=>{
  const state=requirementOnly();
  state.runs.find(r=>r.testId==='ATL-T003').notes='Retain this observation.';
  const saved=cache(t,state,'u2');
  assert.deepEqual((await workspace()).state,state);
  const edited=applyAction(state,{type:'comment',itemId:'ATL-T003',text:'Follow-up review.'},demoUsers[1],demoUsers);
  localStorage.setItem(key,JSON.stringify({state:edited,userId:'u2'}));
  assert.deepEqual((await workspace()).state,edited);
  assert.deepEqual(saved().state,edited);
});

test('only an untouched report demo gets the connected project examples',async t=>{
  const original=seedState(opened,false);
  cache(t,original);
  assert.deepEqual((await workspace()).state,seedState(opened));
  original.requirements[0].statement='Preserve this local edit';
  localStorage.setItem(key,JSON.stringify({state:original,userId:'u2'}));
  assert.deepEqual((await workspace()).state,original);
});

test('the Pages module preview can edit and reset without changing the original demo',async t=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,'location');
  const base='https://example.org/RMS/';
  Object.defineProperty(globalThis,'location',{configurable:true,value:new URL(base+'doors-ish-test/#trace')});
  t.after(()=>{if(old)Object.defineProperty(globalThis,'location',old);else delete globalThis.location;});
  const {previewPrefix}=await import('../client/demoStorage.mjs');
  for(const path of [base,base+'index.html','file:///doors-ish-test/index.html','http://localhost:4312/demo.html'])
    assert.equal(previewPrefix(new URL(path)),'');
  assert.ok(previewPrefix());
  assert.equal(previewPrefix(new URL(base+'doors-ish-test/index.html')),previewPrefix());
  const saved=cache(t,seedState(opened));
  const original=saved();
  const preview=await import('../client/demoTransport.mjs?pages');
  const session=await preview.workspace();
  assert.equal(session.user.id,demoUsers[0].id);
  await preview.writeAction({type:'comment',itemId:'ATL-001',text:'Preview only'},session);
  assert.equal((await preview.workspace()).state.comments.at(-1).text,'Preview only');
  await preview.workspace({reset:true});
  assert.deepEqual(saved(),original);
  assert.notEqual((await preview.workspace()).state.comments.at(-1).text,'Preview only');
});
