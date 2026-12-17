import {definitionsFor} from './attributes.mjs';

// One permanent home supplies the ID, custom fields and revision history.
// Additional memberships are saved on each revision, including test procedures.
export const projectIds = item => [item.projectId, ...(item.sharedProjectIds ?? [])];
export const inProject = (item, id) => item.projectId === id || !!item.sharedProjectIds?.includes(id);
export const overlap = (a,b) => projectIds(a).some(id => inProject(b,id));

// A shared child can be used on its own. Don't import unrelated siblings or
// rewrite its authored hierarchy just to group a receiving project's matrix.
export function localHierarchy(requirements) {
  const ids = new Set(requirements.map(r => r.id));
  return requirements.map(r => r.parentId && !ids.has(r.parentId) && r.sharedProjectIds?.length
    ? {...r, externalParentId:r.parentId, parentId:''} : r);
}

export function projectFieldsFor(projects,items,home,scope) {
  const owners = new Set(items.map(item => item.projectId));
  return [home,...projects.filter(p => p.id !== home.id && owners.has(p.id))].flatMap(p =>
    definitionsFor(p,scope).map(field => p === home ? field : {...field,name:p.id+' · '+field.name}));
}

// Keep out-of-scope dependencies separate from the project's requirements.
// A baseline must still have every revision needed to evaluate its system tests.
export function dependencies(state,tests,projectId) {
  const linked = new Set(tests.flatMap(t => t.requirementIds));
  return [...state.requirements,...(state.dependencies ?? [])].filter(r => linked.has(r.id) && !inProject(r,projectId));
}

export function projectRuns(state,projectId) {
  const revisions = new Set(state.history.filter(h => h.snapshot.steps && inProject(h.snapshot,projectId))
    .map(h => h.itemId+':'+h.revision));
  return state.runs.filter(run => revisions.has(run.testId+':'+run.testRevision));
}
