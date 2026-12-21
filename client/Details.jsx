import {inProject,projectRuns} from '../shared/projects.mjs';
import {ProjectLinks} from './Projects.jsx';
import { useEffect,useState } from 'react';
import { requirementStatus, testStatus } from '../shared/domain.mjs';
import { definitionsFor } from '../shared/attributes.mjs';
import { Link, useApp, I, Avatar, Owner, Badge, Priority, Modal, Empty, dateTime } from './ui.jsx';
import { AttributeChanges, AttributeDetails } from './AttributeValues.jsx';
import {LinkPicker} from './LinkPicker.jsx';

function Steps({steps}){
  return <ol className="steps">{steps.map((s,i)=><li key={i}>
    <span>{s.action}</span><p><strong>Expected</strong> {s.expected}</p>
  </li>)}</ol>;
}
export function Snapshot({item,attributeDefinitions}) {
  const {project,state}=useApp();
  const home=state.projects.find(p=>p.id===item.projectId)||project;
  return <div className="snapshot">
    <strong>{item.title}</strong><Owner id={item.ownerId}/>
    {!!item.sharedProjectIds?.length&&<p>Shared with {item.sharedProjectIds.join(', ')}</p>}
    {item.derivedFrom&&<p>Adapted from {item.derivedFrom.id} v{item.derivedFrom.revision}</p>}
    {item.steps?<><p>{item.preconditions}</p><Steps steps={item.steps}/><p>Requirements · {item.requirementIds.join(', ')||'None'}</p></>:
      <><div className="row wrap"><Badge value={item.status}/><Priority value={item.priority}/>{item.type}</div>
        <p>{item.statement}</p>{item.rationale&&<p>Rationale · {item.rationale}</p>}<p>Parent · {item.parentId||'None'}</p></>}
    <AttributeDetails item={item} definitions={attributeDefinitions??definitionsFor(home,item.steps?'test':'requirement')}
      includeArchived={!!attributeDefinitions} heading={item.steps?'Test case attributes':'Attributes'}/>
  </div>;
}
function Revisions({item}) {
  const {state,users}=useApp();
  const entries=state.history.filter(r=>r.itemId===item.id).reverse();
  const fields={title:'Title',statement:'Statement',ownerId:'Owner',rationale:'Rationale',status:'Status',type:'Type',priority:'Priority',parentId:'Parent',requirementIds:'Linked requirements',sharedProjectIds:'Shared with',preconditions:'Preconditions',steps:'Steps'};
  function value(key,v){
    if(key==='ownerId')return users.find(u=>u.id===v)?.name||'Unassigned';
    if(key==='steps')return <Steps steps={v}/>;
    return (Array.isArray(v)?v.join(', '):v)||'None';
  }
  return <div className="stack">{entries.map(({snapshot,authorId,createdAt,revision},i)=>{
    const prev=entries[i+1]?.snapshot;
    const changed=Object.keys(fields).filter(k=>prev&&JSON.stringify(prev[k])!==JSON.stringify(snapshot[k]));
    const full=<Snapshot item={snapshot} attributeDefinitions={entries[i].attributeDefinitions}/>;
    return <details className="panel revision" key={revision} open={i===0}>
      <summary><span>Revision {revision}{i===0?' · Current':''}</span>
        <small>{users.find(u=>u.id===authorId)?.name} · {dateTime(createdAt)}</small></summary>
      {prev?<>{changed.map(k=><div className="diff" key={k}>
        <strong>{fields[k]}</strong>
        <div className="removed"><span>Before</span>{value(k,prev[k])}</div>
        <div className="added"><span>After</span>{value(k,snapshot[k])}</div>
      </div>)}
      <AttributeChanges before={entries[i+1]} after={entries[i]}/>
      <details><summary>Full revision</summary>{full}</details></>:full}
    </details>;
  })}</div>;
}
function Comments({item,comments}) {
  const {submit,busy,users}=useApp();
  const [text,change]=useState(''), [err,error]=useState('');
  async function send(e){
    e.preventDefault();
    if(!text.trim()||busy)return;
    try{await submit({type:'comment',itemId:item.id,text});change('');error('');}
    catch(err){error(err.message);}
  }
  return <div className="stack">
    {!comments.length&&<p className="muted">No comments yet. Start the discussion below.</p>}
    {comments.map(c=>{
      const u=users.find(u=>u.id===c.authorId);
      return <div key={c.id} className="discussion"><Avatar user={u} size={30}/><div><strong>{u?.name}</strong> <small>{dateTime(c.createdAt)}</small><p>{c.text}</p></div></div>;
    })}
    <form className="composer" onSubmit={send}><textarea aria-label="Add a comment" placeholder="Add a comment…" maxLength={4000} rows={3} value={text} onChange={e=>change(e.target.value)}/>
      {err&&<p role="alert" className="error">{err}</p>}
      <button className="btn primary" disabled={busy||!text.trim()}><I name="Send" size={15}/>Post comment</button></form>
  </div>;
}
export function RunEvidence({run,definitions}) {
  const {project}=useApp();
  if(!run)return null;
  return <div className="run-evidence">
    <AttributeDetails item={run} heading="Result attributes" includeArchived
      definitions={run.attributeDefinitions??definitions??definitionsFor(project,'run')}>
      <div><dt>Run ID</dt><dd className="mono">{run.id}</dd></div>
    </AttributeDetails>
  </div>;
}
function Runs({item}) {
  const {state,users,canEdit,go,project}=useApp();
  const eligible=new Set(projectRuns(state,project.id).map(r=>r.id));
  const home=state.projects.find(p=>p.id===item.projectId);
  const runs=state.runs.filter(r=>r.testId===item.id).reverse();
  if(!runs.length)return <Empty icon="Play" title="Not run" text="Record a result after following the test procedure."/>;
  return <div className="stack">{runs.map(r=>
    <section key={r.id} className="panel run">
      <div className="split wrap"><Badge value={r.result}/><small>{dateTime(r.createdAt)}</small></div>
      <p>{r.notes||'No notes recorded.'}</p>
      <RunEvidence run={r}/>
      <small>Recorded by {users.find(u=>u.id===r.authorId)?.name} · Procedure v{r.testRevision}</small>
      {!!Object.keys(r.requirementRevisions).length&&<small>Linked revisions · {Object.entries(r.requirementRevisions).map(([id,v])=>id+' v'+v).join(' · ')}</small>}
      <div className="run-reports">
        {canEdit&&<button className="link" onClick={()=>go({page:'reports',project:eligible.has(r.id)?project.id:item.projectId,startRun:r.id})}><I name="FilePlus2" size={14}/>Create report{!eligible.has(r.id)&&' in '+home.name}</button>}
        {state.reports?.filter(report=>report.runIds.includes(r.id)).map(report=>
          <Link className="link" key={report.id} title={report.title} to={{report:report.id}}><I name="FileCheck2" size={14}/>{report.id} · v{report.revision}</Link>)}
      </div>
    </section>)}</div>;
}
function RecordRow({item,showStatement}) {
  const {state}=useApp();
  return <Link className="record-row" to={{item:item.id}}>
    <span className="mono">{item.id}</span>
    <span>{item.title}{!!item.steps&&<small className="record-products">{[item.projectId,...(item.sharedProjectIds||[])].join(' / ')}</small>}{showStatement&&<span className="related-statement">{item.statement}</span>}</span>
    <Badge plain value={item.steps?testStatus(state,item):item.status}/><I name="ChevronRight" size={15}/>
  </Link>;
}
function Related({item,linked,full,parent}) {
  const {canEdit,edit,state,project}=useApp();
  const [picker,open]=useState(false);
  const test=!!item.steps;
  const home=state.projects.find(p=>p.id===item.projectId)||project;
  const relevantRuns=full?new Set(state.runs.filter(r=>test?r.testId===item.id:Object.hasOwn(r.requirementRevisions,item.id)).map(r=>r.id)):null;
  const reports=full&&state.reports?.filter(report=>report.runIds.some(id=>relevantRuns.has(id)));
  const children=!test&&full ? state.requirements.filter(r=>r.parentId===item.id) : [];
  return <>
    {picker&&<LinkPicker item={item} close={()=>open(false)}/>}
    {full&&canEdit&&<button className="btn manage-links" onClick={()=>open(true)}><I name="Link2"/>Manage links</button>}
    <section className="related">
      <div className="split"><h3>Linked {test?'requirements':'test cases'} · {linked.length}</h3>
        {canEdit&&<button className="link" onClick={()=>edit(test?{kind:'test',item}:{kind:'test',requirementId:item.id,projectId:inProject(item,project.id)?project.id:item.projectId})}>
          <I name={test?'Pencil':'Plus'} size={14}/>{test?'Edit links':'New test'}</button>}
      </div>
      {linked.map(x=><RecordRow key={x.id} item={x} showStatement={test&&full}/>)}
      {canEdit&&!full&&<button className="link" onClick={()=>open(true)}><I name="Link2" size={14}/>Manage links</button>}
      {!linked.length&&<p className="muted small">No {test?'requirements':'tests'} linked yet.</p>}
    </section>
    {full&&<AttributeDetails item={item} definitions={definitionsFor(home,test?'test':'requirement')} linksOnly/>}
    {!test&&full&&item.parentId&&<section className="related">
      <h3>{parent&&!parent.parentId?'Level 1 parent':'Previous parent link'}</h3>
      {parent?<RecordRow item={parent} showStatement/>:<small>Parent {item.parentId} is unavailable.</small>}
    </section>}
    {!test&&full&&(!item.parentId||children.length>0)&&<section className="related">
      <div className="split"><h3>{item.parentId?'Children outside the two levels':'Level 2 children'} · {children.length}</h3>
        {canEdit&&!item.parentId&&<button className="link" onClick={()=>edit({kind:'requirement',parentId:item.id,projectId:item.projectId})}><I name="Plus" size={14}/>New child</button>}
      </div>
      {children.map(r=><RecordRow item={r} key={r.id} showStatement/>)}
      {!children.length&&<small>No child requirements</small>}
    </section>}
    {!!reports?.length&&<section className="related"><h3>Test reports · {reports.length}</h3>
      {reports.map(r=><Link key={r.id} className="record-row" to={{report:r.id}}>
        <span className="mono">{r.id}</span><span>{r.title}</span><small>v{r.revision}</small><I name="ChevronRight" size={15}/></Link>)}
    </section>}
  </>;
}
function RecordPanel({dock,title,onClose,children}) {
  const [wide,setWide]=useState(()=>globalThis.window?.matchMedia?.('(min-width: 1080px)').matches);
  useEffect(()=>{
    if(!dock)return;
    const screen=window.matchMedia('(min-width: 1080px)');
    const resize=()=>setWide(screen.matches);
    screen.addEventListener('change',resize);
    return ()=>screen.removeEventListener('change',resize);
  },[dock]);
  useEffect(()=>{
    if(!dock||!wide)return;
    const escape=e=>{
      if(e.key==='Escape'&&!document.querySelector('dialog[open],.popup')&&!e.target.closest('textarea,input,select'))onClose();
    };
    window.addEventListener('keydown',escape,true);
    return ()=>window.removeEventListener('keydown',escape,true);
  },[dock,wide,onClose]);
  if(!dock||!wide)return <Modal drawer width={600} title={title} onClose={onClose}>{children}</Modal>;
  return <aside className="drawer inspector" aria-label="Object inspector">
    <div className="modal-head"><h2>{title}</h2>
      <button className="icon-btn" title="Close (Esc)" aria-label="Close" onClick={onClose}><I name="X" size={18}/></button>
    </div>
    <div className="modal-body">{children}</div>
  </aside>;
}
export function Details({id,tab,close,dock=false}) {
  const {state,canEdit,edit,isDemo,project}=useApp();
  const [copyState,copied]=useState('');
  async function copyReference(){
    const value=isDemo?id:window.location.origin+'/#item='+encodeURIComponent(id);
    try{
      await navigator.clipboard.writeText(value);
      copied('Copied');
      setTimeout(()=>copied(''),2400);
    }catch{copied(value);}
  }
  const item=state.requirements.find(r=>r.id===id)||state.tests.find(t=>t.id===id);
  const selected=tab||'details';
  if(!item)return null;
  const test=!!item.steps;
  const parent=item.parentId&&state.requirements.find(r=>r.id===item.parentId);
  const level=!item.parentId?'Level 1 · Parent':parent&&!parent.parentId?'Level 2 · Child':'Review hierarchy';
  const comments=state.comments.filter(c=>c.itemId===id);
  const linked=test?state.requirements.filter(r=>item.requirementIds.includes(r.id)):state.tests.filter(t=>t.requirementIds.includes(id));
  const tabs=[['details',test?'Procedure':'Details'],['links','Links'],...(test?[['runs','Results']]:[]),['comments','Comments'],['history','History']];
  const home=state.projects.find(p=>p.id===item.projectId)||project;
  const status=test?testStatus(state,item):requirementStatus(state,item,inProject(item,project.id)?project.id:item.projectId);
  return <RecordPanel dock={dock} title={<span className="row"><I name={test?'FlaskConical':'NotebookText'} size={18}/><span className="mono">{id}</span><span className="rev-tag">v{item.revision}</span>
    <button className="btn ghost sm" onClick={copyReference}>
      <I name={copyState==='Copied'?'Check':isDemo?'Copy':'Link2'} size={14}/>
      {copyState==='Copied'?'Copied':isDemo?'Copy ID':'Copy link'}</button></span>} onClose={close}>
    <div className="record">
      {copyState&&copyState!=='Copied'&&<input className="copy-reference" aria-label="Copy this reference" value={copyState} readOnly onFocus={e=>e.target.select()}/>}
      <h2>{item.title}</h2>
      <div className="row wrap record-toolbar">
        {!test&&<span className="record-level">{level}</span>}
        <Badge value={test?status:item.status}/>
        {!test&&<Priority value={item.priority}/>}
        {canEdit&&<><button className="btn sm edit" onClick={()=>edit({kind:test?'test':'requirement',item})}><I name="Pencil" size={14}/>Edit</button>
          {state.projects.length>1&&<button className="btn sm" onClick={()=>edit({kind:'share',item})}><I name="Network" size={14}/>{test?'Share':'Reuse'}</button>}
          {test&&<button className="btn primary sm" onClick={()=>edit({kind:'run',item})}><I name="Play" size={14}/>Record result</button>}</>}
      </div>
      <nav className="tabs" aria-label="Record information">{tabs.map(([key,label])=>
        <Link key={key} to={{item:id,tab:key}} aria-current={selected===key?'page':undefined}>{label}{key==='comments'&&!!comments.length&&<b>{comments.length}</b>}</Link>)}</nav>
      {(selected==='details'||selected==='links')&&<ProjectLinks item={item}/>}
      {status==='Stale'&&<p className="stale">The procedure or a linked requirement changed after testing. Run the affected tests again.</p>}
      {selected==='details'&&<div className="stack record-details">
        {test?<>{item.preconditions&&<section><h3>Preconditions</h3><p>{item.preconditions}</p></section>}<section><h3>Procedure</h3><Steps steps={item.steps}/></section></>:
          <><section><h3>Requirement statement</h3><p className="statement">{item.statement}</p></section>
            {item.rationale&&<section><h3>Rationale</h3><p>{item.rationale}</p></section>}</>}
        <div className="properties">
          <span>Owner</span><Owner id={item.ownerId}/>
          {!test&&<><span>Type</span><div>{item.type}</div><span>Verification</span><div><Badge value={status} plain/></div></>}
          <span>Updated</span><div>{dateTime(item.updatedAt)}</div>
        </div>
        <AttributeDetails item={item} definitions={definitionsFor(home,test?'test':'requirement')}
          heading={test?'Test case attributes':'Attributes'}/>
        <Related item={item} linked={linked}/>
      </div>}
      {selected==='comments'&&<Comments item={item} comments={comments}/>}
      {selected==='history'&&<Revisions item={item}/>}
      {selected==='runs'&&<Runs item={item}/>}
      {selected==='links'&&<div className="stack"><Related item={item} linked={linked} parent={parent} full/></div>}
    </div>
  </RecordPanel>;
}
