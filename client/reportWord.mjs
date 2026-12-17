import {projectIds} from '../shared/projects.mjs';
import { attributeText, safeLink } from '../shared/attributes.mjs';
import { imageSize } from '../shared/reports.mjs';
import { reportReferences } from './reportCitations.mjs';
import { archive } from './exports.mjs';

// Transitional WordprocessingML. Everything except explicit hyperlinks is local
// to the document, including the full-resolution, unmodified plot images.
const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg = 'http://schemas.openxmlformats.org/package/2006';
const drawing = 'http://schemas.openxmlformats.org/drawingml/2006';

function escape(value) {
  return String(value ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/gu, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function text(value, properties = '') {
  const lines = escape(value).split(/\r\n?|\n/).map(line => `<w:t xml:space="preserve">${line}</w:t>`);
  return `<w:r><w:rPr>${properties}</w:rPr>${lines.join('<w:br/>')}</w:r>`;
}

const paragraph = (runs, style = 'Normal') =>
  `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${runs}</w:p>`;
const color = value => `<w:color w:val="${value}"/>`;
const linkStyle = color('363BA7') + '<w:u w:val="single"/>';
const tones = { Passed: '067458', Failed: 'B42736', Blocked: '945400' };
const outcome = result => text(result, '<w:b/>' + color(tones[result]));
const timestamp = value => value.slice(0, 16).replace('T', ' ') + ' UTC';

function style(id, size, ink, before, after, extra = '', outline = '') {
  return `<w:style w:type="paragraph" w:styleId="${id}"${id === 'Normal' ? ' w:default="1"' : ''}>
    <w:name w:val="${id}"/><w:next w:val="Normal"/><w:qFormat/>
    <w:pPr>${extra}<w:spacing w:before="${before}" w:after="${after}" w:line="276" w:lineRule="auto"/>${outline}</w:pPr>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>${size > 22 ? '<w:b/>' : ''}${color(ink)}<w:sz w:val="${size}"/></w:rPr>
  </w:style>`;
}
const keep = '<w:keepNext/><w:keepLines/>';
const styles = `<w:styles xmlns:w="${w}">
  ${style('Normal', 22, '18324C', 0, 100)}
  ${style('Title', 48, '182450', 0, 90, keep)}
  ${style('Heading1', 32, '182450', 240, 120, keep, '<w:outlineLvl w:val="0"/>')}
  ${style('Heading2', 26, '373C9F', 200, 90, keep, '<w:outlineLvl w:val="1"/>')}
  ${style('Label', 20, '373C9F', 80, 70, keep)}
  ${style('Meta', 19, '475A72', 0, 100)}
  ${style('Cell', 20, '18324C', 60, 60)}
  ${style('Figure', 20, '18324C', 160, 80, keep)}
</w:styles>`;

// Widths are in twips and sum to 10,080 (7 inches on US Letter).
function table(widths, labels, rows) {
  function row(values, index) {
    const shade = !index ? '252656' : index % 2 ? 'F0F3FC' : 'F9FAFD';
    const cells = values.map((runs, i) => `<w:tc><w:tcPr>
      <w:tcW w:w="${widths[i]}" w:type="dxa"/><w:shd w:val="clear" w:fill="${shade}"/>
      </w:tcPr>${paragraph(runs, 'Cell')}</w:tc>`);
    return `<w:tr><w:trPr><w:cantSplit/>${index ? '' : '<w:tblHeader/>'}</w:trPr>${cells.join('')}</w:tr>`;
  }
  const header = labels.map(label => text(label, '<w:b/>' + color('FFFFFF')));
  return `<w:tbl><w:tblPr><w:tblW w:w="10080" w:type="dxa"/><w:tblLayout w:type="fixed"/>
    <w:tblCellMar><w:left w:w="105" w:type="dxa"/><w:right w:w="105" w:type="dxa"/></w:tblCellMar></w:tblPr>
    <w:tblGrid>${widths.map(width => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>
    ${[header, ...rows].map(row).join('')}</w:tbl>`;
}

function figure(file, number, relation) {
  const { width, height } = imageSize(file.mime, file.base64);
  // EMUs at 96 dpi. Constrain both axes and preserve proportions.
  const scale = Math.min(9525, 6.9 * 914400 / width, 7.4 * 914400 / height);
  const extent = `cx="${Math.round(width * scale)}" cy="${Math.round(height * scale)}"`;
  return paragraph(`<w:r><w:drawing><wp:inline>
    <wp:extent ${extent}/><wp:docPr id="${number}" name="Figure ${number}" descr="${escape(file.caption || file.name)}"/>
    <a:graphic><a:graphicData uri="${drawing}/picture"><pic:pic>
      <pic:nvPicPr><pic:cNvPr id="${number}" name="${escape(file.name)}"/><pic:cNvPicPr/></pic:nvPicPr>
      <pic:blipFill><a:blip r:embed="${relation}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
      <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${extent}/></a:xfrm>
      <a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
    </pic:pic></a:graphicData></a:graphic>
  </wp:inline></w:drawing></w:r>`, 'Figure');
}

const contentTypes = `<Types xmlns="${pkg}/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>
  <Override PartName="/word/document.xml" ContentType="${mime}.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>`;

function relationships() {
  const links = [];
  return {
    add(kind, target) {
      const id = 'rId' + (links.length + 1);
      const external = kind === 'hyperlink' ? ' TargetMode="External"' : '';
      links.push(`<Relationship Id="${id}" Type="${r}/${kind}" Target="${escape(target)}"${external}/>`);
      return id;
    },
    xml: () => `<Relationships xmlns="${pkg}/relationships">${links.join('')}</Relationships>`,
  };
}

function documentBody(report, origin, relations, parts, originals) {
  const { id, revision, entries } = report;
  const reportURL = origin && `${origin}/#report=${encodeURIComponent(id)}&revision=${revision}`;
  function link(label, url) {
    if (!url) return text(label);
    const rel = relations.add('hyperlink', url);
    return `<w:hyperlink r:id="${rel}">${text(label, linkStyle)}</w:hyperlink>`;
  }
  const {split} = reportReferences(entries);
  const jump = (label,index) => `<w:hyperlink w:anchor="Run${index}">${text(label,linkStyle)}</w:hyperlink>`;
  const itemLink = (item,label = `${item.id} v${item.revision}`) =>
    link(label, origin && `${origin}/#item=${encodeURIComponent(item.id)}`);
  const body = [];
  const line = (label, value, url) => {
    if (value) body.push(paragraph(text(label + '   ', '<w:b/>') + link(value, url)));
  };
  function attributes(item, fields = []) {
    for (const field of fields) {
      const value = attributeText(field, item.attributes?.[field.id]);
      line(field.name, value, field.kind === 'url' && safeLink(value));
    }
  }
  function section(title, content) {
    if (!content) return;
    const runs = split(content).map(part => {
      if (!part.item) return text(part.text);
      return origin ? itemLink(part.item, part.text) : jump(part.text, part.index);
    });
    body.push(paragraph(text(title), 'Heading1'), paragraph(runs.join('')));
  }

  body.push(paragraph(text('TEST REPORT     /     ' + report.projectName, '<w:b/>'), 'Label'),
    paragraph(text(report.title), 'Title'),
    paragraph(link(`${id} v${revision}`, reportURL) + text(`    ·    ${report.authorName}    ·    ${timestamp(report.updatedAt)}`), 'Meta'));
  section('Summary', report.summary);
  section('Test environment', report.environment);

  const counts = Object.keys(tones).map(result =>
    outcome(result) + text('   ' + entries.filter(e => e.run.result === result).length + '        '));
  const requirements = new Set(entries.flatMap(entry => entry.requirements.map(req => req.id)));
  body.push(paragraph(text('Results'), 'Heading1'),
    paragraph(counts.join('') + text(`${requirements.size} distinct requirement${requirements.size === 1 ? '' : 's'}`)),
    paragraph(text('Run IDs jump to the recorded procedure and observations.' +
      (origin ? ' Test and requirement links open current RMS records. The revisions below are those tested.' : '')), 'Meta'));
  const index = entries.map(({ run, test, requirements }, i) => [
    jump(run.id, i),
    origin ? itemLink(test) : jump(test.id + ' v' + test.revision, i),
    requirements.map(req => origin ? itemLink(req) : jump(req.id + ' v' + req.revision, i)).join(text(', ')) || text('None linked'),
    outcome(run.result),
  ]);
  body.push(table([1450, 2380, 4690, 1560], ['Run', 'Test case', 'Requirements tested', 'Result'], index));
  section('Conclusion', report.conclusion);

  body.push(paragraph(text('Execution details'), 'Heading1'));
  entries.forEach(({ run, test, testDefinitions, requirements, authorName }, i) => {
    body.push(paragraph(`<w:bookmarkStart w:id="${i}" w:name="Run${i}"/>` + text(run.id) +
      `<w:bookmarkEnd w:id="${i}"/>` + text('    /    ') + itemLink(test) + text('    /    ' + test.title), 'Heading2'),
      paragraph(outcome(run.result) + text(`    ·    ${authorName}    ·    ${timestamp(run.createdAt)}`), 'Meta'));
    line('Notes', run.notes);
    attributes(run, run.attributeDefinitions);
    body.push(paragraph(text('Requirements tested', '<w:b/>'), 'Label'));
    if (!requirements.length) body.push(paragraph(text('No requirements were linked to this test.')));
    for (const req of requirements) {
      body.push(paragraph(itemLink(req) + text('    ' + req.title, '<w:b/>'), 'Label'), paragraph(text(req.statement)));
    }
    body.push(paragraph(text('Procedure', '<w:b/>'), 'Label'));
    if (test.sharedProjectIds?.length) line('System test', projectIds(test).join(' / '));
    line('Preconditions', test.preconditions);
    attributes(test, testDefinitions);
    body.push(table([800, 4640, 4640], ['Step', 'Action', 'Expected result'],
      test.steps.map(({ action, expected }, i) => [text(i + 1), text(action), text(expected)])));
  });

  if (report.attachments.length) body.push(paragraph(text('Supporting evidence'), 'Heading1'));
  report.attachments.forEach((file, i) => {
    const extension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'application/pdf': 'pdf' }[file.mime];
    if (!extension) throw Error('Unsupported evidence file.');
    const bytes = Uint8Array.from(atob(file.base64), char => char.charCodeAt(0));
    const n = i + 1;
    // Generated paths cannot traverse directories or collide. Preserve the
    // original filename, including any non-ASCII characters, in the caption.
    const stem = file.name.replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 80);
    const path = `evidence/${String(n).padStart(2, '0')}-${stem || 'file'}.${extension}`;
    if (originals) originals[path] = bytes;
    if (extension !== 'pdf') {
      const target = `media/figure${n}.${extension}`;
      parts['word/' + target] = bytes;
      body.push(figure(file, n, relations.add('image', target)));
    }
    body.push(paragraph(text(`${n}.  ${file.name}`, '<w:b/>') + text(file.caption ? '    ·    ' + file.caption : '')));
    if (originals) body.push(paragraph(link(path, path), 'Meta'));
    else if (extension === 'pdf') {
      body.push(paragraph(reportURL ? link('Download the original PDF from this report in RMS', reportURL) :
        text('The original PDF is available in the evidence ZIP for this revision.'), 'Meta'));
    }
  });
  return body.join('');
}

