import {useState} from 'react';
import {useApp, I, Modal, Field, Empty, dateTime} from './ui.jsx';
import {AttributeInput, AttributeValue, cleanAttributeValue} from './AttributeValues.jsx';
import {attributeText, definitionsFor} from '../shared/attributes.mjs';
import {activeAttributes, types, definitionChanges} from './attributeView.mjs';

function TypeIcon({kind}) {
  return <span className={'attr-symbol attr-'+kind}><I name={types[kind].icon} size={17}/></span>;
}

function ChangeLog({project,scope}) {
  const {state,users}=useApp();
  const changes=definitionChanges(state,project,scope);
  const describe=def=><div className="attr-description">
    <strong>{def.name}</strong> · {types[def.kind].label}{def.archived?' · Archived':''}
    {!!def.options?.length&&<p>{def.options.map(o=>o.label).join(' · ')}</p>}
  </div>;
  if(!changes.length) return <Empty icon="History" title="No attribute changes yet"/>;
  return <div className="attr-log">{changes.map(({definition,prior,action,createdAt,authorId,revision})=>
    <details key={definition.id+'-'+revision}>
      <summary>{users.find(u=>u.id===authorId)?.name} {action} <strong>{definition.name}</strong>
        <small>{dateTime(createdAt)}</small></summary>
      {prior&&<div><small>Before</small>{describe(prior)}</div>}
      <div><small>{prior?'After':'Created'}</small>{describe(definition)}</div>
    </details>)}</div>;
}

function usage(items,def,optionId) {
  return items.filter(r=>{
    const value=r.attributes?.[def.id];
    if(!optionId) return !!value?.length;
    return Array.isArray(value)?value.includes(optionId):value===optionId;
  }).length;
}

function DefinitionForm({definition,items,save,back,pending,scope}) {
  const [name,rename]=useState(definition?.name||'');
  const [kind,choose]=useState(definition?.kind||'text');
  const [options,setOptions]=useState(definition?.options?.length?definition.options:[{label:''},{label:''}]);
  const choices=kind==='single'||kind==='multi';
  const update=(i,value)=>setOptions(options.map((option,n)=>n===i?{...option,label:value}:option));
  const move=(i,direction)=>{
    const copy=options.slice();
    copy.splice(i+direction,0,...copy.splice(i,1));
    setOptions(copy);
  };
  function submit(event) {
    event.preventDefault();
    save({type:'saveAttribute',id:definition?.id,data:{name,kind,options:choices?options:[],archived:false}});
  }
  return <form onSubmit={submit}>
    <div className="stack">
      <Field label="Attribute name">
        <input required maxLength={80} placeholder={scope==='run'?'For example, Pipeline artifact':scope==='test'?'For example, Test environment':'For example, SharePoint memo'} value={name} onChange={e=>rename(e.target.value)}/>
      </Field>
      {definition?<div className="row attr-type-fixed"><TypeIcon kind={kind}/><div>
        <strong>{types[kind].label}</strong><small>To use a different field type, create a new attribute.</small>
      </div></div>:<fieldset className="attr-types">
        <legend>Field type</legend>
        <div>{Object.entries(types).map(([key,type])=>
          <label key={key}>
            <input type="radio" name="kind" checked={kind===key} onChange={()=>choose(key)} value={key}/>
            <TypeIcon kind={key}/><span>{type.label}<small>{type.hint}</small></span>
          </label>)}</div>
      </fieldset>}
      {kind==='url'&&<p className="attr-hint">Use a web link or an S3 location. For GitLab files, a link pinned to a commit keeps pointing to the same revision.</p>}
      {choices&&<div className="attr-options">
        <div className="split"><strong>Choices</strong><span className="small muted">{options.length} / 100</span></div>
        {options.map((option,i)=>{
          const count=scope!=='run'&&option.id?usage(items,definition,option.id):0;
          return <div key={option.id||i} className="row">
            <input required aria-label={'Choice '+(i+1)} placeholder={'Choice '+(i+1)} maxLength={100} value={option.label}
              onChange={e=>update(i,e.target.value)}/>
            {!!count&&<small title="Records using this choice">{count} in use</small>}
            <button className="icon-btn" type="button" aria-label={'Move choice '+(i+1)+' up'} disabled={!i} onClick={()=>move(i,-1)}><I name="ArrowUp"/></button>
            <button className="icon-btn" type="button" aria-label={'Move choice '+(i+1)+' down'} disabled={i===options.length-1} onClick={()=>move(i,1)}><I name="ArrowDown"/></button>
            <button className="icon-btn" type="button" aria-label={'Remove choice '+(i+1)} disabled={!!count||options.length===1}
              title={count?'Reassign the existing values before removing this choice.':'Remove choice'}
              onClick={()=>setOptions(options.filter((_,index)=>index!==i))}><I name="X"/></button>
          </div>;
        })}
        <button type="button" className="link" disabled={options.length>=100} onClick={()=>setOptions([...options,{label:''}])}><I name="Plus"/>Add choice</button>
        {definition&&<small>{scope==='run'?'Earlier results keep their original choices and labels.':'Renaming a choice updates current values. Reassign any values before removing a choice.'}</small>}
      </div>}
      <div className="attr-footer">
        <button className="btn" type="button" onClick={back}>Cancel</button>
        <button className="btn primary" disabled={pending}>{definition?'Save changes':'Create attribute'}</button>
      </div>
    </div>
  </form>;
}

