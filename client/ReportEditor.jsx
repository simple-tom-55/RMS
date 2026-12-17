import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Badge, dateTime, Field, I, Modal, useApp } from './ui.jsx'
import { resultSearch } from './attributeView.mjs'
import { REPORT_BYTES, REPORT_FILES, reportModel, validateReportFile } from '../shared/reports.mjs'

import { citation, reportReferences } from './reportCitations.mjs'

// A rerun may have different wording, links or even a different test title.
// Build the picker from the revisions that were actually exercised.
function runOptions(state, project) {
  const tests = new Set(state.tests.filter(t => t.projectId === project.id).map(t => t.id))
  const runIds = state.runs.filter(run => tests.has(run.testId)).map(run => run.id).reverse()
  const {entries} = reportModel(state, {projectId:project.id, runIds})
  const seen = new Set()
  return entries.map(({run, test, requirements}) => {
    const latest = !seen.has(run.testId)
    seen.add(run.testId)
    const search = [run.result, resultSearch(run, project), ...[test, ...requirements].map(item =>
      citation(item) + ' ' + item.title)].join('\n').toLowerCase()
    return { run, test, requirements, latest, search }
  })
}

function RunPicker({ options, ids, update }) {
  const [query, setQuery] = useState('')
  // Keep preselected entries in view without reordering the list on each click.
  const [ordered] = useState(() => {
    const initial = new Set(ids)
    return [...options].sort((a, b) => initial.has(b.run.id) - initial.has(a.run.id))
  })
  const selected = new Set(ids)
  const matches = ordered.filter(item => item.search.includes(query.trim().toLowerCase()))
  const latest = matches.filter(item => item.latest && !selected.has(item.run.id))
  return <section className="report-pick">
    <div className="split wrap">
      <h3>Test results <span className="page-count" aria-live="polite">{ids.length} selected</span></h3>
      <div className="row">
        <button type="button" className="link" disabled={!latest.length}
          onClick={() => update([...ids, ...latest.map(item => item.run.id)])}>
          {query.trim() ? 'Add matching latest' : 'Add latest per test'}
        </button>
        <button type="button" className="btn sm ghost" disabled={!ids.length} onClick={() => update([])}>Clear all</button>
      </div>
    </div>
    <p className="small muted">Each result brings in the tested requirement IDs, wording and revisions automatically.</p>
    {!options.length ? <p className="rms-editor-note">Record a result in Test cases before creating a report.</p> : <>
      <div className="rms-editor-filter">
        <I name="Search" size={15}/>
        <input type="search" aria-label="Find test results" placeholder="Search tests, requirements, outcomes or evidence"
          value={query} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }}/>
      </div>
      <div className="report-pick-list" role="group" aria-label="Results to include">
        {matches.map(({run, test, requirements, latest}) => <label key={run.id}>
          <input type="checkbox" checked={selected.has(run.id)} onChange={event =>
            update(event.target.checked ? [...ids, run.id] : ids.filter(id => id !== run.id))}/>
          <span>
            <strong><span className="mono">{citation(test)}</span> {test.title}</strong>
            <small>{run.id} · {dateTime(run.createdAt)}{!latest && ' · Earlier run'}</small>
            <small className="report-pick-links"><I name="CornerDownRight" size={13}/>
              {requirements.map(citation).join(', ') || 'No linked requirements'}
            </small>
          </span>
          <Badge value={run.result}/>
        </label>)}
        {!matches.length && <p className="small muted">No matching results. Try another ID or title.</p>}
      </div>
    </>}
  </section>
}

function Narrative({ label, value, onChange, placeholder, references }) {
  const id = useId()
  const ref = useRef(null)
  function insert(event) {
    const input = ref.current
    const start = input.selectionStart
    const end = input.selectionEnd
    const before = value.slice(0, start)
    const after = value.slice(end)
    const text = (/\w$/.test(before) ? ' ' : '') + event.target.value + (/^\w/.test(after) ? ' ' : '')
    onChange(before + text + after)
    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(start + text.length, start + text.length)
    })
  }
  return <div className="field">
    <div className="split wrap">
      <label htmlFor={id}>{label}</label>
      {!!references.size && <select className="report-cite" aria-label={'Insert reference into ' + label}
        value="" onChange={insert}>
        <option value="" disabled>Insert reference…</option>
        {[...references.values()].map(({item}) => <option value={citation(item)} key={citation(item)}>
          {citation(item)} · {item.title}
        </option>)}
      </select>}
    </div>
    <textarea id={id} ref={ref} rows={3} maxLength={10000} placeholder={placeholder}
      value={value} onChange={event => onChange(event.target.value)}/>
  </div>
}

