import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32 } from 'node:zlib';
import { emptyState, applyAction } from '../shared/domain.mjs';
import { csvText, exportData, exportFile } from '../client/exports.mjs';

const now = '2026-03-25T12:00:00.000Z';
const users = [{ id: 'u1', name: 'Sam Li', role: 'admin', active: true, email: 'sam@example.test', passwordHash: 'secret' }];
const requirement = {
  title: '=1+2', statement: 'Read "A&B", then\n<verify> ✓', type: 'Performance',
  priority: 'Medium', status: 'In review', ownerId: 'u1'
};
const state = [
  { type: 'createProject', data: { name: 'Demo', prefix: 'DM' } },
  { type: 'createRequirement', projectId: 'DM', data: requirement },
  { type: 'createRequirement', projectId: 'DM', data: { ...requirement, title: 'Child', parentId: 'DM-001' } },
  { type: 'createTest', projectId: 'DM', data: { title: 'Output test', steps: [{ action: 'Read', expected: 'Data' }], requirementIds: ['DM-001'] } },
  { type: 'run', testId: 'DM-T001', testRevision: 1, requirementRevisions: { 'DM-001': 1 }, result: 'Passed', notes: 'Checked' },
  { type: 'comment', itemId: 'DM-001', text: 'Check temperature' },
  { type: 'updateRequirement', id: 'DM-001', revision: 1, data: { ...requirement, rationale: 'Temperature accuracy' } },
  { type: 'baseline', projectId: 'DM', name: 'First release' },
  { type: 'createProject', data: { name: 'Other product', prefix: 'OT' } },
  { type: 'createRequirement', projectId: 'OT', data: { ...requirement, title: 'Other product only' } }
].reduce((workspace, action) => applyAction(workspace, action, users[0], users, now), emptyState());

test('CSV encodes Excel-compatible UTF-8 and protects text that resembles formulas', async () => {
  const csv = csvText([['+SUM()', ' -2', '=3', '@x', '\tname', 'quoted "value"']]);
  assert.equal(csv, '\uFEFF"\'+SUM()","\' -2","\'=3","\'@x","\'\tname","quoted ""value"""\r\n');
  const { blob, filename } = exportFile('csv', state, 'DM', users, now);
  assert.equal(filename, 'DM-requirements-2026-03-25.csv');
  const bytes = Buffer.from(await blob.arrayBuffer());
  assert.equal(bytes.subarray(0, 3).toString('hex'), 'efbbbf');
  const text = bytes.toString();
  assert.match(text, /"Statement","Level","Status"/);
  assert.match(text, /"Level 1","In review"/);
  assert.match(text, /"Level 2","In review"/);
  assert.match(text, /"DM-001","'=1\+2","Read ""A&B"", then\n<verify> ✓"/);
  assert.match(text, /"DM-T001","Stale","2"/);
  assert.match(text, /"DM-001","","Unlinked"/);
  assert.doesNotMatch(text, /Other product/);
});

test('workspace JSON round-trips every project, including exact revisions, without login secrets', async () => {
  const { blob } = exportFile('json', state, '', users, now);
  const json = JSON.parse(await blob.text());
  assert.equal(json.format, 'rms.workspace');
  assert.equal(json.exportedAt, now);
  assert.deepEqual(json.state, state);
  assert.equal(json.users[0].name, 'Sam Li');
  assert.equal(json.users[0].passwordHash, undefined);
});

// Inspect both ZIP directories and verify that every part is reachable with its original CRC.
function parts(bytes) {
  const entries = new Map();
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  let p = bytes.readUInt32LE(end + 16);
  for (let i = 0; i < bytes.readUInt16LE(end + 10); i++) {
    assert.equal(bytes.readUInt32LE(p), 0x02014b50);
    const local = bytes.readUInt32LE(p + 42);
    assert.equal(bytes.readUInt32LE(local), 0x04034b50);
    const length = bytes.readUInt16LE(p + 28);
    const name = bytes.toString('utf8', p + 46, p + 46 + length);
    assert.equal(name, bytes.toString('utf8', local + 30, local + 30 + length));
    const start = local + 30 + length;
    const body = bytes.subarray(start, start + bytes.readUInt32LE(p + 20));
    assert.equal(crc32(body), bytes.readUInt32LE(p + 16));
    entries.set(name, body.toString());
    p += 46 + length;
  }
  assert.equal(p, end);
  return entries;
}

