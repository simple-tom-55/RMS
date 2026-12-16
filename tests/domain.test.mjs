import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyAction, emptyState, requirementStatus, testStatus} from '../shared/domain.mjs';
import {demoUsers, seedState} from '../shared/seed.mjs';

const [admin, engineer, reviewer] = demoUsers;
const at = '2026-12-16T12:00:00.000Z';
const apply = (state, action, actor = engineer) => applyAction(state, action, actor, demoUsers, at);
const project = (prefix = 'WX') => ({type: 'createProject', data: {name: prefix + ' station', prefix}});
const requirement = (data = {}, projectId = 'WX') => ({
  type: 'createRequirement', projectId,
  data: {
    title: 'Sample period', statement: 'The station shall sample every second.',
    type: 'Functional', status: 'Draft', priority: 'Medium', ...data,
  },
});
const procedure = (ids = ['WX-001']) => ({
  type: 'createTest', projectId: 'WX',
  data: {title: 'Sampling check', steps: [{action: 'Start sample capture.', expected: 'One reading per second.'}], requirementIds: ids},
});
const run = (result = 'Passed', testId = 'WX-T001', revision = 1) => ({
  type: 'run', testId, result, testRevision: 1, requirementRevisions: {'WX-001': revision},
});
const update = (item, fields) => ({
  type: item.steps ? 'updateTest' : 'updateRequirement', id: item.id,
  revision: item.revision, data: {...item, ...fields},
});
const first = () => apply(apply(emptyState(), project()), requirement());

test('stable IDs per project, including retired records and immutable server metadata', () => {
  let s = first();
  s = apply(s, update(s.requirements[0], {status: 'Retired', id: 'XX', projectId: 'XX', createdBy: 'X'}), admin);
  s = apply(s, requirement({id: 'XX', revision: 888, ownerId: admin.id, createdBy: 'X'}));
  s = apply(s, procedure());
  s = apply(s, project('ab2'));
  s = apply(s, requirement({}, 'AB2'));
  assert.deepEqual(s.requirements.map(r => r.id), ['WX-001', 'WX-002', 'AB2-001']);
  assert.equal(s.tests[0].id, 'WX-T001');
  assert.equal(s.requirements[0].projectId, 'WX');
  assert.equal(s.requirements[0].createdBy, engineer.id);
  assert.equal(s.requirements[0].updatedBy, admin.id);
  assert.equal(s.requirements[1].revision, 1);
  assert.equal(s.requirements[1].createdBy, engineer.id);
  assert.equal(s.requirements[1].createdAt, at);
  assert.equal(s.version, 7);
  assert.equal(s.history.length, s.version);
  assert.equal(s.history[1].snapshot.status, 'Draft');
  assert.equal(s.history[2].snapshot.status, 'Retired');
  assert.throws(() => apply(s, project('ab2')), /prefix/);
  assert.throws(() => apply(s, project('x-y')), /prefix/);
  assert.throws(() => apply(s, project('123')), /prefix/);
});

test('light users may comment, including on a procedure, without changing revisions', () => {
  const s = apply(first(), procedure());
  const forged = {...reviewer, role: 'admin'};
  for (const action of [project('AA'), requirement(), procedure(), run(), {type: 'baseline'}, update(s.tests[0], {})]) {
    assert.throws(() => apply(s, action, forged), /Light/);
  }
  const comment = {type: 'comment', itemId: 'WX-001', text: '  Check tolerance. ', authorId: engineer.id};
  const next = apply(apply(s, comment, reviewer), {...comment, itemId: 'WX-T001'}, reviewer);
  assert.equal(next.comments[0].text, 'Check tolerance.');
  assert.equal(next.comments[0].authorId, reviewer.id);
  assert.equal(next.comments.length, 2);
  assert.equal(next.version, s.version + 2);
  assert.deepEqual(next.history, s.history);
  assert.equal(next.requirements[0].revision, 1);
  assert.throws(() => apply(s, {...comment, text: '   '}), /comment/);
  assert.throws(() => apply(s, {...comment, itemId: 'WX-000'}), /matching/);
  assert.throws(() => apply(s, comment, {id: 'unknown'}), /user/);
  assert.throws(() => applyAction(s, comment, reviewer, [{...reviewer, active: false}]), /active/);
});

