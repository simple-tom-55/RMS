import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App, useApp, I, Avatar, Brand, roleName, Field, Popover, Empty, Modal } from './ui.jsx';
import { api, workspace, writeAction } from 'rms-transport';
import { Settings } from './Settings.jsx';
import { Editors } from './Editors.jsx';
import { Register, Overview, Baselines, Activity } from './Workspace.jsx';
import { Details } from './Details.jsx';
import { searchWorkspace } from './attributeView.mjs';
import { Reports } from './Reports.jsx';
import { exportData } from './exports.mjs';

const sections = [
  ['overview','LayoutDashboard','Overview'],['requirements','NotebookText','Requirements'],
  ['trace','Workflow','Traceability'],['tests','FlaskConical','Test cases'],
  ['reports','FileCheck2','Test reports'],['baselines','Layers','Baselines'],['activity','History','Activity'],
];
const views=[['mine','UserRound','Assigned to me'],['review','Clock3','In review'],['gap','Link2Off','Missing tests']];
const labels=Object.fromEntries([...sections,...views,['settings','','Settings']].map(([id,,title])=>[id,title]));
const pages={overview:Overview,reports:Reports, activity:Activity, baselines:Baselines, settings:Settings};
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
function ProjectMark({project}) {
  return <span className={'project-mark art-'+project?.prefix}><svg viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="22.5" cy="9" r="3.5" fill="#ffe4b8"/>
    <path d="M0 24L12 9l7 9 5-5 8 9v10H0Z" fill="#fff" opacity=".96"/>
    <path d="M0 28L8 19l4 2 5-5 7 8 8-5v13H0Z" fill="#7881e4"/>
    <path d="M0 29L12 24l4 2 6-5 10 7v4H0Z" fill="#393e9f"/>
  </svg></span>;
}
function ProfileMenu({onLogout}) {
  const {user,users,switchUser,go}=useApp();
  return <Popover align="left" above label="Account menu" className="profile" width={212} trigger={<>
    <Avatar user={user} size={32}/><span className="profile-text"><strong className="ell">{user.name}</strong><small>{roleName(user.role)}</small></span><I name="ChevronsUpDown" size={15}/></>}>
    {demo&&<><div className="eyebrow">Try a demo role</div>{users.slice(0,3).map(u=>
      <button className="option" key={u.id} data-close onClick={()=>switchUser(u.id)}><Avatar user={u} size={23}/>{roleName(u.role)}{u.id===user.id&&<I name="Check"/>}</button>)}<hr/></>}
    <button className="option" data-close onClick={()=>go('settings','account')}><I name="Settings"/>Account settings</button>
    {!demo&&<button className="option" data-close onClick={onLogout}><I name="LogOut"/>Sign out</button>}
  </Popover>;
}
function Sidebar({onLogout}) {
  const {page,go,project,state,choose,canEdit,edit}=useApp();
  const row=([id,icon,label])=><button className="nav-item" key={id} aria-current={page===id?'page':undefined} onClick={()=>go(id)}>
    <I name={icon} size={17.5}/>{label}</button>;
  return <aside className="sidebar">
    <div className="logo-line"><Brand/></div>
    <nav aria-label="Workspace">
      <Popover align="left" label="Switch project" className="project-pick" width={205}
        trigger={<><ProjectMark project={project}/><span className="ell">{project?.name||'Projects'}</span><I name="ChevronsUpDown" size={15}/></>}>
        <div className="eyebrow">Projects</div>
        {state.projects.map(p=><button data-close key={p.id} className="option" onClick={()=>choose(p.id)}><ProjectMark project={p}/><span className="ell">{p.name}</span>{project?.id===p.id&&<I name="Check"/>}</button>)}
        {canEdit&&<><hr/><button className="option" data-close onClick={()=>edit({kind:'project'})}><I name="Plus"/>New project</button></>}
      </Popover>
      {project&&<><div className="eyebrow">Workspace</div>{sections.map(row)}
        <div className="eyebrow">Quick views</div>{views.map(row)}</>}
    </nav>
    <div className="nav-bottom">{row(['settings','Settings','Settings'])}<ProfileMenu onLogout={onLogout}/></div>
  </aside>;
}
function Search({close}) {
  const [q,setQ]=useState('');
  const {state,openItem}=useApp();
  const matches=searchWorkspace(state,q);
  function open(item){if(item){close();openItem(item.id,item.matchedRun?'runs':'details');}}
  return <Modal title="Search all projects" onClose={close}>
    <label className="search-field"><I name="Search"/><input type="search" aria-label="Search all projects" placeholder="Search by ID, wording, attribute or evidence…" value={q} onKeyDown={e=>{if(e.key==='Enter')open(matches[0]);}} onChange={e=>setQ(e.target.value)}/></label>
    <div className="search-results">{matches.map(item=><button key={item.id} className="option" onClick={()=>open(item)}>
      <I name={item.runIds?'FileCheck2':item.steps?'FlaskConical':'NotebookText'}/><span className="mono">{item.id}</span><span className="ell">{item.title}</span>{item.matchedRun&&<small className="mono">{item.matchedRun}</small>}
    </button>)}{!matches.length&&<p className="muted">No matching requirements, tests or reports.</p>}</div>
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
  const {openItem,go,switchUser,users,volatile}=useApp();
  const [confirm,setConfirm]=useState(false);
  return <Modal title={demoMode?'Offline demo':'Workspace guide'} onClose={close}>
    <div className="stack guide">
      {demoMode?<><p>Explore three fictional projects. Changes {volatile?'last until this tab closes':'are saved in this browser on this device'}. Use sample data only.</p>
        <div className="row wrap">{users.slice(0,3).map(u=><button className="btn" key={u.id} onClick={()=>{close();switchUser(u.id);}}><Avatar user={u} size={22}/>{roleName(u.role)}</button>)}</div>
        <p>Start with <button className="link" onClick={()=>{close();openItem('ATL-001');}}>ATL-001</button>. Review its discussion and revisions. In Atlas, open <button className="link" onClick={()=>go('trace')}>Traceability</button> to compare each parent with its children and their test results.</p>
        <p>Use <strong>Requirements → Attributes</strong> to explore the six Atlas fields. Search for <strong>TM-014</strong> to find requirements that share a memo. The example links are fictional.</p>
        <p>For a clean presentation, reset all projects and accounts to the sample data.</p>
        <button className="btn danger" onClick={()=>{if(!confirm)return setConfirm(true);reset();}}><I name="RotateCcw"/>{confirm?'Confirm reset and discard demo changes':'Reset demo'}</button>
      </>:<>
        <p>Use the project picker to switch products. Each project has its own prefix for permanent requirement and test IDs.</p>
        <p><strong>Requirements</strong> can be Level 1 parents or Level 2 children. Each child has one parent in this project. Changing the parent preserves the ID and creates a revision. Every member can comment.</p>
        <p>Choose <strong>Requirements → Attributes</strong> to define project fields. Fill them in on a requirement or use <strong>Set values</strong> to update several together. In either view, choose <strong>Columns</strong> to display them.</p>
        <p><strong>Traceability</strong> groups children under each parent. Search for a child to see it alongside its parent. Level 2 coverage counts children with a linked test. Each result applies only to the tested revisions.</p>
        <p><strong>Baselines</strong> capture a project at a point in time. Export a workbook for review or a JSON archive for migration.</p>
        <p className="muted">Press ⌘ K or Ctrl K to search across projects. Esc closes a panel.</p>
        <button className="btn" onClick={()=>{close();go('settings','members');}}>View members and roles</button>
      </>}
      <p>Use <strong>Test cases → Attributes</strong> to set up fields for procedures and individual results. {demoMode&&<>Open <button className="link" onClick={()=>{close();openItem('ATL-T003','runs');}}>ATL-T003</button> for an example. </>}Search across projects by execution ID to find prior runs.</p>
      <p><button className="link" onClick={()=>go('reports')}>Test reports</button> brings the exact requirement revisions into a report when you select runs. Add notes and files, then export Word, PDF or an Evidence ZIP with the originals.</p>
    </div>
  </Modal>;
}
function TopBar({toggle,popup,refresh}) {
  const {project,page,go}=useApp();
  return <header className="topbar">
    <button className="icon-btn" title="Toggle navigation" aria-label="Toggle navigation" onClick={toggle}><I name="PanelLeft" size={18}/></button>
    <div className="crumbs">{project&&page!=='settings'&&<><button className="ell" onClick={()=>go('overview')}>{project.name}</button><I name="ChevronRight" size={14}/></>}<strong>{labels[page]}</strong></div>
    <div className="top-right">
      <button className="quick-search" title="Search all projects" aria-label="Search all projects" onClick={()=>popup('search')}><I name="Search" size={16}/><span>Search…</span><kbd>{/Mac/.test(navigator.platform)?'⌘ K':'Ctrl K'}</kbd></button>
      {demo?<button className="demo-key" onClick={()=>popup('demo')}><I name="Laptop" size={15}/>Offline demo</button>:
        <button className="icon-btn" title="Refresh workspace" aria-label="Refresh workspace" onClick={refresh}><I name="RefreshCw"/></button>}
      <button className="icon-btn" title="Workspace guide" aria-label="Workspace guide" onClick={()=>popup('guide')}><I name="CircleHelp" size={19}/></button>
    </div>
  </header>;
}
export function Root({initialSession=null}={}) {
  const [session,setSession]=useState(initialSession), [err,error]=useState('');
  const [shortcut]=useState(()=>demo?globalThis.location?.hash:'');
  const [projectId,projectTo]=useState(''), [page,pageTo]=useState(()=>({'#trace':'trace','#results':'tests','#reports':'reports'})[shortcut]||'requirements');
  const [section,setSection]=useState(()=>shortcut==='#reports'?{reportId:'ATL-R001'}:'members');
  const [editor,edit]=useState(null), [detail,inspect]=useState(()=>shortcut==='#results'?{id:'ATL-T003',tab:'runs'}:null), [modal,popup]=useState(null);
  const [narrow,collapse]=useState(false), [mobile,setMobile]=useState(false);
  const [busy,lock]=useState(false),[notice,notify]=useState(''), timer=useRef();
  const [resetKey,invalidate]=useState(0);
  function toast(msg){clearTimeout(timer.current);notify(msg);timer.current=setTimeout(()=>notify(''),3700);}
  async function reload(options){const fresh=await workspace(options);setSession(fresh);error('');return fresh;}
  function start(){reload().catch(e=>error(e.message));}
  function dismiss(){inspect(null);popup(null);edit(null);setMobile(false);}
  function go(next,tab='members'){
    dismiss();pageTo(next);setSection(tab);invalidate(n=>n+1);
    document.querySelector('.main')?.scrollTo(0,0);
  }
  function choose(id){projectTo(id);go('requirements');}
  function signOut(){dismiss();setSession({user:null});pageTo('requirements');projectTo('');}
  useEffect(()=>{
    start();
    window.addEventListener('session-expired',signOut);
    function shortcut(e){if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){e.preventDefault();popup('search');}}
    window.addEventListener('keydown',shortcut);
    return ()=>{window.removeEventListener('session-expired',signOut);window.removeEventListener('keydown',shortcut);};
  },[]);
  useEffect(()=>{document.title=(labels[page]||'Workspace')+' · RMS';},[page]);
  useEffect(()=>{
    if(!session?.user||demo)return;
    function followLink(){
      const params=new URLSearchParams(window.location.hash.slice(1));
      const reportId=params.get('report');
      if(reportId) {
        const report=session.state.reports?.find(r=>r.id===reportId);
        if(report) {
          projectTo(report.projectId);
          go('reports',{reportId,revision:params.has('revision')?Number(params.get('revision')):undefined});
        } else toast('That report is unavailable.');
        history.replaceState(null,'',window.location.pathname);
        return;
      }
      const id=params.get('item');
      if(!id)return;
      const item=[...session.state.requirements,...session.state.tests].find(record=>record.id===id);
      if(item) {
        projectTo(item.projectId);
        go(item.steps?'tests':'requirements');
        inspect({id,tab:'details'});
      } else toast('That record is unavailable.');
      history.replaceState(null,'',window.location.pathname);
    }
    followLink();
    window.addEventListener('hashchange',followLink);
    return ()=>window.removeEventListener('hashchange',followLink);
  },[session]);
  if(err) return <div className="login-page"><div className="panel stack"><Brand/><p className="error">{err}</p><button className="btn" onClick={start}>Try again</button></div></div>;
  if(!session) return <div className="login-page">Opening RMS…</div>;
  if(!session.user)return <Login onSuccess={()=>{dismiss();return reload();}}/>;
  const {state,user}=session;
  const project=state.projects.find(p=>p.id===projectId)||state.projects[0];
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
  function openItem(id,tab='details'){
    const report=state.reports?.find(r=>r.id===id);
    if(report) {projectTo(report.projectId);go('reports',{reportId:id});return;}
    const item=state.requirements.find(r=>r.id===id)||state.tests.find(t=>t.id===id);
    if(item&&item.projectId!==project?.id){projectTo(item.projectId);go(item.steps?'tests':'requirements');}
    inspect({id,tab});
  }
  function saved(item){
    const {kind}=editor;
    edit(null);setMobile(false);
    if(kind==='project')choose(item.id);
    else if(kind==='baseline')go('baselines');
    else if(kind==='run')openItem(item.testId,'runs');
    else openItem(item.id);
    toast(kind==='run'?'Test result recorded':kind==='baseline'?'Baseline captured':kind==='project'?'Project created':item.id+' saved · Revision '+item.revision);
  }
  async function switchUser(userId){
    try{const {user}=await reload({userId});dismiss();toast('Viewing as '+user.name+' · '+roleName(user.role));}
    catch(e){toast(e.message);}
  }
  async function reset(){
    try{await reload({reset:true});choose('');toast('Sample projects restored');}catch(e){toast(e.message);}
  }
  const value={...session,project,isDemo:demo,canEdit,isAdmin:user.role==='admin',busy,submit,api,reload,toast,
    openExport:()=>popup('export'),switchUser,openItem,edit,page,go,choose};
  const close=()=>popup(null);
  return <App.Provider value={value}>
    <div className={'shell'+(narrow?' collapsed':'')+(mobile?' mobile-open':'')}>
      {mobile&&<button className="nav-scrim" aria-label="Close navigation" onClick={()=>setMobile(false)}/>}
      <Sidebar onLogout={async()=>{try{await api('/api/logout',{});signOut();}catch(e){toast(e.message);}}}/>
      <main className="main">
        <TopBar toggle={()=>window.matchMedia('(max-width: 840px)').matches?setMobile(!mobile):collapse(!narrow)} popup={popup}
          refresh={()=>reload().then(()=>toast('Workspace refreshed')).catch(e=>toast(e.message))}/>
        <div className="page" key={resetKey}>
          {project||page==='settings'?<Page section={section} onSection={setSection} openAttributes={shortcut==='#attributes'&&resetKey===0}/>:
            <Empty icon="FolderPlus" title="Your first project" text={canEdit?'Give this product a name and a short prefix for its requirement IDs.':'A full user can create the first project.'}>
              {canEdit&&<button className="btn primary" onClick={()=>edit({kind:'project'})}><I name="Plus"/>New project</button>}</Empty>}
        </div>
      </main>
    </div>
    {detail&&<Details key={detail.id+detail.tab} {...detail} close={()=>inspect(null)}/>}
    {editor&&<Editors editor={editor} onClose={()=>edit(null)} onSaved={saved}/>}
    {modal==='search'&&<Search close={close}/>}
    {modal==='export'&&<Export close={close}/>}
    {(modal==='guide'||modal==='demo')&&<Guide close={close} reset={reset} demoMode={modal==='demo'}/>}
    {notice&&<div role="status" className="toast">{notice}</div>}
  </App.Provider>;
}
if (typeof document !== 'undefined') createRoot(document.getElementById('root')).render(<Root/>);
