import {useState} from 'react';
import {Badge, Empty, Field, Heading, I, Link, Modal, Owner, ProjectMark, useApp} from './ui.jsx';
import {inProject, projectIds} from '../shared/projects.mjs';
import {requirementStatus, testStatus} from '../shared/domain.mjs';

export function ProjectScope({home,ids,change,test=false}) {
  const {state}=useApp();
  if(state.projects.length<2)return null;
  return <fieldset className="project-scope">
    <legend>{test?'Projects covered by this test':'Projects using this requirement'}</legend>
    <div className="scope-options">
      <span><I name="Lock" size={13}/>{home.name} · Home</span>
      {state.projects.filter(p=>p.id!==home.id).map(p=>
        <label key={p.id}><input type="checkbox" checked={ids.includes(p.id)}
          onChange={e=>change(e.target.checked?[...ids,p.id]:ids.filter(id=>id!==p.id))}/>{p.name}</label>)}
    </div>
    <small>{test?'One run covers the linked revisions across all selected projects.':
      'One ID and revision history. Each project tracks its own verification.'}</small>
  </fieldset>;
}

export function ShareDialog({item,close}) {
  const {state,project,busy,submit,edit,toast}=useApp();
  const home=state.projects.find(p=>p.id===item.projectId);
  const destinations=state.projects.filter(p=>p.id!==home.id);
  const [ids,setIds]=useState(item.sharedProjectIds||[]);
  const [target,setTarget]=useState(project.id===home.id?destinations[0]?.id:project.id);
  const [error,setError]=useState('');
  const [copy,setCopy]=useState(false);
  const test=!!item.steps;
  const changed=ids.length!==(item.sharedProjectIds||[]).length||ids.some(id=>!inProject(item,id));
  async function save(e){
    e.preventDefault();
    if(copy)return edit({kind:'requirement',source:item,projectId:target});
    try{
      await submit({type:test?'updateTest':'updateRequirement',id:item.id,revision:item.revision,
        data:{...item,sharedProjectIds:ids}});
      close();
      toast(item.id+' · Project sharing updated');
    }catch(err){setError(err.message);}
  }
  return <Modal title={test?'Share test case':'Reuse requirement'} subtitle={item.id+' · '+item.title} onClose={busy?()=>{}:close}>
    <form className="stack share-form" onSubmit={save}>
      {!test&&<div className="scope-modes">{[false,true].map(mode=>
        <button type="button" key={String(mode)} aria-pressed={copy===mode} onClick={()=>{setCopy(mode);setError('');}}>
          <I name={mode?'GitFork':'Network'}/>{mode?'Adapt as draft':'Share original'}
        </button>)}</div>}
      {copy?<><Field label="Destination project"><select value={target} onChange={e=>setTarget(e.target.value)}>
        {destinations.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}
      </select></Field>
        <p className="muted">Start with the wording from {item.id} v{item.revision}. The new draft has its own ID, owner, fields and tests. A link back to this revision is retained.</p>
      </>:<>
        <ProjectScope home={home} ids={ids} change={setIds} test={test}/>
        <p className="rms-editor-note">Changing projects creates a revision. Existing results for {test?'this test':'linked tests'} become stale until retested. Edits apply everywhere this record is used.</p>
      </>}
      {error&&<p role="alert" className="error">{error}</p>}
      <div className="actions">
        <button type="button" className="btn" disabled={busy} onClick={close}>Cancel</button>
        <button className="btn primary" disabled={busy||(copy?!target:!changed)}>{copy?'Review draft':'Save sharing'}</button>
      </div>
    </form>
  </Modal>;
}

export function SharingLabel({item}) {
  const {state}=useApp();
  if(!item.sharedProjectIds?.length&&!item.derivedFrom)return null;
  const shared=!!item.sharedProjectIds?.length;
  const label=shared?'Shared · '+projectIds(item).join(' / '):'From '+item.derivedFrom.id;
  return <span className="sharing-label" title={state.projects.filter(p=>inProject(item,p.id)).map(p=>p.name).join(', ')}>
    <I name={shared?'Network':'GitFork'} size={13}/>{label}</span>;
}

export function ProjectLinks({item}) {
  const {state}=useApp();
  const source=item.derivedFrom;
  const versions=state.requirements.filter(r=>r.derivedFrom?.id===item.id);
  const original=source&&state.requirements.find(r=>r.id===source.id);
  if(!item.sharedProjectIds?.length&&!source&&!versions.length)return null;
  return <section className="project-links">
    {!!item.sharedProjectIds?.length&&<>
      <h3>{item.steps?'System test':'Verification by project'}</h3>
      {projectIds(item).map(id=>{
        const p=state.projects.find(p=>p.id===id);
        return <div className="split" key={id}>
          <Link className="link" to={{page:item.steps?'tests':'requirements',project:id}}>{p.name}<I name="ArrowUpRight" size={13}/></Link>
          {id===item.projectId&&<small>Home</small>}
          {!item.steps&&<Badge plain value={requirementStatus(state,item,id)}/>}
        </div>;
      })}
    </>}
    {source&&<p>Adapted from <Link className="link" to={{item:source.id,tab:'history'}}>{source.id} v{source.revision}</Link>
      {original?.revision>source.revision&&<> · A newer revision is available (v{original.revision})</>}</p>}
    {!!versions.length&&<div className="row wrap">Adapted in {versions.map(v=>
      <Link key={v.id} className="link" to={{item:v.id}}>{v.id}</Link>)}</div>}
  </section>;
}