test('only a Level 1 in the same project can be a parent, and parents cannot be demoted with children', () => {
  let s = first();
  s = apply(s, requirement({parentId: 'WX-001'}));
  s = apply(s, requirement());
  s = apply(apply(s, project('ZZ')), requirement({}, 'ZZ'));
  const initial = structuredClone(s);
  assert.throws(() => apply(s, update(s.requirements[0], {parentId: 'WX-003'})), /Move the children/);
  assert.throws(() => apply(s, update(s.requirements[0], {parentId: 'WX-002'})), /Level 1/);
  assert.throws(() => apply(s, update(s.requirements[1], {parentId: 'WX-002'})), /own parent/);
  assert.throws(() => apply(s, update(s.requirements[2], {parentId: 'WX-002'})), /Level 1/);
  assert.throws(() => apply(s, requirement({parentId: 'WX-004'})), /own parent/);
  assert.throws(() => apply(s, requirement({parentId: 'WX-002'})), /Level 1/);
  assert.throws(() => apply(s, requirement({parentId: ['WX-001', 'WX-003']})), /project/);
  assert.throws(() => apply(s, requirement({parentId: 'WX-099'})), /project/);
  assert.throws(() => apply(s, requirement({parentId: 'ZZ-001'})), /project/);
  assert.throws(() => apply(s, procedure(['ZZ-001'])), /project/);
  assert.throws(() => apply(s, procedure(['WX-001', 'WX-001'])), /once/);
  assert.throws(() => apply(s, procedure(['WX-099'])), /project/);
  assert.deepEqual(s, initial);
});

test('reassigning and promoting children preserves IDs, frozen links and test evidence', () => {
  let s = apply(first(), requirement({parentId: 'WX-001'}));
  s = apply(s, requirement());
  s = apply(s, procedure(['WX-002']));
  s = apply(s, {...run(), requirementRevisions: {'WX-002': 1}});
  s = apply(s, {type: 'baseline', projectId: 'WX', name: 'Original'});
  assert.equal(requirementStatus(s, s.requirements[1]), 'Passed');
  s = apply(s, update(s.requirements[1], {parentId: 'WX-003'}));
  assert.equal(requirementStatus(s, s.requirements[1]), 'Stale');
  assert.equal(s.requirements[1].parentId, 'WX-003');
  s = apply(s, update(s.requirements[1], {parentId: ''}));
  assert.equal(s.requirements[1].id, 'WX-002');
  assert.equal(s.requirements[1].parentId, '');
  s = apply(s, update(s.requirements[0], {parentId: 'WX-002'}));
  assert.equal(s.requirements[0].parentId, 'WX-002');
  assert.deepEqual(s.history.filter(h => h.itemId === 'WX-002').map(h => h.snapshot.parentId),
    ['WX-001', 'WX-003', '']);
  assert.equal(s.baselines[0].requirements[1].parentId, 'WX-001');
  assert.deepEqual(s.runs[0].requirementRevisions, {'WX-002': 1});
});

test('older deep links survive wording edits until an explicit reparenting', () => {
  let s = apply(first(), requirement({parentId: 'WX-001'}));
  s = apply(s, requirement({parentId: 'WX-001'}));
  // Simulate an earlier workspace where multi-level records were allowed.
  const legacy = {...s.requirements[2], parentId: 'WX-002'};
  s = {...s, requirements: [...s.requirements.slice(0, 2), legacy],
    history: s.history.map(h => h.itemId === legacy.id ? {...h, snapshot: legacy} : h)};
  s = apply(s, update(legacy, {statement: 'The station shall record once a minute.'}));
  assert.equal(s.requirements[2].parentId, 'WX-002');
  assert.throws(() => apply(s, requirement({parentId: 'WX-003'})), /Level 1/);
  s = apply(s, update(s.requirements[2], {parentId: 'WX-001'}));
  assert.equal(s.requirements[2].parentId, 'WX-001');
  assert.equal(s.history.at(-2).snapshot.parentId, 'WX-002');
});

test('malformed fields and stale writes do not create revisions or change existing state', () => {
  const s = first();
  const initial = structuredClone(s);
  const previous = s.requirements[0];
  for (const bad of [
    null, {type: 'delete'}, {type: 'createRequirement', data: []},
    requirement({priority: 'Urgent'}), requirement({status: 'Published'}),
    requirement({title: ' '.repeat(4)}), requirement({title: 'x'.repeat(181)}),
    requirement({statement: null}), requirement({rationale: '\x00'}),
    requirement({ownerId: 'absent'}), update(previous, {}),
    {...update(previous, {title: 'Changed'}), revision: 0},
    {...procedure(), data: {...procedure().data, steps: []}},
    {...procedure(), data: {...procedure().data, steps: [{action: 'Test'}]}},
  ]) assert.throws(() => apply(s, bad), Error);
  assert.deepEqual(s, initial);
  const input = procedure();
  const next = apply(s, input);
  input.data.steps[0].action = 'Modified';
  input.data.requirementIds.push('XX');
  assert.deepEqual(next.tests[0].steps, procedure().data.steps);
  assert.deepEqual(next.tests[0].requirementIds, ['WX-001']);
  assert.deepEqual(s, initial);
});

