import {useState} from 'react';
import {LinkPicker} from './LinkPicker.jsx';
import {SharingLabel} from './Projects.jsx';
import {AttributeValue} from './AttributeValues.jsx';
import {activeAttributes} from './attributeView.mjs';
import {Badge, I, Owner, Link, useApp} from './ui.jsx';

export function TraceSummary({legacy,items,filters,change}) {
  const parents=items.filter(r=>!r.parentId&&!r.externalParentId);
  const children=items.filter(r=>r.parentId||r.externalParentId);
  const hasChildren=new Set(children.map(r=>r.parentId));
  const missing=children.filter(r=>!r.linked.length).length;
  const coverage=children.length?Math.round(100*(children.length-missing)/children.length):0;
  const cards=[
    ['Level 1 parents',parents.length,'Layers','indigo',{},false],
    [legacy?'Descendants':'Level 2 children',children.length,'ListTree','purple',{structure:'populated'},filters.structure==='populated'],
    ['No children',parents.filter(r=>!hasChildren.has(r.id)).length,'GitBranch','amber',{structure:'empty'},filters.structure==='empty'],
    [legacy?'Without tests':'L2 without tests',missing,'Link2Off','slate',{verification:'Unlinked'},filters.scope!=='parents'&&filters.verification==='Unlinked'],
  ];
  return <>
  {legacy&&<p className="hierarchy-note">Some requirements have more than two levels. Deeper links show their original parent ID and count toward descendant totals. Find them in Requirements under Filter → Level → Review hierarchy.</p>}
  <section className="trace-totals" aria-label="Product hierarchy">
    {cards.map(([label,value,icon,tone,filter,selected])=>
      <button key={label} className={tone} aria-pressed={selected}
        title={!Object.keys(filter).length?'Show all parent groups':filter.structure==='populated'?'Show parents with children':'Filter by '+label.toLowerCase()}
        onClick={()=>change(selected?{}:filter)}>
        <I name={icon} size={14}/>{label}<b>{value}</b>
      </button>)}
    <div className="coverage" title={(legacy?'Descendants':'Level 2 requirements')+' linked to at least one test'}>
      {legacy?'Test coverage':'L2 test coverage'}<b>{children.length?coverage+'%':'—'}</b>
    </div>
  </section></>;
}

function Record({item,columns}) {
  const {project,state}=useApp();
  const definitions=activeAttributes(state.projects.find(p=>p.id===item.projectId)||project).filter(d=>columns.includes(d.id)&&item.attributes?.[d.id]?.length);
  return <div className="matrix-record">
    <div className="matrix-heading">
      <Link to={{item:item.id}} className="matrix-name">
        <span className="item-id mono">{item.id}</span>
        <span>{item.title}</span>
      </Link>
      {!!item.comments&&<Link className="comment-count" aria-label={'Comments on '+item.id}
        to={{item:item.id,tab:'comments'}}><I name="MessageSquare" size={13}/>{item.comments}</Link>}
    </div>
    <SharingLabel item={item}/>
    {columns.includes('statement')&&<p className="req-wording">{item.statement}</p>}
    {!!definitions.length&&<dl className="matrix-attributes">
      {definitions.map(d=><div key={d.id}><dt>{d.name}</dt><dd><AttributeValue definition={d} value={item.attributes[d.id]}/></dd></div>)}
    </dl>}
    {(columns.includes('status')||columns.includes('ownerId'))&&<div className="row wrap matrix-meta">
      {columns.includes('status')&&<Badge value={item.status}/>}
      {columns.includes('ownerId')&&<Owner id={item.ownerId}/>}
    </div>}
  </div>;
}

function Tests({record}) {
  const {canEdit,edit}=useApp();
  const [picker,open]=useState(false);
  const linked=record.linked.length>0;
  return <div className="inline-ids">
    {record.linked.map(id=><Link className="mono" key={id} to={{item:id}}>{id}</Link>)}
    {canEdit&&<button className="link matrix-new" title={'Manage links for '+record.id} aria-label={'Manage links for '+record.id}
      onClick={()=>open(true)}><I name="Link2" size={14}/>{!linked&&'Link test'}</button>}
    {!linked&&(canEdit?<button className="link matrix-new" title={'Create a test for '+record.id}
      onClick={()=>edit({kind:'test',requirementId:record.id})}><I name="Plus" size={13}/>New test</button>:<span className="muted">—</span>)}
    {picker&&<LinkPicker item={record} close={()=>open(false)}/>}
  </div>;
}

