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
