import {useEffect, useMemo, useState} from 'react';
import {Badge, Priority, ExportButton, Heading, I, NewButton, Owner, Avatar, useApp, Empty, Popover, Modal, shortDate, dateTime} from './ui.jsx';
import {requirementStatus, testStatus} from '../shared/domain.mjs';
import {TraceMatrix, TraceSummary} from './TraceMatrix.jsx';
import {traceRows} from './traceView.mjs';
import {AttributeManager} from './AttributeManager.jsx';
import {AttributeValue} from './AttributeValues.jsx';
import {activeAttributes, attributeSearch, definitionChanges, displayField, isAttributeId,
  isRunField, matchesField, reconcileView, resultSearch, valueFor} from './attributeView.mjs';
import {attributeText} from '../shared/attributes.mjs';
import {Snapshot, RunEvidence} from './Details.jsx';
import {exportData} from './exports.mjs';

function useProject() {
  const {state,project}=useApp();
  return useMemo(()=>{
    const inProject=x=>x.projectId===project.id;
    const links=new Map(), counts=new Map();
    state.comments.forEach(c=>counts.set(c.itemId,1+(counts.get(c.itemId)||0)));
    const latest=new Map(state.runs.map(run=>[run.testId,run]));
    const testDefs=activeAttributes(project,'test');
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
    const requirements=state.requirements.filter(inProject);
    const definitions=activeAttributes(project);
    const parentIds=new Set(requirements.filter(r=>!r.parentId).map(r=>r.id));
    const reqs=requirements.map(r=>({
      ...r, attributeSearch:attributeSearch(r,definitions), level:!r.parentId?'Level 1':parentIds.has(r.parentId)?'Level 2':'Review hierarchy',
      verification:requirementStatus(state,r), linked:links.get(r.id)||[], comments:counts.get(r.id)||0,
    }));
    return {reqs,tests,baselines:state.baselines.filter(inProject).reverse()};
  },[state,project]);
}
const checks=['Passed','Failed','Stale','Blocked','Not run'];
const sorter=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const pct=(n,total)=>total?Math.round(n/total*100):0;
const reqFields={level:'Level',statement:'Requirement text',status:'Status',priority:'Priority',type:'Type',ownerId:'Owner',verification:'Verification',updatedAt:'Updated',revision:'Revision',parentId:'Parent'};
const testFields={verification:'Last result',ownerId:'Owner',linked:'Requirements',updatedAt:'Updated',revision:'Revision'};
const traceFields={statement:'Requirement text',linked:'Linked tests',verification:'Verification',status:'Status',ownerId:'Owner'};
const defaultVisible={
  requirements:['level','statement','status','priority','ownerId','verification','updatedAt'],
  tests:['verification','ownerId','linked','updatedAt'],
  trace:['statement','linked','verification'],
};

// Show the two example attributes in Atlas on first use and on Reset columns.
// Existing project preferences still win, including an intentionally empty set.
function initialColumns(mode,fields,projectId) {
  const normal=defaultVisible[mode];
  if(mode==='tests') {
    const evidence=projectId+'-RA001';
    return Object.hasOwn(fields,evidence)?['verification',evidence,'linked','ownerId']:normal;
  }
  if(!__DEMO__||projectId!=='ATL') return normal;
  const exampleFields=['ATL-A001','ATL-A003'].filter(id=>Object.hasOwn(fields,id));
  if(!exampleFields.length) return normal;
  const base=mode==='trace'?normal:['level','statement','status','verification'];
  return [...base,...exampleFields];
}

