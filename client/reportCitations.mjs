// A text citation needs to identify a tested revision. If multiple revisions of
// an item appear, an unversioned ID is ambiguous and must not silently link.
export const citation = item => item.id + ' v' + item.revision;

export function reportReferences(entries) {
  const exact = new Map(), byId = new Map();
  entries.forEach(({test,requirements}, index) => {
    for (const item of [...requirements,test]) {
      const label = citation(item);
      if (exact.has(label)) continue;
      const ref = {item, index};
      exact.set(label, ref);
      byId.set(item.id, byId.has(item.id) ? null : ref);
    }
  });
  function split(value) {
    const parts = [];
    let cursor = 0;
    for (const match of value.matchAll(/\b[A-Z][A-Z0-9]{1,7}-T?\d{3,}(?: v\d+)?\b/gi)) {
      if (cursor < match.index) parts.push({text:value.slice(cursor, match.index)});
      const text=match[0];
      const ref=exact.get(text) || byId.get(text);
      parts.push(ref ? {text, ...ref} : {text, unresolved:true});
      cursor=match.index+text.length;
    }
    if (cursor < value.length) parts.push({text:value.slice(cursor)});
    return parts;
  }
  return {exact,split};
}
