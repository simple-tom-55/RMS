import { test } from 'node:test';
import assert from 'node:assert/strict';
import { traceRows } from '../client/traceView.mjs';
import { requirementGroups } from '../shared/hierarchy.mjs';

function record(id, parentId, fields = {}) {
  return {
    id, parentId, projectId: 'WX', status: 'Approved', ownerId: '',
    linked: [], verification: 'Unlinked', ...fields,
  };
}

// Nonsequential IDs and interleaved families exercise grouping before sorting.
const sampling = record('WX-2', '', {
  title: 'Sampling', statement: 'Record readings once a minute.', ownerId: 'u1',
  linked: ['WX-T1'], verification: 'Passed',
});
const clock = record('WX-4', sampling.id, {
  statement: 'Stay within two seconds of UTC.', status: 'Draft', ownerId: 'u2',
  linked: ['WX-T2', 'WX-T3'], verification: 'Failed',
});
const humidity = record('WX-12', sampling.id, {title: 'Humidity', rationale: 'Track moisture trends.'});
const temperature = record('WX-3', sampling.id, {
  title: 'Temperature', linked: ['WX-T4'], verification: 'Passed',
});
const storage = record('WX-10', '', {title: 'Storage', status: 'Draft'});
const upload = record('WX-11', storage.id, {title: 'Upload', linked: ['WX-T3'], verification: 'Failed'});
const power = record('WX-7', '', {title: 'Power', status: 'Draft'});
const items = [clock, storage, humidity, upload, power, sampling, temperature];

test('every item appears once, including parents without children and children listed before parents', () => {
  assert.deepEqual(requirementGroups(items), [
    {parent: storage, children: [upload]},
    {parent: power, children: []},
    {parent: sampling, children: [clock, humidity, temperature]},
  ]);
  assert.deepEqual(traceRows([]), []);
  assert.deepEqual(traceRows(items, {filters: {structure: 'empty'}}),
    [{parent: power, children: [], total: 0}]);
  assert.deepEqual(traceRows(items, {filters: {structure: 'populated'}}).map(g => g.parent),
    [sampling, storage]);
  assert.deepEqual(traceRows(items, {query: 'power'}), [{parent: power, children: [], total: 0}]);
});

test('parent matches show every child, while child matches retain only their parent and matching siblings', () => {
  const owners = {u1: 'John Smith', u2: 'Test reviewer'};
  for (const query of ['WX-2', '  ONCE A MINUTE ', 'Sampling', 'john smith', 'WX-T1']) {
    assert.deepEqual(traceRows(items, {query, owners}),
      [{parent: sampling, children: [clock, humidity, temperature], total: 3}], query);
  }
  for (const query of ['wx-4', 'seconds of UTC', 'reviewer', 'WX-T2']) {
    assert.deepEqual(traceRows(items, {query, owners}),
      [{parent: sampling, children: [clock], total: 3}], query);
  }
  assert.deepEqual(traceRows(items, {query: 'moisture'}),
    [{parent: sampling, children: [humidity], total: 3}]);
  assert.deepEqual(traceRows(items, {query: 'absent'}), []);
});

test('one test ID can match children in different groups without bringing in unrelated siblings', () => {
  assert.deepEqual(traceRows(items, {query: 'wx-t3'}), [
    {parent: sampling, children: [clock], total: 3},
    {parent: storage, children: [upload], total: 1},
  ]);
});

test('filters apply to the selected level, intersect with search and preserve original child counts', () => {
  const filters = {status: 'Draft'};
  assert.deepEqual(traceRows(items, {filters}), [{parent: sampling, children: [clock], total: 3}]);
  const parents = {...filters, scope: 'parents'};
  assert.deepEqual(traceRows(items, {filters: parents}), [
    {parent: power, children: [], total: 0},
    {parent: storage, children: [upload], total: 1},
  ]);
  assert.deepEqual(traceRows(items, {filters: parents, query: 'WX-T3'}),
    [{parent: storage, children: [upload], total: 1}]);
  assert.deepEqual(traceRows(items, {filters: {scope: 'children', ownerId: 'none', verification: 'Unlinked'}}),
    [{parent: sampling, children: [humidity], total: 3}]);
  assert.deepEqual(traceRows(items, {filters, query: 'sampling'}),
    [{parent: sampling, children: [clock], total: 3}]);
  assert.deepEqual(traceRows(items, {filters, query: 'humidity'}), []);
});

