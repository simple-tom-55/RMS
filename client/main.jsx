import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App, useApp, Link, I, Avatar, Brand, roleName, Field, Popover, Empty, Modal } from './ui.jsx';
import { api, workspace, writeAction } from 'rms-transport';
import { sections, views, labels, readRoute, destination, routeHash, parentRoute, panelDepth } from './navigation.mjs';
import { AllProjects, ShareDialog } from './Projects.jsx';
import { inProject } from '../shared/projects.mjs';
import { Settings } from './Settings.jsx';
import { Editors } from './Editors.jsx';
import { Register, Overview, Baselines, Activity } from './Workspace.jsx';
import { Details } from './Details.jsx';
import { searchWorkspace } from './attributeView.mjs';
import { Reports } from './Reports.jsx';
import { exportData } from './exports.mjs';

const pages={all:AllProjects,overview:Overview,reports:Reports, activity:Activity, baselines:Baselines, settings:Settings};
const demo=__DEMO__;

function Login({onSuccess}) {
  const [error,setError]=useState('');
  const [pending,setPending]=useState(false);
  async function login(e) {
    e.preventDefault();
    setPending(true);
    try { await api('/api/login',Object.fromEntries(new FormData(e.target))); await onSuccess(); }
    catch(err) {setError(err.message);} finally {setPending(false);}
  }
  return <main className="login-page">
    <form className="panel stack" method="post" onSubmit={login}>
      <Brand/><h1>Sign in</h1>
      <Field label="Work email"><input name="email" type="email" required autoComplete="username"/></Field>
      <Field label="Password"><input name="password" type="password" autoComplete="current-password" required/></Field>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary" disabled={pending}>{pending?'Signing in…':'Sign in'}<I name="ArrowRight"/></button>
    </form>
  </main>;
}
function ProfileMenu({onLogout}) {
  const {user,users,switchUser}=useApp();
  return <Popover label="Account menu" className="account-button" width={230} trigger={<>
    <Avatar user={user} size={29}/><I name="ChevronDown" size={13}/></>}>
    <div className="account-label"><strong className="ell">{user.name}</strong><small>{roleName(user.role)}</small></div><hr/>
    {demo&&<><div className="eyebrow">Try a demo role</div>{users.slice(0,3).map(u=>
      <button className="option" key={u.id} data-close onClick={()=>switchUser(u.id)}><Avatar user={u} size={23}/>{roleName(u.role)}{u.id===user.id&&<I name="Check"/>}</button>)}<hr/></>}
    <Link className="option" data-close to={{page:'settings',section:'account'}}><I name="Settings"/>Account settings</Link>
    {!demo&&<button className="option" data-close onClick={onLogout}><I name="LogOut"/>Sign out</button>}
  </Popover>;
}
function ProjectFolder({folder}) {
  const {project,page}=useApp();
  const current=folder===project&&page!=='all'&&page!=='settings';
  const [open,setOpen]=useState(current);
  useEffect(()=>{if(current)setOpen(true);},[current,page]);
  return <div className="tree-folder">
    <div className="folder-row">
      <button aria-expanded={open} aria-label={(open?'Collapse ':'Expand ')+folder.name} onClick={()=>setOpen(!open)}>
        <I name={open?'ChevronDown':'ChevronRight'} size={14}/>
      </button>
      <Link className="ell" title={folder.name+' overview'} to={{page:'overview',project:folder.id}} aria-current={current&&page==='overview'?'page':undefined}>
        <I name={open?'FolderOpen':'Folder'} size={17}/><span className="ell">{folder.name}</span>
      </Link>
    </div>
    {open&&<div className="tree-children">{sections.slice(1).map(([id,icon,label])=>
      <Link className={'tree-link nav-'+id} key={id} to={{page:id,project:folder.id}} aria-current={current&&page===id?'page':undefined}>
        <I name={icon} size={16}/>{label}</Link>)}</div>}
  </div>;
}
function Sidebar({setOutline}) {
  const {page,project,state,canEdit,edit}=useApp();
  const row=([id,icon,label])=><Link className="tree-link" key={id} aria-current={page===id?'page':undefined} to={{page:id}}>
    <I name={icon} size={16}/>{label}</Link>;
  return <aside className="sidebar">
    <div className="explorer-head"><strong>Explorer</strong>
      {canEdit&&<button className="icon-btn" title="New project" aria-label="New project" onClick={()=>edit({kind:'project'})}><I name="FolderPlus" size={17}/></button>}
    </div>
    <nav aria-label="Workspace">
      {project&&row(['all','Network','All projects'])}
      {state.projects.map(p=><ProjectFolder key={p.id} folder={p}/>)}
      {project&&<details className="quick-views" open>
        <summary><I name="ChevronRight" size={13}/>Quick views</summary>
        {views.map(row)}
      </details>}
    </nav>
    <div className="outline-slot" ref={setOutline}/>
    <div className="explorer-foot">{row(['settings','Settings','Settings'])}</div>
  </aside>;
}
function Search({close}) {
  const [q,setQ]=useState('');
  const {state,project,page,go}=useApp();
  const matches=searchWorkspace(state,q);
  function result(item){
    if(item.runIds)return {project:item.projectId,report:item.id};
    const target={item:item.id,tab:item.matchedRun?'runs':'details'};
    return page==='all'||inProject(item,project?.id)?target:{...target,project:item.projectId,page:item.steps?'tests':'requirements'};
  }
  return <Modal title="Search all projects" onClose={close}>
    <label className="search-field"><I name="Search"/><input type="search" aria-label="Search all projects" placeholder="Search by ID, wording, attribute or evidence…" value={q} onKeyDown={e=>{if(e.key==='Enter'&&matches.length)go(result(matches[0]));}} onChange={e=>setQ(e.target.value)}/></label>
    <div className="search-results">{matches.map(item=><Link key={item.id} className="option" to={result(item)}>
      <I name={item.runIds?'FileCheck2':item.steps?'FlaskConical':'NotebookText'}/><span className="mono">{item.id}</span><span className="ell">{item.title}</span>{item.matchedRun&&<small className="mono">{item.matchedRun}</small>}
    </Link>)}{!matches.length&&<p className="muted">No matching requirements, tests or reports.</p>}</div>
  </Modal>;
}
function Export({close}) {
  const {state,project,users,toast}=useApp();
  const options=[
    ['xlsx','FileSpreadsheet','Excel workbook','Requirements, trace links, test cases, results and revision history'],
    ['pdf','FileText','Specification · Print / Save as PDF','A formatted document with test procedures and coverage'],
    ['csv','Table2','Requirements CSV','One row per requirement with custom attributes, test links and results'],
    ['json','FileJson','Workspace JSON','All projects, members, revisions, comments, runs, baselines, reports and attached files. Credentials excluded.'],
  ];
  return <Modal title="Export data" subtitle={'Exports include the full '+project.name+' project, regardless of active filters.'} onClose={close}>
    {options.map(([format,icon,label,note])=><div key={format}>
      {format==='json'&&<div className="eyebrow">Entire workspace</div>}
      <button className="export-option" onClick={()=>{
        close();
        setTimeout(()=>{try{exportData(format,state,project.id,users);}catch(err){toast(err.message);}},80);
      }}><I name={icon} size={22}/><span><strong>{label}</strong><small>{note}</small></span><I name="Download"/></button>
    </div>)}
  </Modal>;
}
function Guide({close,reset,demoMode}) {
  const {switchUser,users,volatile}=useApp();
  const [confirm,setConfirm]=useState(false);
  return <Modal title={demoMode?'Offline demo':'Workspace guide'} onClose={close}>
    <div className="stack guide">
      <p><strong>Inside a module</strong>, use the outline to jump to a section. Click a title or ID to inspect it. Use the Links column to connect tests. Drag a header edge to resize a column.</p>
      <p>Use arrow keys to move between cells. Double-click text or press <strong>F2</strong> to edit. Press <strong>Ctrl or ⌘ + Enter</strong> to save and <strong>Esc</strong> to cancel. Changes to shared objects apply in all their projects.</p>
      {demoMode?<><p>Explore three fictional projects. Changes {volatile?'last until this tab closes':'are saved in this browser on this device'}. Use sample data only.</p>
        <div className="row wrap">{users.slice(0,3).map(u=><button className="btn" key={u.id} onClick={()=>{close();switchUser(u.id);}}><Avatar user={u} size={22}/>{roleName(u.role)}</button>)}</div>
        <p>Start with <Link className="link" to={{page:'requirements',project:'ATL',item:'ATL-001'}}>ATL-001</Link>. Review its discussion and revisions. In Atlas, open <Link className="link" to={{page:'trace',project:'ATL'}}>Traceability</Link> to compare each parent with its children and their test results.</p>
        <p>Use <strong>Requirements → Attributes</strong> to explore the six Atlas fields. Search for <strong>TM-014</strong> to find requirements that share a memo. The example links are fictional.</p>
        <p>For a clean presentation, reset all projects and accounts to the sample data.</p>
        <button className="btn danger" onClick={()=>{if(!confirm)return setConfirm(true);reset();}}><I name="RotateCcw"/>{confirm?'Confirm reset and discard demo changes':'Reset demo'}</button>
      </>:<>
        <p>In <Link className="link" to={{page:'all'}}>All projects</Link>, choose Reuse to share one requirement or adapt its wording as an independent draft. A system test can link requirements from several projects.</p>
        <p>Open a project folder in the explorer to switch products. Select its name for an overview. Each project has its own prefix for permanent requirement and test IDs.</p>
        <p><strong>Requirements</strong> can be Level 1 parents or Level 2 children. Each child has one parent in this project. Changing the parent preserves the ID and creates a revision. Every member can comment.</p>
        <p>Choose <strong>Requirements → Attributes</strong> to define project fields. Fill them in on a requirement or use <strong>Set values</strong> to update several together. In either view, choose <strong>Columns</strong> to display them.</p>
        <p><strong>Traceability</strong> groups children under each parent. Search for a child to see it alongside its parent. Level 2 coverage counts children with a linked test. Each result applies only to the tested revisions.</p>
        <p><strong>Baselines</strong> capture a project at a point in time. Export a workbook for review or a JSON archive for migration.</p>
        <p className="muted">Press ⌘ K or Ctrl K to search across projects. Esc closes a panel.</p>
        <Link className="btn" to={{page:'settings'}}>View members and roles</Link>
      </>}
      <p>Use <strong>Test cases → Attributes</strong> to set up fields for procedures and individual results. {demoMode&&<>Open <Link className="link" to={{page:'tests',project:'ATL',item:'ATL-T003',tab:'runs'}}>ATL-T003</Link> for an example. </>}Search across projects by execution ID to find prior runs.</p>
      <p><Link className="link" to={{page:'reports'}}>Test reports</Link> brings the exact requirement revisions into a report when you select runs. Add notes and files, then export Word, PDF or an Evidence ZIP with the originals.</p>
    </div>
  </Modal>;
}
function TopBar({toggle,popup,refresh,onLogout}) {
  const {project,page}=useApp();
  return <header className="topbar">
    <Link className="app-home" to={{page:'all'}}><Brand/></Link>
    <button className="icon-btn" title="Toggle navigation" aria-label="Toggle navigation" onClick={toggle}><I name="PanelLeft" size={18}/></button>
    <div className="crumbs">{page!=='all'&&<><Link className="root-crumb" to={{page:'all'}}>Workspace</Link><I name="ChevronRight" size={13}/></>}{project&&page!=='settings'&&page!=='all'&&<><Link className="ell" to={{page:'overview'}}>{project.name}</Link><I name="ChevronRight" size={14}/></>}<strong>{labels[page]}</strong></div>
    <div className="top-right">
      <button className="quick-search" title="Search all projects" aria-label="Search all projects" onClick={()=>popup('search')}><I name="Search" size={16}/><span>Search workspace</span><kbd>{/Mac/.test(globalThis.navigator?.platform)?'⌘ K':'Ctrl K'}</kbd></button>
      {demo?<button className="demo-key" onClick={()=>popup('demo')}><I name="Laptop" size={15}/>Offline demo</button>:
        <button className="icon-btn" title="Refresh workspace" aria-label="Refresh workspace" onClick={refresh}><I name="RefreshCw"/></button>}
      <button className="icon-btn" title="Workspace guide" aria-label="Workspace guide" onClick={()=>popup('guide')}><I name="CircleHelp" size={18}/></button>
      <ProfileMenu onLogout={onLogout}/>
    </div>
  </header>;
}
export function Root({initialSession=null}={}) {
  const [session,setSession]=useState(initialSession), [err,error]=useState('');
  const [hash,setHash]=useState(()=>globalThis.location?.hash||'');
  const route=session?.state?readRoute(hash,session.state,demo):{page:'requirements'};
  const {page,section,report,revision,item,tab,attributes}=route;
  const [editor,edit]=useState(null), [modal,popup]=useState(null);
  const [outline,setOutline]=useState(null);
  const [startRun,setStartRun]=useState(null);
  const canLeave=useRef(null);
  const [narrow,collapse]=useState(false), [mobile,setMobile]=useState(false);
  const [busy,lock]=useState(false),[notice,notify]=useState(''), timer=useRef();
  const pageKey=page==='all'?'all':[route.project,page,section,report,revision,startRun].join('/');
  function toast(msg){clearTimeout(timer.current);notify(msg);timer.current=setTimeout(()=>notify(''),3700);}
  async function reload(options){const fresh=await workspace(options);setSession(fresh);error('');return fresh;}
  function start(){reload().catch(e=>error(e.message));}
  function dismiss(){popup(null);edit(null);setMobile(false);setStartRun(null);}
  function go(to){
    const next=destination(route,to);
    const href=routeHash(next);
    if(href!==routeHash(route)){
      const depth=panelDepth(route,next,history.state?.rmsDepth);
      history.pushState({rmsDepth:depth},'',href);
      setHash(href);
    }
    dismiss();
    if(to.startRun)setStartRun(to.startRun);
  }
  function replace(href){
    history.replaceState(null,'',href||'#');
    setHash(href);
    dismiss();
  }
  function closePanel(){
    const depth=history.state?.rmsDepth;
    if(depth)history.go(-depth);
    else replace(routeHash(parentRoute(route)));
  }
  function signOut(){replace('');setSession({user:null});}
  useEffect(()=>{
    start();
    window.addEventListener('session-expired',signOut);
    function shortcut(e){if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){e.preventDefault();popup('search');}}
    window.addEventListener('keydown',shortcut);
    return ()=>{window.removeEventListener('session-expired',signOut);window.removeEventListener('keydown',shortcut);};
  },[]);
  useEffect(()=>{document.title=(labels[page]||'Workspace')+(demo?' · RMS Modules':' · RMS');},[page]);
  useEffect(()=>{document.querySelector('.main')?.scrollTo(0,0);},[pageKey]);
  useEffect(()=>{if(route.error)toast(route.error);},[hash,route.error]);
  useEffect(()=>{
    // Back, Forward and pasted fragments all restore the same view as a fresh load.
    function followLink(){
      if(canLeave.current&&!canLeave.current()){
        history.pushState(null,'',hash||'#');
        return;
      }
      dismiss();
      setHash(window.location.hash);
    }
    window.addEventListener('hashchange',followLink);
    return ()=>window.removeEventListener('hashchange',followLink);
  },[hash]);
  if(err) return <div className="login-page"><div className="panel stack"><Brand/><p className="error">{err}</p><button className="btn" onClick={start}>Try again</button></div></div>;
  if(!session) return <div className="login-page">Opening RMS…</div>;
  if(!session.user)return <Login onSuccess={()=>{dismiss();return reload();}}/>;
  const {state,user}=session;
  const project=state.projects.find(p=>p.id===route.project)||state.projects[0];
  const canEdit=user.role!=='light';
  const Page=pages[page]||Register;
  async function submit(action) {
    if(busy) throw Error('A change is already being saved.');
    lock(true);
    try{
      const next=await writeAction(action,session);
      setSession(s=>({...s,state:next}));
      return next;
    } finally {lock(false);}
  }
  function saved(item){
    const {kind}=editor;
    edit(null);setMobile(false);
    if(kind==='project')go({page:'requirements',project:item.id});
    else if(kind==='baseline')go({page:'baselines'});
    else if(kind==='run')go({item:item.testId,tab:'runs'});
    else if(editor.source)go({page:'requirements',project:item.projectId,item:item.id});
    else go({item:item.id});
    toast(kind==='run'?'Test result recorded':kind==='baseline'?'Baseline captured':kind==='project'?'Project created':item.id+' saved · Revision '+item.revision);
  }
  async function switchUser(userId){
    try{const {user}=await reload({userId});dismiss();toast('Viewing as '+user.name+' · '+roleName(user.role));}
    catch(e){toast(e.message);}
  }
  async function reset(){
    try{await reload({reset:true});replace('');toast('Sample projects restored');}catch(e){toast(e.message);}
  }
  const sheet=Page===Register&&!!project;
  const value={...session,outline,navigateFromOutline:()=>setMobile(false),project,isDemo:demo,canEdit,isAdmin:user.role==='admin',busy,submit,api,reload,toast,
    openExport:()=>popup('export'),switchUser,edit,page,route,go,closePanel,canLeave};
  const close=()=>popup(null);
  return <App.Provider value={value}>
    <div className={'shell'+(narrow?' collapsed':'')+(mobile?' mobile-open':'')}>
      {mobile&&<button className="nav-scrim" aria-label="Close navigation" onClick={()=>setMobile(false)}/>}
      <TopBar toggle={()=>window.matchMedia('(max-width: 840px)').matches?setMobile(!mobile):collapse(!narrow)} popup={popup}
        onLogout={async()=>{try{await api('/api/logout',{});signOut();}catch(e){toast(e.message);}}}
        refresh={()=>reload().then(()=>toast('Workspace refreshed')).catch(e=>toast(e.message))}/>
      <div className="work-area">
      <Sidebar setOutline={setOutline}/>
      <main className={'main'+(sheet?' sheet-main':'')}>
        <div className="page" key={pageKey}>
          {project||page==='settings'?<Page section={page==='reports'?{reportId:report,revision,startRun}:section} openAttributes={attributes}/>:
            <Empty icon="FolderPlus" title="Your first project" text={canEdit?'Give this product a name and a short prefix for its requirement IDs.':'A full user can create the first project.'}>
              {canEdit&&<button className="btn primary" onClick={()=>edit({kind:'project'})}><I name="Plus"/>New project</button>}</Empty>}
        </div>
      </main>
      {item&&<Details key={item} id={item} tab={tab} close={closePanel} dock={sheet}/>}
      </div>
    </div>
    {editor?.kind==='share'?<ShareDialog item={editor.item} close={()=>edit(null)}/>:editor&&<Editors editor={editor} onClose={()=>edit(null)} onSaved={saved}/>}
    {modal==='search'&&<Search close={close}/>}
    {modal==='export'&&<Export close={close}/>}
    {(modal==='guide'||modal==='demo')&&<Guide close={close} reset={reset} demoMode={modal==='demo'}/>}
    {notice&&<div role="status" className="toast">{notice}</div>}
  </App.Provider>;
}
if (typeof document !== 'undefined') createRoot(document.getElementById('root')).render(<Root/>);
