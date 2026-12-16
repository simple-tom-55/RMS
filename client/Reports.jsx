import { useRef, useState } from 'react';
import { useApp, I, Empty, Heading, dateTime } from './ui.jsx';
import { ReportEditor } from './ReportEditor.jsx';
import { ReportPaper, printReport } from './ReportPaper.jsx';
import { reportModel } from '../shared/reports.mjs';
import { reportFile } from './reportWord.mjs';

function ReportLibrary({reports,onCreate}) {
  const {state,canEdit,users,go,project}=useApp();
  const [query,setQuery]=useState('');
  const runs=new Map(state.runs.map(run=>[run.id,run]));
  const tested=new Set(state.runs.map(run=>run.testId));
  const hasRuns=state.tests.some(t=>t.projectId===project.id && tested.has(t.id));
  const files=new Map((state.reportFiles||[]).map(file=>[file.id,file.name]));
  const cards=reports.map(report=>{
    const selected=report.runIds.map(id=>runs.get(id));
    const requirements=new Set(selected.flatMap(run=>Object.keys(run.requirementRevisions)));
    const author=users.find(u=>u.id===report.updatedBy)?.name;
    const terms=[report.id,report.title,author,report.summary,report.environment,report.conclusion,
      ...requirements,...selected.flatMap(r=>[r.id,r.testId]),...report.attachments.flatMap(f=>[files.get(f.id),f.caption])];
    return {report,author,requirements,terms};
  }).filter(card=>card.terms.join('\n').toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <Heading name="Test reports" count={reports.length}>
      {canEdit&&hasRuns&&<button className="btn primary" onClick={onCreate}><I name="Plus"/>New report</button>}
    </Heading>
    {!reports.length?<div className="panel"><Empty icon="FileCheck2" title={hasRuns?'Write your first test report':'Start with a test result'}
      text={hasRuns?'Select recorded runs to bring in the exact requirements, procedures and results. Add your findings and supporting files.':'Record a result in Test cases. RMS will bring its tested requirements into the report.'}>
      {!hasRuns&&<button className="btn" onClick={()=>go('tests')}>View test cases<I name="ArrowRight"/></button>}
    </Empty></div>:<>
      <div className="split wrap report-intro">
        <span>Each report preserves the requirements and procedures as tested.</span>
        <label className="search-field"><I name="Search"/><input type="search" aria-label="Search reports" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find a report, test or requirement…"/></label>
      </div>
      <div className="panel report-library">
        {cards.map(({report:r,author,requirements})=><button key={r.id} className="report-row" onClick={()=>go('reports',{reportId:r.id})}>
          <span className="report-icon"><I name="FileCheck2" size={23}/></span>
          <span className="report-name">
            <span className="row"><span className="mono">{r.id}</span><span className="rev-tag">v{r.revision}</span></span>
            <strong>{r.title}</strong>
            <small>{r.runIds.length} {r.runIds.length===1?'run':'runs'} · {requirements.size} {requirements.size===1?'requirement':'requirements'} · {r.attachments.length} {r.attachments.length===1?'attachment':'attachments'}</small>
          </span>
          <span className="report-by"><span>{author}</span><small>{dateTime(r.updatedAt)}</small></span>
          <I name="ChevronRight" size={18}/>
        </button>)}
        {!cards.length&&<Empty icon="Search" title="No matching reports" text="Try a report title, a requirement ID or a test ID."><button className="btn" onClick={()=>setQuery('')}>Clear search</button></Empty>}
      </div>
    </>}
  </>;
}

function ReportView({latest,revision,onEdit}) {
  const {state,users,canEdit,go,isDemo,toast}=useApp();
  const [pending,setPending]=useState(false),[error,setError]=useState(''),[link,setLink]=useState('');
  const paper=useRef(null);
  const history=state.history.filter(h=>h.itemId===latest.id).reverse();
  const report=revision==null?latest:history.find(h=>h.revision===revision)?.snapshot;
  const back=<button className="link" onClick={()=>go('reports')}><I name="ArrowLeft"/>All reports</button>;
  if(!report)return <Empty icon="File" title="Revision unavailable" text="Check the report address or select an available revision.">{back}</Empty>;
  const model=reportModel(state,report,users);
  const current=report.revision===latest.revision;
  async function copy() {
    const url=window.location.origin+'/#report='+report.id+'&revision='+report.revision;
    try { await navigator.clipboard.writeText(url);toast('Link to revision '+report.revision+' copied'); }
    catch {setLink(url);}
  }
  async function download(format) {
    setPending(true);setError('');
    try {
      if(format==='pdf') await printReport(paper.current);
      else {
        const {filename,blob}=await reportFile(model,format,isDemo?'':window.location.origin);
        const a=document.createElement('a');
        a.href=URL.createObjectURL(blob);
        a.download=filename;
        document.body.append(a);
        try { a.click(); } finally { a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000); }
      }
    } catch (err) {setError(err.message);}
    finally {setPending(false);}
  }
  return <div className="report-preview">
    <div className="split wrap report-actions">
      <div className="row wrap">{back}
        <select aria-label="Report revision" value={report.revision} onChange={e=>go('reports',{reportId:latest.id,revision:Number(e.target.value)})}>
          {history.map(h=><option key={h.revision} value={h.revision}>v{h.revision}{h.revision===latest.revision?' · Latest':''} · {dateTime(h.createdAt)}</option>)}
        </select>
        {!isDemo&&<button className="icon-btn" onClick={copy} aria-label="Copy report link" title="Copy link to this revision"><I name="Link"/></button>}
      </div>
      <div className="row wrap">
        {current&&canEdit&&<button className="btn" onClick={onEdit}><I name="Pencil"/>Edit</button>}
        <button className="btn" disabled={pending} onClick={()=>download('pdf')} title="Print or save as PDF"><I name="FileDown"/>PDF</button>
        <button className="btn" disabled={pending} onClick={()=>download('docx')} title="Download an editable Word document"><I name="FileText"/>Word</button>
        <button className="btn primary" disabled={pending} onClick={()=>download('zip')} title="Word report and original attachments"><I name="Download"/>Evidence ZIP</button>
      </div>
    </div>
    {link&&<input value={link} readOnly aria-label="Report link" onFocus={e=>e.target.select()}/>}
    {error&&<p role="alert" className="error">{error}</p>}
    {!current&&<p className="past-report">Viewing an earlier revision. <button className="link" onClick={()=>go('reports',{reportId:latest.id})}>Open latest revision</button></p>}
    <div ref={paper}><ReportPaper model={model}/></div>
  </div>;
}

export function Reports({section}) {
  const {state,project,canEdit,go,toast}=useApp();
  const reports=(state.reports||[]).filter(r=>r.projectId===project.id).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  const latest=reports.find(r=>r.id===section?.reportId);
  const [editing,setEditing]=useState(!!section?.startRun);
  function saved(report) {
    go('reports',{reportId:report.id});
    toast(report.id+' saved · Revision '+report.revision);
  }
  return <>
    {latest?<ReportView latest={latest} revision={section.revision} onEdit={()=>setEditing(true)}/>:
      <ReportLibrary reports={reports} onCreate={()=>setEditing(true)}/>}
    {canEdit&&editing&&<ReportEditor report={latest} initialRunId={section?.startRun} onClose={()=>setEditing(false)} onSaved={saved}/>}
  </>;
}
