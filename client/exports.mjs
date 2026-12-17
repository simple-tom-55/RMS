import { requirementStatus, testStatus } from '../shared/domain.mjs';
import { requirementGroups } from '../shared/hierarchy.mjs';
import { dependencies, inProject, localHierarchy, projectFieldsFor, projectIds } from '../shared/projects.mjs';
import { attributeText } from '../shared/attributes.mjs';

// Files are assembled in the browser. No source data leaves this tab.
const utf8 = new TextEncoder();

export function csvText(rows) {
  const field = value => {
    const raw = String(value ?? '');
    // Neutralize spreadsheet formula prefixes, including values following whitespace.
    // JSON is the lossless option. In XLSX, cells have explicit data types.
    const safe = /^[\t\r\n]|^\s*[=+\-@＝＋－＠]/u.test(raw) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return '\uFEFF' + rows.map(row => row.map(field).join(',')).join('\r\n') + '\r\n';
}

// Small ZIP writer for Office documents and their original evidence files.
// STORE mode avoids shipping a compression dependency to air-gapped browsers.
function checksum(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let n = 0; n < 8; n++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function archive(files, mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
  const headers = [], directory = [];
  let offset = 0, directoryBytes = 0;
  for (const [path, data] of Object.entries(files)) {
    const name = utf8.encode(path);
    const body = data instanceof Uint8Array ? data : utf8.encode(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true); // Extract with ZIP 2.0
    local.setUint16(6, 0x800, true); // UTF-8 filenames
    local.setUint16(12, 33, true); // Minimum DOS date, Jan 1 1980
    local.setUint32(14, checksum(body), true);
    local.setUint32(18, body.length, true);
    local.setUint32(22, body.length, true);
    local.setUint16(26, name.length, true);
    headers.push(local, name, body);

    const record = new DataView(new ArrayBuffer(46));
    record.setUint32(0, 0x02014b50, true);
    record.setUint16(4, 20, true);
    new Uint8Array(record.buffer).set(new Uint8Array(local.buffer, 4), 6);
    record.setUint32(42, offset, true);
    directory.push(record, name);
    directoryBytes += record.byteLength + name.length;
    offset += local.byteLength + name.length + body.length;
  }
  if (offset + directoryBytes > 0xffffffff || directory.length / 2 > 65535)
    throw Error('Archive is too large. Export JSON instead.');
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, headers.length / 3, true);
  end.setUint16(10, headers.length / 3, true);
  end.setUint32(12, directoryBytes, true);
  end.setUint32(16, offset, true);
  return new Blob([...headers, ...directory, end], { type: mime });
}

const sheetNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const linkNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageNS = 'http://schemas.openxmlformats.org/package/2006';
const sheetType = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

function xmlText(value) {
  const raw = String(value ?? '');
  if (raw.length > 32767) throw Error('A cell exceeds Excel’s 32,767-character limit. Export JSON instead.');
  return raw.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
    .replace(/_(?=x[\da-f]{4}_)/ig, '_x005F_')
    .replace(/[\x00-\x08\x0b-\x1f\ufffe\uffff]/g,
      char => '_x' + char.charCodeAt(0).toString(16).padStart(4, '0') + '_');
}

function worksheet({ widths, rows, idColumns = [0] }) {
  if (rows.length > 1048576) throw Error('This sheet exceeds Excel’s row limit. Export JSON instead.');
  if (widths.length > 16384) throw Error('This sheet exceeds Excel’s column limit. Export JSON instead.');
  // Custom fields can extend a worksheet past column Z.
  const columns = widths.map((_, index) => {
    let letters = '';
    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
      letters = String.fromCharCode(65 + (n - 1) % 26) + letters;
    }
    return letters;
  });
  const range = 'A1:' + columns.at(-1) + rows.length;
  const rowXml = rows.map((row, r) => {
    let lines = 1;
    const cells = row.map((value, c) => {
      const ref = columns[c] + (r + 1);
      const style = !r ? 1 : (r % 2 ? 2 : 4) + (idColumns.includes(c) ? 1 : 0);
      if (typeof value === 'number') return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
      const text = String(value ?? '');
      lines = Math.max(lines, text.split(/\r\n?|\n/).reduce((n, line) =>
        n + Math.max(1, Math.ceil(line.length / (widths[c] * 0.88))), 0));
      return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlText(text)}</t></is></c>`;
    });
    const height = Math.min(399, lines * 16 + (r ? 10 : 12));
    return `<row r="${r + 1}" ht="${height}" customHeight="1">${cells.join('')}</row>`;
  }).join('');
  return `<worksheet xmlns="${sheetNS}">
    <dimension ref="${range}"/>
    <sheetViews><sheetView showGridLines="0" workbookViewId="0">
      <pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/>
      <selection pane="bottomRight" activeCell="B2" sqref="B2"/>
    </sheetView></sheetViews>
    <cols>${widths.map((width, i) => `<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join('')}</cols>
    <sheetData>${rowXml}</sheetData>
    <autoFilter ref="${range}"/>
  </worksheet>`;
}

const styles = `<styleSheet xmlns="${sheetNS}">
  <fonts count="3">
    <font><sz val="11"/><color rgb="FF223146"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF4141BA"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF252656"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF3F3FD"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="6">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    ${[[1,2],[0,0],[2,0],[0,3],[2,3]].map(([font, fill]) =>
      `<xf numFmtId="0" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyAlignment="1" applyFont="1" applyFill="1">
        <alignment vertical="${font === 1 ? 'center' : 'top'}" wrapText="1"/>
      </xf>`).join('')}
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

export function workbook(tables) {
  const files = {
    '[Content_Types].xml': `<Types xmlns="${packageNS}/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="${sheetType}.sheet.main+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="${sheetType}.styles+xml"/>
      ${tables.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="${sheetType}.worksheet+xml"/>`).join('')}
    </Types>`,
    '_rels/.rels': `<Relationships xmlns="${packageNS}/relationships">
      <Relationship Id="rId1" Type="${linkNS}/officeDocument" Target="xl/workbook.xml"/>
    </Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${sheetNS}" xmlns:r="${linkNS}"><sheets>
      ${tables.map(({ name }, i) => `<sheet name="${xmlText(name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}
    </sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${packageNS}/relationships">
      ${tables.map((_, i) => `<Relationship Id="rId${i+1}" Type="${linkNS}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}
      <Relationship Id="styles" Type="${linkNS}/styles" Target="styles.xml"/>
    </Relationships>`,
    'xl/styles.xml': styles
  };
  tables.forEach((table, i) => { files[`xl/worksheets/sheet${i+1}.xml`] = worksheet(table); });
  return archive(files);
}

function projectData(state, projectId, users) {
  const project = state.projects.find(p => p.id === projectId);
  if (!project) throw Error('Choose a project to export.');
  const belongs = item => inProject(item,projectId);
  const requirements = state.requirements.filter(belongs);
  // The list, matrix and printout share one parent-first ordering. Keep the
  // actual parent ID on older records that were nested below the second level.
  const outline = requirementGroups(localHierarchy(requirements)).flatMap(({parent, children}) => [
    {root: parent, record: parent, level: parent.externalParentId ? 'Shared child' : 'Level 1'},
    ...children.map(record => ({
      root: parent, record, level: record.parentId === parent.id ? 'Level 2' : 'Legacy descendant'
    }))
  ]);
  const tests = state.tests.filter(belongs);
  const itemIds = new Set([projectId, ...requirements.map(r => r.id), ...tests.map(t => t.id)]);
  const runs = state.runs.filter(run => itemIds.has(run.testId));
  const latest = new Map(runs.map(run => [run.testId, run]));
  const names = new Map(users.map(user => [user.id, user.name]));
  const links = new Map(requirements.map(r => [r.id, []]));
  for (const test of tests) {
    for (const id of test.requirementIds) links.get(id)?.push(test.id);
  }
  const status = new Map([
    ...requirements.map(r => [r.id, requirementStatus(state, r, projectId)]),
    ...tests.map(t => [t.id, testStatus(state, t)])
  ]);
  return {
    project, external:dependencies(state,tests,projectId),
    attributes: projectFieldsFor(state.projects,requirements,project,'requirement'),
    testAttributes: projectFieldsFor(state.projects,tests,project,'test'),
    runAttributes: projectFieldsFor(state.projects,tests,project,'run'),
    outline, tests, links, status, runs, latest,
    name: id => names.get(id) ?? (id || 'Unassigned'),
    comments: state.comments.filter(c => itemIds.has(c.itemId)),
    history: state.history.filter(h => itemIds.has(h.itemId)),
    baselines: state.baselines.filter(belongs)
  };
}

const fieldLabel = field => field.name + (field.archived ? ' [archived]' : '');
const fieldHeader = field => (field.archived ? 'Archived attribute · ' : 'Attribute · ') + field.name;
const widthsFor = fields => fields.map(f => f.kind === 'url' ? 48 : f.kind === 'single' ? 28 : 36);
const revisionList = run => Object.entries(run.requirementRevisions).map(([id, rev]) => id + ' v' + rev).join(', ');

function requirementRows({ outline, links, name, status, attributes }, includeSharing=false) {
  return [
    ['ID', 'Title', 'Statement', 'Level', 'Status', 'Priority', 'Owner', 'Type', 'Parent ID', 'Test IDs',
      'Verification', 'Revision', 'Rationale', 'Updated (UTC)', 'Updated by', 'Created (UTC)', 'Created by', 'Owner ID',
      ...attributes.map(fieldHeader), ...(includeSharing?['Home project','Shared with','Adapted from','Source revision']:[])],
    ...outline.map(({record:r, level}) => [
      r.id, r.title, r.statement, level, r.status, r.priority, name(r.ownerId), r.type, r.externalParentId || r.parentId, links.get(r.id).join(', '),
      status.get(r.id), r.revision, r.rationale, r.updatedAt, name(r.updatedBy), r.createdAt, name(r.createdBy), r.ownerId,
      ...attributes.map(field => attributeText(field, r.attributes?.[field.id])),
      ...(includeSharing?[r.projectId,r.sharedProjectIds?.join(', '),r.derivedFrom?.id,r.derivedFrom?.revision]:[])
    ])
  ];
}

// Align columns by permanent ID. Project revisions show the options available
// at the time. Item revisions use the saved labels even after renames.
function historicalFields({ snapshot, attributeDefinitions }, attributes, projectId) {
  const projectRevision = snapshot.id === projectId;
  const saved = projectRevision
    ? [snapshot.attributes, snapshot.testAttributes, snapshot.runAttributes].filter(Array.isArray).flat()
    : attributeDefinitions ?? attributes;
  const byId = new Map(saved.map(field => [field.id, field]));
  return attributes.map(current => {
    const field = byId.get(current.id);
    if (!field) return '';
    if (projectRevision) {
      return [fieldLabel(field) + ' · ' + field.kind, ...field.options.map(o => o.label)].join('\n');
    }
    const value = attributeText(field, snapshot.attributes?.[field.id]);
    return value && field.name !== current.name ? field.name + ' · ' + value : value;
  });
}

// A rename must not turn a machine-readable URI or execution ID into a caption.
// Put the original field names in their own cell and keep each value intact.
function runFields(run, definitions) {
  const byId = new Map((run.attributeDefinitions ?? definitions).map(field => [field.id, field]));
  const renamed = [];
  const values = definitions.map(column => {
    const field = byId.get(column.id);
    if (!field) return '';
    const value = attributeText(field, run.attributes?.[field.id]);
    if (value && field.name !== column.name) renamed.push(column.name + ' ← ' + field.name);
    return value;
  });
  return [...values, renamed.join('\n')];
}

function tables(data) {
  const { project, outline, tests, runs, latest, links, comments, history, baselines, name, status,
    attributes, testAttributes, runAttributes } = data;
  const crossProject = history.filter(h=>h.snapshot.sharedProjectIds || h.snapshot.derivedFrom);
  const historyFields = [...attributes, ...testAttributes, ...runAttributes];
  const lowerTier = outline.some(({level}) => level === 'Legacy descendant') ? 'Descendant' : 'Level 2';
  // An explicit test target keeps direct parent evidence separate from its
  // children's. Repeat the root for filtering and include untested records.
  const traceRows = outline.flatMap(({root, record, level}) => {
    const child = root.id === record.id ? null : record;
    const ids = links.get(record.id);
    return (ids.length ? ids : [null]).map(id => [
      root.id, root.statement, child?.id, child?.statement,
      record.id, record.revision, status.get(record.id), id, status.get(id), latest.get(id)?.id,
      level, record.externalParentId || record.parentId, root.title, child?.title
    ]);
  });
  return [
    {
      name: 'Requirements', widths: [17, 36, 66, 21, 17, 14, 24, 20, 16, 28, 17, 14, 42, 30, 24, 30, 24, 16, ...widthsFor(attributes)],
      rows: requirementRows(data)
    },
    {
      name: 'Traceability', widths: [17, 45, 17, 45, 17, 14, 18, 17, 17, 18, 21, 18, 38, 38], idColumns: [0, 2],
      rows: [
        ['Level 1 ID', 'Level 1 statement', lowerTier + ' ID', lowerTier + ' statement',
          'Test target ID', 'Revision', 'Verification', 'Test ID', 'Test status', 'Last run ID',
          'Target level', 'Direct parent', 'Level 1 title', lowerTier + ' title'],
        ...traceRows
      ]
    },
    {
      name: 'Test cases', widths: [17, 40, 38, 17, 22, 14, 48, 30, 24, 30, 24, 16, ...widthsFor(testAttributes)],
      rows: [
        ['Test ID', 'Title', 'Requirements', 'Status', 'Owner', 'Revision', 'Preconditions', 'Updated (UTC)',
          'Updated by', 'Created (UTC)', 'Created by', 'Owner ID', ...testAttributes.map(fieldHeader)],
        ...tests.map(t => [t.id, t.title, t.requirementIds.join(', '), status.get(t.id), name(t.ownerId), t.revision,
          t.preconditions, t.updatedAt, name(t.updatedBy), t.createdAt, name(t.createdBy), t.ownerId,
          ...testAttributes.map(field => attributeText(field, t.attributes?.[field.id]))])
      ]
    },
    {
      name: 'Steps', widths: [17, 12, 60, 60],
      rows: [
        ['Test ID', 'Step', 'Action', 'Expected result'],
        ...tests.flatMap(t => t.steps.map((s, i) => [t.id, i + 1, s.action, s.expected]))
      ]
    },
    {
      name: 'Runs', widths: [24, 17, 17, 15, 43, 54, 22, 30, 21, ...widthsFor(runAttributes), 42],
      rows: [
        ['Run ID', 'Test ID', 'Test revision', 'Result', 'Requirement revisions', 'Notes', 'Run by', 'Run at (UTC)',
          'Evidence status', ...runAttributes.map(fieldHeader), 'Renamed fields (current ← original)'],
        ...runs.map(r => [r.id, r.testId, r.testRevision, r.result, revisionList(r), r.notes, name(r.authorId), r.createdAt,
          latest.get(r.testId) !== r ? 'Superseded' : status.get(r.testId) === 'Stale' ? 'Stale' : 'Current',
          ...runFields(r, runAttributes)])
      ]
    },
    {
      name: 'Comments', widths: [18, 75, 22, 30, 24],
      rows: [
        ['Item ID', 'Comment', 'Author', 'Created (UTC)', 'Comment ID'],
        ...comments.map(c => [c.itemId, c.text, name(c.authorId), c.createdAt, c.id])
      ]
    },
    {
      name: 'Revision history', widths: [18, 14, 40, 60, 16, 24, 30, 18, 36, ...widthsFor(historyFields)],
      rows: [
        ['Item ID', 'Revision', 'Title', 'Statement or preconditions', 'Status', 'Author', 'Saved (UTC)', 'Parent ID', 'Requirement IDs',
          ...attributes.map(fieldHeader), ...testAttributes.map(f => 'Test case · ' + fieldLabel(f)),
          ...runAttributes.map(f => 'Result field · ' + fieldLabel(f))],
        ...history.map(entry => {
          const { itemId, revision, snapshot: s, authorId, createdAt } = entry;
          return [itemId, revision, s.title ?? s.name, s.statement ?? s.preconditions ?? s.description, s.status,
            name(authorId), createdAt, s.parentId, s.requirementIds?.join(', '), ...historicalFields(entry, historyFields, project.id)];
        })
      ]
    },
    {
      name: 'Baselines', widths: [24, 38, 54, 19, 14, 12, 24, 30],
      rows: [
        ['Baseline ID', 'Name', 'Description', 'Requirements', 'Test cases', 'Runs', 'Created by', 'Created (UTC)'],
        ...baselines.map(b => [b.id, b.name, b.description, b.requirements.length, b.tests.length,
          b.runs.length, name(b.createdBy), b.createdAt])
      ]
    },
    ...(crossProject.length ? [{
      name:'Project sharing', widths:[18,14,15,32,22,15],
      rows:[['Record','Revision','Home project','Shared with','Adapted from','Source revision'],
        ...crossProject.map(({snapshot:r})=>[r.id,r.revision,r.projectId,r.sharedProjectIds?.join(', '),r.derivedFrom?.id,r.derivedFrom?.revision])]
    }] : []),
    ...(data.external.length ? [{
      name:'Linked requirements',widths:[19,16,18,40,70,35],
      rows:[['Requirement','Revision','Home project','Title','Statement','Test IDs'],
        ...data.external.map(r=>[r.id,r.revision,r.projectId,r.title,r.statement,tests.filter(t=>t.requirementIds.includes(r.id)).map(t=>t.id).join(', ')])]
    }] : [])
  ];
}

export function exportFile(format, state, projectId, users, timestamp = new Date().toISOString()) {
  const day = timestamp.slice(0, 10);
  if (format === 'json') {
    const directory = users.map(({ id, name, email, role, active }) => ({ id, name, email, role, active }));
    const json = JSON.stringify({ format: 'rms.workspace', exportedAt: timestamp, state, users: directory }, null, 2);
    return { filename: `RMS-workspace-${day}.json`, blob: new Blob([json], { type: 'application/json' }) };
  }
  const project = projectData(state, projectId, users);
  if (format === 'xlsx') {
    return { filename: `${projectId}-project-${day}.xlsx`, blob: workbook(tables(project)) };
  }
  if (format === 'csv') {
    const csv = csvText(requirementRows(project,true));
    return { filename: `${projectId}-requirements-${day}.csv`, blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }) };
  }
  throw Error('Choose a supported file format.');
}

// Use text nodes throughout. Requirement text and notes are never interpreted as HTML.
function printSpecification({ project, external, attributes, testAttributes, runAttributes, outline, tests, links, status, name, latest }) {
  const element = (parent, tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    parent.append(node);
    return node;
  };
  const report = document.createElement('div');
  report.className = 'rms-report';
  const header = element(report, 'header');
  const timestamp = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  element(header, 'p', `RMS    /    ${project.id}    /    ${timestamp}`, 'rms-kicker');
  element(header, 'h1', project.name + ' specification');
  if (project.description) element(header, 'p', project.description);
  const linked = outline.filter(({record}) => links.get(record.id).length).length;
  const passed = outline.filter(({record}) => status.get(record.id) === 'Passed').length;
  element(header, 'p', `${outline.length} requirements    /    ${linked} linked to tests    /    ${passed} passed    /    ${tests.length} test cases`, 'rms-counts');
  function itemHeader(item, metadata) {
    const article = element(report, 'article');
    element(article, 'div', [item.id, 'v' + item.revision, ...metadata].join('   ·   '), 'rms-kicker');
    element(article, 'h3', item.title);
    return article;
  }
  function detail(article, label, value) {
    if (!value) return;
    const line = element(article, 'p', '', 'rms-detail');
    element(line, 'strong', label + '   ');
    line.append(String(value));
  }
  function printAttributes(article, item, definitions) {
    for (const field of definitions) {
      const raw = item.attributes?.[field.id];
      const value = attributeText(field, raw);
      if (value) detail(article, fieldLabel(field), Array.isArray(raw) ? '\n• ' + value.replaceAll('\n', '\n• ') : value);
    }
  }
  element(report, 'h2', 'Requirements');
  if (!outline.length) element(report, 'p', 'No requirements recorded.');
  for (const {root, record:req, level} of outline) {
    const article = itemHeader(req, [level, req.status, req.type, req.priority + ' priority']);
    article.className = root.id === req.id ? 'rms-root' : 'rms-child';
    element(article, 'p', req.statement);
    detail(article, 'Rationale', req.rationale);
    detail(article, 'Owner', name(req.ownerId));
    detail(article, 'Parent', req.externalParentId || req.parentId);
    if(req.sharedProjectIds?.length)detail(article,'Projects',projectIds(req).join(', '));
    if(req.derivedFrom)detail(article,'Adapted from',req.derivedFrom.id+' v'+req.derivedFrom.revision);
    detail(article, 'Verification', [status.get(req.id), ...links.get(req.id)].join('   ·   '));
    printAttributes(article, req, attributes);
  }
  if(external.length)element(report,'h2','Linked requirements from other projects');
  for(const req of external)element(report,'p',req.id+' v'+req.revision+' · '+req.statement);
  if (tests.length) element(report, 'h2', 'Test procedures', 'rms-new-page');
  for (const test of tests) {
    const article = itemHeader(test, [status.get(test.id)]);
    detail(article, 'Owner', name(test.ownerId));
    if(test.sharedProjectIds?.length)detail(article,'Projects',projectIds(test).join(', '));
    detail(article, 'Requirements', test.requirementIds.join(', ') || 'None linked');
    printAttributes(article, test, testAttributes);
    detail(article, 'Preconditions', test.preconditions);
    const steps = element(article, 'ol');
    for (const { action, expected } of test.steps) {
      const step = element(steps, 'li', action);
      detail(step, 'Expected', expected);
    }
    const run = latest.get(test.id);
    if (run) {
      const label = status.get(test.id) === 'Stale' ? 'Last run (stale)' : 'Last run';
      detail(article, label, [run.id, run.result, 'Test v' + run.testRevision, name(run.authorId), run.createdAt].join('   ·   '));
      detail(article, 'Requirements tested', revisionList(run) || 'None linked');
      detail(article, 'Notes', run.notes);
      printAttributes(article, run, run.attributeDefinitions ?? runAttributes);
    }
  }
  // Only the report is visible in print. Keep it in the DOM through Safari’s
  // non-blocking print dialog as well as synchronous browser print dialogs.
  document.querySelector('body > .rms-report')?.remove();
  document.body.append(report);
  document.body.classList.add('rms-print');
  const cleanup = () => {
    if (report.isConnected) document.body.classList.remove('rms-print');
    report.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  try {
    window.print();
  } catch (error) {
    cleanup();
    throw error;
  }
}

export function exportData(format, state, projectId, users) {
  if (format === 'pdf') return printSpecification(projectData(state, projectId, users));
  const { filename, blob } = exportFile(format, state, projectId, users);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }
}
