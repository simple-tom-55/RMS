import {attributeText} from '../shared/attributes.mjs';

export const types = {
  text:   {label:'Text', icon:'FileText', hint:'A note or reference number'},
  url:    {label:'Web link', icon:'Link', hint:'A document or repository URL'},
  single: {label:'Single choice', icon:'CircleDot', hint:'One option from a list'},
  multi:  {label:'Multiple choice', icon:'ListChecks', hint:'Several options from a list'},
  list:   {label:'Bulleted list', icon:'List', hint:'Free text, one item per line'},
};

export function activeAttributes(project) {
  return (project?.attributes||[]).filter(def=>!def.archived);
}

export function attributeSearch(record,definitions) {
  if (!record.attributes) return '';
  return definitions.map(def=>attributeText(def,record.attributes[def.id])).filter(Boolean).join('\n');
}

const isAttributeId = key => /-A[0-9]+$/.test(key);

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
  const value=item.attributes?.[key];
  if(criterion==='empty') return !value?.length;
  if(criterion==='filled') return !!value?.length;
  return Array.isArray(value)?value.includes(criterion):value===criterion;
}

export function definitionChanges(state,project) {
  const entries=state.history.filter(h=>h.itemId===project.id);
  const result=[];
  for (let i=1;i<entries.length;i++) {
    const {snapshot,createdAt,authorId,revision}=entries[i];
    const before=new Map((entries[i-1].snapshot.attributes||[]).map(d=>[d.id,d]));
    for (const definition of snapshot.attributes||[]) {
      const prior=before.get(definition.id);
      if (JSON.stringify(prior)===JSON.stringify(definition)) continue;
      const action=!prior?'created':prior.archived===definition.archived?'edited':definition.archived?'archived':'restored';
      result.push({createdAt,authorId,revision,definition,prior,action});
    }
  }
  return result.reverse();
}
