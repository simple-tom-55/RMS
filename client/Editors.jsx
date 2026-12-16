import { useMemo, useRef, useState } from 'react'
import { Field, I, Modal, useApp } from './ui.jsx'
import { AttributeDetails, AttributeFields, cleanAttributeValue } from './AttributeValues.jsx'
import { definitionsFor } from '../shared/attributes.mjs'
import { testStatus } from '../shared/domain.mjs'

const kinds = {
  project:     { name: 'project',     collection: 'projects',     width: 480 },
  requirement: { name: 'requirement', collection: 'requirements', width: 640 },
  test:        { name: 'test case',   collection: 'tests',        width: 760 },
  run:         { name: 'test result', collection: 'runs',         width: 640 },
  baseline:    { name: 'baseline',    collection: 'baselines',    width: 490 },
}
const emptyStep = () => ({ action: '', expected: '' })

// Keep editable fields separate from server-assigned identity and revision metadata.
function initialData({ kind, item, parentId, requirementId, level }) {
  if (kind === 'project') return { name: '', prefix: '', description: '' }
  if (kind === 'baseline') return { name: '', description: '' }
  // Evidence belongs to this result alone. Never prefill a prior run's link.
  if (kind === 'run') return { result: '', notes: '', attributes: {} }

  const defaults = { title: '', ownerId: '' }
  if (kind === 'requirement') {
    Object.assign(defaults, {
      statement: '', rationale: '', priority: 'Medium', status: 'Draft',
      type: 'Functional', parentId: parentId || '',
    })
  } else {
    Object.assign(defaults, {
      preconditions: '', steps: [emptyStep()], requirementIds: requirementId ? [requirementId] : [],
    })
  }
  if (item) for (const key of Object.keys(defaults)) defaults[key] = item[key]
  // Level is a draft choice. Only the parent link is saved, so the two cannot
  // disagree later. Keep the selected parent when toggling between the levels.
  if (kind === 'requirement') {
    defaults.level = (defaults.parentId || (!item && level === 2)) ? 2 : 1
  }
  // Only send changes. Hidden or archived attributes retain their saved values.
  defaults.attributes = {}
  return defaults
}

function actionFor({ kind, item }, data, projectId, requirements) {
  if (kind === 'project') return { type: 'createProject', data }
  if (kind === 'baseline') return { type: 'baseline', projectId, ...data }
  const { level, attributes, ...fields } = data
  if (Object.keys(attributes).length) {
    fields.attributes = Object.fromEntries(Object.entries(attributes).map(([id, value]) =>
      [id, cleanAttributeValue(value)]))
  }
  if (kind === 'run') {
    const linked = requirements.filter(req => item.requirementIds.includes(req.id))
    return {
      type: 'run', testId: item.id, testRevision: item.revision,
      requirementRevisions: Object.fromEntries(linked.map(req => [req.id, req.revision])),
      ...fields,
    }
  }
  if (kind === 'requirement') {
    if (level === 2 && !fields.parentId) throw Error('Choose a Level 1 parent for this requirement.')
    fields.parentId = level === 1 ? '' : fields.parentId
  }
  const suffix = kind === 'requirement' ? 'Requirement' : 'Test'
  return item
    ? { type: 'update' + suffix, id: item.id, revision: item.revision, data: fields }
    : { type: 'create' + suffix, projectId, data: fields }
}

