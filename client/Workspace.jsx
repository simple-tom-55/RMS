import {useEffect, useMemo, useState} from 'react';
import {ExportButton, Heading, I, NewButton, Owner, Avatar, Link, useApp, Empty, Popover, Modal, shortDate, dateTime} from './ui.jsx';
import {requirementStatus, testStatus} from '../shared/domain.mjs';
import {ModuleSheet, ViewMenu} from './ModuleSheet.jsx';
import {moduleRows} from './moduleView.mjs';
import {previewPrefix} from './demoStorage.mjs';
import {inProject as belongsTo, localHierarchy, projectFieldsFor} from '../shared/projects.mjs';
import {TraceMatrix, TraceSummary} from './TraceMatrix.jsx';
import {traceRows} from './traceView.mjs';
import {AttributeManager} from './AttributeManager.jsx';
import {attributeSearch, definitionChanges, displayField, isAttributeId,
  isRunField, matchesField, reconcileView, resultSearch, valueFor} from './attributeView.mjs';
import {attributeText} from '../shared/attributes.mjs';
import {Snapshot, RunEvidence} from './Details.jsx';
import {exportData} from './exports.mjs';

function useProject() {
  const {state,project}=useApp();
  return useMemo(()=>{
    const inProject=x=>belongsTo(x,project.id);
    const links=new Map(), counts=new Map();
    state.comments.forEach(c=>counts.set(c.itemId,1+(counts.get(c.itemId)||0)));
    const latest=new Map(state.runs.map(run=>[run.testId,run]));
    const testDefs=projectFieldsFor(state.projects,state.tests.filter(inProject),project,'test').filter(d=>!d.archived);
    const tests=state.tests.filter(inProject).map(t=>{
      for(const id of t.requirementIds) {
        if(!links.has(id))links.set(id,[]);
        links.get(id).push(t.id);
      }
      const latestRun=latest.get(t.id);
      const searchable=[attributeSearch(t,testDefs),resultSearch(latestRun,project)].join('\n');
      return {...t,latestRun,attributeSearch:searchable,verification:testStatus(state,t),
        linked:t.requirementIds,comments:counts.get(t.id)||0};
    });
    const requirements=localHierarchy(state.requirements.filter(inProject));
    const definitions=projectFieldsFor(state.projects,requirements,project,'requirement').filter(d=>!d.archived);
    const parentIds=new Set(requirements.filter(r=>!r.parentId).map(r=>r.id));
    const reqs=requirements.map(r=>({
      ...r, attributeSearch:attributeSearch(r,definitions), level:r.externalParentId?'Shared child':!r.parentId?'Level 1':parentIds.has(r.parentId)?'Level 2':'Review hierarchy',
      verification:requirementStatus(state,r,project.id), linked:links.get(r.id)||[], comments:counts.get(r.id)||0,
    }));
    return {reqs,tests,baselines:state.baselines.filter(inProject).reverse()};
  },[state,project]);
}
const checks=['Passed','Failed','Stale','Blocked','Not run'];
const sorter=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const pct=(n,total)=>total?Math.round(n/total*100):0;
const reqFields={statement:'Requirement text',status:'Status',priority:'Priority',verification:'Verification',ownerId:'Owner',type:'Type',level:'Level',linked:'Linked tests',updatedAt:'Updated',revision:'Revision',parentId:'Parent'};
const testFields={verification:'Last result',ownerId:'Owner',linked:'Requirements',preconditions:'Preconditions',updatedAt:'Updated',revision:'Revision'};
const traceFields={statement:'Requirement text',linked:'Linked tests',verification:'Verification',status:'Status',ownerId:'Owner'};
const defaultVisible={
  requirements:['statement','status','priority','verification','ownerId'],
  tests:['verification','ownerId','linked','updatedAt'],
  trace:['statement','linked','verification'],
};

