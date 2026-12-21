import {memo, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {I, Link, Popover, useApp, Modal, Field, Owner, Badge, Priority, shortDate, dateTime} from './ui.jsx';
import {SharingLabel} from './Projects.jsx';
import {AttributeValue} from './AttributeValues.jsx';
import {displayField, isAttributeId, valueFor} from './attributeView.mjs';
import {CellEditor} from './CellEditor.jsx';
import {previewPrefix} from './demoStorage.mjs';
import {clampWidth, editableField, readWidths, remember} from './moduleView.mjs';

function storedViews(key) {
  try {
    const saved=JSON.parse(window.localStorage.getItem(key));
    return saved.filter(v=>typeof v?.name==='string'&&Array.isArray(v.columns)&&v.columns.every(k=>typeof k==='string')&&
      typeof v.filters==='object'&&v.filters&&Array.isArray(v.ordering)&&typeof v.ordering[0]==='string');
  } catch {return [];}
}

export function ViewMenu({mode,fields,columns,filters,ordering,apply,standard}) {
  const {project,user,toast}=useApp();
  const key=(__DEMO__?previewPrefix():'')+['rms-views',user.id,project.id,mode].join('-');
  const [views,setViews]=useState(()=>storedViews(key));
  const [dialog,open]=useState(false),[name,setName]=useState('');
  const tests=mode==='tests';
  const presets=[
    {name:'Standard view',columns:standard},
    {name:'Compact view',columns:tests?['verification','ownerId','revision']:['status','priority','ownerId','verification']},
    {name:'Verification view',columns:tests?['preconditions','linked','verification','revision']:['statement','linked','verification','revision']},
    {name:'Attribute view',columns:[...Object.keys(fields).filter(isAttributeId),'status','ownerId'].filter(k=>Object.hasOwn(fields,k))},
  ];
  const active=presets.concat(views).find(v=>v.columns.length===columns.length&&v.columns.every((k,i)=>columns[i]===k)&&
    JSON.stringify(v.filters||{})===JSON.stringify(filters)&&JSON.stringify(v.ordering||['number',true])===JSON.stringify(ordering));
  function update(next){
    setViews(next);
    if(!remember(key,next))toast('Browser storage unavailable. View changes will last until you leave this module.');
  }
  function option(view){
    return <button className="option" key={view.name} data-close onClick={()=>apply(view)}>
      <span className="ell">{view.name}</span>{active===view&&<I name="Check" size={14}/>}</button>;
  }
  const taken=presets.concat(views).some(v=>v.name.toLowerCase()===name.trim().toLowerCase());
  return <>
    <Popover align="left" className="btn view-select" label="Module views" trigger={<><I name="Table2"/><span className="ell">{active?.name||'Custom view'}</span><I name="ChevronDown" size={14}/></>}>
      {presets.map(option)}
      {!!views.length&&<><hr/><div className="eyebrow">My views</div>{views.map(view=>
        <div className="row" key={view.name}>{option(view)}
          <button className="icon-btn" aria-label={'Delete '+view.name} onClick={()=>{
            if(window.confirm('Delete the saved view “'+view.name+'”?'))update(views.filter(v=>v!==view));
          }}><I name="Trash2" size={15}/></button></div>)}</>}
      <hr/><button className="option" data-close onClick={()=>{setName('');open(true);}}><I name="Plus" size={15}/>Save view as…</button>
    </Popover>
    {dialog&&<Modal title="Save module view" width={410} onClose={()=>open(false)}>
      <form className="stack" onSubmit={e=>{
        e.preventDefault();
        if(!name.trim()||taken)return;
        update([...views,{name:name.trim(),columns,filters,ordering}]);
        open(false);
      }}>
        <Field label="View name"><input value={name} maxLength={60} required onChange={e=>setName(e.target.value)}/></Field>
        <small>Save columns, sorting and filters for this module in this browser. Search text stays out of saved views.</small>
        {taken&&<p className="error">Choose a different name.</p>}
        <button className="btn primary" disabled={taken||!name.trim()}>Save view</button>
      </form>
    </Modal>}
  </>;
}

function DataValue({item,field,definition}) {
  if(definition)return <AttributeValue definition={displayField(item,definition)} value={valueFor(item,field)}/>;
  switch(field){
    case 'level':return item.level;
    case 'ownerId':return <Owner id={item.ownerId}/>;
    case 'status':return <Badge value={item.status}/>;
    case 'priority':return <Priority value={item.priority}/>;
    case 'verification':return <Link title="View links and evidence" to={{item:item.id,tab:item.steps?'runs':'links'}}><Badge plain value={item.verification}/></Link>;
    case 'revision':return <Link className="version-link" to={{item:item.id,tab:'history'}}>v{item.revision}</Link>;
    case 'updatedAt':return <span title={dateTime(item.updatedAt)}>{shortDate(item.updatedAt)}</span>;
    case 'linked':
    case 'parentId': {
      const ids=field==='linked'?item.linked:[item.externalParentId||item.parentId].filter(Boolean);
      return ids.length?<div className="inline-ids">{ids.map(id=><Link className="mono" key={id} to={{item:id}}>{id}</Link>)}</div>:'—';
    }
    default:return item[field]||'—';
  }
}

const defaultWidths={number:54,id:92,title:320,trace:68,status:111,priority:93,verification:113,ownerId:134,
  revision:90,type:124,level:114,parentId:110,linked:113,updatedAt:93,run:78};

function Header({field,label,width,ordering,sort,resize}) {
  const start=useRef(null);
  const [order,asc]=ordering;
  const sortable=field!=='run';
  const adjusted=w=>clampWidth(w,field);
  function drag(e){
    if(!start.current)return;
    resize(field,adjusted(start.current.width+e.clientX-start.current.x),e.type==='pointerup');
  }
  return <th scope="col" aria-sort={order===field?(asc?'ascending':'descending'):'none'}>
    {!sortable&&<span className="visually-hidden">{label}</span>}
    {sortable&&<button className="sort-cell" title={'Sort by '+label} onClick={()=>sort([field,field!==order||!asc])}>
      {field==='trace'&&<I name="Link2" size={14}/>}<span className="ell">{label}</span>
      {order===field&&<I name={asc?'ArrowUp':'ArrowDown'} size={13}/>}
    </button>}
    {!['number','run'].includes(field)&&<span role="separator" aria-orientation="vertical" className="resize-grip" title="Drag to resize · Double-click to reset"
      aria-label={'Resize '+label} tabIndex={0} aria-valuenow={width} aria-valuemin={field==='trace'?68:84} aria-valuemax={960}
      onPointerDown={e=>{
        start.current={x:e.clientX,width:e.currentTarget.parentElement.offsetWidth};
        e.currentTarget.setPointerCapture(e.pointerId);
      }} onPointerMove={drag} onPointerUp={e=>{drag(e);start.current=null;}} onLostPointerCapture={()=>{start.current=null;}}
      onDoubleClick={()=>resize(field,null,true)}
      onKeyDown={e=>{
        if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
        e.preventDefault();resize(field,adjusted(e.currentTarget.parentElement.offsetWidth+(e.key==='ArrowLeft'?-16:16)),true);
      }}/>}
  </th>;
}

function Outline({groups,jump,selected}) {
  return <details className="module-outline" open>
    <summary><I name="ChevronRight" size={13}/>Module outline</summary>
    <div>{groups.map(({item,number,children})=>
      <button key={item.id} title={item.title} onClick={()=>jump(item.id)}
        aria-current={item.id===selected||children.some(c=>c.item.id===selected)?'location':undefined}>
        <span>{number}</span><span className="ell">{item.title}</span>
      </button>)}</div>
  </details>;
}

export function ModuleSheet({groups,mode,visible,fields,byId,folded,toggle,ordering,sort,options,empty,total,matched}) {
  const {project,canEdit,route,outline,navigateFromOutline}=useApp();
  const tests=mode==='tests';
  const full=visible.includes('statement');
  const [selected,select]=useState(null),[editing,change]=useState(null);
  const scroll=useRef(null),previousColumns=useRef(visible);
  const widthKey=(__DEMO__?previewPrefix():'')+'rms-widths-'+project.id+'-'+mode;
  const [widths,setWidths]=useState(()=>readWidths(widthKey));
  const rows=groups.flatMap(row=>folded.has(row.item.id)?[row]:[row,...row.children]);
  const keys=useMemo(()=>['number','id','title','trace',...visible.filter(f=>f!=='statement'),...(tests&&canEdit?['run']:[])],[visible,tests,canEdit]);
  const labels=useMemo(()=>({...fields,number:'#',id:'ID',title:tests?'Test case':'Object text',trace:'Links',run:'Run'}),[fields,tests]);
  const width=k=>widths[k]||(tests&&k==='title'?212:defaultWidths[k])||188;
  const fixedWidth=keys.reduce((n,k)=>k==='title'?n:n+width(k),0);
  const tableWidth=widths.title?fixedWidth+widths.title:'100%';
  const minWidth='calc('+fixedWidth+'px + min('+width('title')+'px, max(165px, 100cqw - '+(width('number')+width('id'))+'px)))';
  const current=selected?.id||route?.item;
  const coverage=rows.filter(row=>row.item.linked.length).length;
  function resize(key,w,save){
    const next={...widths};
    if(w)next[key]=w;else delete next[key];
    setWidths(next);
    if(save)remember(widthKey,next);
  }
  function jump(id){
    navigateFromOutline();
    const row=scroll.current.querySelector('tr[data-object="'+CSS.escape(id)+'"]');
    if(!row)return;
    row.cells[2].focus({preventScroll:true});
    row.scrollIntoView({block:'start',inline:'nearest'});
    scroll.current.scrollLeft=0;
  }
  useEffect(()=>{
    if(!route?.item)return;
    select({id:route.item,key:'title'});
    const row=scroll.current.querySelector('tr[data-object="'+CSS.escape(route.item)+'"]');
    row?.scrollIntoView({block:'nearest',inline:'nearest'});
  },[route?.item]);
  useLayoutEffect(()=>{
    if(!scroll.current)return;
    // A newly enabled attribute may be off the right edge.
    const added=visible.filter(k=>!previousColumns.current.includes(k));
    if(added.length===1&&byId.has(added[0]))
      scroll.current.querySelectorAll('thead th')[keys.indexOf(added[0])]?.scrollIntoView({block:'nearest',inline:'nearest'});
    previousColumns.current=visible;
  },[visible,keys,byId]);
  const focus=rows.some(row=>row.item.id===current)&&keys.includes(selected?.key)?selected:{id:rows[0]?.item.id,key:'title'};
  return <>
    {outline&&groups.length>0&&createPortal(<Outline groups={groups} selected={current} jump={jump}/>,outline)}
    <div className="sheet-scroll" ref={scroll} style={{'--id-width':width('id')+'px'}}>
      <table className="module-sheet" aria-label={tests?'Test cases':'Requirements'} style={{minWidth,width:tableWidth}}>
        <colgroup>{keys.map(k=><col key={k} style={{width:k==='title'&&!widths.title?'auto':width(k)}}/>)}</colgroup>
        <thead><tr>{keys.map(k=><Header key={k} field={k} label={labels[k]} width={width(k)} ordering={ordering} sort={sort} resize={resize}/>)}</tr></thead>
        <tbody>{rows.map((row,i)=>
          <ObjectRow key={row.item.id} row={row} index={i} selected={current===row.item.id}
            focusKey={focus.id===row.item.id?focus.key:null} {...{keys,labels,options,byId,tests,full,folded,toggle,change,select,scroll}}/>
        )}</tbody>
      </table>
      {!rows.length&&empty}
    </div>
    <footer className="sheet-status">
      <span>{rows.length} of {total} {tests?'test cases':'requirements'}{matched>rows.length?' · '+(matched-rows.length)+' folded':''}</span>
      <Link to={{page:'trace'}} title="Coverage for visible rows"><I name="Link2" size={14}/>{coverage} linked</Link>
      <span className="sheet-hints">{canEdit?'Double-click to edit':'Read only'}<i/>Arrow keys to navigate</span>
    </footer>
    {editing&&<CellEditor {...editing} close={()=>{change(null);editing.anchor.focus({preventScroll:true});}}/>}
  </>;
}

// Keep focus changes and column drags from re-rendering the contents of every cell.
const ObjectRow=memo(function ObjectRow({row,index:i,selected,focusKey,keys,labels,options,byId,tests,full,folded,toggle,change,select,scroll}) {
  const {state,edit,go,canEdit}=useApp();
  const records=tests?state.tests:state.requirements;
  const {item}=row;
  function begin(cell,id,field){
    const record=records.find(record=>record.id===id);
    if(canEdit&&editableField(record,field)){
      cell.focus({preventScroll:true});
      change({anchor:cell,record,field,definition:byId.get(field),label:field==='title'?'Title':labels[field],options:byId.has(field)?null:options[field]});
    }
  }
  function move(e,col,key){
    if(e.target!==e.currentTarget)return;
    const dest={ArrowDown:[i+1,col],ArrowUp:[i-1,col],ArrowRight:[i,col+1],ArrowLeft:[i,col-1],
      Home:[i,0],End:[i,keys.length-1]}[e.key];
    if(dest){
      e.preventDefault();
      const cell=scroll.current.querySelector('tbody').rows[dest[0]]?.cells[dest[1]];
      if(cell){cell.focus({preventScroll:true});cell.scrollIntoView({block:'nearest',inline:'nearest'});}
    }else if(['Enter','F2'].includes(e.key)){
      e.preventDefault();
      const {item,children}=row;
      if(key==='number'&&children.length)toggle(item.id);
      else if(key==='run')edit({kind:'run',item});
      else if(key==='trace'||key==='verification')go({item:item.id,tab:tests&&key==='verification'?'runs':'links'});
      else if(canEdit&&editableField(item,key))begin(e.currentTarget,item.id,key==='title'&&full&&e.key==='F2'?'statement':key);
      else go({item:item.id,tab:key==='revision'?'history':'details'});
    }
  }
  function renderCell(key){
    const {number,children}=row;
    const id=item.id;
    switch(key){
      case 'number':return children.length?<button aria-expanded={!folded.has(id)} aria-label={(folded.has(id)?'Expand ':'Collapse ')+id}
        onClick={()=>toggle(id)}><I name={folded.has(id)?'ChevronRight':'ChevronDown'} size={14}/>{number}</button>:number;
      case 'id':return <><Link className="mono object-id" title={'View '+id} to={{item:id}}>{id}</Link>
        {item.level&&<span className={['Level 1','Level 2'].includes(item.level)?'visually-hidden':'special-level'}>{item.level}</span>}</>;
      case 'title':return <div className={'object-content'+(item.parentId?' indented':'')}>
        <div className="object-heading">
          <Link to={{item:id}}>{item.title}</Link>
          {!!item.comments&&<Link className="comment-count" title={item.comments+' comments'} to={{item:id,tab:'comments'}}><I name="MessageSquare" size={13}/>{item.comments}</Link>}
          {canEdit&&<div className="object-tools"><button className="edit-object" aria-label={'Edit title of '+id} title="Edit title" onClick={e=>begin(e.target.closest('td'),id,'title')}><I name="Pencil" size={13}/></button>
          {!tests&&!item.parentId&&!item.externalParentId&&<button className="edit-object" aria-label={'Add child to '+id} title="Add child"
            onClick={()=>edit({kind:'requirement',parentId:id,projectId:item.projectId})}><I name="Plus" size={15}/></button>}</div>}
        </div>
        {full&&<p data-statement>{item.statement}</p>}<SharingLabel item={item}/>
      </div>;
      case 'trace':{
        const count=item.linked.length;
        const label=id+' · '+count+(tests?' linked requirements':' linked test cases')+' · View links';
        return <Link className={'trace-count'+(count?'':' missing')} title={label} aria-label={label} to={{item:id,tab:'links'}}>
          <I name={count?(tests?'ArrowUpRight':'ArrowDownRight'):'Link2Off'} size={15} strokeWidth={2.3}/>{count}</Link>;
      }
      case 'run':return <button className="btn sm" onClick={()=>edit({kind:'run',item})}><I name="Play" size={12}/>Run</button>;
      default:return <DataValue item={item} field={key} definition={byId.get(key)}/>;
    }
  }
  return <tr data-object={item.id} className={(!tests&&!item.parentId&&!item.externalParentId?'parent-row ':'')+(selected?'selected-row':'')}>
    {keys.map((key,j)=>{
      const editable=canEdit&&editableField(item,key);
      return <td key={key} data-heading={labels[key]} className={'cell-'+(byId.has(key)?'attribute':key)+(editable?' editable':'')}
        tabIndex={focusKey===key?0:-1} onFocus={()=>select({id:item.id,key})}
        onClick={e=>{
          if(e.target.closest('a,button,input'))return;
          const selection=window.getSelection();
          if(selection?.toString()&&e.currentTarget.contains(selection.anchorNode))return;
          e.currentTarget.focus({preventScroll:true});
          if(editable&&options[key]&&!byId.has(key))begin(e.currentTarget,item.id,key);
        }}
        onDoubleClick={e=>{
          if(editable&&!e.target.closest('a,button,input'))begin(e.currentTarget,item.id,e.target.closest('[data-statement]')?'statement':key);
        }}
        onKeyDown={e=>move(e,j,key)}>
        {renderCell(key)}
        {editable&&key!=='title'&&<button className="cell-pencil" aria-label={'Edit '+labels[key]+' of '+item.id}
          onClick={e=>begin(e.currentTarget.closest('td'),item.id,key)}><I name={options[key]&&!byId.has(key)?'ChevronDown':'Pencil'} size={13}/></button>}
      </td>;
    })}
  </tr>;
});
