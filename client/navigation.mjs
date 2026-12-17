export const sections = [
  ['overview','LayoutDashboard','Overview'],['requirements','NotebookText','Requirements'],
  ['trace','Workflow','Traceability'],['tests','FlaskConical','Test cases'],
  ['reports','FileCheck2','Test reports'],['baselines','Layers','Baselines'],['activity','History','Activity'],
];
export const views=[['mine','UserRound','Assigned to me'],['review','Clock3','In review'],['gap','Link2Off','Missing tests']];
export const labels=Object.fromEntries([...sections,...views,['all','','All projects'],['settings','','Settings']].map(([id,,title])=>[id,title]));

export function plainClick(e) {
  return !e.defaultPrevented&&e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey;
}

// Fragments work on file://, in a subdirectory and on the self-hosted server.
// Only destination identifiers belong in a URL, never record text or drafts.
const shortcuts={
  '#trace':'#page=trace',
  '#attributes':'#page=requirements&attributes=1',
  '#results':'#item=ATL-T003&tab=runs',
  '#reports':'#report=ATL-R001',
};

export function readRoute(hash,state,demo) {
  const fragment=demo&&shortcuts[hash]||hash;
  const params=new URLSearchParams(fragment.slice(1));
  const itemId=params.get('item'), reportId=params.get('report');
  const item=itemId&&(state.requirements.find(r=>r.id===itemId)||state.tests.find(t=>t.id===itemId));
  const report=reportId&&state.reports?.find(r=>r.id===reportId);
  const requested=state.projects.find(p=>p.id===params.get('project'));
  const page=params.get('page');
  // A drawer can show a record from another project without losing the view underneath.
  const project=report?.projectId||(Object.hasOwn(labels,page)&&requested?.id)||item?.projectId||requested?.id||state.projects[0]?.id;
  const landing=state.projects.length>1?'all':'requirements';
  const route={project,page:Object.hasOwn(labels,page)?page:item?(item.steps?'tests':'requirements'):landing};
  if(route.page==='all'&&requested&&params.get('scope')==='project')route.scope='project';
  if(report&&report.projectId===project){
    route.page='reports';
    route.report=report.id;
    if(params.has('revision'))route.revision=Number(params.get('revision'));
  } else if(reportId) {
    route.page='reports';
    route.error='That report is unavailable.';
  }
  if(route.page==='settings')route.section=params.get('section')||'members';
  if(item){
    route.item=item.id;
    const tab=params.get('tab');
    route.tab=['links','comments','history'].includes(tab)||(item.steps&&tab==='runs')?tab:'details';
  } else if(itemId)route.error='That record is unavailable.';
  else if(route.page==='baselines'&&params.has('baseline')){
    route.baseline=params.get('baseline');
    route.compare=params.get('compare');
  } else if(['requirements','tests','mine','review','gap'].includes(route.page)&&params.get('attributes')==='1'){
    route.attributes=true;
  }
  return route;
}

// Keep the underlying view when following records, including a specific report revision.
export function destination(current,to) {
  if(to.item&&!to.page)return {...current,item:to.item,tab:to.tab};
  return {project:current.project,page:to.report?'reports':current.page,...to};
}

export function routeHash(route) {
  const params=new URLSearchParams();
  for(const key of ['page','project','scope','section','report','revision','baseline','compare','item','tab']){
    const value=route[key];
    if(key==='tab'&&value==='details'||key==='section'&&value==='members')continue;
    if(value!=null&&value!=='')params.set(key,value);
  }
  if(route.attributes)params.set('attributes','1');
  return '#'+params;
}

export function parentRoute(route) {
  if(route.item){
    const {item,tab,...parent}=route;
    return parent;
  }
  if(route.compare)return {...route,compare:null};
  if(route.baseline||route.attributes)return {page:route.page,project:route.project};
}

// Close returns to the entry that opened a panel, even after several tab
// changes. A pasted URL has no known opener, so Close must stay in RMS.
export function panelDepth(current,next,depth) {
  const parent=parentRoute(next);
  if(!parent)return 0;
  const base=routeHash(parent);
  if(routeHash(current)===base)return 1;
  const previous=parentRoute(current);
  return depth&&previous&&routeHash(previous)===base?depth+1:0;
}
