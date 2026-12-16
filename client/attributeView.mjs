import {attributeText, definitionsFor} from '../shared/attributes.mjs';

export const types = {
  text:   {label:'Text', icon:'FileText', hint:'A note or reference number'},
  url:    {label:'Link or S3 location', icon:'Link', hint:'A web address or S3 path'},
  single: {label:'Single choice', icon:'CircleDot', hint:'One option from a list'},
  multi:  {label:'Multiple choice', icon:'ListChecks', hint:'Several options from a list'},
  list:   {label:'Bulleted list', icon:'List', hint:'Free text, one item per line'},
};

export function activeAttributes(project,scope='requirement') {
  return definitionsFor(project,scope).filter(def=>!def.archived);
}

export function attributeSearch(record,definitions) {
  if (!record.attributes) return '';
  return definitions.map(def=>attributeText(def,record.attributes[def.id])).filter(Boolean).join('\n');
}

export const isAttributeId = key => /-[TR]?A[0-9]+$/.test(key);
export const isRunField = key => /-RA[0-9]+$/.test(key);

// The test table can show the latest result alongside the procedure. Keep
// their values distinct, and use the label recorded with each execution.
export function valueFor(item,key) {
  return (isRunField(key)?item.latestRun:item)?.attributes?.[key];
}

export function displayField(item,definition) {
  return isRunField(definition.id)
    ? item.latestRun?.attributeDefinitions?.find(d=>d.id===definition.id)??definition
    : definition;
}

export function resultSearch(run,project) {
  if (!run) return '';
  const attributes=attributeSearch(run,run.attributeDefinitions??definitionsFor(project,'run'));
  return [run.id,attributes,run.notes].filter(Boolean).join('\n');
}

// A refresh can remove a choice or archive a definition with an active filter.
// The UI must not continue applying a condition that the user can no longer see.
export function reconcileView(filters,ordering,byId) {
  const keep=Object.entries(filters).filter(([key,value])=>{
    if(!isAttributeId(key)) return true;
    const field=byId.get(key);
    return field && (!value||value==='filled'||value==='empty'||field.options.some(option=>option.id===value));
  });
  const key=ordering[0];
  return {
    filters:keep.length===Object.keys(filters).length?filters:Object.fromEntries(keep),
    ordering:isAttributeId(key)&&!byId.has(key)?['id',true]:ordering,
  };
}

export function matchesField(item,key,criterion) {
  if(!isAttributeId(key)) return (item[key]||'none')===criterion;
  const value=valueFor(item,key);
  if(criterion==='empty') return !value?.length;
  if(criterion==='filled') return !!value?.length;
  return Array.isArray(value)?value.includes(criterion):value===criterion;
}

export function definitionChanges(state,project,scope='requirement') {
  const entries=state.history.filter(h=>h.itemId===project.id);
  const result=[];
  for (let i=1;i<entries.length;i++) {
    const {snapshot,createdAt,authorId,revision}=entries[i];
    const before=new Map(definitionsFor(entries[i-1].snapshot,scope).map(d=>[d.id,d]));
    for (const definition of definitionsFor(snapshot,scope)) {
      const prior=before.get(definition.id);
      if (JSON.stringify(prior)===JSON.stringify(definition)) continue;
      const action=!prior?'created':prior.archived===definition.archived?'edited':definition.archived?'archived':'restored';
      result.push({createdAt,authorId,revision,definition,prior,action});
    }
  }
  return result.reverse();
}

// Global search includes earlier evidence as well as the latest run. A match
// in a result opens the Results tab, where its permanent run ID is visible.
export function searchWorkspace(state,term,limit=40) {
  const query=term.trim().toLowerCase();
  const projects=new Map(state.projects.map(project=>[project.id,project]));
  const testProjects=new Map(state.tests.map(t=>[t.id,projects.get(t.projectId)]));
  const matchedRuns=new Map();
  if(query)for(const run of state.runs) {
    if(resultSearch(run,testProjects.get(run.testId)).toLowerCase().includes(query))matchedRuns.set(run.testId,run.id);
  }
  const matches=[];
  for(const item of [...state.requirements,...state.tests,...(state.reports??[])]) {
    const project=projects.get(item.projectId);
    const terms=[item.id,item.title,item.statement,item.rationale,item.preconditions,
      item.summary,item.environment,item.conclusion,attributeSearch(item,activeAttributes(project,item.steps?'test':'requirement'))];
    if(!query||terms.join('\n').toLowerCase().includes(query))matches.push(item);
    else if(matchedRuns.has(item.id))matches.push({...item,matchedRun:matchedRuns.get(item.id)});
    if(matches.length>=limit)break;
  }
  return matches;
}
