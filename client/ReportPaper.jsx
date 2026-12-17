import {projectIds} from '../shared/projects.mjs';
import { reportReferences } from './reportCitations.mjs';
import { Badge, I, Link, useApp } from './ui.jsx';
import { attributeText, safeLink } from '../shared/attributes.mjs';

const timestamp = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short',
});
function Time({iso}) {
  return <time dateTime={iso}>{timestamp.format(new Date(iso))}</time>;
}

// Only hosted workspaces have a stable origin. Never include a local file path
// or an offline demo URL in a report someone might circulate.
function recordUrl(demo, params) {
  if (demo || !/^https?:$/.test(globalThis.location?.protocol)) return '';
  return globalThis.location.origin + '/#' + new URLSearchParams(params);
}
function Record({item,label = item.id + ' v' + item.revision}) {
  const {isDemo} = useApp();
  const href = recordUrl(isDemo, {item:item.id});
  const title = 'Open the current record for ' + item.id;
  if (href) return <Link className="paper-id" title={title} href={href} to={{item:item.id}}>{label}</Link>;
  return <>
    <Link className="paper-id paper-screen" title={title} to={{item:item.id}}>{label}</Link>
    <span className="paper-id paper-print">{label}</span>
  </>;
}

// A failed attempt and a passing retry must remain distinct. Group only
// identical revisions, preserving each test/run/result association.
function traceRows(entries) {
  const groups = new Map();
  for (const entry of entries) for (const req of entry.requirements) {
    const key = req.id + '/' + req.revision;
    if (!groups.has(key)) groups.set(key, {key, req, matches:[]});
    groups.get(key).matches.push(entry);
  }
  return [...groups.values()];
}
function Trace({rows}) {
  const {isDemo} = useApp();
  return <section>
    <h2>Requirement traceability</h2>
    <p className="paper-meta">This report shows the revisions used for each run. <span className={isDemo?'paper-screen':''}>Test and requirement links open the current records in RMS.</span></p>
    {!rows.length ? <p>No requirements were linked to these runs.</p> :
      <table className="paper-trace" aria-label="Tested requirement revisions and run results">
        <thead><tr><th scope="col">Requirement as tested</th><th scope="col">Test case and result</th></tr></thead>
        <tbody>{rows.map(({key,req,matches})=><tr key={key}>
          <td><Record item={req}/> <strong>{req.title}</strong><p>{req.statement}</p></td>
          <td>{matches.map(({test,run})=><div key={run.id} className="paper-match">
            <div><Record item={test}/><span className="paper-meta">{run.id}</span></div>
            <Badge value={run.result} plain/>
          </div>)}</td>
        </tr>)}</tbody>
      </table>}
  </section>;
}
function Fields({item,definitions=[],label}) {
  const populated = definitions.filter(def=>item.attributes?.[def.id]?.length);
  if (!populated.length) return null;
  return <div className="paper-fields">
    <h4>{label}</h4>
    <dl>{populated.map(def=>{
      const text = attributeText(def,item.attributes[def.id]);
      const href = def.kind==='url' && safeLink(text);
      return <div key={def.id}>
        <dt>{def.name}</dt>
        <dd>{href?<a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{text}</a>:text}</dd>
      </div>;
    })}</dl>
  </div>;
}
function Run({entry}) {
  const {run,test,authorName,requirements,testDefinitions} = entry;
  return <div className="paper-run">
    <div className="paper-run-head">
      <div className="paper-line"><h3><Record item={test}/> {test.title}</h3><Badge value={run.result}/></div>
      <p className="paper-meta">{run.id} · Recorded by {authorName} · <Time iso={run.createdAt}/></p>
      {!!test.sharedProjectIds?.length&&<p className="paper-meta">System test · {projectIds(test).join(' / ')}</p>}
      <div className="paper-refs"><strong>Requirements</strong>
        {requirements.length?requirements.map(req=><Record key={req.id} item={req}/>):'None linked to this run'}
      </div>
    </div>
    {test.preconditions&&<><h4>Preconditions</h4><p>{test.preconditions}</p></>}
    <Fields label="Test case attributes" item={test} definitions={testDefinitions}/>
    <table className="paper-steps" aria-label={'Procedure for '+test.id+' · '+run.id}>
      <thead><tr><th scope="col">Step</th><th scope="col">Action</th><th scope="col">Expected result</th></tr></thead>
      <tbody>{test.steps.map(({action,expected},i)=><tr key={i}>
        <th scope="row">{i+1}</th><td>{action}</td><td>{expected}</td>
      </tr>)}</tbody>
    </table>
    <h4>Result notes</h4><p>{run.notes||'No notes recorded.'}</p>
    <Fields label="Result attributes" item={run} definitions={run.attributeDefinitions}/>
  </div>;
}
function Evidence({files,href}) {
  if (!files.length) return null;
  // Preserve the attachment numbers used by Word and the evidence archive.
  const numbered = files.map((file,i)=>({...file,number:i+1}));
  const images = numbered.filter(file=>file.mime!=='application/pdf');
  const pdfs = numbered.filter(file=>file.mime==='application/pdf');
  const source = file=>'data:'+file.mime+';base64,'+file.base64;
  function filename(file) {
    return <><a className="paper-screen" download={file.name} href={source(file)} title={'Download '+file.name}>
      <I name="Download" size={14}/>{file.name}
    </a><span className="paper-print">{file.name}</span></>;
  }
  return <section>
    <h2>Evidence</h2>
    <p className="paper-meta">The Evidence ZIP includes all original files.{pdfs.length>0&&' PDF attachments are listed separately below.'}</p>
    {images.map(file=><figure key={file.id}>
      <img alt={file.caption||file.name} src={source(file)}/>
      <figcaption><strong>Figure {file.number}</strong> · {filename(file)}{file.caption&&<p>{file.caption}</p>}</figcaption>
    </figure>)}
    {!!pdfs.length&&<><h3>PDF attachments</h3>
      {pdfs.map(file=><div className="paper-pdf" key={file.id}>
        <strong>PDF {file.number}</strong> · {filename(file)}{file.caption&&<p>{file.caption}</p>}</div>)}</>}
    {href&&<p className="paper-print"><a href={href}>Open this report revision in RMS to download the original files.</a></p>}
  </section>;
}