test('sorting parent IDs or children by ID, test count and verification keeps families intact', () => {
  const before = structuredClone(items);
  assert.deepEqual(traceRows(items).map(g => g.parent), [sampling, power, storage]);
  assert.deepEqual(traceRows(items, {asc: false}).map(g => g.parent), [storage, power, sampling]);
  for (const [order, expected] of [
    ['childId', [temperature, clock, humidity]],
    ['linked', [humidity, temperature, clock]],
    ['verification', [clock, temperature, humidity]],
  ]) {
    for (const asc of [true, false]) {
      const groups = traceRows(items, {order, asc});
      const childrenOf = parent => groups.find(g => g.parent.id === parent.id).children;
      assert.deepEqual(childrenOf(sampling), asc ? expected : [...expected].reverse(), order);
      assert.deepEqual(childrenOf(storage), [upload]);
      assert.deepEqual(childrenOf(power), []);
    }
  }
  assert.deepEqual(items, before);
});

test('legacy descendants appear once under the root and retain their original links', () => {
  const grandchild = record('WX-15', clock.id);
  const leaf = record('WX-16', grandchild.id, {title: 'Synchronization'});
  const legacy = [leaf, grandchild, sampling, clock];
  const before = structuredClone(legacy);
  assert.deepEqual(requirementGroups(legacy), [{parent: sampling, children: [leaf, grandchild, clock]}]);
  assert.deepEqual(traceRows(legacy, {query: 'Synchronization'}),
    [{parent: sampling, children: [leaf], total: 3}]);
  assert.deepEqual(legacy, before);
});

test('invalid links fail explicitly, including cycles and missing or cross-project parents', () => {
  assert.throws(() => requirementGroups([record('WX-1', 'WX-1')]), /Circular parent/);
  assert.throws(() => requirementGroups([clock, {...sampling, parentId: clock.id}]), /Circular parent/);
  assert.throws(() => requirementGroups([clock]), /Missing parent/);
  assert.throws(() => requirementGroups([sampling, {...clock, projectId: 'AB'}]), /Missing parent/);
});

test('context follows a matching attribute value or option and ignores archived fields in search',async()=>{
  const {activeAttributes,attributeSearch,matchesField,definitionChanges}=await import('../client/attributeView.mjs');
  const {seedState}=await import('../shared/seed.mjs');
  const state=seedState(),project=state.projects[0];
  assert.equal(definitionChanges(state,project).length,6);
  const definitions=activeAttributes(project);
  const records=state.requirements.filter(r=>r.projectId==='ATL').map(r=>({
    ...r,linked:[],attributeSearch:attributeSearch(r,definitions),
  }));
  const parent=records[0],child=records[3];
  assert.ok(matchesField(parent,'ATL-A003','o1')&&matchesField(parent,'ATL-A003','o2'));
  assert.ok(!matchesField(parent,'ATL-A001','empty')&&matchesField(parent,'ATL-A001','filled'));
  assert.ok(!matchesField(parent,'ATL-A004','o2'));
  assert.ok(parent.attributeSearch.includes('Analysis'));
  assert.ok(attributeSearch(parent,definitions.slice(1)).indexOf('sharepoint.example.org')===-1);
  const f=traceRows(records,{query:child.attributes['ATL-A002']});
  assert.ok(f.find(g=>g.parent.id===parent.id)?.children.includes(child));
  const byMethod=traceRows(records,{filters:{'ATL-A003':'o1'}});
  assert.ok(byMethod.some(g=>g.children.length));
  assert.ok(byMethod.every(g=>g.children.every(c=>c.attributes['ATL-A003'].includes('o1'))));
});

test('a refresh drops obsolete choice filters and archived sorts, keeping valid conditions', async()=>{
  const {reconcileView}=await import('../client/attributeView.mjs');
  const byId=new Map([['ATL-A001',{options:[{id:'o1'}]}]]);
  const valid={scope:'parents',ownerId:'u1','ATL-A001':'o1'};
  const ordering=['ATL-A001',false];
  assert.equal(reconcileView(valid,ordering,byId).filters,valid);
  const stale={...valid,'ATL-A001':'o2','ATL-A002':'filled'};
  assert.deepEqual(reconcileView(stale,['ATL-A002',false],byId),
    {filters:{scope:'parents',ownerId:'u1'},ordering:['id',true]});
});