function BulkForm({definition:field,items,save,back,pending,scope}) {
  const noun=scope==='test'?'test case':'requirement';
  const [query,search]=useState(''),[selected,select]=useState(new Set());
  const empty=field.kind==='list'||field.kind==='multi'?[]:'';
  const [raw,setRaw]=useState(empty),[clear,setClear]=useState(false);
  const [review,confirm]=useState(false);
  const value=clear?empty:cleanAttributeValue(raw);
  const current=item=>item.attributes?.[field.id];
  const show=item=>attributeText(field,current(item));
  const matches=items.filter(r=>[r.id,r.title,r.statement,r.preconditions,show(r)].some(s=>s?.toLowerCase().includes(query.trim().toLowerCase())));
  const all=!!matches.length&&matches.every(r=>selected.has(r.id));
  function toggle(records,checked) {
    const next=new Set(selected);
    for(const r of records) checked?next.add(r.id):next.delete(r.id);
    select(next);
  }
  function comparable(input) {
    if(Array.isArray(input)) return field.kind==='multi'?[...input].sort():input;
    return input.trim();
  }
  const chosen=items.filter(r=>selected.has(r.id));
  const changed=chosen.filter(item=>JSON.stringify(comparable(current(item)??empty))!==JSON.stringify(comparable(value)));
  const count=changed.length;
  const label=count+' '+noun+(count===1?'':'s');
  const apply=()=>save({type:'setAttributeValues',id:field.id,value,targets:changed.map(({id,revision})=>({id,revision}))});
  function row(r) {
    return <span className="attr-target">
      <span><strong className="mono">{r.id}</strong> {r.title}</span>
      <small>{show(r)||'No value'}</small>
    </span>;
  }
  if(review) return <div className="stack">
    <div className="attr-preview"><small>{clear?'Clear field':'Replace with'}</small>
      {clear?<strong>No value</strong>:<AttributeValue definition={field} value={value}/>}</div>
    <div><strong>Current values on {label}</strong>
      <div className="attr-picker">{changed.map(r=><div className="row" key={r.id}>{row(r)}</div>)}</div>
    </div>
    <p className="attr-hint">Each change creates a revision. Existing results for these {noun}s will become stale.</p>
    <div className="attr-footer">
      <button className="btn" disabled={pending} onClick={()=>confirm(false)}>Back</button>
      <button className="btn primary" disabled={pending} onClick={apply}>Update {label}</button>
    </div>
  </div>;
  return <form className="stack" onSubmit={event=>{event.preventDefault();if(count&&(clear||value.length))confirm(true);}}>
    {!clear&&<AttributeInput definition={field} value={raw} onChange={setRaw}/>}
    <label className="row attr-check"><input type="checkbox" checked={clear} onChange={e=>setClear(e.target.checked)}/>Clear the current value</label>
    <div className="attr-select">
      <label className="search-field"><I name="Search"/><input type="search" placeholder="Search by ID, wording or current value…" aria-label={'Search '+noun+'s to update'} value={query} onChange={e=>search(e.target.value)}/></label>
      <div className="split"><label className="row attr-check"><input type="checkbox" disabled={!matches.length} checked={all} onChange={()=>toggle(matches,!all)}/>Select all {matches.length} shown</label>
        <button type="button" className="link" disabled={!selected.size} onClick={()=>select(new Set())}>Clear selection</button></div>
      <div className="attr-picker">
        {matches.map(r=><label className="row" key={r.id}>
          <input type="checkbox" checked={selected.has(r.id)} onChange={e=>toggle([r],e.target.checked)}/>{row(r)}
        </label>)}
        {!matches.length&&<p className="muted">No matching {noun}s</p>}
      </div>
      <small>{chosen.length} selected · {count} would change</small>
    </div>
    <div className="attr-footer">
      <button type="button" className="btn" onClick={back}>Cancel</button>
      <button type="submit" className="btn primary" disabled={!count||(!clear&&!value.length)}>Review changes<I name="ArrowRight"/></button>
    </div>
  </form>;
}