export function Editors({ editor, onClose, onSaved }) {
  const { state, project, busy, submit } = useApp()
  // Keep the exact linked revisions the tester saw, even if another user publishes an edit.
  const [snapshot] = useState(() => ({ state, project, editor }))
  const { kind, item } = snapshot.editor
  const { name, collection, width } = kinds[kind]
  const projectId = snapshot.project?.id
  const requirements = useMemo(() => snapshot.state.requirements.filter(req => req.projectId === projectId),
    [snapshot.state, projectId])
  const affectedCount = useMemo(() => {
    if (!item || kind === 'run') return 0
    const linked = kind === 'test' ? [item] :
      snapshot.state.tests.filter(test => test.requirementIds.includes(item.id))
    return linked.filter(test => ['Passed', 'Failed', 'Blocked'].includes(testStatus(snapshot.state, test))).length
  }, [item, kind, snapshot.state])
  const [data, setData] = useState(() => initialData(editor))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const errorRef = useRef(null)
  const title = kind === 'run' ? 'Record test result' : (item ? 'Edit ' : 'New ') + name
  const action = kind === 'run' ? 'Record result' : item ? 'Save changes' : 'Create ' + name
  const subtitle = item ? `${item.id} · Revision ${item.revision}` :
    kind === 'project' ? undefined : snapshot.project?.name

  function change(key, value) {
    setData(prev => ({ ...prev, [key]: value }))
    setError('')
  }

  const field = key => ({ value: data[key], onChange: event => change(key, event.target.value) })
  const props = { item, field, data, change, requirements }

  async function save(event) {
    event.preventDefault()
    if (saving || busy) return
    if (state.version !== snapshot.state.version) {
      setError('The workspace changed while this form was open. Copy your edits and reopen the form.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const next = await submit(actionFor(snapshot.editor, data, projectId, requirements))
      const saved = item && kind !== 'run' ? next[collection].find(record => record.id === item.id)
        : next[collection].at(-1)
      onSaved(saved)
    } catch (error) {
      setError(error.message)
      setSaving(false)
      requestAnimationFrame(() => errorRef.current?.focus())
    }
  }

  return <Modal title={title} subtitle={subtitle} width={width} onClose={() => !saving && onClose()}>
    <form className="rms-editor" onSubmit={save} aria-busy={saving}>
      <fieldset disabled={saving} className="stack">
        {(kind === 'project' || kind === 'baseline') &&
          <ProjectFields {...props} baseline={kind === 'baseline'} project={snapshot.project} state={snapshot.state} />}
        {kind === 'requirement' && <RequirementFields {...props} />}
        {kind === 'test' && <TestFields {...props} />}
        {kind === 'run' && <RunFields {...props} project={snapshot.project} />}
        {data.attributes && <AttributeFields scope={kind} definitions={definitionsFor(snapshot.project, kind)}
          item={kind === 'run' ? undefined : item} edits={data.attributes}
          onChange={edits => change('attributes', edits)} />}
        {affectedCount > 0 && <p className="rms-editor-note">
          Saving a new revision will mark {affectedCount} test {affectedCount === 1 ? 'result' : 'results'} as stale until retested.
        </p>}
      </fieldset>
      <div className="rms-editor-footer">
        {error && <div role="alert" ref={errorRef} tabIndex={-1} className="error">{error}</div>}
        <div className="actions">
          <button className="btn" type="button" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn primary" disabled={saving || busy} type="submit">{saving ? 'Saving…' : action}</button>
        </div>
      </div>
    </form>
  </Modal>
}

function ProjectFields({ baseline, project, state, field, data, change, requirements }) {
  const tests = baseline ? state.tests.filter(test => test.projectId === project.id) : []
  const prefix = data.prefix || 'ATL'
  return <>
    {baseline && <p className="rms-editor-note">
      Save a fixed snapshot of {requirements.length} {requirements.length === 1 ? 'requirement' : 'requirements'} and{' '}
      {tests.length} {tests.length === 1 ? 'test case' : 'test cases'}, including the latest result for each test.
    </p>}
    <Field label={baseline ? 'Baseline name' : 'Project name'}>
      <input required autoFocus maxLength={100} {...field('name')} placeholder={baseline ? 'Release 1.0' : 'Atlas'} />
    </Field>
    {!baseline && <Field label="ID prefix"
      hint={`Use 2–8 letters or digits, starting with a letter. This permanent prefix gives you IDs like ${prefix}-001 and ${prefix}-T001.`}>
      <input required pattern="[A-Z][A-Z0-9]{1,7}" maxLength={8} placeholder="ATL"
        value={data.prefix} onChange={event => change('prefix', event.target.value.toUpperCase())} />
    </Field>}
    <Field label="Description">
      <textarea rows={3} maxLength={10000} placeholder="Optional" {...field('description')} />
    </Field>
  </>
}

function Owner({ field, item }) {
  const { users } = useApp()
  return <Field label="Owner">
    <select {...field('ownerId')}>
      <option value="">Unassigned</option>
      {users.filter(user => user.active || user.id === item?.ownerId).map(user =>
        <option value={user.id} key={user.id}>{user.name}{!user.active && ' (inactive)'}</option>)}
    </select>
  </Field>
}

function Choice({ label, bind, options }) {
  return <Field label={label}>
    <select {...bind}>{options.map(option => <option key={option}>{option}</option>)}</select>
  </Field>
}

function RequirementFields({ field, item, requirements, data, change }) {
  const parents = useMemo(() => requirements.filter(r => !r.parentId && r.id !== item?.id), [requirements, item])
  const hasChildren = item && requirements.some(r => r.parentId === item.id)
  const parent = parents.find(r => r.id === data.parentId)
  const legacyLink = item?.parentId && data.parentId === item.parentId && !parent
  const reason = hasChildren
    ? item.parentId
      ? 'Promote this requirement to Level 1 or move its children before choosing a new parent.'
      : 'Move the children to another parent before changing this requirement to Level 2.'
    : !parents.length ? 'Create a Level 1 requirement in this project before adding children.' : ''
  return <>
    <fieldset className="rms-requirement-level">
      <legend>Requirement level</legend>
      <div>
        {[1, 2].map(level => <label key={level}>
          <input type="radio" name="level" value={level} checked={data.level === level}
            disabled={level === 2 && !!reason} onChange={() => change('level', level)} />
          Level {level} · {level === 1 ? 'Parent' : 'Child'}
        </label>)}
      </div>
      {reason && <small>{reason}</small>}
    </fieldset>
    {data.level === 2 && <div className="rms-editor-parent">
      <Field label="Level 1 parent">
        <select required value={legacyLink ? item.parentId : parent?.id || ''} disabled={!!hasChildren}
          onChange={event => change('parentId', event.target.value)}>
          <option value="">Choose a parent…</option>
          {legacyLink && <option disabled value={item.parentId}>{item.parentId} · Existing link outside the two levels</option>}
          {parents.map(req => <option value={req.id} key={req.id}>{req.id} · {req.title}</option>)}
        </select>
      </Field>
      {parent && <p>{parent.statement}</p>}
      {legacyLink && !hasChildren && <small>The current parent is below Level 1. You can keep this link, choose a new parent or promote this requirement to Level 1.</small>}
    </div>}
    <div className="rms-editor-grid rms-editor-title">
      <Field label="Title">
        <input autoFocus required maxLength={180} placeholder="Short, descriptive title" {...field('title')} />
      </Field>
      <Owner field={field} item={item} />
    </div>
    <Field label="Statement">
      <textarea rows={4} required maxLength={10000} placeholder="The system shall…" {...field('statement')} />
    </Field>
    <div className="rms-editor-grid rms-editor-three">
      <Choice label="Type" bind={field('type')}
        options={['Functional', 'Performance', 'Interface', 'Safety', 'Constraint', 'Usability']} />
      <Choice label="Priority" bind={field('priority')} options={['High', 'Medium', 'Low']} />
      <Choice label="Status" bind={field('status')} options={['Draft', 'In review', 'Approved', 'Retired']} />
    </div>
    <Field label="Rationale">
      <textarea rows={2} maxLength={10000} placeholder="Why is this needed? (optional)" {...field('rationale')} />
    </Field>
  </>
}

function TestFields({ item, data, field, change, requirements }) {
  return <>
    <div className="rms-editor-grid rms-editor-title">
      <Field label="Title">
        <input autoFocus required maxLength={180} placeholder="Test case name" {...field('title')} />
      </Field>
      <Owner field={field} item={item} />
    </div>
    <Field label="Preconditions">
      <textarea rows={2} maxLength={10000} placeholder="Equipment, configuration or other setup (optional)" {...field('preconditions')} />
    </Field>
    <Steps steps={data.steps} update={steps => change('steps', steps)} />
    <Links requirements={requirements} ids={data.requirementIds} update={ids => change('requirementIds', ids)} />
  </>
}

function StepButton({ label, icon, disabled, onClick }) {
  return <button type="button" className="icon-btn" aria-label={label} title={label}
    disabled={disabled} onClick={onClick}><I name={icon} size={15} /></button>
}

function Steps({ steps, update }) {
  const list = useRef(null)
  function edit(index, key, value) {
    update(steps.map((step, i) => i === index ? { ...step, [key]: value } : step))
  }
  function focus(index) {
    requestAnimationFrame(() => list.current?.children[index]?.querySelector('textarea')?.focus())
  }
  function move(index, to) {
    const next = [...steps]
    next.splice(to, 0, ...next.splice(index, 1))
    update(next)
    focus(to)
  }
  return <section className="rms-editor-procedure">
    <h3>Procedure</h3>
    <div ref={list}>
      {steps.map((step, i) => <div className="rms-editor-step" key={i}>
        <div className="row">
          <strong>Step {i + 1}</strong>
          <StepButton label={`Move step ${i + 1} up`} icon="ArrowUp" onClick={() => move(i, i - 1)} disabled={i === 0} />
          <StepButton label={`Move step ${i + 1} down`} icon="ArrowDown" onClick={() => move(i, i + 1)} disabled={i === steps.length - 1} />
          <StepButton label={`Remove step ${i + 1}`} icon="Trash2" disabled={steps.length === 1} onClick={() => {
            update(steps.filter((_, index) => index !== i))
            focus(Math.min(i, steps.length - 2))
          }} />
        </div>
        <div className="rms-editor-grid">
          <textarea aria-label={`Step ${i + 1} action`} placeholder="Action" required rows={2} maxLength={4000}
            value={step.action} onChange={event => edit(i, 'action', event.target.value)} />
          <textarea aria-label={`Step ${i + 1} expected result`} placeholder="Expected result" required rows={2} maxLength={4000}
            value={step.expected} onChange={event => edit(i, 'expected', event.target.value)} />
        </div>
      </div>)}
    </div>
    <button type="button" className="btn sm" disabled={steps.length === 200}
      onClick={() => { update([...steps, emptyStep()]); focus(steps.length) }}>
      <I name="Plus" size={14} /> Add step
    </button>
  </section>
}

function Links({ requirements, ids, update }) {
  const [query, setQuery] = useState('')
  // Show existing links first without shuffling rows on each click.
  const [ordered] = useState(() => {
    const initial = new Set(ids)
    return [...requirements.filter(req => initial.has(req.id)), ...requirements.filter(req => !initial.has(req.id))]
  })
  const selected = new Set(ids)
  const parentIds = new Set(requirements.filter(req => !req.parentId).map(req => req.id))
  const matches = ordered.filter(req => (req.id + ' ' + req.title).toLowerCase().includes(query.trim().toLowerCase()))
  return <section className="rms-editor-links">
    <h3>Linked requirements <span className="muted small">{ids.length} selected</span></h3>
    {requirements.length === 0 ? <p className="muted">No requirements in this project yet.</p> : <>
      <div className="rms-editor-filter">
        <I name="Search" size={15} />
        <input type="search" placeholder="Find by ID or title" aria-label="Find requirements" value={query}
          onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }}
          onChange={event => setQuery(event.target.value)} />
      </div>
      <div className="rms-editor-options">
        {matches.map(req => <label key={req.id}>
          <input type="checkbox" checked={selected.has(req.id)} onChange={event => {
            update(event.target.checked ? [...ids, req.id] : ids.filter(id => id !== req.id))
          }} />
          <span className="muted">{!req.parentId ? 'L1' : parentIds.has(req.parentId) ? 'L2' : 'Legacy'} · {req.id}</span> {req.title}
        </label>)}
        {!matches.length && <p className="muted small">No matching requirements.</p>}
      </div>
    </>}
  </section>
}

