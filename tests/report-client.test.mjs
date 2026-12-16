import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderer } from './renderer.mjs';
import { demoUsers,seedState } from '../shared/seed.mjs';
import { applyAction } from '../shared/domain.mjs';
import { reportModel } from '../shared/reports.mjs';
import { reportReferences } from '../client/reportCitations.mjs';
import { exportFile } from '../client/exports.mjs';
import { searchWorkspace } from '../client/attributeView.mjs';

function context(state,isDemo=true,light=false) {
  return {state,user:demoUsers[light?2:1],users:demoUsers,canEdit:!light,isDemo,project:state.projects[0]};
}
function location(t,hash) {
  const old=Object.getOwnPropertyDescriptor(globalThis,'location');
  Object.defineProperty(globalThis,'location',{configurable:true,value:{origin:'https://rms.example.org',protocol:'https:',hash}});
  t.after(()=>old?Object.defineProperty(globalThis,'location',old):delete globalThis.location);
}
test('the same offline file opens the sample report and test evidence shortcuts',async t=>{
  location(t,'#reports');
  const screen=await renderer(true);
  const ctx=context(seedState());
  const html=screen(ctx,'root');
  for (const term of ['Battery reserve endurance','ATL-R001','ATL-003 v1','ATL-T003 v1','LAB-0321-duration.png',
    'LAB-0321-measurements.pdf','data:image/png;base64,','data:application/pdf;base64,','Evidence ZIP','>Word<','>PDF<']) {
    assert.ok(html.includes(term),term);
  }
  assert.ok(!html.includes('rms.example.org'));
  globalThis.location.hash='#results';
  const runs=screen(ctx,'root');
  assert.ok(runs.includes('Create report')&&runs.includes('ATL-R001')&&runs.includes('s3://rms-example-evidence/'));
});

test('the report editor preselects the right run, suggests its citations and identifies mistakes',async()=>{
  const state=seedState(), ctx=context(state),screen=await renderer(true);
  const [report]=state.reports;
  const html=screen(ctx,'ReportEditor',{initialRunId:report.runIds[0]});
  assert.ok(html.includes('1 selected')&&html.includes('value="Battery reserve endurance"'));
  for(const label of ['Insert reference into Summary','value="ATL-003 v1"','value="ATL-T003 v1"',
    'Attach images or PDFs','Add latest per test','Earlier run'])assert.ok(html.includes(label),label);
  assert.ok(!html.includes('value="ATL-001 v3"'));
  const revision=screen(ctx,'ReportEditor',{report:{...report,summary:'Check ATL-999, ATL-003 v2 and LAB-0321.'}});
  assert.ok(revision.includes('ATL-999, ATL-003 v2</p>')&&revision.includes('Save revision'));
  assert.ok(revision.includes('Caption for LAB-0321-measurements.pdf'));
});

test('one report can preserve and export an old revision after its requirement and report change',async t=>{
  location(t,'');
  const screen=await renderer(false);
  let state=seedState();
  const edit=action=>{state=applyAction(state,action,demoUsers[0],demoUsers);};
  const [report]=state.reports;
  const req=state.requirements.find(r=>r.id==='ATL-003');
  edit({type:'updateRequirement',id:req.id,revision:req.revision,data:{...req,statement:'Latest untested requirement text.'}});
  edit({type:'saveReport',id:report.id,projectId:'ATL',revision:1,data:{...report,title:'Edited report',attachments:[]}});
  const ctx=context(state,false);
  const old=screen(ctx,'Reports',{section:{reportId:report.id,revision:1}});
  assert.ok(old.includes(req.statement)&&!old.includes('Latest untested requirement text.'));
  assert.ok(old.includes('https://rms.example.org/#report=ATL-R001&amp;revision=1'));
  assert.ok(old.split('href="https://rms.example.org/#item=ATL-003"').length>=4,'prose, matrix and execution link to RMS');
  assert.ok(old.includes('LAB-0321-measurements.pdf')&&old.includes('Open latest revision')&&!old.includes('>Edit<'));
  const current=screen(ctx,'Reports',{section:{reportId:report.id}});
  assert.ok(current.includes('Edited report')&&current.includes('>Edit<')&&!current.includes('data:application/pdf'));
  assert.ok(screen(ctx,'Details',{id:'ATL-003',tab:'links'}).includes('Edited report'));
  const json=JSON.parse(await exportFile('json',state,'ATL',demoUsers).blob.text());
  const archived=json.state.history.find(h=>h.itemId===report.id&&h.revision===1).snapshot;
  assert.deepEqual(reportModel(json.state,archived,json.users),reportModel(state,report,demoUsers));
});

test('light users inspect and export, and other products do not show the Atlas report',async()=>{
  const state=seedState(),ctx=context(state,false,true),screen=await renderer(false);
  const list=screen(ctx,'Reports');
  assert.ok(list.includes('ATL-R001')&&!list.includes('New report'));
  const view=screen(ctx,'Reports',{section:{reportId:'ATL-R001'}});
  assert.ok(!view.includes('>Edit<')&&view.includes('Evidence ZIP'));
  const other=screen({...ctx,project:state.projects[1]},'Reports');
  assert.ok(!other.includes('ATL-R001'));
  const runs=screen(ctx,'Details',{id:'ATL-T003',tab:'runs'});
  assert.ok(runs.includes('ATL-R001')&&!runs.includes('Create report'));
});

test('unversioned citations are ambiguous if two revisions were tested',()=>{
  const state=seedState();
  const runIds=state.runs.filter(r=>r.testId==='ATL-T001').map(r=>r.id);
  const {entries}=reportModel(state,{projectId:'ATL',runIds});
  const {split}=reportReferences(entries);
  const line='Compare ATL-001 v2 to ATL-001 v3. Check ATL-001 and ATL-001 v5.';
  const parts=split(line);
  assert.equal(parts.map(p=>p.text).join(''),line);
  assert.deepEqual(parts.filter(p=>p.unresolved).map(p=>p.text),['ATL-001','ATL-001 v5']);
  assert.deepEqual(parts.filter(p=>p.item).map(p=>p.item.revision),[2,3]);
});

test('search finds procedures, earlier executions and reports',()=>{
  const state=seedState();
  assert.equal(searchWorkspace(state,'TEST_BATTERY_RESERVE')[0].id,'ATL-T003');
  const match=searchWorkspace(state,'gitlab-job-8514')[0];
  assert.equal(match.id,'ATL-T008');
  assert.equal(match.matchedRun,state.runs.find(r=>r.testId===match.id).id);
  assert.equal(searchWorkspace(state,'ATL-R001')[0].title,'Battery reserve endurance');
  assert.equal(searchWorkspace(state,'LAB-0321')[0].id,'ATL-T003');
});