test('a test run must cover the exact linked requirement revisions and procedure', () => {
  let s = apply(first(), procedure());
  for (const bad of [
    {testRevision: 2}, {requirementRevisions: {}},
    {requirementRevisions: {'WX-001': 1, 'WX-002': 1}},
    {requirementRevisions: {'WX-001': '1'}},
    {result: 'Not run'}, {result: 'Stale'},
  ]) assert.throws(() => apply(s, {...run(), ...bad}));
  s = apply(s, run());
  assert.equal(testStatus(s, s.tests[0]), 'Passed');
  s = apply(s, update(s.requirements[0], {priority: 'High'}));
  assert.equal(testStatus(s, s.tests[0]), 'Stale');
  assert.throws(() => apply(s, run()), /changed/);
  s = apply(s, run('Passed', 'WX-T001', 2));
  assert.equal(testStatus(s, s.tests[0]), 'Passed');
  s = apply(s, update(s.tests[0], {preconditions: 'Use simulation.'}));
  assert.equal(testStatus(s, s.tests[0]), 'Stale');
  assert.throws(() => apply(s, run('Passed', 'WX-T001', 2)), /changed/);
  assert.equal(s.runs[0].requirementRevisions['WX-001'], 1);
  assert.equal(s.runs[1].requirementRevisions['WX-001'], 2);
  assert.equal(s.runs[1].testRevision, 1);
  assert.equal(s.runs[1].result, 'Passed');
});

test('all linked tests must pass before the requirement passes', () => {
  let s = first();
  const status = () => requirementStatus(s, s.requirements[0]);
  assert.equal(status(), 'Unlinked');
  s = apply(apply(s, procedure()), procedure());
  s = apply(s, run());
  assert.equal(status(), 'Not run');
  s = apply(s, run('Blocked', 'WX-T002'));
  assert.equal(status(), 'Blocked');
  s = apply(s, run('Failed'));
  assert.equal(status(), 'Failed');
  s = apply(s, run('Passed', 'WX-T002'));
  assert.equal(status(), 'Failed');
  s = apply(s, run());
  assert.equal(status(), 'Passed');
  s = apply(s, update(s.requirements[0], {status: 'In review'}));
  assert.equal(status(), 'Stale');
});

test('a named baseline freezes project content and latest evidence, excluding other projects', () => {
  let s = apply(apply(first(), project('AB')), requirement({}, 'AB'));
  s = apply(s, procedure());
  s = apply(s, run('Failed'));
  s = apply(s, run());
  const capture = {type: 'baseline', name: 'Review A', projectId: 'WX'};
  s = apply(s, capture);
  const original = structuredClone(s.baselines[0]);
  assert.throws(() => apply(s, {...capture, name: 'review a'}), /already/);
  s = apply(s, update(s.requirements[0], {status: 'Approved'}));
  s = apply(s, update(s.tests[0], {preconditions: 'Updated'}));
  s = apply(s, {...capture, projectId: 'AB'});
  const baseline = s.baselines[0];
  assert.deepEqual(baseline, original);
  assert.equal(baseline.requirements.length, 1);
  assert.equal(baseline.runs.length, 1);
  assert.equal(baseline.runs[0].id, s.runs[1].id);
  assert.equal(testStatus(baseline, baseline.tests[0]), 'Passed');
  assert.equal(testStatus(s, s.tests[0]), 'Stale');
});

test('demo survives JSON round-trip with a chronological, complete revision history', () => {
  const now = Date.parse(at);
  const s = seedState(now);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  assert.ok(s.projects.length >= 3);
  assert.equal(s.version, s.history.length + s.comments.length + s.runs.length + s.baselines.length);
  for (const group of [s.history, s.comments, s.runs, s.baselines]) {
    assert.ok(group.every((item, i) => item.createdAt <= at && (!i || item.createdAt > group[i - 1].createdAt)));
  }
  for (const item of [...s.requirements, ...s.tests]) {
    const entries = s.history.filter(h => h.itemId === item.id);
    assert.deepEqual(entries.at(-1).snapshot, item);
    assert.equal(entries.length, item.revision);
    assert.ok(entries.every((h, i) => h.revision === i + 1));
  }
  assert.ok(s.requirements[0].revision > 1);
  assert.deepEqual(new Set(s.requirements.map(req => requirementStatus(s, req))),
    new Set(['Passed', 'Failed', 'Blocked', 'Not run', 'Stale', 'Unlinked']));
});

test('each demo product has a two-level hierarchy and multiple children per parent', () => {
  const s = seedState(Date.parse(at));
  for (const project of s.projects) {
    const records = s.requirements.filter(r => r.projectId === project.id);
    const roots = records.filter(r => !r.parentId);
    assert.ok(roots.length >= 2);
    for (const parent of roots) {
      assert.ok(records.filter(r => r.parentId === parent.id).length >= 2, parent.id);
    }
    for (const child of records.filter(r => r.parentId)) {
      assert.ok(roots.some(r => r.id === child.parentId), child.id);
    }
  }
  const first = s.requirements.find(r => r.id === 'ATL-001');
  assert.equal(first.revision, 3);
  assert.equal(s.requirements.find(r => r.id === 'ATL-004').parentId, first.id);
  assert.equal(s.tests.filter(t => t.requirementIds.includes(first.id)).length, 2);
  assert.equal(requirementStatus(s, first), 'Passed');
});
