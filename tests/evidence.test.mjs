import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyAction, emptyState, requirementStatus, testStatus } from '../shared/domain.mjs';
import { attributeText, definitionsFor } from '../shared/attributes.mjs';
import { config } from '../server/config.mjs';
import { backup, restore } from '../server/backups.mjs';
import { changeWorkspace, connect, initialize, users, verify, workspace } from '../server/store.mjs';

const people = ['full', 'light'].map(role => ({id:role, role, active:true}));
const apply = (state, action, actor=people[0]) => applyAction(state, action, actor, people);
const project = prefix => ({type:'createProject', data:{prefix, name:prefix}});
const field = (scope, data, id) => ({type:'saveAttribute', projectId:'WX', scope, data, id});
const req = {type:'createRequirement', projectId:'WX', data:{
  title:'Store readings', statement:'The station shall retain all readings.',
  type:'Functional', status:'Approved', priority:'High',
}};
const procedure = (attributes, projectId='WX') => ({type:'createTest', projectId, data:{
  title:'Check storage', steps:[{action:'Restart',expected:'Previous readings are present.'}],
  requirementIds:projectId==='WX'?['WX-001']:[], attributes,
}});
const execute = attributes => ({
  type:'run', testId:'WX-T001', testRevision:1, requirementRevisions:{'WX-001':1},
  result:'Passed', notes:'Readings match.', attributes,
});
const bulk = (targets, value) => ({
  type:'setAttributeValues', projectId:'WX', scope:'test', id:'WX-TA002', targets, value,
});
const target = ({id,revision}) => ({id,revision});
const link = 'https://gitlab.example.org/weather/-/jobs/721/artifacts/browse/';
const evidence = {'WX-RA001':'s3://weather-results/2026/721/','WX-RA002':'pipeline-721'};
const setup = () => apply(apply(emptyState(), project('WX')), req);

test('fresh and older projects have independent test and result definitions and stable IDs', () => {
  const state=setup();
  const first=state.projects[0];
  assert.deepEqual(first.testAttributes.map(d=>d.id), ['WX-TA001','WX-TA002']);
  assert.deepEqual(first.runAttributes.map(d=>d.id), ['WX-RA001','WX-RA002']);
  assert.deepEqual(state.history[0].snapshot,first);
  const legacy=structuredClone(state);
  delete legacy.projects[0].testAttributes;
  delete legacy.projects[0].runAttributes;
  legacy.history[0].snapshot=structuredClone(legacy.projects[0]);
  const old=structuredClone(legacy);
  assert.deepEqual(definitionsFor(legacy.projects[0],'test'),first.testAttributes);
  const attributes={'WX-TA001':'https://docs.example.org/check','WX-TA002':'storage.restart'};
  let s=apply(apply(legacy,procedure(attributes)),execute(evidence));
  for (const scope of ['test','run']) s=apply(s,field(scope,{name:'Lab',kind:'text'}));
  assert.deepEqual(legacy,old);
  assert.equal(s.projects[0].testAttributes[2].id,'WX-TA003');
  assert.equal(s.projects[0].runAttributes[2].id,'WX-RA003');
  assert.deepEqual(s.tests[0].attributes,attributes);
  assert.deepEqual(s.runs[0].attributes,evidence);
  assert.deepEqual(s.history[2].attributeDefinitions,first.testAttributes);
  assert.deepEqual(s.runs[0].attributeDefinitions,first.runAttributes);
});

test('each result pins the exact procedure and requirements and retains its own evidence and labels', () => {
  let s=apply(setup(),procedure({'WX-TA002':'storage.restart'}));
  const options=[{label:'Bench'}, {label:'Remote'}];
  s=apply(s,field('run',{name:'Lab',kind:'single',options}));
  s=apply(s,field('run',{name:'Reports',kind:'list'}));
  const input=execute({...evidence,'WX-RA003':'o2','WX-RA004':['Log','CSV']});
  s=apply(s,{...input,attributeDefinitions:[],authorId:'other',id:'overwritten'});
  input.attributes['WX-RA004'][0]='Changed';
  assert.equal(s.runs[0].id,'run-1');
  assert.equal(s.runs[0].authorId,'full');
  assert.equal(s.runs[0].attributes['WX-RA004'][0],'Log');
  assert.deepEqual(s.runs[0].requirementRevisions,{'WX-001':1});
  s=apply(s,{type:'baseline',projectId:'WX',name:'Release A'});
  const original=structuredClone(s.runs[0]);
  const frozen=structuredClone(s.baselines[0]);
  s=apply(s,field('test',{name:'Framework key'},'WX-TA002'));
  s=apply(s,field('run',{name:'Setup',options:[{id:'o1',label:'Manual'}]},'WX-RA003'));
  s=apply(s,field('run',{options:[{id:'o1',label:'Manual'},{label:'Cloud'}]},'WX-RA003'));
  assert.equal(s.projects[0].runAttributes[2].options[1].id,'o3');
  assert.equal(requirementStatus(s,s.requirements[0]),'Passed');
  assert.throws(()=>apply(s,execute({'WX-RA003':'o2'})),/choice/);
  s=apply(s,{...execute({'WX-RA001':link,'WX-RA003':'o3'}),result:'Failed'});
  assert.equal(requirementStatus(s,s.requirements[0]),'Failed');
  assert.equal(s.tests[0].revision,1);
  assert.equal(s.runs[1].attributes['WX-RA002'],undefined);
  assert.equal(s.runs[1].attributeDefinitions[2].name,'Setup');
  s=apply(s,field('run',{archived:true},'WX-RA001'));
  assert.throws(()=>apply(s,execute(evidence)),/archived/);
  s=apply(s,execute());
  assert.deepEqual(s.runs[2].attributes,{});
  assert.deepEqual(s.runs[0],original);
  assert.deepEqual(s.baselines[0],frozen);
  assert.equal(frozen.testAttributeDefinitions[1].name,'Automation ID');
  assert.equal(frozen.runAttributeDefinitions[2].name,'Lab');
  assert.equal(attributeText(frozen.runs[0].attributeDefinitions[2],frozen.runs[0].attributes['WX-RA003']),'Remote');
  assert.deepEqual(s,JSON.parse(JSON.stringify(s)));
});