function missingCitations(project, split, data, files) {
  const text = [data.title, data.summary, data.environment, data.conclusion, ...files.map(file => file.caption)].join('\n')
  // Avoid flagging unrelated external identifiers, such as LAB-0321.
  return [...new Set(split(text).filter(part => part.unresolved &&
    part.text.toUpperCase().startsWith(project.id + '-')).map(part => part.text))]
}

const fileSize = file => file.base64.length / 4 * 3 - (file.base64.endsWith('==') ? 2 : file.base64.endsWith('=') ? 1 : 0)
const fileTypes = { png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', pdf:'application/pdf' }

async function readAttachment(file) {
  const extension = file.name.split('.').at(-1).toLowerCase()
  const mime = fileTypes[extension]
  if (!mime || (file.type && file.type !== mime)) throw Error('Choose PNG, JPEG or PDF files.')
  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(Error('Could not read ' + file.name + '. Try choosing it again.'))
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.readAsDataURL(file)
  })
  const result = { name:file.name, mime, base64, caption:'' }
  validateReportFile(result)
  return result
}

function Attachments({ files, update, add, loading }) {
  const picker = useRef(null)
  const used = files.reduce((size, file) => size + fileSize(file), 0)
  return <section className="report-attachments">
    <div className="split wrap">
      <h3>Figures &amp; attachments</h3>
      <small>{files.length} of {REPORT_FILES} files · {(used / 1048576).toFixed(2)} of {REPORT_BYTES / 1048576} MiB</small>
    </div>
    <input hidden type="file" multiple ref={picker} accept="image/png,image/jpeg,application/pdf"
      aria-label="Attach images or PDFs" onChange={event => { add([...event.target.files]); event.target.value = '' }}/>
    <button type="button" className="report-drop" onClick={() => picker.current.click()}
      disabled={loading || files.length >= REPORT_FILES}>
      <I name="FilePlus2" size={20}/>
      <span><strong>Choose files</strong>, drop them here or paste a screenshot<small>PNG, JPEG or PDF</small></span>
    </button>
    <p className="small muted">Images appear in Word and print. Choose Evidence ZIP to include separate PDF files.</p>
    {files.map((file, index) => <div className="report-file" key={index}>
      {file.mime === 'application/pdf'
        ? <span className="report-pdf"><I name="FileText" size={19}/>PDF</span>
        : <img alt={'Preview of ' + file.name} src={'data:' + file.mime + ';base64,' + file.base64}/>}
      <label className="field">
        <span className="ell" title={file.name}>{file.name}</span>
        <input aria-label={'Caption for ' + file.name} placeholder="Add a caption" maxLength={500} value={file.caption}
          onChange={event => update(files.map(item => item === file ? {...item, caption:event.target.value} : item))}/>
      </label>
      <button className="icon-btn" type="button" aria-label={'Remove ' + file.name} title="Remove from this revision"
        onClick={() => update(files.filter(item => item !== file))}><I name="Trash2"/></button>
    </div>)}
  </section>
}