// Column choices are local to the view and product. Do not store field names or values.
function useColumns(mode,fields,projectId) {
  const previousKey='rms-columns-v1-'+mode;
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
function Metrics({items,mode,filter,change}) {
  const {go}=useApp();
  const total=items.length, count=(key,val)=>items.filter(i=>i[key]===val).length;
  const coverage=pct(items.filter(i=>i.linked.length).length,total);
  const columns=mode==='requirements'?[
    ['All requirements',total,'NotebookText','indigo'],['Approved',count('status','Approved'),'CircleCheck','green','status'],
    ['In review',count('status','In review'),'Clock3','amber','status'],['Draft',count('status','Draft'),'CircleDashed','slate','status']
  ]:[
    ['All test cases',total,'FlaskConical','indigo'],['Passed',count('verification','Passed'),'CircleCheck','green','verification'],
    ['Failed',count('verification','Failed'),'CircleX','red','verification'],['Stale',count('verification','Stale'),'RefreshCw','purple','verification']
  ];
  return <section className="summary panel" aria-label="Project totals">
    {columns.map(([name,n,icon,tone,field])=><button key={name} className={'metric '+(field&&filter[field]===name?'selected':'')}
      onClick={()=>change(field&&filter[field]!==name?{[field]:name}:{})}>
      <span className={'summary-glyph '+tone}><I name={icon} size={19}/></span>
      <span><small>{name}</small><b>{n}</b></span>
    </button>)}
    {mode!=='tests'&&<button className="coverage" title="View traceability" onClick={()=>go('trace')}>
      <span className="ring" style={{'--amount':coverage+'%'}}/><span><small>Test coverage</small><b>{coverage}%</b></span><I name="ArrowUpRight"/>
    </button>}
  </section>;
}
function Links({ids}) {
  const {openItem}=useApp();
  return <div className="inline-ids">{!ids.length?'—':ids.map(id=>
    <button className="mono" key={id} onClick={e=>{e.stopPropagation();openItem(id);}}>{id}</button>)}</div>;
}
function Wording({record}) {
  // Let reviewers select and copy all or part of a statement without opening a drawer.
  return <p className="req-wording" onClick={e=>e.stopPropagation()}>{record.statement}</p>;
}
function Cell({item:x,field,definition}) {
  const {openItem}=useApp();
  if(definition) return <div className="attr-cell" onClick={e=>e.stopPropagation()}>
    <AttributeValue definition={displayField(x,definition)} value={valueFor(x,field)}/>
  </div>;
  switch(field){
    case 'statement': return <Wording record={x}/>;
    case 'level': return <span className={'tier-tag '+(x.parentId?'tier-child':'tier-root')}>{x.level}</span>;
    case 'ownerId': return <Owner id={x.ownerId}/>;
    case 'priority': return <Priority value={x.priority}/>;
    case 'status': return <Badge value={x.status}/>;
    case 'verification': return <button title="View links and evidence" onClick={e=>{e.stopPropagation();openItem(x.id,x.steps?'runs':'links');}}><Badge plain value={x.verification}/></button>;
    case 'revision': return 'v'+x.revision;
    case 'updatedAt': return <span className="muted" title={dateTime(x.updatedAt)}>{shortDate(x.updatedAt)}</span>;
    case 'linked': return <Links ids={x.linked}/>;
    case 'parentId': return <Links ids={x.parentId?[x.parentId]:[]}/>;
    default: return x[field];
  }
}
const filterOptions={
  status:['Approved','In review','Draft','Retired'],priority:['High','Medium','Low'],
  type:['Functional','Performance','Interface','Safety','Constraint','Usability'],
  verification:[...checks,'Unlinked']
};
export function Register({openAttributes=false}={}) {
  const {page,user,users,openItem,project,canEdit,edit}=useApp();
  const {reqs,tests}=useProject();
  const isTest=page==='tests',trace=page==='trace',mode=isTest||trace?page:'requirements';
  const title={requirements:'Requirements',tests:'Test cases',trace:'Traceability',mine:'Assigned to me',review:'In review',gap:'Missing tests'}[page];
  const items=isTest?tests:page==='mine'?reqs.filter(r=>r.ownerId===user.id):page==='review'?reqs.filter(r=>r.status==='In review'):page==='gap'?reqs.filter(r=>!r.linked.length):reqs;
  const caseFields=activeAttributes(project,isTest?'test':'requirement');
  const resultFields=isTest?activeAttributes(project,'run'):[];
  const defs=[...caseFields,...resultFields];
  const byId=new Map(defs.map(def=>[def.id,def]));
  const custom=Object.fromEntries(defs.map(def=>[def.id,(isRunField(def.id)?'Latest · ':'')+def.name]));
  const standard=isTest?testFields:trace?traceFields:reqFields;
  // Put custom columns beside the wording so they are visible before secondary metadata.
  const {level,statement,...other}=standard;
  const fields=isTest?{verification:testFields.verification,...custom,...standard}:{...(level?{level}:{}),...(statement?{statement}:{}),...custom,...other};
  const [columns,show]=useColumns(mode,fields,project.id);
  const [manager,manage]=useState(openAttributes);
  const [q,setQuery]=useState(''), [requestedFilters,setFilters]=useState({});
  const [folded,fold]=useState(new Set());
  function search(next){setQuery(next);fold(new Set());}
  function set(next){setFilters(next);fold(new Set());}
  function toggleGroup(id){
    const next=new Set(folded);
    if(next.has(id)) next.delete(id); else next.add(id);
    fold(next);
  }
  const [requestedOrder,sort]=useState(['id',true]);
  const {filters,ordering}=reconcileView(requestedFilters,requestedOrder,byId);
  const [order,asc]=ordering;
  useEffect(()=>{
    if(filters!==requestedFilters)setFilters(filters);
    if(ordering!==requestedOrder)sort(ordering);
  },[filters,requestedFilters,ordering,requestedOrder]);
  const fullText=columns.includes('statement');
  const visible=Object.keys(fields).filter(f=>columns.includes(f));
  function toggle(key) {
    if(order===key) sort(['id',true]);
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
  const levels=legacy?['Level 1','Level 2','Review hierarchy']:['Level 1','Level 2'];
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
    if(order==='linked')return x.linked.length;
    return label(order,x[order]);
  }
  const filtered=trace?[]:items.filter(matches).sort((a,b)=>sorter.compare(value(a),value(b))*(asc?1:-1));
  const groups=useMemo(()=>trace?traceRows(reqs,{query,filters,order,asc,owners}):[],
    [trace,reqs,query,filters,order,asc,owners]);
  const expandable=groups.filter(group=>group.children.length).map(group=>group.parent.id);
  const allFolded=expandable.length>0&&expandable.every(id=>folded.has(id));
  const empty=trace?!groups.length:!filtered.length;
  function head(key,text) {
    return <th key={key} className={byId.has(key)?'col-attribute':'col-'+key} aria-sort={order===key?(asc?'ascending':'descending'):'none'}>
      <button title={trace?(key==='id'?'Sort parent groups by ID':'Sort children within each parent by '+(key==='childId'?'ID':key==='linked'?'test count':'verification')):undefined}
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
  return <>
    {manager&&<AttributeManager initialScope={isTest?'test':'requirement'} close={()=>manage(false)} onSaved={savedAttribute}/>}
    <Heading name={title} count={mode!==page?items.length:null}>
      {!trace&&<button className="btn manage-attributes" onClick={()=>manage(true)}><I name="Tag"/>Attributes</button>}
      <ExportButton/><NewButton kind={isTest?'test':'requirement'} label={isTest?'New test case':'New requirement'}/></Heading>
    {trace?<TraceSummary legacy={legacy} items={items} filters={filters} change={clear}/>:mode===page&&<Metrics items={items} mode={mode} filter={filters} change={clear}/>}
    <div className={trace?"table-tools trace-tools":"table-tools"}>
      <label className="search-field"><I name="Search" size={16}/><input type="search" value={q} onChange={e=>search(e.target.value)} aria-label={'Search '+mode} placeholder={trace?'Search requirements and links…':isTest?'Search tests and latest results…':'Search requirements…'}/></label>
      <div className="row">
        {trace&&<button className="btn fold-all" aria-label={allFolded?'Expand all parents':'Collapse all parents'} title={allFolded?'Expand all parents':'Collapse all parents'}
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
          <button data-close className="option attr-config" onClick={()=>manage(true)}><I name="SlidersHorizontal" size={14}/>{canEdit?'Manage attributes':'View attributes'}</button>
          <hr/><button className="option" data-close onClick={()=>{show(initialColumns(mode,fields,project.id));sort(['id',true]);}}><I name="RotateCcw" size={14}/>Reset columns</button>
        </Popover>
      </div>
    </div>
    {!!active.length&&<div className="chips">{active.map(([k,v])=><button className="btn tinted sm" key={k} onClick={()=>set({...filters,[k]:''})}>{trace&&k!=='structure'?label('scope',filters.scope||'children')+' · ':''}{labels[k]} · {label(k,v)} <I name="X" size={14}/></button>)}<button className="link" onClick={()=>clear()}>Clear all</button></div>}
    <div className={trace?'matrix-panel panel':'table-panel panel'}>
    {trace?<TraceMatrix legacy={legacy} groups={groups} columns={columns} folded={folded} toggle={toggleGroup} head={head}/>:<table className={'register '+mode+(fullText?' full-text':'')}>
      <thead><tr>{head('id','ID')}{head('title',isTest?'Test case':fullText?'Title':'Requirement')}{visible.map(key=>head(key,fields[key]))}{isTest&&canEdit&&<th/>}</tr></thead>
      <tbody>{filtered.map(x=><tr key={x.id} onClick={()=>openItem(x.id)}>
        <td className="col-id"><button className="item-id mono" title={'View '+x.id} onClick={e=>{e.stopPropagation();openItem(x.id);}}>{x.id}</button></td>
        <td className="col-title"><div className="item-title"><span>{x.title}</span>
          {!!x.comments&&<button className="comment-count" title={x.comments+' comments'} onClick={e=>{e.stopPropagation();openItem(x.id,'comments');}}><I name="MessageSquare" size={13}/>{x.comments}</button>}</div>
        </td>
        {visible.map(f=><td key={f} className={byId.has(f)?'col-attribute':'col-'+f} data-heading={fields[f]}><Cell item={x} field={f} definition={byId.get(f)}/></td>)}
        {isTest&&canEdit&&<td><button className="btn sm" onClick={e=>{e.stopPropagation();edit({kind:'run',item:x});}}><I name="Play" size={13}/>Run</button></td>}
      </tr>)}</tbody>
    </table>}
    {empty&&<Empty title={q||active.length?'No matches':'No items in this view'} text={q||active.length?'Try another search or remove a filter.':'New records that match this view will appear here.'}>
      {(q||!!active.length)&&<button className="btn" onClick={()=>clear()}>Clear search and filters</button>}
    </Empty>}</div>
    <div className="table-end">{trace?
      <>{groups.length} {groups.length===1?'parent':'parents'} · {groups.reduce((n,g)=>n+g.children.length,0)} {legacy?'descendants':'Level 2 requirements'}</>:
      <>{filtered.length} of {items.length} {isTest?'test cases':'requirements'}</>}</div>
  </>;
}
function Timeline({limit}) {
  const {state,project,users,openItem,go}=useApp();
  const userById=Object.fromEntries(users.map(u=>[u.id,u]));
  const current=[...state.requirements,...state.tests].filter(i=>i.projectId===project.id);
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
  return <div className="timeline">{events.map((e,i)=><button key={i} className="event" onClick={()=>e.report?go('reports',{reportId:e.itemId,revision:e.revision}):e.tab?openItem(e.itemId,e.tab):go(e.attribute||(e.id?'baselines':'overview'))}>
    <Avatar user={userById[e.authorId]} size={30}/><span><strong>{userById[e.authorId]?.name}</strong> {e.what} <b>{e.itemId}</b>
      {e.note&&<small className="ell">{e.note}</small>}</span><time title={dateTime(e.createdAt)}>{limit?shortDate(e.createdAt):dateTime(e.createdAt)}</time>
  </button>)}</div>;
}
export function Activity(){
  return <><Heading name="Activity"/><div className="panel pad"><Timeline/></div></>;
}
export function Overview() {
  const {project,go}=useApp();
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
        ].map(([label,set,all,to])=><button key={label} onClick={()=>go(to)}><span>{label}<strong>{set.length} / {all.length}</strong></span><i><b style={{width:pct(set.length,all.length)+'%'}}/></i></button>)}
      </div></div>
      <div className="panel pad recent"><div className="split"><h3>Recent activity</h3><button className="link" onClick={()=>go('activity')}>View all</button></div><Timeline limit={6}/></div>
      <div className="panel pad"><h3>Project records</h3>
        {[['requirements','NotebookText','Requirements',reqs],['tests','FlaskConical','Test cases',tests],['baselines','Layers','Baselines',baselines],['gap','Link2Off','Missing tests',reqs.filter(r=>!r.linked.length)]].map(([page,icon,label,items])=>
          <button className="project-row" key={page} onClick={()=>go(page)}><I name={icon}/>{label}<strong>{items.length}</strong><I name="ChevronRight"/></button>)}
      </div>
    </div>
  </>;
}
export function Baselines() {
  const {baselines,reqs,tests}=useProject();
  const {users,project,toast}=useApp();
  function printBaseline() {
    const snapshot={
      ...selected, projects:[{...project,attributes:selected.attributeDefinitions||[],
        testAttributes:selected.testAttributeDefinitions||[],runAttributes:selected.runAttributeDefinitions||[],name:project.name+' · '+selected.name,
        description:'Captured '+dateTime(selected.createdAt)+' · '+selected.description}],
      comments:[],history:[],baselines:[selected],
    };
    select(null);
    setTimeout(()=>{
      try { exportData('pdf',snapshot,project.id,users); }
      catch(e){ toast(e.message); }
    },80);
  }
  const [selected,select]=useState(null);
  const [version,view]=useState(null);
  const frozen=selected?[...selected.requirements,...selected.tests]:[];
  const items=[...reqs,...tests].map(item=>{
    const before=frozen.find(r=>r.id===item.id);
    const oldRun=item.steps&&selected?.runs.find(run=>run.testId===item.id);
    const changed=before&&(before.revision!==item.revision||oldRun?.id!==item.latestRun?.id);
    return {item,before,oldRun,status:!before?'Added':changed?'Changed':'Unchanged'};
  });
  return <>
    <Heading name="Baselines"><NewButton kind="baseline" label="New baseline"/></Heading>
    {!baselines.length?<Empty icon="Layers" title="No baselines yet" text="Capture the current requirements, test procedures and latest results to compare with a future revision."/>:
      <div className="stack">{baselines.map(b=>
        <button key={b.id} className="panel pad baseline-card" onClick={()=>select(b)}>
          <span className="summary-glyph indigo"><I name="Layers"/></span>
          <span><strong>{b.name}</strong><small>{dateTime(b.createdAt)} · {b.requirements.length} requirements · {b.tests.length} tests</small></span>
          <span className="btn sm">Compare <I name="GitCompare"/></span>
        </button>)}</div>}
    {selected&&<Modal title={selected.name} subtitle={dateTime(selected.createdAt)} onClose={()=>select(null)} width={760}>
      <div className="stack"><div className="split wrap"><Owner id={selected.createdBy}/>
        <button className="btn sm" onClick={printBaseline}><I name="FileText"/>Print baseline / PDF</button></div><p>{selected.description}</p>
        <strong>{items.filter(i=>i.status==='Changed').length} changed · {items.filter(i=>i.status==='Added').length} added since capture</strong>
        <div>{items.map(({item,before,oldRun,status})=><button className="baseline-item" key={item.id} onClick={()=>view({before,item,oldRun})}><span className="mono">{item.id}</span><span className="ell">{before?.title||item.title}</span><small>{status}</small><span>{before?'v'+before.revision+' → ':''}v{item.revision}</span></button>)}</div>
      </div></Modal>}
    {version&&<Modal title={version.item.id} onClose={()=>view(null)} width={720}>
      {version.before&&<><h3>At capture · v{version.before.revision}</h3><Snapshot item={version.before} attributeDefinitions={(version.before.steps?selected.testAttributeDefinitions:selected.attributeDefinitions)||[]}/>
        {version.before.steps&&<>
          <p>Result at capture · {testStatus(selected,version.before)}</p>
          <RunEvidence run={version.oldRun} definitions={selected.runAttributeDefinitions}/>
        </>}<hr/></>}
      <h3>Current · v{version.item.revision}</h3><Snapshot item={version.item}/>
      {version.item.steps&&<>
        <p>Latest result · {version.item.verification}</p>
        <RunEvidence run={version.item.latestRun}/>
      </>}
    </Modal>}
  </>;
}
