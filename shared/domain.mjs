// One set of rules for the server and the standalone demo. Inputs and results are
// JSON values. Each successful transition appends to the audit trail and replaces
// only the collections it edits. Never trust identity or timestamps from actions.
import {definitionKey, definitionsFor, safeLink, safeS3} from './attributes.mjs';
import {dependencies, inProject, overlap, projectFieldsFor} from './projects.mjs';
import {saveReport} from './reports.mjs';

export function emptyState() {
  return {
    schema: 1, version: 0, projects: [], requirements: [], tests: [],
    comments: [], runs: [], history: [], baselines: [],
  };
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function object(value, label) {
  check(value && typeof value === 'object' && !Array.isArray(value), `Invalid ${label}.`);
  return value;
}

function text(value, label, max = 10000, required = false) {
  if (!required && value === undefined) return '';
  check(typeof value === 'string', `Enter ${label}.`);
  const clean = value.trim();
  check(!required || clean, `Enter ${label}.`);
  check(clean.length <= max, `Use at most ${max} characters for ${label}.`);
  check(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(clean), `Remove control characters from ${label}.`);
  return clean;
}

function oneOf(value, label, choices) {
  check(choices.includes(value), `Choose ${label} (${choices.join(', ')}).`);
  return value;
}

function lookup(records, id, label) {
  const found = records.find(record => record.id === id);
  check(found, `No matching ${label} found. Refresh and try again.`);
  return found;
}

// Build the reverse links once for an immutable workspace or baseline. Weak
// keys let old views be collected, and nothing derived goes into the export.
const traceIndexes = new WeakMap();
function traceIndex(state) {
  if (!traceIndexes.has(state)) {
    const requirements = new Map([...state.requirements,...(state.dependencies ?? [])].map(item => [item.id, item]));
    const latestRuns = new Map(state.runs.map(run => [run.testId, run]));
    const testsByRequirement = new Map();
    for (const test of state.tests) {
      for (const id of test.requirementIds) {
        if (!testsByRequirement.has(id)) testsByRequirement.set(id, []);
        testsByRequirement.get(id).push(test);
      }
    }
    traceIndexes.set(state, {requirements, latestRuns, testsByRequirement});
  }
  return traceIndexes.get(state);
}

function projectItemId(projectId, records, marker = '') {
  // IDs are never recycled. Retired items stay in the collection.
  const index = records.filter(item => item.projectId === projectId).length + 1;
  return `${projectId}-${marker}${String(index).padStart(3, '0')}`;
}

function uniqueName(records, name) {
  check(!records.some(item => item.name.toLowerCase() === name.toLowerCase()),
    'That name is already in use. Choose a different name.');
}

function projectFields(state, input) {
  const name = text(input.name, 'a project name', 100, true);
  const prefix = text(input.prefix, 'a project prefix', 8, true).toUpperCase();
  check(/^[A-Z][A-Z0-9]{1,7}$/.test(prefix),
    'Use 2–8 letters or digits for the prefix, starting with a letter.');
  check(!state.projects.some(project => project.id === prefix),
    'That project prefix is already in use.');
  uniqueName(state.projects, name);
  const project = {id: prefix, name, prefix, description: text(input.description, 'a description')};
  return {
    ...project,
    testAttributes: definitionsFor(project, 'test'),
    runAttributes: definitionsFor(project, 'run'),
  };
}

function line(value, label, max) {
  const result = text(value, label, max, true);
  check(!/[\r\n\t]/.test(result), `Use one line for ${label}.`);
  return result;
}

function choiceOptions(state, project, scope, field, input) {
  check(Array.isArray(input) && input.length > 0 && input.length <= 100,
    'Provide 1–100 choices for this attribute.');
  const existing = field?.options ?? [];
  // Include removed choices when allocating numbers so an old ID can never
  // acquire another meaning, even after its last current value was cleared.
  let sequence = Math.max(0, ...existing.map(option => Number(option.id.slice(1))));
  if (field) {
    const key = definitionKey(scope);
    for (const entry of state.history) {
      if (entry.itemId !== project.id) continue;
      const prior = entry.snapshot[key]?.find(d => d.id === field.id);
      for (const option of prior?.options ?? []) sequence = Math.max(sequence, Number(option.id.slice(1)));
    }
  }
  const ids = new Set(), labels = new Set();
  const options = input.map(raw => {
    object(raw, 'choice');
    const id = raw.id === undefined ? 'o' + (++sequence) : lookup(existing, raw.id, 'choice').id;
    const label = line(raw.label, 'a choice label', 100);
    check(!ids.has(id) && !labels.has(label.toLowerCase()), 'Give each choice a unique label and select it only once.');
    ids.add(id);
    labels.add(label.toLowerCase());
    return {id, label};
  });
  // Run evidence is immutable and resolves its own historical labels. Choices
  // removed from future runs remain readable on all earlier results.
  if (scope !== 'run' && field && existing.some(option => !ids.has(option.id))) {
    for (const record of scope === 'test' ? state.tests : state.requirements) {
      if (record.projectId !== project.id) continue;
      const current = record.attributes?.[field.id];
      if (!current) continue;
      check([].concat(current).every(id => ids.has(id)),
        `A choice is still in use on ${record.id}. Reassign or clear it before removing it.`);
    }
  }
  return options;
}

function saveAttribute(state, action, actor, now) {
  const project = lookup(state.projects, action.projectId, 'project');
  const {scope = 'requirement'} = action;
  const key = definitionKey(scope);
  const definitions = definitionsFor(project, scope);
  const previous = action.id === undefined ? null : lookup(definitions, action.id, 'attribute in this project');
  const input = object(action.data, 'attribute details');
  const {name, kind, options = [], archived = false} = {...previous, ...input};
  const cleanName = line(name, 'an attribute name', 80);
  uniqueName(definitions.filter(d => d !== previous), cleanName);
  oneOf(kind, 'an attribute type', ['text', 'url', 'single', 'multi', 'list']);
  check(!previous || previous.kind === kind, 'An existing attribute cannot change type. Create a new attribute instead.');
  check(typeof archived === 'boolean', 'Choose whether to archive the attribute.');
  check(archived || definitions.filter(d => d !== previous && !d.archived).length < 64,
    'A project can have up to 64 active attributes per record type. Archive an unused attribute first.');
  const choice = kind === 'single' || kind === 'multi';
  check(choice || (Array.isArray(options) && !options.length), 'Only choice attributes accept options.');
  const prefix = {requirement:'-A', test:'-TA', run:'-RA'}[scope];
  const field = {
    id: previous?.id ?? project.id + prefix + String(definitions.length + 1).padStart(3, '0'),
    name: cleanName, kind, options: choice ? choiceOptions(state, project, scope, previous, options) : [], archived,
  };
  check(JSON.stringify(field) !== JSON.stringify(previous), 'Make a change before saving this attribute.');
  const updated = {
    ...project,
    [key]: previous ? definitions.map(d => d === previous ? field : d) : [...definitions, field],
    revision: (project.revision ?? 1) + 1, updatedAt: now, updatedBy: actor.id,
  };
  return {
    projects: state.projects.map(p => p === project ? updated : p),
    history: [...state.history, revisionEntry(updated, actor, now)],
  };
}

// Empty values are absent from storage. An omitted key preserves its previous
// value, including values hidden from an editor because a field was archived.
function attributeValue(field, raw) {
  const {name, kind, options} = field;
  if (kind === 'multi' || kind === 'list') {
    check(Array.isArray(raw) && raw.length <= 100, `Provide up to 100 entries for ${name}.`);
    if (!raw.length) return undefined;
    if (kind === 'multi') {
      const selected = new Set(raw);
      check(selected.size === raw.length, `Select each choice for ${name} only once.`);
      const values = options.filter(o => selected.has(o.id)).map(o => o.id);
      check(values.length === raw.length, `Select valid choices for ${name}.`);
      // Multi-select is a set. Reordering options must not create a revision.
      return values.sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
    }
    const entries = raw.map(value => line(value, `an entry in ${name}`, 300));
    check(new Set(entries.map(value => value.toLowerCase())).size === entries.length,
      `Remove duplicate entries from ${name}.`);
    return entries;
  }
  check(typeof raw === 'string', `Enter a value for ${name}.`);
  const value = text(raw, name, 4000);
  if (!value) return undefined;
  if (kind === 'single') return lookup(options, value, `choice for ${name}`).id;
  if (kind === 'url') check(safeLink(value) || safeS3(value),
    `Enter an HTTP or HTTPS link or an s3:// location without credentials for ${name}.`);
  return value;
}

function attributeValues(fields, input, previous = {}) {
  const values = {...previous};
  if (input === undefined) return values;
  const definitions = new Map(fields.map(field => [field.id, field]));
  for (const [id, raw] of Object.entries(object(input, 'attribute values'))) {
    const field = definitions.get(id);
    check(field, 'Use only attributes for this record type in this project.');
    const value = attributeValue(field, raw);
    if (JSON.stringify(previous[id]) === JSON.stringify(value)) continue;
    check(!field.archived, `Restore the archived attribute ${field.name} before changing its value.`);
    if (value === undefined) delete values[id];
    else values[id] = value;
  }
  return values;
}

function setAttributeValues(state, action, actor, now) {
  const project = lookup(state.projects, action.projectId, 'project');
  const {scope = 'requirement'} = action;
  check(scope !== 'run', 'Test results are append-only. Record a new result instead.');
  const definitions = definitionsFor(project, scope);
  const collection = scope === 'test' ? 'tests' : 'requirements';
  const label = scope === 'test' ? 'test case' : 'requirement';
  const field = lookup(definitions, action.id, 'attribute in this project');
  check(!field.archived, 'Restore this archived attribute before changing its values.');
  const value = attributeValue(field, action.value);
  check(Array.isArray(action.targets) && action.targets.length, `Select one or more ${label}s.`);
  const revisions = new Map();
  for (const target of action.targets) {
    object(target, label + ' selection');
    check(!revisions.has(target.id), `Select each ${label} only once.`);
    revisions.set(target.id, target.revision);
  }
  // Build the new collections privately. A stale or invalid target discards
  // the entire operation, even if that target already had the desired value.
  const history = state.history.slice();
  const items = state[collection].map(item => {
    if (!revisions.has(item.id)) return item;
    check(item.projectId === project.id, `Select only ${label}s in this project.`);
    check(item.revision === revisions.get(item.id), `${item.id} has changed. Refresh and review the latest revision.`);
    revisions.delete(item.id);
    if (JSON.stringify(item.attributes?.[field.id]) === JSON.stringify(value)) return item;
    const attributes = {...item.attributes};
    if (value === undefined) delete attributes[field.id];
    else attributes[field.id] = structuredClone(value);
    const updated = {...item, attributes, revision: item.revision + 1, updatedBy: actor.id, updatedAt: now};
    history.push(revisionEntry(updated, actor, now, definitions));
    return updated;
  });
  check(!revisions.size, `A selected ${label} was not found in this project.`);
  check(history.length !== state.history.length, `All selected ${label}s already have this value.`);
  return {[collection]: items, history};
}

function requirementFields(requirements, input, id) {
  // Level is determined by this one link, so it cannot disagree with the
  // hierarchy. Changing the link creates a revision without renumbering the item.
  const previous = requirements.get(id);
  const {parentId = previous?.parentId ?? ''} = input;
  if (parentId !== '') {
    check(parentId !== id, 'A requirement cannot be its own parent.');
    const parent = requirements.get(parentId);
    check(parent, 'Select a parent requirement in this project.');
    // Historical projects can have deeper links. Keep those intact when only
    // the wording changes, but every new or changed link must fit two levels.
    if (parentId !== previous?.parentId) {
      check(parent.parentId === '', 'Select a Level 1 parent. A Level 2 requirement cannot have children.');
      if (previous) {
        for (const child of requirements.values()) {
          check(child.parentId !== id, 'Move the children to another Level 1 parent before changing this requirement to Level 2.');
        }
      }
    }
  }
  return {
    statement: text(input.statement, 'a requirement statement', 10000, true),
    rationale: text(input.rationale, 'a rationale'),
    type: oneOf(input.type, 'a type', ['Functional', 'Performance', 'Interface', 'Safety', 'Constraint', 'Usability']),
    status: oneOf(input.status, 'a status', ['Draft', 'In review', 'Approved', 'Retired']),
    priority: oneOf(input.priority, 'a priority', ['High', 'Medium', 'Low']),
    parentId,
  };
}

function sharing(state, input, previous, projectId, isTest) {
  const ids = input.sharedProjectIds === undefined ? previous?.sharedProjectIds ?? [] : input.sharedProjectIds;
  check(Array.isArray(ids) && new Set(ids).size === ids.length && !ids.includes(projectId),
    'Select each additional project only once.');
  const sharedProjectIds = state.projects.filter(p => ids.includes(p.id)).map(p => p.id);
  check(sharedProjectIds.length === ids.length, 'Choose existing projects to share with.');
  const fields = sharedProjectIds.length || previous?.sharedProjectIds ? {sharedProjectIds} : {};
  if (!isTest && previous) {
    for (const test of state.tests) {
      if (test.requirementIds.includes(previous.id)) {
        check(overlap({projectId,sharedProjectIds}, test),
          'Update the links on ' + test.id + ' before removing this project.');
      }
    }
  }
  if (previous?.derivedFrom) fields.derivedFrom = previous.derivedFrom;
  if (!isTest && !previous && input.derivedFrom !== undefined) {
    const reference = object(input.derivedFrom, 'source requirement');
    const source = lookup(state.requirements,reference.id,'source requirement');
    check(source.projectId !== projectId && source.revision === reference.revision,
      'Select a current source revision from another project.');
    check(input.status === 'Draft', 'An adapted requirement must start as a draft.');
    fields.derivedFrom = {id:source.id,revision:source.revision};
  }
  return fields;
}

function testFields(requirements, input, scope) {
  const {steps, requirementIds} = input;
  check(Array.isArray(steps) && steps.length > 0 && steps.length <= 200,
    'Provide 1–200 test steps.');
  check(Array.isArray(requirementIds) && new Set(requirementIds).size === requirementIds.length,
    'Select each linked requirement only once.');
  return {
    preconditions: text(input.preconditions, 'preconditions'),
    steps: steps.map((step, index) => {
      object(step, 'test step');
      return {
        action: text(step.action, `an action for step ${index + 1}`, 4000, true),
        expected: text(step.expected, `an expected result for step ${index + 1}`, 4000, true),
      };
    }),
    requirementIds: requirementIds.map(id => {
      const requirement = requirements.get(id);
      check(requirement && overlap(requirement, scope),
        'Include the project for ' + id + ' in this test or remove the link.');
      return id;
    }),
  };
}

function saveItem(state, action, actor, users, now) {
  const input = object(action.data, 'item details');
  const isTest = action.type.endsWith('Test');
  const collection = isTest ? 'tests' : 'requirements';
  const records = state[collection];
  const previous = action.type.startsWith('update') ? lookup(records, action.id, 'item') : null;
  if (previous) {
    check(previous.revision === action.revision,
      'This item has changed. Refresh and review the latest revision.');
  }
  const project = lookup(state.projects, previous ? previous.projectId : action.projectId, 'project');
  const projectId = project.id;
  const id = previous?.id ?? projectItemId(projectId, records, isTest ? 'T' : '');
  const membership = sharing(state, input, previous, projectId, isTest);
  const requirements = new Map(state.requirements
    .filter(req => isTest || req.projectId === projectId).map(req => [req.id, req]));
  const ownerId = input.ownerId ?? '';
  if (ownerId !== '' && ownerId !== previous?.ownerId) {
    check(lookup(users, ownerId, 'owner').active, 'Select an active owner.');
  }
  const fields = {
    title: text(input.title, 'a title', 180, true),
    ownerId,
    ...membership,
    ...(isTest ? testFields(requirements, input, {projectId,...membership}) : requirementFields(requirements, input, id)),
  };
  const definitions = definitionsFor(project, isTest ? 'test' : 'requirement');
  const values = attributeValues(definitions, input.attributes, previous?.attributes);
  if (previous?.attributes || Object.keys(values).length) fields.attributes = values;
  check(!previous || Object.keys(fields).some(key => JSON.stringify(fields[key]) !== JSON.stringify(previous[key])),
    'Make a change before saving a new revision.');

  const item = {
    id, projectId, ...fields,
    revision: (previous?.revision ?? 0) + 1,
    createdBy: previous?.createdBy ?? actor.id, createdAt: previous?.createdAt ?? now,
    updatedBy: actor.id, updatedAt: now,
  };
  const items = previous ? records.map(record => record === previous ? item : record) : [...records, item];
  return {
    [collection]: items,
    history: [...state.history, revisionEntry(item, actor, now, definitions)],
  };
}

function revisionEntry(item, actor, now, definitions) {
  return {
    itemId: item.id, revision: item.revision ?? 1,
    snapshot: structuredClone(item), authorId: actor.id, createdAt: now,
    ...(definitions ? {attributeDefinitions: structuredClone(definitions)} : {}),
  };
}

function isCurrent(state, test, run) {
  const revisions = run.requirementRevisions;
  return test.revision === run.testRevision &&
    !!revisions && typeof revisions === 'object' && !Array.isArray(revisions) &&
    Object.keys(revisions).length === test.requirementIds.length &&
    test.requirementIds.every(id => {
      const req = traceIndex(state).requirements.get(id);
      return req && revisions[id] === req.revision;
    });
}

function recordRun(state, action, actor, now) {
  const test = lookup(state.tests, action.testId, 'test case');
  check(isCurrent(state, test, action),
    'The procedure or a linked requirement changed. Refresh and check the current revisions before recording a result.');
  // Derive the project and definitions from the verified procedure. A new
  // execution starts blank and never carries over evidence from another run.
  const project = lookup(state.projects, test.projectId, 'project');
  const definitions = definitionsFor(project, 'run');
  return {
    id: 'run-' + (state.runs.length + 1), testId: test.id,
    testRevision: test.revision, requirementRevisions: {...action.requirementRevisions},
    result: oneOf(action.result, 'a result', ['Passed', 'Failed', 'Blocked']),
    notes: text(action.notes, 'test notes'), authorId: actor.id, createdAt: now,
    attributes: attributeValues(definitions, action.attributes),
    attributeDefinitions: structuredClone(definitions),
  };
}

function latestRun(state, test) {
  return traceIndex(state).latestRuns.get(test.id);
}

// A test result describes one revision of the procedure and one exact set of
// linked requirement revisions. Edits leave the original evidence intact.
export function testStatus(state, test) {
  const run = latestRun(state, test);
  if (!run) return 'Not run';
  return isCurrent(state, test, run) ? run.result : 'Stale';
}

export function requirementStatus(state, req, projectId = state.projectId ?? req.projectId) {
  if (!inProject(req,projectId)) return 'Unlinked';
  const tests = traceIndex(state).testsByRequirement.get(req.id)?.filter(t => inProject(t, projectId));
  if (!tests?.length) return 'Unlinked';
  const statuses = new Set(tests.map(test => testStatus(state, test)));
  return ['Failed', 'Blocked', 'Stale', 'Not run', 'Passed'].find(status => statuses.has(status));
}

function captureBaseline(state, action, actor, now) {
  const project = lookup(state.projects, action.projectId, 'project');
  const projectId = project.id;
  const name = text(action.name, 'a baseline name', 100, true);
  uniqueName(state.baselines.filter(b => b.projectId === projectId), name);
  const requirements = state.requirements.filter(r => inProject(r,projectId));
  const tests = state.tests.filter(t => inProject(t,projectId));
  check(requirements.length || tests.length, 'Add a requirement or test before capturing a baseline.');
  const external = dependencies(state, tests, projectId);
  const latest = new Set(tests.map(test => latestRun(state, test)));
  const runs = state.runs.filter(run => latest.has(run));
  return structuredClone({
    id: 'baseline-' + (state.baselines.length + 1), projectId, name,
    description: text(action.description, 'a description'), createdAt: now, createdBy: actor.id,
    requirements, tests, runs,
    ...(external.length ? {dependencies:external} : {}),
    attributeDefinitions: projectFieldsFor(state.projects,requirements,project,'requirement'),
    testAttributeDefinitions: projectFieldsFor(state.projects,tests,project,'test'),
    runAttributeDefinitions: projectFieldsFor(state.projects,tests,project,'run'),
  });
}

export function applyAction(state, action, actorUser, users, now = new Date().toISOString()) {
  check(state.schema === 1, 'Unsupported workspace schema.');
  object(action, 'action');
  const actor = lookup(users, actorUser?.id, 'user');
  check(actor.active === true && ['admin', 'full', 'light'].includes(actor.role),
    'An active user account is required.');
  check(action.type === 'comment' || actor.role !== 'light',
    'Light users can read and comment only.');
  const next = {...state, version: state.version + 1};
  switch (action.type) {
    case 'createProject': {
      const project = {
        ...projectFields(state, object(action.data, 'project details')),
        createdBy: actor.id, createdAt: now,
      };
      next.projects = [...state.projects, project];
      next.history = [...state.history, revisionEntry(project, actor, now)];
      break;
    }
    case 'saveAttribute':
      Object.assign(next, saveAttribute(state, action, actor, now));
      break;
    case 'setAttributeValues':
      Object.assign(next, setAttributeValues(state, action, actor, now));
      break;
    case 'createRequirement':
    case 'createTest':
    case 'updateRequirement':
    case 'updateTest':
      Object.assign(next, saveItem(state, action, actor, users, now));
      break;
    case 'comment':
      lookup([...state.requirements, ...state.tests], action.itemId, 'requirement or test');
      next.comments = [...state.comments, {
        id: 'comment-' + (state.comments.length + 1), itemId: action.itemId,
        text: text(action.text, 'a comment', 4000, true),
        authorId: actor.id, createdAt: now,
      }];
      break;
    case 'run':
      next.runs = [...state.runs, recordRun(state, action, actor, now)];
      break;
    case 'saveReport': {
      const {report, reports, reportFiles} = saveReport(state, action, actor, now);
      next.reports = reports;
      next.reportFiles = reportFiles;
      next.history = [...state.history, revisionEntry(report, actor, now)];
      break;
    }
    case 'baseline':
      next.baselines = [...state.baselines, captureBaseline(state, action, actor, now)];
      break;
    default:
      throw new Error('Unknown action.');
  }
  return next;
}