test('XLSX contains a scoped, linked workbook including revisions and historical test results', async () => {
  const { blob } = exportFile('xlsx', state, 'DM', users, now);
  const files = parts(Buffer.from(await blob.arrayBuffer()));
  const sheet = n => files.get('xl/worksheets/sheet' + n + '.xml');
  assert.match(files.get('xl/workbook.xml'), /name="Traceability"/);
  assert.match(sheet(1), /t="inlineStr"><is><t xml:space="preserve">=1\+2<\/t>/);
  assert.match(sheet(1), /A&amp;B&quot;.*\n&lt;verify&gt; ✓/);
  assert.match(sheet(1), /Level 1[\s\S]*Level 2/);
  assert.match(sheet(2), /DM-T001.*Stale.*run-1/);
  assert.match(sheet(3), /Output test/);
  assert.match(sheet(4), /Read.*Data/);
  assert.match(sheet(5), /Passed.*DM-001 v1.*Checked/);
  assert.match(sheet(6), /Check temperature/);
  assert.match(sheet(7), /DM-001.*DM-001/);
  assert.match(sheet(8), /First release/);
  for (const xml of files.values()) assert.doesNotMatch(xml, /<f>|Other product|OT-001/);
});

// Add a second root before a later sibling so ID order differs from family order.
const grouped = [
  { type: 'createRequirement', projectId: 'DM', data: { ...requirement, title: 'Standalone', statement: 'Keep the display on.' } },
  { type: 'createRequirement', projectId: 'DM', data: { ...requirement, title: 'Sibling', statement: 'Show the unit.', parentId: 'DM-001' } },
  { type: 'createTest', projectId: 'DM', data: { title: 'Unit test', steps: [{action:'Observe', expected:'Unit'}], requirementIds:['DM-004'] } },
  { type: 'run', testId: 'DM-T002', testRevision: 1, requirementRevisions: {'DM-004':1}, result: 'Passed' },
].reduce((workspace, action) => applyAction(workspace, action, users[0], users, now), state);

async function matrix(workspace) {
  const {blob} = exportFile('xlsx', workspace, 'DM', users, now);
  const xml = parts(Buffer.from(await blob.arrayBuffer())).get('xl/worksheets/sheet2.xml');
  return Array.from(xml.matchAll(/<row [^>]+>(.*?)<\/row>/gs), row =>
    Array.from(row[1].matchAll(/<(?:t [^>]+|v)>(.*?)<\/(?:t|v)>/gs), cell => cell[1]));
}

test('trace sheet groups by parent without assigning its test result to children', async () => {
  const [header, root, child, sibling, solo] = await matrix(grouped);
  assert.deepEqual(header.slice(0,4), ['Level 1 ID','Level 1 statement','Level 2 ID','Level 2 statement']);
  assert.deepEqual([root,child,sibling,solo].map(r => [r[0],r[2],...r.slice(4,10)]), [
    ['DM-001','','DM-001','2','Stale','DM-T001','Stale','run-1'],
    ['DM-001','DM-002','DM-002','1','Unlinked','','',''],
    ['DM-001','DM-004','DM-004','1','Passed','DM-T002','Passed','run-2'],
    ['DM-003','','DM-003','1','Unlinked','','',''],
  ]);
  assert.match(sibling[1], /&lt;verify&gt; ✓/);
  assert.equal(sibling[3], 'Show the unit.');
  assert.equal(sibling[11], 'DM-001');
});

test('older nested requirements retain original direct parents and evidence', async () => {
  const older = structuredClone(grouped);
  older.requirements.find(r => r.id === 'DM-004').parentId = 'DM-002';
  const [header, , , nested] = await matrix(older);
  assert.equal(header[2], 'Descendant ID');
  assert.deepEqual([nested[0],nested[2],nested[7],nested[10],nested[11]],
    ['DM-001','DM-004','DM-T002','Legacy descendant','DM-002']);
});

function printedRequirements(t, workspace) {
  function element(tag) {
    return {
      tag, children: [], classList: {add(){}, remove(){}},
      append(node) { this.children.push(node); }, remove(){},
    };
  }
  const body=element('body');
  const document={body, createElement:element, querySelector:()=>null};
  const window={print(){}, addEventListener(){}, removeEventListener(){}};
  for (const [key,value] of Object.entries({document,window})) {
    const prior=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value, configurable:true});
    t.after(()=>{if(prior)Object.defineProperty(globalThis,key,prior);else delete globalThis[key];});
  }
  exportData('pdf',workspace,'DM',users);
  return body.children[0].children.filter(node=>node.tag==='article' && node.className);
}

test('print report places siblings below their parent and retains the parent reference', t => {
  const reqs=printedRequirements(t,grouped);
  assert.deepEqual(reqs.map(node=>[node.className,node.children[1].textContent]), [
    ['rms-root','=1+2'],['rms-child','Child'],['rms-child','Sibling'],['rms-root','Standalone']
  ]);
  assert.ok(reqs[2].children.some(node=>node.children.includes('DM-001')));
  assert.match(reqs[2].children[0].textContent,/Level 2/);
});

const reference = 'https://team.example.test/memos/plan.pdf?id=10&view=1#page=3';

