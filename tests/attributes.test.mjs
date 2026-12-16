import test from 'node:test';
import assert from 'node:assert/strict';
import {applyAction, emptyState, requirementStatus} from '../shared/domain.mjs';
import {attributeText, safeLink} from '../shared/attributes.mjs';

const users = ['admin', 'full', 'light'].map(role => ({id:role, role, active:true}));
const [admin, editor, reviewer] = users;
const apply = (state, action, user=editor) =>
  applyAction(state, action, user, users, new Date(1700000000000 + 1000 * state.version).toISOString());
const project = prefix => ({type:'createProject', data:{prefix, name:prefix}});
const field = (data, id, projectId='WX') => ({type:'saveAttribute', projectId, id, data});
const req = (attributes, projectId='WX') => ({
  type:'createRequirement', projectId,
  data:{title:'Sampling', statement:'Record one sample.', priority:'Medium', status:'Draft', type:'Functional', attributes},
});
const update = (record, attributes, changes={}) => ({
  type:'updateRequirement', id:record.id, revision:record.revision, data:{...record, attributes, ...changes},
});
const target = ({id, revision}) => ({id, revision});
const bulk = (targets, value, id='WX-A001') => ({type:'setAttributeValues', projectId:'WX', id, targets, value});

const defs = [
  {name:'Tech memo', kind:'url'},
  {name:'Notes', kind:'text'},
  {name:'Method', kind:'single', options:[{label:'Review'}, {label:'Inspection'}]},
  {name:'Teams', kind:'multi', options:[{label:'Electrical'}, {label:'Software'}, {label:'Systems'}]},
  {name:'Assumptions', kind:'list'},
];
function setup() {
  let state = apply(emptyState(), project('WX'));
  for (const def of defs) state = apply(state, field(def));
  return state;
}
const values = {
  'WX-A001':'https://docs.example.org/memos/42?item=WX#result', 'WX-A002':'One\nTwo',
  'WX-A003':'o2', 'WX-A004':['o1','o3'], 'WX-A005':['A','B'],
};

test('stable, project-local definitions revise the project without revising existing requirements', () => {
  let s = apply(apply(emptyState(), project('WX')), req());
  const original = s.requirements[0];
  assert.equal(s.projects[0].attributes, undefined);
  assert.equal(original.attributes, undefined);
  s = apply(s, field({...defs[0], name:'  Tech memo  ', id:'ignored'}), admin);
  s = apply(s, project('ZZ'));
  s = apply(s, field(defs[0], undefined, 'ZZ'));
  s = apply(s, field(defs[1]));
  assert.deepEqual(s.projects.map(p=>p.attributes.map(f=>f.id)), [['WX-A001','WX-A002'],['ZZ-A001']]);
  assert.equal(s.projects[0].attributes[0].name, 'Tech memo');
  assert.deepEqual(s.history.filter(h=>h.itemId==='WX').map(h=>h.revision), [1,2,3]);
  assert.equal(s.history[2].authorId, admin.id);
  assert.equal(s.requirements[0], original);
  assert.throws(()=>apply(s, update(original, {})), /Make a change/);
  assert.throws(()=>apply(s, field({name:'Link'}, 'ZZ-A001')), /project/);
  assert.throws(()=>apply(s, req({'ZZ-A001':values['WX-A001']})), /project/);
  assert.throws(()=>apply(s, req({'WX-A001':values['WX-A001']}, 'ZZ')), /project/);
  assert.throws(()=>apply(s, field(defs[4]), {...reviewer, role:'admin'}), /Light/);
  assert.throws(()=>apply(s, update(original, {'WX-A002':'Note'}), reviewer), /Light/);
});

test('typed fields round-trip, sparse updates preserve values, clears and no-ops are explicit', () => {
  const input = structuredClone(values);
  input['WX-A004'].reverse();
  input['WX-A005'][1] = ' B ';
  let s = apply(setup(), req(input));
  input['WX-A004'].push('o2');
  input['WX-A005'][0] = 'Changed';
  assert.deepEqual(s.requirements[0].attributes, values);
  assert.deepEqual(s, JSON.parse(JSON.stringify(s)));
  const fields = s.projects[0].attributes;
  assert.deepEqual(fields.map(f=>attributeText(f, values[f.id])),
    [values['WX-A001'], 'One\nTwo', 'Inspection', 'Electrical\nSystems', 'A\nB']);
  for (const attrs of [undefined, {}, {...values,'WX-A004':['o3','o1']}, {'WX-A002':'  One\nTwo  '}])
    assert.throws(()=>apply(s, update(s.requirements[0], attrs)), /Make a change/);
  s = apply(s, update(s.requirements[0], undefined, {status:'Approved'}));
  assert.deepEqual(s.requirements[0].attributes, values);
  s = apply(s, update(s.requirements[0], {'WX-A002':'Three'}));
  assert.deepEqual(s.requirements[0].attributes, {...values,'WX-A002':'Three'});
  const clears = Object.fromEntries(Object.entries(values).map(([key,value])=>[key, Array.isArray(value)?[]:'']));
  s = apply(s, update(s.requirements[0], clears));
  assert.deepEqual(s.requirements[0].attributes, {});
  assert.equal(s.requirements[0].revision, 4);
  assert.deepEqual(s.history.at(-4).snapshot.attributes, values);
  assert.throws(()=>apply(s, update(s.requirements[0], clears)), /Make a change/);
});

