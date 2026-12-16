import {matchesField} from './attributeView.mjs';
import {requirementGroups} from '../shared/hierarchy.mjs';

const compare=new Intl.Collator('en',{numeric:true,sensitivity:'base'}).compare;

// Search sees both levels. Filtering narrows the selected level only.
// The parent stays in the result whenever at least one child matches.
export function traceRows(requirements, {query='', filters={}, order='id', asc=true, owners={}}={}) {
  const text=query.trim().toLowerCase();
  const {scope='children', structure='', ...fields}=filters;
  const criteria=Object.entries(fields).filter(([,value])=>value);
  const accepts=item=>criteria.every(([key,value])=>matchesField(item,key,value));
  const matches=item=>!text || [
    item.id,item.title,item.statement,item.rationale,item.type,item.attributeSearch,owners[item.ownerId],...item.linked,
  ].some(value=>value?.toLowerCase().includes(text));
  const ordered=(a,b)=>compare(a,b)*(asc?1:-1);
  const groups=[];
  for (const {parent,children} of requirementGroups(requirements)) {
    if (structure==='empty'&&children.length) continue;
    if (structure==='populated'&&!children.length) continue;
    if (scope==='parents'&&!accepts(parent)) continue;

    const parentMatch=matches(parent);
    const shown=children.filter(child=>
      (scope==='parents'||accepts(child)) && (parentMatch||matches(child)));
    if (!shown.length && (!parentMatch || (scope==='children'&&criteria.length))) continue;

    if (order!=='id') {
      const value=r=>order==='linked'?r.linked.length:order==='verification'?r.verification:r.id;
      shown.sort((a,b)=>ordered(value(a),value(b)));
    }
    groups.push({parent,children:shown,total:children.length});
  }
  if (order==='id') groups.sort((a,b)=>ordered(a.parent.id,b.parent.id));
  return groups;
}
