// Group before filtering or sorting so each requirement appears only once and
// every matching child keeps its context. Keep records and IDs unchanged.
export function requirementGroups(requirements) {
  const byId = new Map(requirements.map(record => [record.id, record]));
  const roots = new Map();
  const groups = [];
  for (const parent of requirements) {
    if (parent.parentId) continue;
    const group = { parent, children: [] };
    roots.set(parent.id, group);
    groups.push(group);
  }

  // New writes allow only direct children. Older data can have another layer.
  // Resolve the topmost ancestor of each old link without altering its parentId.
  for (const child of requirements) {
    if (!child.parentId) continue;
    let current = child;
    const path = new Set();
    while (!roots.has(current.id)) {
      if (path.has(current.id)) throw Error('Circular parent link at ' + current.id);
      path.add(current.id);
      current = byId.get(current.parentId);
      if (!current || current.projectId !== child.projectId) {
        throw Error('Missing parent in project for ' + child.id);
      }
    }
    const group = roots.get(current.id);
    for (const id of path) roots.set(id, group);
    group.children.push(child);
  }
  return groups;
}
