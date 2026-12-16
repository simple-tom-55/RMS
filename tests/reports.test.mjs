import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyAction, emptyState } from '../shared/domain.mjs';
import { imageSize, reportModel, REPORT_BYTES, REPORT_FILES, validateReportFile } from '../shared/reports.mjs';
import { config } from '../server/config.mjs';
import { backup, restore } from '../server/backups.mjs';
import { changeWorkspace, connect, initialize, users, verify, workspace } from '../server/store.mjs';

const people = ['admin','full','light'].map(role=>({id:role, name:role + ' user', role, active:true}));
const apply = (state, action, actor=people[0]) => applyAction(state, action, actor, people);
const project = prefix => ({type:'createProject', data:{prefix, name:prefix}});
const requirement = {
  title:'Archive duration', statement:'The archive shall retain records for 30 days.',
  type:'Functional', status:'Approved', priority:'High',
};
const procedure = {
  title:'Check archive', requirementIds:['AX-001'], steps:[{action:'Query yesterday', expected:'Records are present.'}],
  attributes:{'AX-TA002':'check_archive'},
};
const run = {
  type:'run', testId:'AX-T001', testRevision:1, requirementRevisions:{'AX-001':1},
  result:'Failed', attributes:{'AX-RA001':'s3://example-tests/42/', 'AX-RA002':'job-42'},
};
const setup = [
  project('AX'),project('BX'),
  {type:'createRequirement',projectId:'AX',data:requirement},
  {type:'createTest',projectId:'AX',data:procedure},run,
];
const fresh = () => setup.reduce((state,action)=>apply(state,action), emptyState());
const data = {title:'Archive verification', runIds:['run-1'], summary:'First trial', environment:'Build 2', conclusion:'Retry'};
const save = (changes={}, previous={}) => ({
  type:'saveReport', projectId:'AX', id:previous.id, revision:previous.revision, data:{...data,...changes},
});
const png = {name:'Plot.png', mime:'image/png', caption:'Trend during the first run',
  base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='};
const pdf = {name:'Analysis.pdf', mime:'application/pdf', caption:'Raw comparison', base64:btoa('%PDF-1.7\n%%EOF')};

test('one report resolves each selected run against the actual tested revisions and field definitions',()=>{
  let s=fresh();
  for (const scope of ['test','run']) s=apply(s,{
    type:'saveAttribute',projectId:'AX',scope,id:scope==='test'?'AX-TA002':'AX-RA002',data:{name:'Runner job'},
  });
  s=apply(s,{type:'updateRequirement',id:'AX-001',revision:1,
    data:{...requirement,statement:'The archive shall retain records for 90 days.'}});
  s=apply(s,{type:'updateTest',id:'AX-T001',revision:1,
    data:{...procedure,steps:[{action:'Query day 90',expected:'Records are present.'}]}});
  s=apply(s,{...run,testRevision:2,requirementRevisions:{'AX-001':2},result:'Passed',attributes:{'AX-RA002':'job-43'}},people[1]);
  const action=save({runIds:['run-1','run-2'],entries:[{test:{id:'bogus'}}],authorName:'bogus',id:'AX-R900'});
  s=apply(s,action,people[1]);
  action.data.runIds.reverse();
  const report=s.reports[0];
  assert.equal(report.id,'AX-R001');
  assert.equal(report.createdBy,'full');
  assert.equal(report.revision,1);
  assert.equal(report.entries,undefined);
  const model=reportModel(s,report,people);
  assert.equal(model.authorName,'full user');
  assert.equal(model.projectName,'AX');
  const [first,retry]=model.entries;
  assert.equal(first.test.steps[0].action,'Query yesterday');
  assert.equal(first.requirements[0].statement,requirement.statement);
  assert.equal(first.run.result,'Failed');
  assert.equal(first.run.attributes['AX-RA001'],'s3://example-tests/42/');
  assert.equal(first.run.attributeDefinitions[1].name,'Execution ID');
  assert.equal(first.testDefinitions[1].name,'Automation ID');
  assert.equal(first.authorName,'admin user');
  assert.equal(retry.test.steps[0].action,'Query day 90');
  assert.match(retry.requirements[0].statement,/90 days/);
  assert.equal(retry.run.result,'Passed');
  assert.equal(retry.run.attributeDefinitions[1].name,'Runner job');
  assert.equal(retry.testDefinitions[1].name,'Runner job');
  assert.equal(retry.authorName,'full user');
  s=apply(s,{type:'updateTest',id:'AX-T001',revision:2,data:{...procedure,requirementIds:[]}});
  assert.deepEqual(reportModel(s,report,people),model);
  assert.throws(()=>reportModel({...s,history:s.history.filter(h=>h.itemId!=='AX-001'||h.revision!==1)},report,people),
    /revision is unavailable/);
});

test('reports are project scoped, revision checked, role checked and reject invalid references atomically',()=>{
  let s=fresh();
  assert.equal(s.reports,undefined);
  assert.throws(()=>apply(s,save(),people[2]),/Light/);
  for(const change of [
    {title:' '},{title:'two\nlines'},{title:'a'.repeat(181)},{summary:'a'.repeat(10001)},
    {runIds:[]},{runIds:['bogus']},{runIds:['run-1','run-1']},{runIds:[{}]},{attachments:{}},
  ]) assert.throws(()=>apply(s,save(change)));
  assert.throws(()=>apply(s,{...save(),projectId:'BX'}),/project/);
  assert.throws(()=>apply({...s,runs:[{...s.runs[0],requirementRevisions:{}}]},save()),/incomplete/);
  s=apply(s,save());
  const first=s.reports[0];
  const before=structuredClone(s);
  assert.throws(()=>apply(s,save({},first)),/Make a change/);
  assert.throws(()=>apply(s,save({title:'Other'},{id:first.id})),/changed/);
  assert.throws(()=>apply(s,{...save({},first),projectId:'BX'}),/project/);
  assert.throws(()=>apply(s,save({attachments:[png,{id:'unavailable'}]},first)),/unavailable/);
  assert.deepEqual(s,before);
  s=apply(s,save({title:'Edited'},first),people[1]);
  assert.throws(()=>apply(s,save({title:'Conflict'},first)),/changed/);
  assert.equal(s.reports[0].createdBy,first.createdBy);
  assert.equal(s.reports[0].updatedBy,'full');
  assert.equal(s.reports[0].revision,2);
  assert.deepEqual(s.history.at(-2).snapshot,first);
  assert.deepEqual(s.history.at(-1).snapshot,s.reports[0]);
  assert.equal(apply(s,save()).reports[1].id,'AX-R002');
});

test('drafts preview new files and saved revisions preserve old file bytes and captions by reference',()=>{
  let s=fresh();
  const draft={...data,projectId:'AX',attachments:[png,pdf]};
  const preview=reportModel(s,draft,people);
  assert.equal(preview.attachments[0].base64,png.base64);
  assert.equal(reportModel(s,{...draft,runIds:[]},people).entries.length,0);
  s=apply(s,save(draft));
  const first=s.reports[0];
  const original=reportModel(s,first,people);
  assert.equal(s.reportFiles.length,2);
  assert.ok(!JSON.stringify(s.history).includes(png.base64));
  const id=first.attachments[0].id;
  s=apply(s,save({attachments:[{id,caption:'Revised figure'}]},first));
  assert.equal(s.reportFiles.length,2);
  assert.equal(reportModel(s,s.reports[0],people).attachments[0].caption,'Revised figure');
  s=apply(s,save({attachments:[png,pdf]},s.reports[0]));
  assert.equal(s.reportFiles.length,2);
  assert.deepEqual(reportModel(s,s.history.at(-3).snapshot,people),original);
  assert.throws(()=>apply(s,save({attachments:[{id,base64:pdf.base64}]})),/new file/);
  const other=apply(s,{type:'createTest',projectId:'BX',data:{...procedure,requirementIds:[],attributes:{}}});
  const next=apply(other,{...run,testId:'BX-T001',requirementRevisions:{},attributes:{}});
  assert.throws(()=>apply(next,{...save({runIds:['run-2'],attachments:[{id}]}),projectId:'BX'}),/attachment/);
  assert.deepEqual(JSON.parse(JSON.stringify(s)),s);
});

test('attachment type, filename, size, count, duplicates and image dimensions are validated before storage',()=>{
  const s=fresh();
  assert.deepEqual(imageSize(png.mime,png.base64),{width:1,height:1});
  // A short JPEG marker stream with an application segment and a 3 × 2 frame.
  const jpeg=Buffer.from('ffd8ffe000040000ffc0000b080002000301011100ffd9','hex').toString('base64');
  assert.deepEqual(imageSize('image/jpeg',jpeg),{width:3,height:2});
  const huge=Buffer.from(png.base64,'base64');
  huge.writeUInt32BE(10000,16);
  huge.writeUInt32BE(10000,20);
  for(const change of [
    {name:'../x.png'},{name:'a\\b.png'},{name:'NUL.png'},{name:'plot.exe'},{name:'plot.png\n'},
    {name:'plot.svg',mime:'image/svg+xml'},{mime:'image/jpeg',name:'plot.jpeg'},
    {name:'notes.pdf',mime:'application/pdf'},{base64:'!!!='},{base64:''},
    {base64:huge.toString('base64')},{caption:'c'.repeat(501)},
  ]) assert.throws(()=>apply(s,save({attachments:[{...png,...change}]})));
  assert.throws(()=>apply(s,save({attachments:[png,{...png,name:'Copy.png'}]})),/once/);
  assert.throws(()=>apply(s,save({attachments:Array(REPORT_FILES+1).fill(pdf)})),/12 attachments/);
  const full={...pdf,base64:btoa('%PDF-'.padEnd(REPORT_BYTES))};
  assert.doesNotThrow(()=>validateReportFile(full));
  assert.throws(()=>apply(s,save({attachments:[full,png]})),/4 MiB/);
});

test('SQLite backup and restore retain historical attachments and report references',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'rms-reports-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const options=config({DATA_DIR:join(dir,'live')});
  const recovery=config({DATA_DIR:join(dir,'restored')});
  await initialize(options,{email:'admin@example.org',name:'Administrator',password:randomUUID()});
  const db=connect(options.dbPath);
  try {
    const [admin]=users(db);
    const actions=[...setup,save({attachments:[png,pdf]}),save({title:'New revision'},{id:'AX-R001',revision:1})];
    actions.forEach((action,version)=>changeWorkspace(db,{action,version},admin));
    restore(recovery,backup(db,options));
  } finally { db.close(); }
  const restored=connect(recovery.dbPath);
  try {
    verify(restored);
    const state=workspace(restored);
    const model=reportModel(state,state.history.at(-2).snapshot,users(restored));
    assert.equal(model.attachments[1].base64,pdf.base64);
    assert.equal(model.entries[0].requirements[0].statement,requirement.statement);
    assert.equal(state.reports[0].revision,2);
    assert.equal(state.reports[0].attachments.length,0);
  } finally { restored.close(); }
});
