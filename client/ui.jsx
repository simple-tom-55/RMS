import { createContext, useContext, useEffect, useRef, useState, createElement } from 'react';
import { createPortal } from 'react-dom';
import icons from './icons.mjs';
import { destination, plainClick, routeHash } from './navigation.mjs';

export const App = createContext(null);
export function useApp() { return useContext(App); }
export function Link({to,href,...props}) {
  const {route,project,page,go}=useApp();
  const target=destination(route||{project:project?.id,page},to);
  return <a {...props} href={href||routeHash(target)} onClick={e=>{
    if(!plainClick(e))return;
    e.preventDefault();
    go(to);
  }}/>;
}
export const shortDate = iso => new Date(iso).toLocaleDateString('en-US', { month:'short',day:'numeric' });
export const dateTime = iso => new Date(iso).toLocaleString('en-US', { dateStyle:'medium', timeStyle:'short' });
export const roleName = role => ({ admin:'Administrator', full:'Full user', light:'Light user' }[role]);
export function I({name, size=16, ...attrs}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...attrs}>
    {(icons[name] || icons.Circle).map(([tag,props],i) => createElement(tag, {...props,key:i}))}
  </svg>;
}
export function Avatar({user,size=26}) {
  if (!user) return <span className="avatar unassigned" style={{width:size,height:size}}><I name="User" size={14}/></span>;
  const tone = [...user.id].reduce((sum,c)=>sum+c.charCodeAt(0),0)%7;
  return <span title={user.name} className={'avatar tone'+tone} style={{width:size,height:size,fontSize:Math.round(size*.39)}}>
    {user.name.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase()}</span>;
}
export function Owner({id,compact=false}) {
  const {users}=useApp();
  const user=users.find(u=>u.id===id);
  return <span className="owner"><Avatar user={user} size={24}/>{!compact && <span className="ell">{user?.name||'Unassigned'}</span>}</span>;
}
export function Field({label,hint,children}) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
export function Brand() {
  return <span className="brand" title="Requirement Management System"><img width="31" height="31" alt="" src={__MARK__}/>RMS</span>;
}
export function Modal({title, subtitle, width=560, onClose, children, drawer=false}) {
  const ref=useRef(null);
  useEffect(()=>{
    const dlg=ref.current;
    dlg.showModal();
    (dlg.querySelector('[data-initial-focus]') || dlg.querySelector('input:not([type=checkbox]):not([type=radio]),textarea') || dlg).focus();
    return ()=>dlg.close();
  },[]);
  return createPortal(<dialog className={drawer?'drawer':'modal'} ref={ref} style={{width}} aria-label={typeof title==='string'?title:'Details'}
    onCancel={e=>{e.preventDefault();onClose();}} onMouseDown={e=>{
      if (e.target===ref.current) {const r=e.target.getBoundingClientRect();
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) onClose();}
    }}>
    <div className="modal-head">
      <div><h2>{title}</h2>{subtitle && <p className="muted">{subtitle}</p>}</div>
      <button type="button" aria-label="Close" title="Close (Esc)" className="icon-btn" onClick={onClose}><I name="X" size={19}/></button>
    </div>
    <div className="modal-body">{children}</div>
  </dialog>,document.body);
}
export function Popover({trigger, children, align='right', above=false, label, className='', width=240}) {
  const [open,set]=useState(false);
  const ref=useRef(null);
  useEffect(()=>{
    if(!open) return;
    function close(e){if(!ref.current?.contains(e.target))set(false);}
    function key(e){if(e.key==='Escape')set(false);}
    document.addEventListener('pointerdown',close); document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',key);};
  },[open]);
  return <div className="pop-wrap" ref={ref}>
    <button className={className} title={label} aria-label={label} aria-expanded={open} onClick={()=>set(!open)}>{trigger}</button>
    {open && <div className={'popup '+align+(above?' above':'')} style={{width}} onClick={e=>{if(e.target.closest('[data-close]'))set(false);}}>
      {children}
    </div>}
  </div>;
}
export const statusStyle = {
  'Approved':['green','CircleCheck'], 'Draft':['slate','CircleDashed'], 'In review':['amber','Clock3'], 'Retired':['slate','Archive'],
  'Passed':['green','CircleCheck'], 'Failed':['red','CircleX'], 'Blocked':['amber','CircleMinus'], 'Stale':['purple','RefreshCw'],
  'Not run':['slate','CircleDashed'], 'Unlinked':['slate','Link2Off']
};
export function Badge({value,plain=false}) {
  const [tone,icon]=statusStyle[value]||['slate','Circle'];
  return <span className={'badge '+tone+(plain?' plain':'')}><I name={icon} size={14} strokeWidth={2.1}/>{value}</span>;
}
export function Priority({value}) {
  const n={High:3,Medium:2,Low:1}[value];
  return <span className={'priority p'+n}><span aria-hidden="true">{[1,2,3].map(i=><i key={i} style={{height:i*3+3,opacity:i<=n?1:.21}}/>)}</span>{value}</span>;
}
export function Empty({icon='List',title,text,children}) {
  return <div className="empty"><span className="empty-icon"><I name={icon} size={23}/></span><h3>{title}</h3><p className="muted">{text}</p>{children}</div>;
}
export function Heading({name,children,count}) {
  return <div className="heading"><div className="row"><h1>{name}</h1>{count!=null&&<span className="page-count">{count}</span>}</div><div className="row">{children}</div></div>;
}
export function NewButton({kind='requirement',label='New requirement',...options}) {
  const {canEdit,edit}=useApp();
  if(!canEdit) return null;
  return <button className="btn primary" onClick={()=>edit({kind,...options})}><I name="Plus" size={17}/>{label}</button>;
}
export function ExportButton() {
  const {openExport}=useApp();
  return <button className="btn" onClick={openExport}><I name="Download"/>Export</button>;
}
export function ProjectMark({project}) {
  return <span className={'project-mark art-'+project?.prefix}><svg viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="22.5" cy="9" r="3.5" fill="#ffe4b8"/>
    <path d="M0 24L12 9l7 9 5-5 8 9v10H0Z" fill="#fff" opacity=".96"/>
    <path d="M0 28L8 19l4 2 5-5 7 8 8-5v13H0Z" fill="#7881e4"/>
    <path d="M0 29L12 24l4 2 6-5 10 7v4H0Z" fill="#393e9f"/>
  </svg></span>;
}
