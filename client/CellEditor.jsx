import {useLayoutEffect, useRef, useState} from 'react';
import {Field, I, useApp} from './ui.jsx';
import {AttributeInput,cleanAttributeValue} from './AttributeValues.jsx';
import {revisionAction} from './moduleView.mjs';

export function CellEditor({record,field,label,definition,options,anchor,close}) {
  const {submit,busy,toast,users}=useApp();
  const dialog=useRef(null);
  const [value,change]=useState(definition?record.attributes?.[field]:record[field]);
  const [error,fail]=useState('');
  useLayoutEffect(()=>{
    const el=dialog.current;
    el.showModal();
    const position=()=>{
      const cell=anchor.getBoundingClientRect();
      el.style.left=Math.max(8,Math.min(cell.left-1,window.innerWidth-el.offsetWidth-8))+'px';
      el.style.top=Math.max(8,Math.min(cell.top-1,window.innerHeight-el.offsetHeight-8))+'px';
    };
    const observer=new ResizeObserver(position);
    observer.observe(el);
    window.addEventListener('resize',position);
    const control=el.querySelector('input,textarea,select');
    control?.focus();
    if(control?.matches('input[type=text],input:not([type]),textarea'))control.select();
    return ()=>{observer.disconnect();window.removeEventListener('resize',position);el.close();};
  },[anchor]);
  async function save(e) {
    e.preventDefault();
    if(busy)return;
    const changes=definition?{attributes:{[field]:cleanAttributeValue(value)}}:{[field]:(value??'').trim()};
    try {
      await submit(revisionAction(record,changes));
      close();
      toast(record.id+' saved · Revision '+(record.revision+1));
    } catch(err){fail(err.message);}
  }
  const input={value:value??'',onChange:e=>change(e.target.value)};
  return <dialog ref={dialog} className={'cell-editor'+(options?' short':'')} aria-label={'Edit '+record.id+' '+label}
    onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <form onSubmit={save} onKeyDown={e=>{
      if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.requestSubmit();}
    }}>
      {definition?<AttributeInput definition={definition} value={value} onChange={change}/>:
        <Field label={label}>{field==='ownerId'?<select {...input}>
          <option value="">Unassigned</option>
          {users.filter(u=>u.active||u.id===record.ownerId).map(u=><option key={u.id} value={u.id}>{u.name}</option>)}
        </select>:options?<select {...input}>{options.map(v=><option key={v}>{v}</option>)}</select>:
          field==='title'?<input required maxLength={180} {...input}/>:<textarea rows={4} required={field==='statement'} {...input}/>}
        </Field>}
      {!!record.sharedProjectIds?.length&&<small>Updates all projects sharing this object.</small>}
      {error&&<p className="error" role="alert">{error}</p>}
      <div className="row"><small className="mono">{record.id} · v{record.revision}</small>
        <button type="button" className="btn sm ghost" onClick={close} disabled={busy}>Cancel</button>
        <button className="btn primary sm" title="Save revision (Ctrl or ⌘ + Enter)" disabled={busy}><I name="Check" size={14}/>Save</button>
      </div>
    </form>
  </dialog>;
}
