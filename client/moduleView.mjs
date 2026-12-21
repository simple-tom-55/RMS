import {requirementGroups} from '../shared/hierarchy.mjs';
import {isAttributeId, isRunField} from './attributeView.mjs';

// Numbers describe the authored outline, not the sort order. A quick view
// can show a child on its own without changing its number or parent.
export function moduleRows(objects, matches, compare, tests=false, descending=false) {
  const groups=tests?objects.map(parent=>({parent,children:[]})):requirementGroups(objects);
  function sort(rows) {
    if(compare)return rows.sort((a,b)=>compare(a.item,b.item));
    return descending?rows.reverse():rows;
  }
  const rows=[];
  groups.forEach(({parent,children},i)=>{
    const number=String(i+1);
    const visible=children.map((item,j)=>({item,number:number+'.'+(j+1),children:[]}))
      .filter(row=>matches(row.item));
    if(matches(parent))rows.push({item:parent,number,children:sort(visible)});
    else rows.push(...visible);
  });
  return sort(rows);
}

export function editableField(item,key) {
  if(isAttributeId(key))return !isRunField(key)&&key.startsWith(item.projectId+'-');
  return (item.steps?['title','ownerId','preconditions']:['title','ownerId','statement','type','status','priority']).includes(key);
}

// Use the original home record as the base, even when the sheet projects a
// shared child as a local root. Let the domain preserve all untouched fields.
export function revisionAction(record,changes) {
  const {attributes,...data}=record;
  return {type:record.steps?'updateTest':'updateRequirement',id:record.id,
    revision:record.revision,data:{...data,...changes}};
}

export function changeLink(test,id) {
  const ids=test.requirementIds;
  return revisionAction(test,{requirementIds:ids.includes(id)?ids.filter(key=>key!==id):[...ids,id]});
}

export const clampWidth=(width,field)=>Math.min(960,Math.max(field==='trace'?68:84,Math.round(width)));
export function readWidths(key) {
  try {
    const widths=JSON.parse(window.localStorage.getItem(key));
    return Object.fromEntries(Object.entries(widths).filter(([field,w])=>Number.isFinite(w)&&w===clampWidth(w,field)));
  } catch {return {};}
}
export function remember(key,value) {
  try {window.localStorage.setItem(key,JSON.stringify(value));return true;}
  catch {return false;}
}