test('renaming choices preserves IDs, evidence, frozen captions and old links', () => {
  let s = apply(setup(), req(values));
  s = apply(s, {type:'createTest', projectId:'WX', data:{
    title:'Sampling test', requirementIds:['WX-001'], steps:[{action:'Sample',expected:'One sample.'}],
  }});
  s = apply(s, {type:'run', testId:'WX-T001', testRevision:1, requirementRevisions:{'WX-001':1}, result:'Passed'});
  s = apply(s, {type:'baseline', projectId:'WX', name:'Launch'});
  const frozen = s.baselines[0];
  const revision = s.history.find(h=>h.itemId==='WX-001');
  s = apply(s, field({name:'Disciplines', options:[
    {id:'o3', label:'Systems engineering'}, {id:'o1',label:'Electrical'},
  ]}, 'WX-A004'));
  const current = s.projects[0].attributes[3];
  assert.equal(current.name, 'Disciplines');
  assert.deepEqual(s.requirements[0].attributes, values);
  assert.equal(attributeText(current, values['WX-A004']), 'Systems engineering\nElectrical');
  assert.equal(frozen.attributeDefinitions[3].name, 'Teams');
  assert.equal(attributeText(frozen.attributeDefinitions[3], frozen.requirements[0].attributes['WX-A004']), 'Electrical\nSystems');
  assert.equal(attributeText(revision.attributeDefinitions[3], revision.snapshot.attributes['WX-A004']), 'Electrical\nSystems');
  assert.equal(requirementStatus(s,s.requirements[0]),'Passed');
  assert.throws(()=>apply(s, field({options:[current.options[0]]},current.id)), /in use/);
  assert.throws(()=>apply(s, field({options:[{id:'o1',label:'Approval'}]},'WX-A003')), /in use/);
  s = apply(s, update(s.requirements[0], {'WX-A004':['o1']}));
  assert.equal(requirementStatus(s,s.requirements[0]),'Stale');
  s = apply(s, field({options:[current.options[1]]},current.id));
  s = apply(s, field({options:[current.options[1], {label:'Mechanical'}]},current.id));
  assert.equal(s.projects[0].attributes[3].options.at(-1).id,'o4');
  assert.equal(s.requirements[0].revision,2);
});

test('archive and restore preserve old values, blocking only attempts to change archived values', () => {
  let s = apply(setup(), req(values));
  const id = 'WX-A004';
  s = apply(s, field({archived:true}, id));
  const old = s.requirements[0];
  assert.throws(()=>apply(s, update(old,{[id]:[]})), /archived/);
  assert.throws(()=>apply(s, req({[id]:['o2']})), /archived/);
  assert.throws(()=>apply(s, bulk([target(old)], ['o3'], id)), /archived/);
  s = apply(s, update(old,values,{status:'In review'}));
  assert.deepEqual(s.requirements[0].attributes, values);
  s = apply(s, update(s.requirements[0],{'WX-A002':'Note'}));
  assert.deepEqual(s.requirements[0].attributes[id], values[id]);
  s = apply(s, field({archived:false},id));
  s = apply(s, update(s.requirements[0],{[id]:['o2']}));
  assert.deepEqual(s.requirements[0].attributes[id], ['o2']);
});

test('the active field limit is project-local and applies to restoration', () => {
  let s = apply(emptyState(), project('WX'));
  const add = i => field({name:'Field '+i, kind:'text'});
  for (let i=1; i<=64; i++) s = apply(s,add(i));
  assert.throws(()=>apply(s,add(65)),/64 active/);
  s = apply(s,field({archived:true}, 'WX-A001'));
  s = apply(s,add(65));
  assert.throws(()=>apply(s,field({archived:false}, 'WX-A001')), /64 active/);
  s = apply(apply(s, project('ZZ')),field(defs[0],undefined,'ZZ'));
  assert.equal(s.projects[0].attributes.at(-1).id,'WX-A065');
  assert.equal(s.projects[1].attributes[0].id,'ZZ-A001');
});