export function ReportPaper({model}) {
  const {isDemo} = useApp();
  const {entries,attachments,summary,environment,conclusion} = model;
  const rows = traceRows(entries);
  const {split} = reportReferences(entries);
  const narrative = value => split(value).map(({text,item},i) =>
    item ? <Record key={i} item={item} label={text}/> : text);
  const counts = {Runs:entries.length,Passed:0,Failed:0,Blocked:0};
  for (const {run} of entries) counts[run.result]++;
  const href = recordUrl(isDemo,{report:model.id,revision:model.revision});
  const reference = model.id + ' · Revision ' + model.revision;
  return <div className="test-paper" role="article" aria-label={model.title}>
    <div className="paper-mast">
      <div className="paper-line"><span>{model.projectName} · Test report</span>
        {href?<a href={href} target="_blank" rel="noopener noreferrer" title="Open this report revision in RMS">{reference}</a>:<span>{reference}</span>}
      </div>
      <h1>{model.title}</h1>
      <p className="paper-meta">{model.authorName} · <Time iso={model.updatedAt}/></p>
      <dl className="paper-counts">{Object.entries(counts).map(([label,count])=>
        <div key={label}><dt>{label}</dt><dd>{count}</dd></div>
      )}</dl>
    </div>
    {summary&&<section><h2>Summary</h2><p>{narrative(summary)}</p></section>}
    {environment&&<section><h2>Test environment</h2><p>{narrative(environment)}</p></section>}
    <Trace rows={rows}/>
    <section><h2>Test results</h2>{entries.map(entry=><Run key={entry.run.id} entry={entry}/>)}</section>
    {conclusion&&<section><h2>Conclusion</h2><p>{narrative(conclusion)}</p></section>}
    <Evidence files={attachments} href={href}/>
  </div>;
}

// Clone only the saved document. Keep print content available until the
// browser closes the print dialog, including non-blocking Safari dialogs.
export async function printReport(element) {
  const paper = element?.matches('.test-paper') ? element : element?.querySelector('.test-paper');
  if (!paper) throw Error('Open a report before printing.');
  const copy = paper.cloneNode(true);
  // In particular, keep download links and their data URLs out of the PDF.
  for (const node of copy.querySelectorAll('.paper-screen')) node.remove();
  const report = document.createElement('div');
  report.className = 'rms-report';
  report.append(copy);
  document.querySelector('body > .rms-report')?.remove();
  document.body.append(report);
  const cleanup = ()=>{
    if (report.isConnected) document.body.classList.remove('rms-print');
    report.remove();
    window.removeEventListener('afterprint',cleanup);
  };
  try {
    await Promise.all([...copy.querySelectorAll('img')].map(async image=>{
      try { await image.decode(); }
      catch { throw Error('An attached image could not be printed. Check the original file and try again.'); }
    }));
    if (!report.isConnected) return;
    window.addEventListener('afterprint',cleanup);
    document.body.classList.add('rms-print');
    window.print();
  } catch (error) {
    cleanup();
    throw error;
  }
}