// In the demo, include example references on the trace matrix.
// Existing project preferences still win, including an intentionally empty set.
function initialColumns(mode,fields,projectId) {
  const normal=defaultVisible[mode];
  if(mode==='tests') {
    const evidence=projectId+'-RA001';
    return Object.hasOwn(fields,evidence)?['verification',evidence,'linked','ownerId']:normal;
  }
  if(mode!=='trace'||!__DEMO__||projectId!=='ATL') return normal;
  const exampleFields=['ATL-A001','ATL-A003'].filter(id=>Object.hasOwn(fields,id));
  if(!exampleFields.length) return normal;
  return [...normal,...exampleFields];
}

// Column choices are local to the view and product. Do not store field names or values.
function useColumns(mode,fields,projectId) {
  const previousKey=(__DEMO__?previewPrefix():'')+'rms-columns-v1-'+mode;
  const storageKey=previousKey+'-'+projectId;
  const [columns,setColumns]=useState(()=>{
    try {
      const saved=JSON.parse(window.localStorage.getItem(storageKey)??window.localStorage.getItem(previousKey));
      if(Array.isArray(saved)&&saved.every(key=>typeof key==='string'&&(Object.hasOwn(fields,key)||(key.startsWith(projectId+'-')&&isAttributeId(key)))))
        return saved.filter(key=>Object.hasOwn(fields,key));
    } catch { /* Storage may be unavailable in an offline file or private tab. */ }
    return initialColumns(mode,fields,projectId);
  });
  function change(next) {
    setColumns(next);
    try { window.localStorage.setItem(storageKey,JSON.stringify(next)); } catch { /* Keep the current view usable. */ }
  }
  return [columns,change];
}
const filterOptions={
  status:['Approved','In review','Draft','Retired'],priority:['High','Medium','Low'],
  type:['Functional','Performance','Interface','Safety','Constraint','Usability'],
  verification:[...checks,'Unlinked']
};
export function Register({openAttributes=false}={}) {
  const {page,user,users,go,project,canEdit,closePanel,state,route}=useApp();
  const {reqs,tests}=useProject();
  const isTest=page==='tests',trace=page==='trace',mode=isTest||trace?page:'requirements';
  const title={requirements:'System requirements',tests:'Test cases',trace:'Traceability',mine:'Assigned to me',review:'In review',gap:'Missing tests'}[page];
  const items=isTest?tests:page==='mine'?reqs.filter(r=>r.ownerId===user.id):page==='review'?reqs.filter(r=>r.status==='In review'):page==='gap'?reqs.filter(r=>!r.linked.length):reqs;
  const available=scope=>projectFieldsFor(state.projects,isTest?tests:reqs,project,scope).filter(d=>!d.archived);
  const caseFields=available(isTest?'test':'requirement');
  const resultFields=isTest?available('run'):[];
  const defs=[...caseFields,...resultFields];
  const byId=new Map(defs.map(def=>[def.id,def]));
  const custom=Object.fromEntries(defs.map(def=>[def.id,(isRunField(def.id)?'Latest · ':'')+def.name]));
  const standard=isTest?testFields:trace?traceFields:reqFields;
  const fields={...standard,...custom};
  const [columns,show]=useColumns(mode,fields,project.id);
  const [q,setQuery]=useState(''), [requestedFilters,setFilters]=useState({});
  const [folded,fold]=useState(new Set());
  function search(next){setQuery(next);fold(new Set());}
  function set(next){setFilters(next);fold(new Set());}
  function toggleGroup(id){
    const next=new Set(folded);
    if(next.has(id)) next.delete(id); else next.add(id);
    fold(next);
  }
  const defaultOrder=[trace?'id':'number',true];
  const [requestedOrder,sort]=useState(defaultOrder);
  const {filters,ordering}=reconcileView(requestedFilters,requestedOrder,byId);
  const [order,asc]=ordering;
  useEffect(()=>{
    if(filters!==requestedFilters)setFilters(filters);
    if(ordering!==requestedOrder)sort(ordering);
  },[filters,requestedFilters,ordering,requestedOrder]);
  const fullText=columns.includes('statement');
  const visible=columns.filter(f=>Object.hasOwn(fields,f));
  function toggle(key) {
    if(order===key) sort(defaultOrder);
    show(columns.includes(key)?columns.filter(k=>k!==key):[...columns,key]);
  }
  const owners=useMemo(()=>Object.fromEntries(users.map(u=>[u.id,u.name])),[users]);
  const labels={...reqFields,...(isTest?testFields:{}),...custom,scope:'Filter level',structure:'Children'};
  const legacy=reqs.some(r=>r.level==='Review hierarchy');
  const descriptions={parents:'Level 1',children:legacy?'Descendants':'Level 2',empty:'None',populated:'One or more'};
  function label(key,v) {
    if(byId.has(key)) return v==='filled'?'Has a value':v==='empty'?'No value':byId.get(key).options.find(o=>o.id===v)?.label;
    if(key==='ownerId') return owners[v]||'Unassigned';
    if(key==='scope'||key==='structure') return descriptions[v];
    return v;
  }
  const levels=['Level 1','Level 2',...(legacy?['Review hierarchy']:[]),...(reqs.some(r=>r.externalParentId)?['Shared child']:[])];
  const options={
    ...(trace?{structure:['empty','populated']}:!isTest?{level:levels}:{}),
    ...filterOptions,ownerId:[...users.map(u=>u.id),'none'],
    ...Object.fromEntries(defs.map(d=>[d.id,['filled','empty',...d.options.map(o=>o.id)]])),
  };
  const active=Object.entries(filters).filter(([k,v])=>k!=='scope'&&!!v);
  const query=q.trim().toLowerCase();
  function matches(x) {
    if(!active.every(([k,v])=>matchesField(x,k,v))) return false;
    if(!query) return true;
    return [x.title,x.id,x.statement,x.rationale,x.type,x.preconditions,...x.linked,
      x.parentId,x.attributeSearch,label('ownerId',x.ownerId)].some(s=>s?.toLowerCase().includes(query));
  }
  function value(x) {
    if(byId.has(order)) return attributeText(displayField(x,byId.get(order)),valueFor(x,order));
    if(order==='priority')return ['High','Medium','Low'].indexOf(x.priority);
    if(order==='linked'||order==='trace')return x.linked.length;
    return label(order,x[order]);
  }
  const included=new Set(items.map(item=>item.id));
  const compare=order==='number'?null:(a,b)=>sorter.compare(value(a),value(b))*(asc?1:-1);
  const groups=trace?traceRows(reqs,{query,filters,order,asc,owners,workspace:state.requirements}):
    moduleRows(isTest?tests:reqs,x=>included.has(x.id)&&matches(x),compare,isTest,!asc);
  const expandable=groups.filter(group=>group.children.length).map(group=>trace?group.parent.id:group.item.id);
  useEffect(()=>{
    if(!trace&&route?.item) {
      const parent=reqs.find(x=>x.id===route.item)?.parentId;
      if(parent&&folded.has(parent))toggleGroup(parent);
    }
  },[route?.item]);
  const allFolded=expandable.length>0&&expandable.every(id=>folded.has(id));
  const empty=<Empty title={q||active.length?'No matches':'No items in this view'} text={q||active.length?'Try another search or remove a filter.':'New records that match this view will appear here.'}>
    {(q||!!active.length)&&<button className="btn" onClick={()=>clear()}>Clear search and filters</button>}
  </Empty>;
  function head(key,text) {
    return <th key={key} className={byId.has(key)?'col-attribute':'col-'+key} aria-sort={order===key?(asc?'ascending':'descending'):'none'}>
      <button title={key==='id'?'Sort parent groups by ID':'Sort children within each parent by '+(key==='childId'?'ID':key==='linked'?'test count':'verification')}
        onClick={()=>sort([key,order===key?!asc:true])}>{text}{order===key&&<I name={asc?'ArrowUp':'ArrowDown'} size={13}/>}</button>
    </th>;
  }
  function clear(next={}){set(next);search('');}
  function savedAttribute(field,operation) {
    const key=field.id;
    if(field.archived){
      if(columns.includes(key))toggle(key);
      set({...filters,[key]:''});
    } else {
      if(!columns.includes(key)&&(!byId.has(key)||operation==='bulk'))show([...columns,key]);
    }
  }
  const standardColumns=initialColumns(mode,fields,project.id);
  const criteria=Object.fromEntries(active);
  function applyView(view) {
    show(view.columns.filter(k=>Object.hasOwn(fields,k)));
    search('');
    set(Object.fromEntries(Object.entries(view.filters||{}).filter(([k,v])=>options[k]?.includes(v))));
    const key=view.ordering?.[0];
    sort(Object.hasOwn(fields,key)||['id','number','trace','title'].includes(key)?view.ordering:defaultOrder);
  }
  const matched=groups.reduce((n,g)=>n+g.children.length+1,0);
  return <>
    {openAttributes&&<AttributeManager initialScope={isTest?'test':'requirement'} close={closePanel} onSaved={savedAttribute}/>}
    <Heading name={title} count={trace?null:items.length}>
      <Link className="btn manage-attributes" to={{page,attributes:true}}><I name="Tag"/>Attributes</Link>
      <ExportButton/><NewButton kind={isTest?'test':'requirement'} label={isTest?'New test case':'New requirement'}/></Heading>
    <div className="module-tools">
      {!trace&&<ViewMenu key={user.id} mode={mode} fields={fields} columns={visible} filters={criteria} ordering={ordering} standard={standardColumns} apply={applyView}/>}
      <label className="search-field"><I name="Search" size={16}/><input type="search" value={q} onChange={e=>search(e.target.value)} aria-label={'Search '+mode} placeholder={trace?'Find in matrix…':'Find in module…'}/></label>
      <div className="row">
        {!isTest&&<button className="btn fold-all" aria-label={allFolded?'Expand all parents':'Collapse all parents'} title={allFolded?'Expand all parents':'Collapse all parents'}
          disabled={!expandable.length} onClick={()=>fold(allFolded?new Set():new Set(expandable))}>
          <I name={allFolded?'ChevronsUpDown':'ListTree'}/><span>{allFolded?'Expand all':'Collapse all'}</span>
        </button>}
        {!isTest&&<button className={'btn text-toggle'+(fullText?' tinted':'')} aria-pressed={fullText}
          aria-label="Full text" title={fullText?'Hide requirement text':'Show requirement text'} onClick={()=>toggle('statement')}>
          <I name="FileText"/><span>Full text</span>
        </button>}
        <Popover className={'btn'+(active.length?' tinted':'')} width={defs.length?308:250} label="Filter rows" trigger={<><I name="ListFilter"/>Filter{active.length?' · '+active.length:''}</>}>
          <div className="filter-menu">
            {trace&&<label>Filter level<select value={filters.scope||'children'} onChange={e=>set({...filters,scope:e.target.value,structure:e.target.value==='children'&&filters.structure==='empty'?'':filters.structure})}>
              <option value="children">{descriptions.children}</option><option value="parents">Level 1</option></select></label>}
            {Object.keys(options).filter(key=>!isTest||byId.has(key)||['ownerId','verification'].includes(key)).map(key=>
            <label className={byId.has(key)?'attr-filter':''} key={key}><span>{labels[key]}</span><select value={filters[key]||''} onChange={e=>{
              const next={...filters,[key]:e.target.value};
              if(trace&&next.scope!=='parents'&&next.structure==='empty'&&next[key]){
                if(key==='structure') set({structure:'empty'});
                else set({...next,structure:''});
              } else set(next);
            }}><option value="">Any</option>
              {options[key].filter(v=>!isTest||v!=='Unlinked').map(v=><option key={v} value={v}>{label(key,v)}</option>)}
            </select></label>)}
            <button className="link" onClick={()=>clear()}>Reset filters</button>
          </div>
        </Popover>
        <Popover className="btn" width={defs.length?260:212} label="Choose columns" trigger={<><I name="Columns3"/><span className="hide-narrow">Columns</span></>}>
          <div className="eyebrow">Show columns</div>
          {Object.entries(standard).map(([key,name])=><label className="option" key={key}>
            <input type="checkbox" checked={columns.includes(key)} onChange={()=>toggle(key)}/>{name}
          </label>)}
          {[[isTest?'Test case attributes':'Attributes',caseFields],['Latest result',resultFields]].map(([name,group])=>
            group.length>0&&<div key={name}><hr/><div className="eyebrow">{name}</div>
              {group.map(d=><label className="option attr-column" key={d.id}>
                <input type="checkbox" checked={columns.includes(d.id)} onChange={()=>toggle(d.id)}/>{d.name}
              </label>)}
            </div>)}
          <button data-close className="option attr-config" onClick={()=>go({page,attributes:true})}><I name="SlidersHorizontal" size={14}/>{canEdit?'Manage attributes':'View attributes'}</button>
          <hr/><button className="option" data-close onClick={()=>{show(standardColumns);sort(defaultOrder);}}><I name="RotateCcw" size={14}/>Reset columns</button>
        </Popover>
      </div>
    </div>
    {!!active.length&&<div className="chips">{active.map(([k,v])=><button className="btn tinted sm" key={k} onClick={()=>set({...filters,[k]:''})}>{trace&&k!=='structure'?label('scope',filters.scope||'children')+' · ':''}{labels[k]} · {label(k,v)} <I name="X" size={14}/></button>)}<button className="link" onClick={()=>clear()}>Clear all</button></div>}
    {trace?<><TraceSummary legacy={legacy} items={items} filters={filters} change={clear}/>
      <div className="matrix-panel">
      <TraceMatrix legacy={legacy} groups={groups} columns={columns} folded={folded} toggle={toggleGroup} head={head}/>
      {!groups.length&&empty}</div>
      <div className="sheet-status">{groups.length} {groups.length===1?'parent':'parents'} · {matched-groups.length} {legacy?'descendants':'Level 2 requirements'}</div>
    </>:<ModuleSheet {...{groups,mode,visible,fields,byId,folded,ordering,sort,options,empty,matched}}
      toggle={toggleGroup} total={items.length}/>}
  </>;
}
function Timeline({limit}) {
  const {state,project,users}=useApp();
  const userById=Object.fromEntries(users.map(u=>[u.id,u]));
  const current=[...state.requirements,...state.tests].filter(i=>belongsTo(i,project.id));
  const ids=new Set(current.map(i=>i.id));
  const events=[
    ...['requirement','test','run'].flatMap(scope=>definitionChanges(state,project,scope).map(c=>({
      ...c,itemId:c.definition.name,what:c.action+' '+({requirement:'requirement',test:'test case',run:'result'})[scope]+' attribute',
      note:project.name+' · Attribute history',attribute:scope==='requirement'?'requirements':'tests',
    }))),
    ...state.history.filter(h=>h.snapshot.runIds&&h.snapshot.projectId===project.id).map(h=>({...h,
      what:h.revision===1?'created report':'revised report',report:true,note:h.snapshot.title+' · v'+h.revision})),
    ...state.history.filter(h=>ids.has(h.itemId)).map(h=>({...h,what:h.revision===1?'created':'revised',tab:'history',note:h.snapshot.title+' · v'+h.revision})),
    ...state.comments.filter(c=>ids.has(c.itemId)).map(c=>({...c,what:'commented on',tab:'comments',note:c.text})),
    ...state.runs.filter(r=>ids.has(r.testId)).map(r=>({...r,itemId:r.testId,what:'recorded '+r.result+' for',tab:'runs',note:r.notes})),
    ...state.baselines.filter(b=>b.projectId===project.id).map(b=>({...b,authorId:b.createdBy,what:'captured baseline',itemId:b.name,note:b.description})),
    {createdAt:project.createdAt, authorId:project.createdBy, what:'created project', itemId:project.name,note:project.description},
  ].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,limit);
  function eventTarget(e){
    if(e.report)return {report:e.itemId,revision:e.revision};
    if(e.tab)return {item:e.itemId,tab:e.tab};
    return {page:e.attribute||(e.id?'baselines':'overview')};
  }
  return <div className="timeline">{events.map((e,i)=><Link key={i} className="event" to={eventTarget(e)}>
    <Avatar user={userById[e.authorId]} size={30}/><span><strong>{userById[e.authorId]?.name}</strong> {e.what} <b>{e.itemId}</b>
      {e.note&&<small className="ell">{e.note}</small>}</span><time title={dateTime(e.createdAt)}>{limit?shortDate(e.createdAt):dateTime(e.createdAt)}</time>
  </Link>)}</div>;
}
export function Activity(){
  return <><Heading name="Activity"/><div className="panel pad"><Timeline/></div></>;
}
export function Overview() {
  const {project}=useApp();
  const {reqs,tests,baselines}=useProject();
  const statuses=[['Approved','#1aa479'],['In review','#eda338'],['Draft','#959fb6'],['Retired','#d5d9e6']];
  let start=0;
  const parts=statuses.map(([name,color])=>{
    const n=reqs.filter(r=>r.status===name).length;
    const prev=start;start+=n/(reqs.length||1)*100;
    return {name,color,n,slice:color+' '+prev+'% '+start+'%'};
  });
  return <>
    <Heading name={project.name}><ExportButton/><NewButton/></Heading>
    {project.description&&<p className="intro">{project.description}</p>}
    <div className="overview">
      <div className="panel pad"><h3>Requirement status</h3>
        <div className="donut-block"><div className="donut" style={{background:'conic-gradient('+(reqs.length?parts.map(p=>p.slice).join(','):'#ddd,#ddd')+')'}}><strong>{reqs.length}<small>Requirements</small></strong></div>
          <div className="legend">{parts.map(p=><div key={p.name}><i style={{background:p.color}}/>{p.name}<b>{p.n}</b></div>)}</div>
        </div>
      </div>
      <div className="panel pad"><h3>Verification</h3><div className="progresses">
        {[
          ['Linked to a test',reqs.filter(i=>i.linked.length),reqs,'trace'],
          ['Requirements passed',reqs.filter(i=>i.verification==='Passed'),reqs,'trace'],
          ['Test cases passed',tests.filter(i=>i.verification==='Passed'),tests,'tests'],
        ].map(([label,set,all,to])=><Link key={label} to={{page:to}}><span>{label}<strong>{set.length} / {all.length}</strong></span><i><b style={{width:pct(set.length,all.length)+'%'}}/></i></Link>)}
      </div></div>
      <div className="panel pad recent"><div className="split"><h3>Recent activity</h3><Link className="link" to={{page:'activity'}}>View all</Link></div><Timeline limit={6}/></div>
      <div className="panel pad"><h3>Project records</h3>
        {[['requirements','NotebookText','Requirements',reqs],['tests','FlaskConical','Test cases',tests],['baselines','Layers','Baselines',baselines],['gap','Link2Off','Missing tests',reqs.filter(r=>!r.linked.length)]].map(([page,icon,label,items])=>
          <Link className="project-row" key={page} to={{page}}><I name={icon}/>{label}<strong>{items.length}</strong><I name="ChevronRight"/></Link>)}
      </div>
    </div>
  </>;
}
export function Baselines() {
  const {baselines,reqs,tests}=useProject();
  const {users,project,toast,route,closePanel}=useApp();
  function printBaseline() {
    const snapshot={
      ...selected, projects:[{...project,attributes:selected.attributeDefinitions||[],
        testAttributes:selected.testAttributeDefinitions||[],runAttributes:selected.runAttributeDefinitions||[],name:project.name+' · '+selected.name,
        description:'Captured '+dateTime(selected.createdAt)+' · '+selected.description}],
      comments:[],history:[],baselines:[selected],
    };
    closePanel();
    setTimeout(()=>{
      try { exportData('pdf',snapshot,project.id,users); }
      catch(e){ toast(e.message); }
    },80);
  }
  const selected=baselines.find(b=>b.id===route?.baseline);
  const frozen=selected?[...selected.requirements,...selected.tests]:[];
  const items=[...reqs,...tests].map(item=>{
    const before=frozen.find(r=>r.id===item.id);
    const oldRun=item.steps&&selected?.runs.find(run=>run.testId===item.id);
    const changed=before&&(before.revision!==item.revision||oldRun?.id!==item.latestRun?.id||
      (item.steps&&testStatus(selected,before)!==item.verification));
    return {item,before,oldRun,status:!before?'Added':changed?'Changed':'Unchanged'};
  });
  for(const before of frozen){
    if(!items.some(row=>row.item.id===before.id))items.push({before,item:before,removed:true,status:'No longer shared',
      oldRun:selected.runs.find(r=>r.testId===before.id)});
  }
  const version=selected&&items.find(entry=>entry.item.id===route.compare);
  return <>
    <Heading name="Baselines"><NewButton kind="baseline" label="New baseline"/></Heading>
    {!baselines.length?<Empty icon="Layers" title="No baselines yet" text="Capture the current requirements, test procedures and latest results to compare with a future revision."/>:
      <div className="stack">{baselines.map(b=>
        <Link key={b.id} className="panel pad baseline-card" to={{baseline:b.id}}>
          <span className="summary-glyph indigo"><I name="Layers"/></span>
          <span><strong>{b.name}</strong><small>{dateTime(b.createdAt)} · {b.requirements.length} requirements · {b.tests.length} tests</small></span>
          <span className="btn sm">Compare <I name="GitCompare"/></span>
        </Link>)}</div>}
    {selected&&<Modal title={selected.name} subtitle={dateTime(selected.createdAt)} onClose={closePanel} width={760}>
      <div className="stack"><div className="split wrap"><Owner id={selected.createdBy}/>
        <button className="btn sm" onClick={printBaseline}><I name="FileText"/>Print baseline / PDF</button></div><p>{selected.description}</p>
        <strong>{items.filter(i=>i.status==='Changed').length} changed · {items.filter(i=>i.status==='Added').length} added · {items.filter(i=>i.removed).length} no longer shared</strong>
        {!!selected.dependencies?.length&&<div className="muted small">Linked requirements captured from other projects · {selected.dependencies.map(r=>r.id+' v'+r.revision).join(', ')}</div>}
        <div>{items.map(({item,before,status,removed})=><Link className="baseline-item" key={item.id} to={{baseline:selected.id,compare:item.id}}><span className="mono">{item.id}</span><span className="ell">{before?.title||item.title}</span><small>{status}</small><span>{before&&!removed?'v'+before.revision+' → ':''}v{item.revision}</span></Link>)}</div>
      </div></Modal>}
    {version&&<Modal title={version.item.id} onClose={closePanel} width={720}>
      {version.before&&<><h3>At capture · v{version.before.revision}</h3><Snapshot item={version.before} attributeDefinitions={(version.before.steps?selected.testAttributeDefinitions:selected.attributeDefinitions)||[]}/>
        {version.before.steps&&<>
          <p>Result at capture · {testStatus(selected,version.before)}</p>
          <RunEvidence run={version.oldRun} definitions={selected.runAttributeDefinitions}/>
        </>}<hr/></>}
      {version.removed?<p>This record is no longer shared with {project.name}.</p>:<>
      <h3>Current · v{version.item.revision}</h3><Snapshot item={version.item}/>
      {version.item.steps&&<>
        <p>Latest result · {version.item.verification}</p>
        <RunEvidence run={version.item.latestRun}/>
      </>}</>}
    </Modal>}
  </>;
}