export function ReportEditor({ report, initialRunId, onClose, onSaved }) {
  const {state, project, users, submit, busy, canLeave} = useApp()
  const [options] = useState(() => runOptions(state, project))
  const initial = options.find(item => item.run.id === initialRunId)
  const [data, setData] = useState(() => ({
    title:report?.title ?? initial?.test.title ?? '', summary:report?.summary ?? '',
    environment:report?.environment ?? '', conclusion:report?.conclusion ?? '',
    runIds:report?.runIds ?? (initial ? [initial.run.id] : []),
  }))
  const [files, setFiles] = useState(() => report ? reportModel(state, report, users).attachments : [])
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [dirty, setDirty] = useState(false)
  const {exact:references, split} = useMemo(() => {
    const selected = new Set(data.runIds)
    return reportReferences(options.filter(({run}) => selected.has(run.id)))
  }, [data.runIds, options])
  const missing = missingCitations(project, split, data, files)
  function change(patch) {
    setDirty(true)
    setError('')
    setData(previous => ({...previous, ...patch}))
  }
  function mayDiscard() {
    return !saving && (!dirty || window.confirm('Discard your unsaved report changes?'))
  }
  useEffect(() => {
    canLeave.current = mayDiscard
    return () => { canLeave.current = null }
  }, [dirty, saving])
  function close() {
    if (mayDiscard()) onClose()
  }
  async function add(filesToRead) {
    if (saving || loading || !filesToRead.length) return
    setLoading(true)
    setError('')
    try {
      if (files.length + filesToRead.length > REPORT_FILES) throw Error('Choose up to ' + REPORT_FILES + ' files per report.')
      const total = files.reduce((size, file) => size + fileSize(file), 0) +
        filesToRead.reduce((size, file) => size + file.size, 0)
      if (total > REPORT_BYTES) throw Error('Attachments exceed ' + REPORT_BYTES / 1048576 + ' MiB. Use a smaller file or link the evidence from the test result.')
      const added = await Promise.all(filesToRead.map(readAttachment))
      const content = new Set([...files, ...added].map(file => file.base64))
      if (content.size !== files.length + added.length) throw Error('Choose each file only once. No files were added.')
      setFiles(previous => [...previous, ...added])
      setDirty(true)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }
  async function save(event) {
    event.preventDefault()
    if (busy || saving || loading) return
    if (!data.runIds.length) return setError('Select a test result to include in the report.')
    setSaving(true)
    setError('')
    try {
      const attachments = files.map(file => file.id ? {id:file.id, caption:file.caption} : file)
      const next = await submit({type:'saveReport', projectId:project.id,
        ...(report ? {id:report.id, revision:report.revision} : {}), data:{...data, attachments}})
      onSaved(report ? next.reports.find(item => item.id === report.id) : next.reports.at(-1))
    } catch (e) {
      setError(e.message)
      setSaving(false)
    }
  }
  return <Modal title={report ? 'Edit test report' : 'New test report'} width={760} onClose={close}
    subtitle={report ? report.id + ' · Revision ' + report.revision : project.name}>
    <form className="rms-editor report-editor" aria-busy={saving || loading} onSubmit={save}
      onPaste={event => {
        if (event.clipboardData.files.length) { event.preventDefault(); add([...event.clipboardData.files]) }
      }}
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault() }}
      onDrop={event => {
        if (event.dataTransfer.files.length) { event.preventDefault(); add([...event.dataTransfer.files]) }
      }}>
      <fieldset className="stack" disabled={saving}>
        <Field label="Report title">
          <input required maxLength={180} placeholder="Release verification" value={data.title}
            onChange={event => change({title:event.target.value})}/>
        </Field>
        <RunPicker options={options} ids={data.runIds} update={runIds => change({runIds})}/>
        {[
          ['summary', 'Summary', 'What did you test and why?'],
          ['environment', 'Test environment', 'Build, configuration, equipment and conditions'],
          ['conclusion', 'Conclusion', 'Findings, deviations and follow-up work'],
        ].map(([key, label, placeholder]) => <Narrative key={key} label={label} placeholder={placeholder}
          references={references} value={data[key]} onChange={value => change({[key]:value})}/>)}
        <Attachments files={files} loading={loading} add={add}
          update={next => { setFiles(next); setDirty(true); setError('') }}/>
      </fieldset>
      <div className="rms-editor-footer">
        {error && <div className="error" role="alert">{error}</div>}
        {!!missing.length && <p className="report-missing" role="status">
          Check IDs or specify the tested revision · {missing.join(', ')}
        </p>}
        <div className="actions wrap">
          <small role="status">{loading ? 'Reading files…' :
            data.runIds.length + (data.runIds.length === 1 ? ' result' : ' results') + ' · ' +
            files.length + (files.length === 1 ? ' attachment' : ' attachments')}</small>
          <button className="btn" type="button" onClick={close} disabled={saving}>Cancel</button>
          <button className="btn primary" type="submit" disabled={busy || saving || loading || !options.length}>
            {saving ? 'Saving…' : report ? 'Save revision' : 'Create report'}
          </button>
        </div>
      </div>
    </form>
  </Modal>
}