function RunFields({ item, data, change, field, requirements, project }) {
  const linked = requirements.filter(req => item.requirementIds.includes(req.id))
  return <>
    <section className="rms-editor-run">
      <h3 data-initial-focus tabIndex={-1}>{item.title}</h3>
      {item.preconditions && <p><strong>Preconditions</strong>{' '}{item.preconditions}</p>}
      <ol>{item.steps.map((step, i) => <li key={i}>
        <p>{step.action}</p><p className="muted"><strong>Expected</strong>{' '}{step.expected}</p>
      </li>)}</ol>
      {linked.length > 0 && <div className="small muted">
        Linked revisions · {linked.map(req => req.id + ' v' + req.revision).join(', ')}
      </div>}
      <AttributeDetails item={item} definitions={definitionsFor(project, 'test')} heading="Test case attributes" />
    </section>
    <fieldset className="rms-editor-result">
      <legend>Result</legend>
      <div className="rms-editor-grid rms-editor-three">
        {['Passed', 'Failed', 'Blocked'].map((result, index) => <label key={result} data-result={result}>
          <input type="radio" name="result" value={result} checked={data.result === result}
            onChange={() => change('result', result)} required />
          <I name={['CircleCheck', 'CircleX', 'CircleMinus'][index]} size={16} />
          {result}
        </label>)}
      </div>
    </fieldset>
    <Field label="Notes">
      <textarea rows={3} maxLength={10000} {...field('notes')} placeholder="Observations or deviations from the expected result (optional)" />
    </Field>
  </>
}