test('scopes, projects, input types, append-only results and light roles are enforced', () => {
  let s=apply(apply(setup(),project('ZZ')),procedure());
  s=apply(s,execute(evidence));
  const before=structuredClone(s);
  for(const action of [
    field('unknown',{name:'Wrong',kind:'text'}), field('test',{name:'Wrong'},'WX-RA001'),
    field('run',{name:'Wrong'},'ZZ-RA001'), procedure({'WX-RA001':link}),
    procedure({'ZZ-TA002':'foreign'}), execute({'WX-TA001':link}), execute({'ZZ-RA001':link}),
    execute({'WX-RA002':42}), execute({'WX-RA001':['file']}),
    {...bulk([{id:'run-1',revision:1}],link),scope:'run',id:'WX-RA001'},
    {...execute(evidence),testRevision:2}, {...execute(evidence),requirementRevisions:{}},
  ]) assert.throws(()=>apply(s,action));
  for(const url of ['file:///tmp/a','javascript:bad()','s3://','s3://user:pass@bucket/report','https://user@example.org/file']) {
    assert.throws(()=>apply(s,procedure({'WX-TA001':url})),/link/);
    assert.throws(()=>apply(s,execute({'WX-RA001':url})),/link/);
  }
  for(const action of [field('run',{name:'Lab',kind:'text'}),field('test',{name:'Lab',kind:'text'}),
    procedure(),execute(evidence),bulk([target(s.tests[0])],'id')]) {
    assert.throws(()=>apply(s,action,people[1]),/Light/);
  }
  assert.deepEqual(s,before);
});

test('test fields revise only changed procedures and preserve past evidence, including across atomic bulk edits', () => {
  let s=apply(setup(),field('test',{name:'Checks',kind:'multi',options:[{label:'Smoke'},{label:'Nightly'}]}));
  s=apply(s,procedure({'WX-TA001':link,'WX-TA003':['o2','o1']}));
  s=apply(s,procedure({'WX-TA002':'common'}));
  s=apply(s,execute(evidence));
  const [one,two]=s.tests.map(target);
  const old=structuredClone(s);
  assert.throws(()=>apply(s,bulk([one,{...two,revision:2}],'common')),/changed/);
  assert.throws(()=>apply(s,bulk([one,target(s.requirements[0])],'common')),/not found/);
  assert.throws(()=>apply(s,field('test',{options:[{id:'o1',label:'Smoke'}]},'WX-TA003')),/in use/);
  assert.deepEqual(s,old);
  s=apply(s,bulk([one,two],'common'));
  assert.deepEqual(s.tests.map(t=>t.revision),[2,1]);
  assert.equal(s.history.length,old.history.length+1);
  assert.equal(s.history.at(-1).attributeDefinitions[2].name,'Checks');
  assert.equal(testStatus(s,s.tests[0]),'Stale');
  assert.equal(requirementStatus(s,s.requirements[0]),'Stale');
  assert.throws(()=>apply(s,execute(evidence)),/procedure/);
  s=apply(s,{type:'updateTest',id:one.id,revision:2,data:{...s.tests[0],attributes:{'WX-TA003':[]}}});
  assert.deepEqual(s.tests[0].attributes,{'WX-TA001':link,'WX-TA002':'common'});
  assert.deepEqual(s.runs,old.runs);
  assert.deepEqual(s.history.at(-2).snapshot.attributes['WX-TA003'],['o1','o2']);
});

test('SQLite recovery restores result evidence, linked revisions and frozen definitions', async t=>{
  const dir=mkdtempSync(join(tmpdir(),'rms-evidence-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const options=config({DATA_DIR:join(dir,'live')});
  const recovery=config({DATA_DIR:join(dir,'restored')});
  await initialize(options,{email:'admin@example.org',name:'Administrator',password:randomUUID()});
  const db=connect(options.dbPath);
  let expected;
  try {
    const [admin]=users(db);
    const actions=[project('WX'),req,procedure({'WX-TA001':link}),execute(evidence),
      {type:'baseline',projectId:'WX',name:'Release'}];
    actions.forEach((action,version)=>changeWorkspace(db,{action,version},admin));
    expected=workspace(db);
    restore(recovery,backup(db,options));
  } finally {db.close();}
  const restored=connect(recovery.dbPath);
  try {
    verify(restored);
    assert.deepEqual(workspace(restored),expected);
  } finally {restored.close();}
});

test('the integration guide uses valid Atlas fields and exact test and requirement versions',async()=>{
  const {readFileSync}=await import('node:fs');
  const {seedState,demoUsers}=await import('../shared/seed.mjs');
  const docs=readFileSync('docs/integrations.md','utf8');
  const action=JSON.parse(docs.split('```json')[1].split('```')[0]);
  const next=applyAction(seedState(),action,demoUsers[1],demoUsers);
  const run=next.runs.at(-1);
  assert.equal(run.testId,'ATL-T003');
  assert.equal(run.attributes['ATL-RA002'],'LAB-0321');
  assert.equal(requirementStatus(next,next.requirements.find(item=>item.id==='ATL-003')),'Failed');
});
