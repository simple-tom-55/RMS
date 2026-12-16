import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderer } from './renderer.mjs';
import { demoUsers, seedState } from '../shared/seed.mjs';
import { applyAction } from '../shared/domain.mjs';

const id='ATL-T003';
const testCase=state=>state.tests.find(item=>item.id===id);
const latest=state=>state.runs.filter(run=>run.testId===id).at(-1);
const apply=(state,action)=>applyAction(state,action,demoUsers[1],demoUsers);
const field=(scope,data,id)=>({type:'saveAttribute',projectId:'ATL',scope,data,id});

function record(state,attributes) {
  const item=testCase(state);
  const linked=state.requirements.filter(req=>item.requirementIds.includes(req.id));
  return apply(state,{
    type:'run',testId:id,testRevision:item.revision,
    requirementRevisions:Object.fromEntries(linked.map(req=>[req.id,req.revision])),
    result:'Passed',notes:'Reserve confirmed on rerun.',attributes,
  });
}

function testRow(html) {
  const row=html.match(/<tr\b[\s\S]*?<\/tr>/g)?.find(row=>row.includes('>'+id+'<'));
  assert.ok(row,'Test register includes '+id);
  return row;
}

for (const isDemo of [true,false]) {
  const mode=isDemo?'offline':'hosted';
  const screen=await renderer(isDemo);
  function context(state,user=demoUsers[1]) {
    return {state,project:state.projects.find(p=>p.id==='ATL'),user,users:demoUsers,
      isDemo,isAdmin:false,canEdit:user.role==='full',page:'tests'};
  }

  test(mode+' attribute manager separates procedures from results and honors light access',()=>{
    const state=seedState();
    for(const user of [demoUsers[1],demoUsers[2]]) {
      const ctx=context(state,user);
      const register=screen(ctx,'Register',{openAttributes:true});
      assert.ok(register.includes('aria-label="Attribute scope"'));
      assert.ok(register.includes('ATL-TA001'),'The test register opens on the test case scope');
      assert.ok(register.includes('Procedure link')&&register.includes('Automation ID'));
      assert.equal(register.includes('>Run</button>'),ctx.canEdit);
      const cases=screen(ctx,'AttributeManager',{initialScope:'test'});
      const runs=screen(ctx,'AttributeManager',{initialScope:'run'});
      for(const [manager,label] of [[cases,'Test cases'],[runs,'Test results']]) {
        const pressed=manager.match(/<button[^>]*aria-pressed="true"[^>]*>(.*?)<\/button>/)?.[1];
        assert.equal(pressed?.replace(/<[^>]*>/g,''),label);
        assert.equal(manager.includes('New attribute'),ctx.canEdit);
        assert.equal(manager.includes('>Edit<'),ctx.canEdit);
        assert.equal(manager.includes('Archive attribute'),ctx.canEdit);
      }
      assert.equal(cases.includes('Set values'),ctx.canEdit);
      assert.ok(!runs.includes('Set values'),'Recorded results cannot be bulk edited');
      assert.ok(cases.includes('ATL-TA001')&&!cases.includes('ATL-RA001'));
      assert.ok(runs.includes('ATL-RA001')&&!runs.includes('ATL-TA001'));
      assert.ok(runs.includes('Evidence link')&&runs.includes('Execution ID'));
    }
  });

  test(mode+' procedure edits are versioned and new results start with empty evidence',()=>{
    let state=apply(seedState(),field('test',{name:'Test bench',kind:'text'}));
    state=apply(state,field('run',{name:'Run environment',kind:'single',options:[{label:'Chamber'},{label:'Field'}]}));
    const item=testCase(state),previous=latest(state);
    const form=editor=>screen(context(state),'Editors',{editor});
    const create=form({kind:'test'}),edit=form({kind:'test',item});
    for(const html of [create,edit]) {
      assert.ok(html.includes('Test bench')&&html.includes('Procedure link')&&html.includes('Automation ID'));
      assert.ok(!html.includes('Evidence link')&&!html.includes('Run environment'));
    }
    const procedure=item.attributes['ATL-TA001'],automation=item.attributes['ATL-TA002'];
    assert.ok(edit.includes('value="'+procedure+'"')&&edit.includes('>'+automation+'<'));
    assert.ok(!create.includes(procedure)&&!create.includes(automation));
    state=apply(state,{type:'updateTest',id,revision:item.revision,
      data:{...item,attributes:{'ATL-TA002':'new_battery_check','ATL-TA003':'Bench 4'}}});
    const details=tab=>screen(context(state,demoUsers[2]),'Details',{id,tab});
    assert.ok(details('details').includes('Bench 4')&&details('details').includes('Stale'));
    assert.ok(details('links').includes('href="'+procedure+'"'));
    const history=details('history');
    assert.ok(history.includes(automation)&&history.includes('new_battery_check'));

    const run=form({kind:'run',item:testCase(state)});
    assert.ok(run.includes('href="'+procedure+'"')&&run.includes('new_battery_check'));
    assert.ok(/Evidence link<\/span><input[^>]*type="url"[^>]*value=""/.test(run));
    assert.ok(/Execution ID<\/span><textarea[^>]*><\/textarea>/.test(run));
    assert.ok(/Notes<\/span><textarea[^>]*><\/textarea>/.test(run));
    assert.ok(run.includes('Run environment')&&run.includes('>Chamber</option>'));
    for(const value of [previous.notes,...Object.values(previous.attributes)]) assert.ok(!run.includes(value));
  });

  test(mode+' register shows only the latest evidence while Results preserves each run and label',()=>{
    let state=seedState();
    const earlier=latest(state),path=earlier.attributes['ATL-RA001'];
    const row=()=>testRow(screen(context(state,demoUsers[2]),'Register'));
    const initial=row();
    assert.ok(initial.includes('Latest · Evidence link')&&initial.includes(path));
    assert.ok(initial.includes('Copy S3 path for Evidence link')&&!initial.includes('href="s3:'));

    state=apply(state,field('run',{name:'Job report'},'ATL-RA001'));
    const report='https://gitlab.example.org/atlas/-/jobs/920/artifacts/browse/';
    state=record(state,{'ATL-RA001':report,'ATL-RA002':'pipeline-920'});
    const rerun=latest(state),updated=row();
    assert.ok(updated.includes('Latest · Job report')&&updated.includes('href="'+report+'"'));
    assert.ok(!updated.includes(path));
    state=record(state,{});
    assert.ok(!row().includes(report)&&!row().includes(path),'Missing evidence must not fall back to a previous result');
    state=apply(state,field('run',{archived:true},'ATL-RA001'));
    const results=screen(context(state,demoUsers[2]),'Details',{id,tab:'runs'});
    assert.ok(!results.includes('Record result'));
    const cards=results.split('<section class="panel run">').slice(1);
    assert.equal(cards.length,3);
    assert.ok(cards[0].includes(latest(state).id)&&!cards[0].includes(report));
    assert.ok(cards[1].includes(rerun.id)&&cards[1].includes('Job report')&&cards[1].includes('pipeline-920'));
    assert.ok(cards[1].includes('href="'+report+'"')&&cards[1].includes(rerun.notes));
    assert.ok(cards[2].includes(earlier.id)&&cards[2].includes('Evidence link')&&cards[2].includes(path));
    assert.ok(cards[2].includes(earlier.notes)&&!cards[2].includes('Job report'));
    const next=screen(context(state),'Editors',{editor:{kind:'run',item:testCase(state)}});
    assert.ok(!next.includes('Job report')&&next.includes('Execution ID'));
  });
}
