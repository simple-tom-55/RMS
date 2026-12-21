import {useState} from 'react';
import {overlap} from '../shared/projects.mjs';
import {I, Modal, useApp} from './ui.jsx';
import {changeLink} from './moduleView.mjs';

export function LinkPicker({item:source,close}) {
  const {state,submit,busy,toast,edit}=useApp();
  const [query,search]=useState(''), [choice,pick]=useState(null), [error,fail]=useState('');
  const procedure=!!source.steps;
  // The matrix may have hidden a shared child’s out-of-project parent.
  const item=(procedure?state.tests:state.requirements).find(x=>x.id===source.id);
  const targets=(procedure?state.requirements:state.tests).filter(x=>overlap(item,x)&&
    (x.id+' '+x.title).toLowerCase().includes(query.trim().toLowerCase()));
  const test=procedure?item:choice, requirement=procedure?choice:item;
  const linked=choice&&test.requirementIds.includes(requirement.id);
  async function save(){
    try{
      await submit(changeLink(test,requirement.id));
      toast(test.id+' · '+(linked?'Removed link to ':'Linked to ')+requirement.id);
      close();
    }catch(err){fail(err.message);}
  }
  return <Modal title={'Manage links · '+item.id} onClose={busy?()=>{}:close}>
    <div className="stack">
      <label className="search-field"><I name="Search"/><input type="search" aria-label="Find an object to link" value={query}
        placeholder={procedure?'Find a requirement…':'Find a test case…'} onChange={e=>{search(e.target.value);pick(null);fail('');}}/></label>
      <div className="link-options">{targets.map(x=>{
        const connected=procedure?item.requirementIds.includes(x.id):x.requirementIds.includes(item.id);
        return <button key={x.id} className="option" aria-pressed={x===choice} onClick={()=>{pick(x);fail('');}}>
          <span className="mono">{x.id}</span><span>{x.title}</span>
          {connected&&<span className="link-state"><I name="Link2" size={14}/>Linked</span>}
        </button>;
      })}{!targets.length&&<p className="muted">No matches in the shared project scope.</p>}</div>
      <small>Objects must share a project. To include another project, use <strong>{procedure?'Share':'Reuse'}</strong> or create a system test in All projects.</small>
      {choice&&<p className="link-change">{linked?'Unlink':'Link'} <b>{test.id}</b> {linked?'from':'to'} <b>{requirement.id}</b>?
        {' '}This saves a new test revision{test.sharedProjectIds?.length?' across all its projects':''}. Previous results stay in history and become stale.</p>}
      {error&&<p className="error" role="alert">{error}</p>}
      <div className="split">
        <button className="link" onClick={()=>{close();edit({kind:'share',item});}} disabled={busy||state.projects.length<2}><I name="Network" size={14}/>Project sharing</button>
        <button className="btn primary" disabled={!choice||busy} onClick={save}><I name={linked?'Unlink':'Link2'}/>{linked?'Remove link':'Add link'}</button>
      </div>
    </div>
  </Modal>;
}