export async function reportFile(model, format, baseURL = '') {
  if (!['docx', 'zip'].includes(format)) throw Error('Choose Word or an evidence ZIP.');
  if (!/^[A-Z0-9]+-R\d+$/.test(model.id) || !Number.isSafeInteger(model.revision) || model.revision < 1)
    throw Error('Select a saved report revision.');
  const origin = safeLink(baseURL) ? new URL(baseURL).origin : '';
  const root = relationships(), relations = relationships();
  root.add('officeDocument', 'word/document.xml');
  relations.add('styles', 'styles.xml');
  const footer = relations.add('footer', 'footer1.xml');
  const parts = {
    '[Content_Types].xml': contentTypes,
    '_rels/.rels': root.xml(),
    'word/styles.xml': styles,
    'word/footer1.xml': `<w:ftr xmlns:w="${w}">${paragraph(
      text(`${model.projectName}    /    ${model.id} v${model.revision}    /    Page `) +
      '<w:fldSimple w:instr="PAGE"/>', 'Meta')}</w:ftr>`,
  };
  const originals = format === 'zip' ? {} : null;
  const body = documentBody(model, origin, relations, parts, originals);
  parts['word/document.xml'] = `<w:document xmlns:w="${w}" xmlns:r="${r}" xmlns:wp="${drawing}/wordprocessingDrawing"
    xmlns:a="${drawing}/main" xmlns:pic="${drawing}/picture"><w:body>${body}
    <w:sectPr><w:footerReference w:type="default" r:id="${footer}"/>
      <w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"
        w:header="540" w:footer="540" w:gutter="0"/>
    </w:sectPr></w:body></w:document>`;
  parts['word/_rels/document.xml.rels'] = relations.xml();
  const word = archive(parts, mime);
  const name = `${model.id}-v${model.revision}`;
  const filename = name + '.docx';
  if (!originals) return { filename, blob: word };
  return { filename: name + '.zip',
    blob: archive({ [filename]: new Uint8Array(await word.arrayBuffer()), ...originals }, 'application/zip') };
}
