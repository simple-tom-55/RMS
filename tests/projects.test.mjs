import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyAction,emptyState,requirementStatus,testStatus} from '../shared/domain.mjs';
import {inProject,projectRuns} from '../shared/projects.mjs';
import {demoUsers,seedState} from '../shared/seed.mjs';
import {reportModel} from '../shared/reports.mjs';
import {exportFile} from '../client/exports.mjs';
import {readRoute} from '../client/navigation.mjs';
import {renderer} from './renderer.mjs';

const apply=(s,a,user=demoUsers[1])=>applyAction(s,a,user,demoUsers);
const requirement={title:'Clock',statement:'The clock shall display UTC.',type:'Functional',status:'Approved',priority:'High'};
const create=(projectId,data={})=>({type:'createRequirement',projectId,data:{...requirement,...data}});
const edit=(item,changes)=>({type:item.steps?'updateTest':'updateRequirement',id:item.id,revision:item.revision,data:{...item,...changes}});
const procedure=(ids,sharedProjectIds=[])=>({type:'createTest',projectId:'AA',data:{
  title:'Read clocks',steps:[{action:'Check clocks',expected:'Times agree'}],requirementIds:ids,sharedProjectIds,
  attributes:{'AA-TA002':'clock_job'},
}});
const run=(testId,requirementRevisions,result='Passed')=>({type:'run',testId,testRevision:1,requirementRevisions,result});
const report=(projectId,id='run-1')=>({type:'saveReport',projectId,data:{title:'Clock review',runIds:[id]}});
function start(){
  const initial=['AA','BB','CC'].reduce((s,prefix)=>apply(s,{type:'createProject',data:{prefix,name:prefix}}),emptyState());
  return apply(apply(initial,create('AA')),create('BB'));
}

test('one shared record keeps its home, history and separate verification for each product',()=>{
  let s=start();
  const share=edit(s.requirements[0],{sharedProjectIds:['BB']});
  assert.throws(()=>apply(s,share,demoUsers[2]),/Light/);
  for(const ids of [['BB','BB'],['AA'],['ZZ'],[null],'BB',null])
    assert.throws(()=>apply(s,edit(s.requirements[0],{sharedProjectIds:ids})),/project/);
  s=apply(s,share);
  assert.throws(()=>apply(s,share),/changed/);
  assert.equal(s.requirements.length,2);
  const item=s.requirements[0];
  assert.deepEqual([item.id,item.revision,item.projectId],['AA-001',2,'AA']);
  assert.ok(inProject(item,'BB'));
  s=apply(s,procedure(['AA-001']));
  s=apply(s,run('AA-T001',{'AA-001':2}));
  assert.equal(requirementStatus(s,item,'AA'),'Passed');
  assert.equal(requirementStatus(s,item,'BB'),'Unlinked');
  s=apply(s,{...procedure(['AA-001']),projectId:'BB',data:{...procedure(['AA-001']).data,attributes:{}}});
  s=apply(s,run('BB-T001',{'AA-001':2},'Failed'));
  assert.equal(requirementStatus(s,item,'AA'),'Passed');
  assert.equal(requirementStatus(s,item,'BB'),'Failed');
  assert.throws(()=>apply(s,edit(item,{sharedProjectIds:[]})),/BB-T001/);
  s=apply(s,edit(item,{statement:'Display UTC to the nearest second.'}));
  assert.deepEqual(s.tests.map(t=>testStatus(s,t)),['Stale','Stale']);
  assert.deepEqual(s.history.filter(h=>h.itemId===item.id).map(h=>h.snapshot.sharedProjectIds),[undefined,['BB'],['BB']]);
});

test('adaptation creates an independent draft with immutable revision provenance',()=>{
  let s=start();
  const derivedFrom={id:'AA-001',revision:1};
  const copy=create('BB',{derivedFrom,status:'Draft'});
  assert.throws(()=>apply(s,create('BB',{derivedFrom})),/draft/);
  assert.throws(()=>apply(s,{...copy,projectId:'AA'}),/another project/);
  s=apply(s,copy);
  const draft=s.requirements.at(-1);
  assert.equal(draft.id,'BB-002');
  assert.equal(draft.status,'Draft');
  s=apply(s,edit(s.requirements[0],{statement:'New wording'}));
  assert.throws(()=>apply(s,copy),/current source/);
  assert.deepEqual(s.requirements.at(-1),draft);
  s=apply(s,edit(draft,{title:'Local clock',derivedFrom:{id:'AA-001',revision:2}}));
  assert.deepEqual(s.requirements.at(-1).derivedFrom,derivedFrom);
  assert.equal(s.requirements[0].title,'Clock');
});

