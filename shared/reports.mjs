import {inProject, overlap} from './projects.mjs';
// A report selects immutable executions. Never substitute today's procedure or
// wording for the version verified by a selected execution.
export const REPORT_BYTES = 4 * 1024 * 1024;
export const REPORT_FILES = 12;
const WORKSPACE_BYTES = 32 * 1024 * 1024;

function check(value, message) {
  if (!value) throw Error(message);
}

function text(input = '', label, limit = 10000) {
  check(typeof input === 'string' && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(input),
    'Enter valid text for ' + label + '.');
  const value = input.trim();
  check(value.length <= limit, 'Use at most ' + limit + ' characters for ' + label + '.');
  return value;
}

function bytes(base64) {
  return base64.length / 4 * 3 - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
}

function decode(base64) {
  check(typeof base64 === 'string' && base64.length > 0 && base64.length % 4 === 0,
    'Invalid attachment data.');
  check(bytes(base64) <= REPORT_BYTES, 'Attachments must total at most 4 MiB per report.');
  let raw;
  try { raw = atob(base64); } catch { throw Error('Invalid attachment data.'); }
  check(btoa(raw) === base64, 'Invalid attachment data.');
  return raw;
}

// Read the intrinsic size without loading an image into a DOM. Shared with
// Word export so physical dimensions are consistent on the server and offline.
export function imageSize(mime, base64) {
  const raw = decode(base64);
  const uint16 = i => raw.charCodeAt(i) * 256 + raw.charCodeAt(i + 1);
  const uint32 = i => uint16(i) * 65536 + uint16(i + 2);
  let width, height;
  if (mime === 'image/png' && raw.startsWith('\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR')) {
    width = uint32(16);
    height = uint32(20);
  } else if (mime === 'image/jpeg' && raw.startsWith('\xff\xd8\xff')) {
    // Walk JPEG header segments up to the start-of-frame marker.
    let i = 2;
    while (raw.charCodeAt(i) === 0xff) {
      while (raw.charCodeAt(i) === 0xff) i++;
      const marker = raw.charCodeAt(i++);
      const length = uint16(i);
      if (marker === 0xda || marker === 0xd9 || !(length >= 2) || i + length > raw.length) break;
      if (length >= 8 && marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        height = uint16(i + 3);
        width = uint16(i + 5);
        break;
      }
      i += length;
    }
  }
  check(width && height, 'Use a valid PNG or JPEG image.');
  check(width <= 32768 && height <= 32768 && width * height <= 24000000,
    'Resize the image to at most 24 megapixels and 32,768 pixels per side.');
  return {width, height};
}