test('malformed names, options, unsupported type changes and invalid values fail before mutation', () => {
  const s = setup();
  const initial = structuredClone(s);
  for (const data of [
    {kind:'unknown',name:'New'}, {kind:'text',name:'  '}, {name:' tech MEMO ',kind:'url'},
    {kind:'text',name:'x'.repeat(81)}, {kind:'text',name:'New',archived:'yes'},
    {kind:'text',name:'New',options:[{label:'Test'}]}, {kind:'single',name:'New',options:[]},
    {kind:'single',name:'New',options:[{label:'Review'}, {label:'  REVIEW  '}]},
    {kind:'multi',name:'New',options:[{label:'Test',id:'o90'}]},
    {kind:'multi',name:'New',options:[{label:'x'.repeat(101)}]},
    {kind:'single',name:'New',options:Array.from({length:101},(_,i)=>({label:String(i)}))},
  ]) assert.throws(()=>apply(s,field(data)));
  assert.throws(()=>apply(s,field({kind:'text'}, 'WX-A001')),/change type/);
  assert.throws(()=>apply(s,field({name:'Tech memo'}, 'WX-A001')),/Make a change/);
  assert.throws(()=>apply(s,field({options:[{id:'o1',label:'A'},{id:'o1',label:'B'}]},'WX-A003')), /unique/);
  for (const attrs of [
    [], null, 'none', JSON.parse('{"__proto__":"unsafe"}'), {constructor:'bad'},
    {'WX-A001':'relative/path'}, {'WX-A001':42}, {'WX-A002':false}, {'WX-A002':'x'.repeat(4001)},
    {'WX-A003':['o1']}, {'WX-A003':'o9'}, {'WX-A004':null}, {'WX-A004':['o1','o1']},
    {'WX-A004':['o9']}, {'WX-A005':'entry'}, {'WX-A005':['A',' a ']}, {'WX-A005':['']},
    {'WX-A005':['line\nbreak']}, {'WX-A005':['x'.repeat(301)]}, {'WX-A005':Array(101).fill('X')},
  ]) assert.throws(()=>apply(s,req(attrs)));
  assert.deepEqual(s,initial);
});

test('links are absolute HTTP(S), handle encoded paths and do not accept credentials or controls', () => {
  const s = setup();
  for (const raw of [
    'file:///memo','javascript:alert(1)','data:text/html,hello','//example.org/path',
    'http:incomplete','https:///example.org','https:/x','https://user@example.org/',
    'https://user:pass@example.org','https://@example.org','https://example.org/path\nnext',
    'https://a\\b.example.org','https://example.org:65536/path',
  ]) {
    assert.equal(safeLink(raw),'',raw);
    assert.throws(()=>apply(s,req({'WX-A001':raw})), /link/);
  }
  assert.equal(safeLink('http://gitlab/project/-/blob/abcd/test#L10'),'http://gitlab/project/-/blob/abcd/test#L10');
  assert.equal(safeLink(' https://docs.example.org/Tech memos/Memo%201?x=a@b '),'https://docs.example.org/Tech%20memos/Memo%201?x=a@b');
  assert.equal(safeLink(null),'');
});

test('bulk edits are atomic and reject stale, unknown, duplicate or foreign selections including unchanged targets', () => {
  let s = apply(apply(setup(),req()),req(values));
  s = apply(apply(s,project('ZZ')),req({},'ZZ'));
  const initial = structuredClone(s);
  const [one,two,other] = s.requirements.map(target);
  const value = values['WX-A001'];
  assert.throws(()=>apply(s,bulk([one],value),reviewer), /Light/);
  for (const targets of [
    [], [one,one], [one,other], [one,{...two,revision:0}], [one,{...two,id:'WX-003'}], [one,{}], [null],
  ]) assert.throws(()=>apply(s,bulk(targets,value)));
  assert.throws(()=>apply(s,bulk([two],value)), /already/);
  assert.throws(()=>apply(s,bulk([one],value,'WX-A999')), /attribute/);
  assert.throws(()=>apply(s,bulk([one],undefined)), /Enter a value/);
  assert.throws(()=>apply(s,bulk([one],'bad link')), /link/);
  assert.deepEqual(s,initial);
});

test('one bulk operation increments the workspace once and revises only the records that changed', () => {
  const s = apply(apply(apply(setup(),req()),req(values)),req({'WX-A002':'Keep me'}));
  const initial = structuredClone(s);
  const input = ['o3','o1'];
  const updated = apply(s,bulk(s.requirements.map(target),input,'WX-A004'),admin);
  input.length = 0;
  assert.equal(updated.version,s.version+1);
  assert.equal(updated.history.length,s.history.length+2);
  assert.deepEqual(updated.requirements.map(r=>r.revision),[2,1,2]);
  assert.equal(updated.requirements[1],s.requirements[1]);
  assert.deepEqual(updated.requirements[2].attributes,{'WX-A004':['o1','o3'],'WX-A002':'Keep me'});
  assert.deepEqual(updated.history.slice(-2).map(h=>h.itemId),['WX-001','WX-003']);
  assert.equal(updated.history.at(-1).authorId,admin.id);
  assert.deepEqual(updated.history.at(-1).attributeDefinitions,updated.projects[0].attributes);
  assert.deepEqual(updated.history.at(-1).snapshot,updated.requirements[2]);
  assert.deepEqual(s,initial);
  const cleared = apply(updated,bulk(updated.requirements.map(target),[],'WX-A004'));
  assert.deepEqual(cleared.requirements.map(r=>r.revision),[3,2,3]);
  assert.deepEqual(cleared.requirements[2].attributes,{'WX-A002':'Keep me'});
  const withoutLink = apply(cleared,bulk(cleared.requirements.map(target),''));
  assert.equal(withoutLink.history.length,cleared.history.length+1);
  assert.equal(withoutLink.requirements[1].attributes['WX-A001'],undefined);
});
