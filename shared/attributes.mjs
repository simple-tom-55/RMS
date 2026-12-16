// Render only validated absolute links. Opening a link is an explicit client
// action. Saving or displaying a reference never contacts its destination.
export function safeLink(value) {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  const authority = /^https?:\/\/([^/?#]+)/i.exec(raw)?.[1];
  if (!authority || /[@\s]/.test(authority) || /[\\\x00-\x1f\x7f]/.test(raw)) return '';
  try {
    const url = new URL(raw);
    return url.hostname && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

// Choices are stored by immutable ID. Resolve labels from the definition
// belonging to the current project, historical revision or frozen baseline.
export function attributeText(definition, value) {
  if (!value?.length) return '';
  if (definition.kind === 'single') return definition.options.find(o => o.id === value)?.label ?? value;
  if (definition.kind === 'multi') {
    // Honor the configured display order independently of the stable stored set.
    const selected = new Set(value);
    return definition.options.filter(o => selected.has(o.id)).map(o => o.label).join('\n');
  }
  return Array.isArray(value) ? value.join('\n') : value;
}

// One namespace per record type. IDs travel with the project and stay stable
// across label edits. Workspaces created before test fields have no arrays yet.
export function definitionKey(scope = 'requirement') {
  switch (scope) {
    case 'requirement': return 'attributes';
    case 'test': return 'testAttributes';
    case 'run': return 'runAttributes';
    default: throw Error('Unknown attribute scope.');
  }
}

export function definitionsFor(project, scope = 'requirement') {
  const stored = project?.[definitionKey(scope)];
  if (stored) return stored;
  if (!project || scope === 'requirement') return [];
  const field = (suffix, name, kind) => ({
    id: project.id + '-' + suffix, name, kind, options: [], archived: false,
  });
  return scope === 'test'
    ? [field('TA001', 'Procedure link', 'url'), field('TA002', 'Automation ID', 'text')]
    : [field('RA001', 'Evidence link', 'url'), field('RA002', 'Execution ID', 'text')];
}

// A bucket location is a copyable reference. It is never opened as a web link,
// fetched, rewritten to a public URL or passed to an external application.
export function safeS3(value) {
  if (typeof value !== 'string') return '';
  const uri = value.trim();
  const bucket = /^s3:\/\/([^/]+)(?:\/.*)?$/.exec(uri)?.[1];
  if (!bucket || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) return '';
  if (bucket.includes('..') || /^\d+\.\d+\.\d+\.\d+$/.test(bucket)) return '';
  if (/[\\?#\x00-\x1f\x7f]/.test(uri)) return '';
  return uri;
}