export function AllProjects(){
  const {state,project,edit,canEdit,route}=useApp();
  const scope=route.scope?project.id:'';
  const [kind,setKind]=useState('all');
  const [query,setQuery]=useState('');
  const projects=state.projects;
  const names=new Map(projects.map(p=>[p.id,p.name]));
  const records=[...state.requirements,...state.tests];
  const visible=records.filter(r=>!scope||inProject(r,scope));
  const groups=[
    ['all','All records',visible],
    ['shared','Shared',visible.filter(r=>r.sharedProjectIds?.length)],
    ['requirements','Requirements',visible.filter(r=>!r.steps)],
    ['tests','Test cases',visible.filter(r=>r.steps)],
  ];
  const needle=query.trim().toLowerCase();
  const rows=groups.find(([key])=>key===kind)[2].filter(r=>!needle||
    [r.id,r.title,r.statement,r.preconditions,r.derivedFrom?.id,...(r.requirementIds||[]),...projectIds(r).map(id=>names.get(id))]
      .join(' ').toLowerCase().includes(needle))
    .sort((a,b)=>(b.sharedProjectIds?.length||0)-(a.sharedProjectIds?.length||0)||a.id.localeCompare(b.id));
  const home=scope||project.id;
  return <div className="portfolio">
    <Heading name="All projects">
      {canEdit&&<><button className="btn" onClick={()=>edit({kind:'project'})}><I name="FolderPlus"/>New project</button>
        <button className="btn primary" onClick={()=>edit({kind:'test',projectId:home,system:projects.length>1})}><I name="Plus"/>{projects.length>1?'New system test':'New test case'}</button></>}
    </Heading>
    <p className="intro">Find a requirement to share or adapt, and see which products a test covers.</p>
    <div className="project-cards">
      {projects.map(p=><Link key={p.id} className="panel project-card" aria-current={scope===p.id?'true':undefined}
        to={{page:'all',project:p.id,scope:scope===p.id?undefined:'project'}}>
        <ProjectMark project={p}/>
        <span><strong>{p.name}</strong><small>{state.requirements.filter(r=>inProject(r,p.id)).length} requirements · {state.tests.filter(t=>inProject(t,p.id)).length} tests</small></span>
        <span className="mono">{p.id}</span>
      </Link>)}
    </div>
    <div className="library-tools split wrap">
      <div className="row wrap library-tabs">{groups.map(([key,name,items])=>
        <button key={key} aria-pressed={key===kind} onClick={()=>setKind(key)}>{name}<span>{items.length}</span></button>)}</div>
      <label className="search-field"><I name="Search"/><input type="search" aria-label="Search project records" value={query}
        onChange={e=>setQuery(e.target.value)} placeholder="Search IDs, wording or projects…"/></label>
    </div>
    {scope&&<div className="split library-filter">
      <Link className="btn tinted sm" to={{page:'all'}}>{names.get(scope)}<I name="X" size={14}/></Link>
      <Link className="link" to={{page:'requirements',project:scope}}>Open {names.get(scope)}<I name="ArrowRight" size={14}/></Link>
    </div>}
    <div className="panel library-list">
      <div className="library-row library-header"><span>Record</span><span>Used in</span><span>Owner</span><span>Status</span><span/></div>
      {rows.map(item=><div key={item.id} className="library-row">
        <Link className="library-name" to={{item:item.id}}>
          <I name={item.steps?'FlaskConical':'NotebookText'} size={18}/>
          <span><small className="mono">{item.id} · v{item.revision}</small><strong>{item.title}</strong>
            {item.derivedFrom&&<small>Adapted from {item.derivedFrom.id}</small>}</span>
        </Link>
        <div className="library-projects">{projectIds(item).map(id=>
          <Link key={id} title={id===item.projectId?'Home project':'Shared project'} to={{page:item.steps?'tests':'requirements',project:id,item:item.id}}>{names.get(id)}</Link>)}</div>
        <Owner id={item.ownerId}/>
        <Badge plain value={item.steps?testStatus(state,item):item.status}/>
        {canEdit&&projects.length>1?<button className="btn sm" aria-label={(item.steps?'Share ':'Reuse ')+item.id}
          onClick={()=>edit({kind:'share',item})}><I name={item.steps?'Network':'GitFork'} size={14}/>{item.steps?'Share':'Reuse'}</button>:<span/>}
      </div>)}
      {!rows.length&&<Empty title="No matching records" text="Try a different project or search term.">
        <button className="link" onClick={()=>{setQuery('');setKind('all');}}>Clear search and type</button></Empty>}
    </div>
  </div>;
}