export function AttributeManager({close,onSaved,initialScope='requirement'}) {
  const [scope,setScope]=useState(initialScope);
  const isRun=scope==='run',isTest=scope==='test';
  const noun=isRun?'result':isTest?'test case':'requirement';
  const {project,state,canEdit,submit,busy,toast}=useApp();
  const [tab,setTab]=useState('active');
  const [view,navigate]=useState({page:'list'});
  const [error,report]=useState(''),[pending,lock]=useState(false);
  const records=(scope==='requirement'?state.requirements:state.tests).filter(item=>item.projectId===project.id);
  const testIds=isRun?new Set(records.map(test=>test.id)):null;
  const items=isRun?state.runs.filter(run=>testIds.has(run.testId)):records;
  const active=activeAttributes(project,scope),archived=definitionsFor(project,scope).filter(d=>d.archived);
  const switchScope=next=>{setScope(next);setTab('active');report('');};
  const intro=isRun?'These fields appear on Record result. Each run keeps its own values and labels, even when the fields change later.':
    isTest?'These fields describe the test procedure across runs. For reports and artifacts from one execution, use Test results.':
      'Available to every requirement in '+project.name+'. Use Columns to show attributes in Requirements and Traceability.';
  const {page,definition}=view;
  const list=tab==='active'?active:archived;
  const title={list:scope==='requirement'?'Requirement attributes':'Test attributes',form:definition?'Edit attribute':'New attribute',bulk:'Set values · '+definition?.name,
    archive:'Archive attribute?',restore:'Restore attribute?'}[page];
  function open(page='list',definition) {
    if(pending)return;
    report('');navigate({page,definition,version:state.version});
  }
  const back=()=>open();
  async function save(action) {
    if(busy||pending)return;
    if(view.version!==state.version) {report('The workspace changed. Reopen this form and review the latest values.');return;}
    lock(true);report('');
    try {
      const next=await submit({...action,scope,projectId:project.id});
      const fields=definitionsFor(next.projects.find(p=>p.id===project.id),scope);
      const field=definition?fields.find(d=>d.id===definition.id):fields.at(-1);
      onSaved(field,page,scope);
      toast(page==='bulk'?'Updated '+action.targets.length+' '+noun+(action.targets.length===1?'':'s'):
        field.name+(page==='archive'?' archived':page==='restore'?' restored':definition?' updated':' created'));
      setTab('active');navigate({page:'list'});
    } catch(err) {report(err.message);}
    finally {lock(false);}
  }
  return <Modal key={page} title={title} subtitle={project.name+' · '+items.length+' '+noun+(items.length===1?'':'s')} width={page==='list'?720:610} onClose={pending?()=>{}:close}>
    <div className="attr-manager">
      {page==='list'&&<>
        {initialScope!=='requirement'&&<div className="attr-scope" role="group" aria-label="Attribute scope">
          <button aria-pressed={isTest} onClick={()=>switchScope('test')}><I name="FlaskConical"/>Test cases</button>
          <button aria-pressed={isRun} onClick={()=>switchScope('run')}><I name="ClipboardCheck"/>Test results</button>
        </div>}
        <div className="split attr-toolbar">
          <nav aria-label="Attribute views" className="tabs">
            {['active','archived','history'].map(k=><button key={k} aria-current={tab===k?'page':undefined}
              onClick={()=>setTab(k)}>{k==='active'?'Active ('+active.length+')':k==='archived'?'Archived ('+archived.length+')':'History'}</button>)}
          </nav>
          {canEdit&&<button className="btn primary" onClick={()=>open('form')}><I name="Plus"/>New attribute</button>}
        </div>
        {tab==='history'?<ChangeLog project={project} scope={scope}/>:<>
          <p className="attr-info">{tab==='active'?intro:isRun?'Archived fields are hidden on new results. Earlier results retain their evidence.':'Archived attributes are hidden from current views. Restoring one brings back its values.'}</p>
          {!list.length?<Empty icon="Tag" title={tab==='active'?'No custom attributes yet':'No archived attributes'}
            text={tab==='active'?'Add links, notes, lists or choices for this product line.':''}/>:<div className="attr-definitions">
            {list.map(d=><div className="attr-definition" key={d.id}>
              <TypeIcon kind={d.kind}/>
              <div className="attr-identity"><strong>{d.name}</strong>
                <small>{types[d.kind].label} · {usage(items,d)} of {items.length} filled</small>
                {scope!=='requirement'&&<small className="attr-field-key" title="Stable attribute ID">{d.id}</small>}
                {!!d.options?.length&&<small className="ell" title={d.options.map(o=>o.label).join(', ')}>{d.options.map(o=>o.label).join(' · ')}</small>}
              </div>
              {canEdit&&<div className="row">{d.archived?
                <button className="btn sm" onClick={()=>open('restore',d)}><I name="RotateCcw" size={13}/>Restore</button>:<>
                {!isRun&&<button className="btn sm" disabled={!items.length} onClick={()=>open('bulk',d)}>Set values</button>}
                <button className="btn sm" onClick={()=>open('form',d)}>Edit</button>
                <button className="icon-btn" aria-label={'Archive '+d.name} title="Archive attribute" onClick={()=>open('archive',d)}><I name="Archive"/></button>
              </>}</div>}
            </div>)}
          </div>}
        </>}
      </>}
      {canEdit&&page==='form'&&<DefinitionForm {...{definition,items,save,back,pending,scope}}/>}
      {canEdit&&page==='bulk'&&<BulkForm {...{definition,items,save,back,pending,scope}}/>}
      {canEdit&&(page==='archive'||page==='restore')&&<>
        <p><strong>{definition.name}</strong> {isRun?(page==='archive'?'will be hidden when recording new results. Existing evidence stays intact.':'will be available on new results again.'):page==='archive'?'will be hidden from forms and current views in '+project.name+'. Saved values and revision history will be kept. You can restore it later.':'will be available again with its saved values in '+project.name+'.'}</p>
        <div className="attr-footer"><button className="btn" onClick={back}>Cancel</button>
          <button className="btn primary" disabled={pending} onClick={()=>save({type:'saveAttribute',id:definition.id,data:{archived:page==='archive'}})}>{page==='archive'?'Archive':'Restore'}</button></div>
      </>}
      {error&&<p role="alert" className="error">{error}</p>}
    </div>
  </Modal>;
}
