import { Field, I } from './ui.jsx'
import { attributeText, safeLink } from '../shared/attributes.mjs'

// Keep blank lines while typing. Only normalize the list when submitting.
export function cleanAttributeValue(value) {
  return Array.isArray(value)
    ? value.map(entry => entry.trim()).filter(Boolean)
    : (value ?? '').trim()
}

export function AttributeInput({ definition, value, onChange }) {
  const { name, kind, options } = definition
  if (kind === 'multi') {
    const selected = new Set(Array.isArray(value) ? value : [])
    return <fieldset className="rms-attribute-checks">
      <legend>{name}</legend>
      <div>
        {options.map(({ id, label }) => <label key={id}>
          <input type="checkbox" checked={selected.has(id)} onChange={event => {
            const ids = options.map(option => option.id)
            onChange(ids.filter(key => key === id ? event.target.checked : selected.has(key)))
          }} />
          {label}
        </label>)}
      </div>
    </fieldset>
  }
  if (kind === 'list') return <Field label={name} hint="One item per line. Up to 100 items, 300 characters each.">
    <textarea rows={3} value={Array.isArray(value) ? value.join('\n') : ''} placeholder="Enter one item per line"
      onChange={event => onChange(event.target.value.split('\n'))} />
  </Field>
  const input = { value: value ?? '', onChange: event => onChange(event.target.value) }
  if (kind === 'single') return <Field label={name}>
    <select {...input}>
      <option value="">No selection</option>
      {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select>
  </Field>
  if (kind === 'url') return <Field label={name}>
    <input type="url" maxLength={4000} placeholder="https://" autoComplete="off" spellCheck={false} {...input} />
  </Field>
  return <Field label={name}>
    <textarea rows={2} maxLength={4000} placeholder="Optional" {...input} />
  </Field>
}

export function AttributeFields({ definitions = [], item, edits, onChange }) {
  const active = definitions.filter(def => !def.archived)
  if (!active.length) return null
  return <section className="rms-attribute-fields">
    <h3>Attributes</h3>
    {active.map(def => <AttributeInput key={def.id} definition={def}
      value={edits[def.id] ?? item?.attributes?.[def.id]}
      onChange={value => onChange({ ...edits, [def.id]: value })} />)}
  </section>
}

function Reference({ href, name, title }) {
  const url = new URL(href)
  let filename = url.pathname.split('/').filter(Boolean).at(-1)
  if (filename) {
    try { filename = decodeURIComponent(filename) } catch { /* Keep the original path segment. */ }
    if (filename.length > 54) filename = filename.slice(0, 32) + '…' + filename.slice(-18)
  }
  return <a className="rms-attribute-link" href={href} title={title}
    target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
    aria-label={[name, url.host, filename, 'opens in a new tab'].filter(Boolean).join(' · ')}
    onClick={event => event.stopPropagation()}>
    <I name="ExternalLink" size={14} />
    <span><bdi dir="ltr">{url.host}</bdi>{filename && <> / <bdi>{filename}</bdi></>}</span>
  </a>
}

// Reused in the register, traceability, details and frozen revisions.
export function AttributeValue({ definition, value }) {
  if (!value?.length) return <span className="muted">—</span>
  if (definition.kind === 'url') {
    const href = safeLink(value)
    if (href) return <Reference href={href} name={definition.name} title={value} />
  }
  const text = attributeText(definition, value)
  if (Array.isArray(value)) return <ul className="rms-attribute-list">
    {text.split('\n').map((line, index) => <li key={index}>{line}</li>)}
  </ul>
  return <span className="rms-attribute-text">{text}</span>
}

export function AttributeDetails({ item, definitions = [], includeArchived = false, linksOnly = false }) {
  const fields = definitions.filter(def => (includeArchived || !def.archived) &&
    (!linksOnly || def.kind === 'url') && item.attributes?.[def.id]?.length)
  if (!fields.length) return null
  return <section className="rms-attribute-details">
    <h3>{linksOnly ? 'References' : 'Attributes'}</h3>
    <dl>{fields.map(def => <div key={def.id}>
      <dt>{def.name}{def.archived && ' (archived)'}</dt>
      <dd><AttributeValue definition={def} value={item.attributes[def.id]} /></dd>
    </div>)}</dl>
  </section>
}

// Compare IDs and stored values, then resolve the labels on each side against
// the definitions in effect at that revision.
export function AttributeChanges({ before, after }) {
  const previous = before.snapshot.attributes || {}
  const current = after.snapshot.attributes || {}
  const ids = new Set([...Object.keys(previous), ...Object.keys(current)])
  return [...ids].filter(id => JSON.stringify(previous[id]) !== JSON.stringify(current[id])).map(id => {
    const oldDef = before.attributeDefinitions?.find(def => def.id === id)
    const newDef = after.attributeDefinitions?.find(def => def.id === id)
    const def = newDef || oldDef
    if (!def) return null
    return <div className="diff" key={id}>
      <strong>{def.name}</strong>
      <div className="removed">
        <span>Before{oldDef && oldDef.name !== def.name && ' · ' + oldDef.name}</span>
        <div><AttributeValue definition={oldDef || def} value={previous[id]} /></div>
      </div>
      <div className="added">
        <span>After</span>
        <div><AttributeValue definition={def} value={current[id]} /></div>
      </div>
    </div>
  })
}