function Verification({item}) {
  return <Link className="matrix-result" title={'Review verification for '+item.id}
    to={{item:item.id,tab:'links'}}><Badge value={item.verification} plain/></Link>;
}

function Parent({group,columns,folded,toggle}) {
  const {edit,canEdit}=useApp();
  const {parent,total,children}=group;
  const count=children.length;
  const counts=(count===total?count:count+' of '+total)+(total===1?' child':' children');
  return <div className="parent-info">
    <div className="parent-actions">
      <button aria-expanded={!folded} disabled={!count} className="fold-parent"
        aria-label={count?(folded?'Expand ':'Collapse ')+parent.id+' · '+counts:'No children for '+parent.id} onClick={()=>toggle(parent.id)}>
        <I name={folded?'ChevronRight':'ChevronDown'} size={15}/>{counts}
      </button>
      {canEdit&&!parent.external&&<button className="link matrix-new" onClick={()=>edit({kind:'requirement',parentId:parent.id,projectId:parent.projectId})}
        title={'Add Level 2 requirement under '+parent.id}><I name="Plus" size={14}/>Add child</button>}
    </div>
    {parent.external&&<small>Parent in {parent.projectId} · For context</small>}
    <Record item={parent} columns={parent.external?[]:columns}/>
    {!parent.external&&(columns.includes('linked')||columns.includes('verification'))&&<div className="direct-tests">
      <span>Level 1 tests</span>
      {columns.includes('linked')&&<Tests record={parent}/>}
      {columns.includes('verification')&&<Verification item={parent}/>}
    </div>}
  </div>;
}

// One row group per root. Direct parent evidence belongs in its own column,
// separate from each child's procedure links and revision-specific outcome.
export function TraceMatrix({legacy,groups,columns,folded,toggle,head}) {
  const links=columns.includes('linked'),results=columns.includes('verification');
  const span=1+Number(links)+Number(results);
  return <table className="trace-matrix" aria-label="Requirement traceability">
    <colgroup>
      <col className="matrix-parent"/><col/>
      {links&&<col className="matrix-tests"/>}{results&&<col className="matrix-verification"/>}
    </colgroup>
    <thead><tr>
      {head('id','Level 1 · Parent')}
      {head('childId',legacy?'Children and earlier links':'Level 2 · Children')}
      {links&&head('linked','Linked tests')}
      {results&&head('verification','Verification')}
    </tr></thead>
    {groups.map(group=>{
      const {parent,children}=group;
      const collapsed=folded.has(parent.id)&&children.length>0;
      const rows=collapsed||!children.length?[null]:children;
      return <tbody key={parent.id} data-parent={parent.id}>
        {rows.map((child,index)=><tr key={child?.id||'summary'}>
          {index===0&&<th className="matrix-root" scope="rowgroup" rowSpan={rows.length}>
            <Parent group={group} columns={columns} folded={collapsed} toggle={toggle}/>
          </th>}
          {child?<><td className="matrix-child">
            {child.parentId!==parent.id&&<small>Earlier hierarchy · via {child.parentId}</small>}
            <Record item={child} columns={columns}/>
          </td>
          {links&&<td className="child-links"><Tests record={child}/></td>}
          {results&&<td className="child-status"><Verification item={child}/></td>}</>:
          <td className="empty-group" colSpan={span}>
            {collapsed?<button className="link" onClick={()=>toggle(parent.id)}>
              <I name="ChevronRight" size={15}/>Show {children.length} {children.length===1?'child':'children'}</button>:
              <span>No Level 2 requirements yet</span>}
          </td>}
        </tr>)}
      </tbody>;
    })}
  </table>;
}