function attributedProject() {
  let workspace = state;
  const change = action => { workspace = applyAction(workspace, action, users[0], users, now); };
  const saveField = (data, id) => change({type: 'saveAttribute', projectId: 'DM', id, data});
  const create = (name, kind, labels=[]) => {
    saveField({name, kind, options: labels.map(label => ({label})), archived: false});
    return workspace.projects[0].attributes.at(-1);
  };
  const memo = create('SharePoint memo', 'url');
  const method = create('Test method', 'single', ['Inspection', 'Laboratory']);
  const teams = create('Teams', 'multi', ['Quality', 'Systems']);
  const documents = create('Supporting documents', 'list');
  const note = create('Notes', 'text');
  // Make sure the sheet supports columns AA and beyond.
  for (let i = 1; i <= 4; i++) create('Extra ' + i, 'text');
  const requirement = workspace.requirements[0];
  change({type:'updateRequirement', id:requirement.id, revision:requirement.revision, data:{
    ...requirement, attributes: {
      [memo.id]: reference, [method.id]: method.options[0].id,
      [teams.id]: teams.options.map(o => o.id), [documents.id]: ['Memo "A"', '<Report>'],
      [note.id]: '=1+3'
    }
  }});
  change({type:'baseline', projectId:'DM', name:'Before rename'});
  saveField({...method, name:'Review method', options:[{...method.options[0], label:'Audit'}, method.options[1]]}, method.id);
  saveField({...note, archived:true}, note.id);
  return workspace;
}

test('custom columns preserve labels, old choices, lists, URLs, archived values and spreadsheet safety', async () => {
  const workspace = attributedProject();
  const file = (format, id = 'DM') => exportFile(format, workspace, id, users, now).blob;
  const csv = await file('csv').text();
  assert.ok(csv.includes('"Attribute · SharePoint memo","Attribute · Review method"'));
  assert.ok(csv.includes('"Archived attribute · Notes"'));
  assert.ok(csv.includes('"' + reference + '","Audit","Quality\nSystems","Memo ""A""\n<Report>","\'=1+3"'));
  assert.ok(!(await file('csv','OT').text()).includes('SharePoint memo'));
  assert.deepEqual(JSON.parse(await file('json').text()).state, workspace);

  const files = parts(Buffer.from(await file('xlsx').arrayBuffer()));
  const requirements = files.get('xl/worksheets/sheet1.xml');
  const history = files.get('xl/worksheets/sheet7.xml');
  assert.ok(requirements.includes('dimension ref="A1:AA3"'));
  assert.ok(requirements.includes('autoFilter ref="A1:AA3"'));
  assert.ok(requirements.includes('<c r="AA3"'));
  assert.ok(requirements.includes(reference.replace('&','&amp;')));
  assert.ok(requirements.includes('>Audit</t>'));
  assert.ok(requirements.includes('>Quality\nSystems</t>'));
  assert.ok(requirements.includes('>Memo &quot;A&quot;\n&lt;Report&gt;</t>'));
  assert.ok(requirements.includes('t="inlineStr"><is><t xml:space="preserve">=1+3</t>'));
  assert.ok(history.includes('Test method · Inspection'));
  assert.ok(history.includes('Review method · single\nAudit\nLaboratory'));
  for (const xml of files.values()) assert.doesNotMatch(xml, /<f>|TargetMode="External"/);
  assert.equal((await matrix(workspace))[0].length, 14);
});

test('print shows populated attributes, bullets and original labels for a baseline', t => {
  const workspace = attributedProject();
  const [parent, child] = printedRequirements(t, workspace);
  const detail = (record, label) => record.children.find(node =>
    node.className === 'rms-detail' && node.children[0].textContent.trim() === label)?.children[1];
  assert.equal(detail(parent, 'SharePoint memo'), reference);
  assert.equal(detail(parent, 'Teams'), '\n• Quality\n• Systems');
  assert.equal(detail(parent, 'Supporting documents'), '\n• Memo "A"\n• <Report>');
  assert.equal(detail(parent, 'Notes [archived]'), '=1+3');
  assert.equal(detail(parent, 'Review method'), 'Audit');
  assert.equal(detail(parent, 'Extra 1'), undefined);
  assert.equal(detail(child, 'SharePoint memo'), undefined);
  const baseline = workspace.baselines.at(-1);
  const [frozen] = printedRequirements(t, {
    ...workspace, ...baseline, projects:[{...workspace.projects[0], attributes:baseline.attributeDefinitions}]
  });
  assert.equal(detail(frozen, 'Test method'), 'Inspection');
  assert.equal(detail(frozen, 'Notes'), '=1+3');
});

test('wrong scope and unknown formats fail explicitly', () => {
  assert.throws(() => exportFile('xlsx', state, 'ZZ', users), /project/);
  assert.throws(() => exportFile('unknown', state, 'DM', users), /format/);
});
