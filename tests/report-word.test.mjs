import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { reportFile } from '../client/reportWord.mjs';

const now = '2026-06-01T13:45:00.000Z';
const plot = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEElEQVR4nGMwr0iBIwZkDgBuagiZluznTAAAAABJRU5ErkJggg==';
const pdf = Buffer.from('%PDF-1.7\n%original\n%%EOF').toString('base64');
const report = {
  id:'DM-R002', revision:3, title:'Storage & capture', projectName:'Demo', updatedAt:now, authorName:'Editor',
  summary:'Report <summary> ✓', environment:'Station\nBeta', conclusion:'Review the failed run.',
  attachments:[
    {name:'Test & plot.png', base64:plot, mime:'image/png', caption:'Run comparison'},
    {name:'Readings.pdf', base64:pdf, mime:'application/pdf', caption:'Analysis output'},
  ],
  entries:[{
    authorName:'Operator',
    run:{
      id:'run-42', testId:'DM-T001', testRevision:2, createdAt:now, result:'Failed', notes:'Value was 1 < 2.',
      attributes:{ evidence:'s3://rms-evidence/run-42/', execution:'LAB-0321', origin:'o1' },
      attributeDefinitions:[
        {id:'evidence', name:'Evidence link', kind:'url'}, {id:'execution', name:'Execution ID', kind:'text'},
        {id:'origin', name:'Method', kind:'single', options:[{id:'o1', label:'Manual'}]},
      ],
    },
    test:{
      id:'DM-T001', revision:2, title:'Storage', preconditions:'Turn on station.',
      steps:[{ action:'Read data.', expected:'Two values.' }],
      attributes:{ procedure:'https://example.org/?a=1&b=2' },
    },
    testDefinitions:[{id:'procedure', name:'Procedure link', kind:'url'}],
    requirements:[{id:'DM-001', revision:5, title:'Capture', statement:'The station shall store two values.'}],
  }],
};

// Read the uncompressed archive as bytes, including the nested DOCX in a ZIP.
function unzip(bytes) {
  const parts = new Map();
  let pos = 0;
  while (bytes.readUInt32LE(pos) === 0x04034b50) {
    assert.equal(bytes.readUInt16LE(pos + 8), 0);
    const start = pos + 30 + bytes.readUInt16LE(pos + 26);
    const name = bytes.toString('utf8', pos + 30, start);
    const data = bytes.subarray(start, start + bytes.readUInt32LE(pos + 18));
    assert.equal(crc32(data), bytes.readUInt32LE(pos + 14));
    parts.set(name, data);
    pos = start + data.length;
  }
  assert.equal(bytes.readUInt32LE(pos), 0x02014b50);
  assert.equal(parts.size, bytes.readUInt16LE(bytes.length - 12));
  return parts;
}

test('Word export preserves tested revisions, links, frozen labels, notes and full-resolution figures', async () => {
  const { filename, blob } = await reportFile(report, 'docx', 'https://rms.example.org');
  assert.equal(filename, 'DM-R002-v3.docx');
  assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  const files = unzip(Buffer.from(await blob.arrayBuffer()));
  assert.match(files.get('[Content_Types].xml').toString(), /wordprocessingml.document.main\+xml/);
  assert.equal(files.get('word/media/figure1.png').toString('base64'), plot);
  const doc = files.get('word/document.xml').toString();
  const rels = files.get('word/_rels/document.xml.rels').toString();
  for (const value of ['Storage &amp; capture', '&lt;summary&gt; ✓', 'Station</w:t><w:br/>', 'run-42', 'Failed',
    'DM-T001 v2', 'DM-001 v5', 'The station shall store two values.', 'Read data.', 'Two values.',
    'Value was 1 &lt; 2.', 'LAB-0321', 'Manual', 's3://rms-evidence/run-42/', 'Review the failed run.',
    'Run comparison', 'Readings.pdf', 'Analysis output', 'Operator', 'Editor']) assert.ok(doc.includes(value), value);
  assert.match(doc, /<wp:extent cx="38100" cy="19050"\/>/);
  assert.match(doc, /w:anchor="Run0"/);
  assert.match(doc, /w:name="Run0"/);
  assert.match(rels, /Target="https:\/\/rms.example.org\/#report=DM-R002&amp;revision=3"/);
  assert.match(rels, /Target="https:\/\/rms.example.org\/#item=DM-001"/);
  assert.match(rels, /Target="https:\/\/example.org\/\?a=1&amp;b=2"/);
  assert.doesNotMatch(rels, /s3:|evidence\//);
  for (const [, id] of doc.matchAll(/r:(?:embed|id)="(\w+)"/g)) assert.ok(rels.includes(`Id="${id}"`), id);
});

test('evidence ZIP matches document-relative links to original files without embedding active PDF objects', async () => {
  const { filename, blob } = await reportFile(report, 'zip');
  assert.equal(filename, 'DM-R002-v3.zip');
  assert.equal(blob.type, 'application/zip');
  const files = unzip(Buffer.from(await blob.arrayBuffer()));
  const doc = unzip(files.get('DM-R002-v3.docx'));
  const rels = doc.get('word/_rels/document.xml.rels').toString();
  for (const [name, base64] of [['evidence/01-Test-plot.png', plot], ['evidence/02-Readings.pdf', pdf]]) {
    assert.equal(files.get(name).toString('base64'), base64);
    assert.ok(rels.includes(`Target="${name}" TargetMode="External"`));
  }
  assert.doesNotMatch(rels, /#report=|#item=|oleObject/);
  assert.doesNotMatch(doc.get('word/document.xml').toString(), /<w:object|<w:altChunk/);
});

test('offline Word references PDF originals and never turns unsafe text into an external link', async () => {
  const local = structuredClone(report);
  local.entries[0].test.attributes.procedure = 'javascript:alert(1)';
  const {blob} = await reportFile(local, 'docx', 'file:///private/demo.html');
  const files = unzip(Buffer.from(await blob.arrayBuffer()));
  assert.match(files.get('word/document.xml').toString(), /original PDF is available in the evidence ZIP/);
  assert.doesNotMatch(files.get('word/_rels/document.xml.rels').toString(), /TargetMode="External"|javascript:|file:/);
  await assert.rejects(reportFile(report, 'unknown'), /Choose Word/);
  await assert.rejects(reportFile({...report, id:'../unsafe'}, 'zip'), /saved report/);
});

test('citations in prose jump to a selected execution offline and link to RMS when hosted',async()=>{
  const source={...report,conclusion:'Check DM-001 v5 against DM-T001 v2. Exclude DM-999.'};
  async function document(origin) {
    const {blob}=await reportFile(source,'docx',origin);
    const files=unzip(Buffer.from(await blob.arrayBuffer()));
    const xml=files.get('word/document.xml').toString();
    return xml.slice(xml.indexOf('>Check '),xml.indexOf('>Execution details'));
  }
  const offline=await document('');
  assert.equal(offline.match(/w:anchor="Run0"/g)?.length,2);
  assert.ok(offline.replace(/<[^>]+>/g,'').includes('Exclude DM-999.'));
  assert.equal((await document('https://rms.example.org')).match(/<w:hyperlink r:id=/g)?.length,2);
});