test('system tests require explicit membership and freeze all linked revisions for reports and baselines',async()=>{
  let s=start();
  const ids=['AA-001','BB-001'];
  assert.throws(()=>apply(s,procedure(ids)),/project/);
  s=apply(s,procedure(ids,['BB']));
  const test=s.tests[0];
  assert.throws(()=>apply(s,run(test.id,{'AA-001':1})),/changed/);
  s=apply(s,run(test.id,{'AA-001':1,'BB-001':1}));
  for(const r of s.requirements)assert.equal(requirementStatus(s,r),'Passed');
  for(const projectId of ['AA','BB']){
    s=apply(s,report(projectId));
    s=apply(s,{type:'baseline',name:'Release',projectId});
    const baseline=s.baselines.at(-1);
    assert.equal(baseline.requirements.length,1);
    assert.equal(baseline.dependencies.length,1);
    assert.equal(baseline.tests[0].id,test.id);
    assert.equal(testStatus(baseline,test),'Passed');
    assert.ok(baseline.testAttributeDefinitions.some(f=>f.id==='AA-TA002'));
  }
  assert.throws(()=>apply(s,report('CC')),/project/);
  assert.throws(()=>apply(s,edit(test,{sharedProjectIds:[]})),/project/);
  const model=reportModel(s,s.reports[1],demoUsers);
  assert.deepEqual(model.entries[0].requirements.map(r=>r.id),ids);
  const workbook=Buffer.from(await exportFile('xlsx',s,'BB',demoUsers).blob.arrayBuffer()).toString();
  for(const text of ['Project sharing','Linked requirements','AA-T001','AA-001','clock_job'])assert.ok(workbook.includes(text),text);
  const csv=await exportFile('csv',s,'BB',demoUsers).blob.text();
  assert.match(csv,/"AA-T001","Passed"/);
  s=apply(s,edit(s.requirements[0],{statement:'Changed after trial'}));
  assert.equal(requirementStatus(s,s.requirements[1]),'Stale');
  assert.equal(testStatus(s.baselines[1],test),'Passed');
  s=apply(s,edit(test,{sharedProjectIds:['CC'],requirementIds:['AA-001']}));
  assert.deepEqual(projectRuns(s,'BB').map(r=>r.id),['run-1']);
  assert.deepEqual(projectRuns(s,'CC'),[]);
  assert.throws(()=>apply(s,report('CC')),/project/);
  assert.deepEqual(reportModel(s,s.reports[1],demoUsers),model);
  const json=JSON.parse(await exportFile('json',s,'BB',demoUsers).blob.text());
  assert.deepEqual(json.state,s);
});

test('shared children retain their home hierarchy and attributes in the receiving project',async()=>{
  let s=seedState();
  const item=s.requirements.find(r=>r.id==='ATL-004');
  s=apply(s,edit(item,{sharedProjectIds:['BLM']}));
  const ctx={state:s,user:demoUsers[1],users:demoUsers,canEdit:true,project:s.projects[2]};
  for(const demo of [true,false]){
    const screen=await renderer(demo);
    const matrix=screen({...ctx,page:'trace'},'Register');
    assert.ok(matrix.includes('Parent in ATL')&&matrix.includes('ATL-004'));
    assert.ok(!matrix.includes('ATL-005'));
    const detail=screen(ctx,'Details',{id:item.id,tab:'details'});
    assert.ok(detail.includes('Verification by project')&&detail.includes('SharePoint memo'));
    const editor=screen(ctx,'Editors',{editor:{kind:'test',system:true}});
    assert.ok(editor.includes('Home project')&&editor.includes('Filter requirements by project'));
  }
  const csv=await exportFile('csv',s,'BLM',demoUsers).blob.text();
  assert.ok(csv.includes('Shared child')&&csv.includes('ATL-001')&&csv.includes('ATL · SharePoint memo'));
  assert.equal(s.requirements.find(r=>r.id===item.id).parentId,'ATL-001');
});

test('a shared record keeps the selected project or report underneath the drawer',()=>{
  const s=seedState();
  assert.equal(readRoute('',s,true).page,'requirements');
  assert.equal(readRoute('#page=all',s,true).page,'all');
  assert.equal(readRoute('',{...s,projects:[s.projects[0]]},false).page,'requirements');
  assert.equal(readRoute('#item=BLM-T003',s,true).project,'BLM');
  assert.equal(readRoute('#page=tests&project=HBR&item=BLM-T003',s,true).project,'HBR');
  assert.equal(readRoute('#page=all&project=HBR&scope=project&item=BLM-T003',s,true).scope,'project');
  const withReport=apply(s,report('HBR',s.runs.at(-1).id));
  const route=readRoute('#report=HBR-R001&revision=1&item=BLM-003',withReport,false);
  assert.equal(route.project,'HBR');
  assert.equal(route.report,'HBR-R001');
  assert.equal(route.item,'BLM-003');
});
