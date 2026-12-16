import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoUsers, seedState } from '../shared/seed.mjs';
import { applyAction } from '../shared/domain.mjs';
import { workspace, writeAction } from '../client/demoTransport.mjs';

const opened=Date.parse('2026-09-01T12:00:00.000Z');
const key='rms-demo-v1';

// Reproduce the original fixture without the six definition events or fields.
function legacy() {
  const s=seedState(opened);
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