export function validateReportFile({name, mime, base64}) {
  check(typeof name === 'string' && name.length <= 180 && name === name.trim() &&
    !/^[.]|[<>:"/\\|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]|^(?:con|prn|aux|nul|com\d|lpt\d)\./i.test(name),
    'Use a plain filename of up to 180 characters, without a path.');
  check((mime === 'image/png' && /\.png$/i.test(name)) ||
    (mime === 'image/jpeg' && /\.jpe?g$/i.test(name)) ||
    (mime === 'application/pdf' && /\.pdf$/i.test(name)),
  'Choose a PNG, JPEG or PDF with the matching file extension.');
  if (mime === 'application/pdf') check(decode(base64).startsWith('%PDF-'), 'Use a valid PDF document.');
  else imageSize(mime, base64);
}

function storedFile(files, projectId, id) {
  const file = files.find(f => f.id === id && f.projectId === projectId);
  check(file, 'An attachment is unavailable in this project.');
  return file;
}

// Only references and captions belong in report history. File bodies stay
// available even after a later revision removes or replaces an attachment.
function saveFiles(files, projectId, input) {
  check(Array.isArray(input) && input.length <= REPORT_FILES, 'Use at most 12 attachments per report.');
  const seen = new Set();
  let size = 0;
  const refs = input.map(item => {
    check(item && typeof item === 'object' && !Array.isArray(item), 'Invalid attachment.');
    let file;
    if (item.id !== undefined) {
      file = storedFile(files, projectId, item.id);
      check(item.base64 === undefined, 'Attach a new file to replace existing evidence.');
    } else {
      validateReportFile(item);
      const {name, mime, base64} = item;
      file = files.find(f => f.projectId === projectId && f.name === name && f.base64 === base64);
      if (!file) {
        file = {id:'report-file-' + (files.length + 1), projectId, name, mime, base64};
        files.push(file);
      }
    }
    check(!seen.has(file.base64), 'Include each attachment only once.');
    seen.add(file.base64);
    size += bytes(file.base64);
    check(size <= REPORT_BYTES, 'Attachments must total at most 4 MiB per report.');
    return {id:file.id, caption:text(item.caption, 'a caption', 500)};
  });
  check(files.reduce((sum, f) => sum + bytes(f.base64), 0) <= WORKSPACE_BYTES,
    'Report files, including older revisions, are limited to 32 MiB per workspace. Use evidence links for larger files.');
  return refs;
}

function entriesFor(state, projectId, runIds, names) {
  const runs = new Map(state.runs.map(run => [run.id, run]));
  const revisions = new Map(state.history.map(h => [h.itemId + ':' + h.revision, h]));
  function resolve(id, revision) {
    const entry = revisions.get(id + ':' + revision);
    const item = entry?.snapshot;
    check(item && item.id === id && Number.isSafeInteger(revision) && item.revision === revision, 'A tested revision is unavailable in this project.');
    return entry;
  }
  return runIds.map(id => {
    const run = runs.get(id);
    check(run, 'Choose an existing test result.');
    const revision = resolve(run.testId, run.testRevision);
    const test = revision.snapshot;
    check(inProject(test, projectId), 'This test revision was not used in this project.');
    const links = run.requirementRevisions;
    check(Array.isArray(test.requirementIds) && links && typeof links === 'object' && !Array.isArray(links) &&
      Object.keys(links).length === test.requirementIds.length, 'The test result has incomplete requirement references.');
    const requirements = test.requirementIds.map(reqId => {
      const item = resolve(reqId, links[reqId]).snapshot;
      check(overlap(test,item) && typeof item.statement === 'string', 'Missing tested requirement wording.');
      return item;
    });
    return {run, test, requirements, authorName:names.get(run.authorId) || run.authorId,
      testDefinitions:revision.attributeDefinitions ?? []};
  });
}

// Drafts may contain unsaved local files. Saved revisions resolve the same
// immutable file IDs, test steps and requirement text for every export format.
export function reportModel(state, report, users = []) {
  const project = state.projects.find(p => p.id === report.projectId);
  check(project, 'Choose an existing project.');
  const names = new Map(users.map(user => [user.id, user.name]));
  const attachments = (report.attachments ?? []).map(item => {
    const file = item.id === undefined ? item : storedFile(state.reportFiles ?? [], project.id, item.id);
    return {id:file.id, name:file.name, mime:file.mime, base64:file.base64, caption:item.caption ?? ''};
  });
  return {...report, projectName:project.name, authorName:names.get(report.updatedBy) || report.updatedBy || '',
    attachments, entries:entriesFor(state, project.id, report.runIds ?? [], names)};
}

export function saveReport(state, action, actor, now) {
  const {projectId, data} = action;
  check(state.projects.some(p => p.id === projectId), 'Choose an existing project.');
  const reports = (state.reports ?? []).slice();
  const reportFiles = (state.reportFiles ?? []).slice();
  const index = reports.findIndex(r => r.id === action.id && r.projectId === projectId);
  const prior = reports[index];
  check(action.id === undefined || prior, 'Report not found in this project.');
  check(action.revision === prior?.revision, 'This report changed. Refresh and review the latest revision.');
  check(data && typeof data === 'object' && !Array.isArray(data), 'Provide report details.');
  const title = text(data.title, 'a title', 180);
  check(title && !/[\r\n\t]/.test(title), 'Enter a one-line report title.');
  check(Array.isArray(data.runIds) && data.runIds.length && data.runIds.length <= state.runs.length &&
    new Set(data.runIds).size === data.runIds.length, 'Select one or more distinct test results.');
  entriesFor(state, projectId, data.runIds, new Map());
  const fields = {
    title, summary:text(data.summary, 'the summary'), environment:text(data.environment, 'the environment'),
    conclusion:text(data.conclusion, 'the conclusion'), runIds:[...data.runIds],
    attachments:saveFiles(reportFiles, projectId, data.attachments ?? []),
  };
  check(!prior || Object.keys(fields).some(k => JSON.stringify(prior[k]) !== JSON.stringify(fields[k])),
    'Make a change before saving a new report revision.');
  const sequence = reports.filter(r => r.projectId === projectId).length + 1;
  const report = {
    id:prior?.id ?? projectId + '-R' + String(sequence).padStart(3, '0'),
    projectId, revision:(prior?.revision ?? 0) + 1, ...fields,
    createdBy:prior?.createdBy ?? actor.id, createdAt:prior?.createdAt ?? now,
    updatedBy:actor.id, updatedAt:now,
  };
  if (prior) reports[index] = report;
  else reports.push(report);
  return {report, reports, reportFiles};
}
