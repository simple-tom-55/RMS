import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moduleRows, editableField, revisionAction, changeLink, readWidths, remember} from '../client/moduleView.mjs';
import {demoUsers,seedState} from '../shared/seed.mjs';
import {applyAction, testStatus} from '../shared/domain.mjs';
import {localHierarchy} from '../shared/projects.mjs';
import {renderer} from './renderer.mjs';

const apply=(state,action,actor=demoUsers[1])=>applyAction(state,action,actor,demoUsers);

test('outline numbers survive filters, sorting and quick views without moving the source objects',()=>{
  const state=seedState();
  const objects=state.requirements.filter(r=>r.projectId==='ATL');
  const first=objects[0];
  const snapshot=structuredClone(objects);
  const groups=moduleRows(objects,()=>true);
  assert.equal(groups.length,6);
  assert.deepEqual(groups[0].children.map(r=>[r.number,r.item.id]),[
    ['1.1','ATL-004'],['1.2','ATL-007'],['1.3','ATL-009'],['1.4','ATL-013'],
  ]);
  assert.equal(groups[1].number,'2');
  const byTitle=moduleRows(objects,()=>true,(a,b)=>a.title.localeCompare(b.title));
  const sorted=byTitle.find(g=>g.item===first);
  assert.equal(sorted.children[0].number,'1.2');
  assert.equal(sorted.children[0].item.title,'Clock synchronization');
  const filtered=moduleRows(objects,x=>x.id==='ATL-009');
  assert.equal(filtered.length,1);
  assert.equal(filtered[0].number,'1.3');
  const reverse=moduleRows(objects,()=>true,null,false,true);
  assert.deepEqual(reverse.map(g=>g.number),['6','5','4','3','2','1']);
  assert.equal(reverse.at(-1).children[0].number,'1.4');
  assert.deepEqual(objects,snapshot);
  assert.equal(moduleRows(state.tests,()=>true,null,true).length,state.tests.length);
});

test('cell revisions preserve the authored hierarchy, archived values and previous snapshots',()=>{
  let state=seedState();
  const item=state.requirements.find(x=>x.id==='ATL-004');
  state=apply(state,revisionAction(item,{sharedProjectIds:['BLM']}));
  const shared=state.requirements.find(x=>x.id===item.id);
  assert.equal(localHierarchy([shared])[0].externalParentId,'ATL-001');
  state=apply(state,{type:'saveAttribute',projectId:'ATL',id:'ATL-A001',data:{archived:true}});
  assert.equal(editableField(shared,'BLM-A001'),false);
  assert.equal(editableField(shared,'ATL-A003'),true);
  assert.equal(editableField(shared,'revision'),false);
  const action=revisionAction(shared,{attributes:{'ATL-A003':['o2']}});
  const updated=apply(state,action);
  const saved=updated.requirements.find(x=>x.id===item.id);
  assert.equal(saved.parentId,'ATL-001');
  assert.deepEqual(saved.sharedProjectIds,['BLM']);
  assert.equal(saved.attributes['ATL-A001'],item.attributes['ATL-A001']);
  assert.equal(saved.revision,shared.revision+1);
  assert.deepEqual(saved.attributes['ATL-A003'],['o2']);
  assert.deepEqual(updated.history.filter(e=>e.itemId===item.id).at(-2).snapshot,shared);
  assert.throws(()=>apply(updated,action),/has changed/);
  assert.throws(()=>apply(state,action,demoUsers[2]),/Light users/);
});

test('link picker creates one revision, leaves results intact and enforces project scope',()=>{
  const state=seedState();
  const original=state.tests.find(t=>t.id==='ATL-T001');
  assert.equal(editableField(original,'ATL-RA001'),false);
  assert.equal(editableField(original,'ATL-TA001'),true);
  assert.equal(testStatus(state,original),'Passed');
  const linked=apply(state,changeLink(original,'ATL-004'));
  const revised=linked.tests.find(t=>t.id===original.id);
  assert.deepEqual(revised.requirementIds,[...original.requirementIds,'ATL-004']);
  assert.equal(testStatus(linked,revised),'Stale');
  assert.deepEqual(linked.runs,state.runs);
  assert.deepEqual(linked.reports,state.reports);
  const removed=apply(linked,changeLink(revised,'ATL-004'));
  assert.deepEqual(removed.tests.find(t=>t.id===original.id).requirementIds,original.requirementIds);
  assert.throws(()=>apply(state,changeLink(original,'BLM-003')),/Include the project/);
  assert.throws(()=>apply(state,changeLink(original,'ATL-004'),demoUsers[2]),/Light users/);
});

test('sheet preferences tolerate unavailable and malformed browser storage',t=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,'window');
  t.after(()=>old?Object.defineProperty(globalThis,'window',old):delete globalThis.window);
  Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:{
    getItem:()=>JSON.stringify({id:120,title:0,trace:'842',type:980}),setItem(){throw Error('Unavailable');},
  }}});
  assert.deepEqual(readWidths('widths'),{id:120});
  assert.equal(remember('widths',{id:300}),false);
});

test('the module exposes links and field shortcuts to both roles and protects all writes',async()=>{
  const state=seedState();
  for(const offline of [true,false]){
    const render=await renderer(offline);
    for(const user of [demoUsers[1],demoUsers[2]]){
      const ctx={state,users:demoUsers,user,project:state.projects[0],canEdit:user.role==='full'};
      const grid=render(ctx,'root');
      assert.ok(grid.includes('Explorer')&&grid.includes('System requirements'));
      assert.ok(grid.includes('Collapse ATL-001')&&grid.includes('Resize Object text'));
      assert.match(grid,/ATL-001 · 2 linked test cases · View links[^>]+item=ATL-001&amp;tab=links/);
      assert.equal(grid.includes('Edit Status of ATL-001'),ctx.canEdit);
      assert.equal(grid.includes('Add child to ATL-001'),ctx.canEdit);
      const matrix=render({...ctx,page:'trace'},'Register');
      assert.equal(matrix.includes('Manage links for ATL-004'),ctx.canEdit);
      assert.ok(matrix.includes('#page=trace&amp;project=ATL&amp;attributes=1'));
      const panel=render(ctx,'Details',{id:'ATL-001',tab:'links'});
      assert.equal(panel.includes('Manage links'),ctx.canEdit);
      assert.ok(panel.indexOf('Linked test cases')<panel.indexOf('Level 2 children'));
    }
  }
});
