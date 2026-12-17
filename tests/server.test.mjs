import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { config } from '../server/config.mjs';
import { initialize, connect, verify, workspace, settings } from '../server/store.mjs';
import { backupIfDue, listBackups, restore } from '../server/backups.mjs';
import { makeHandler } from '../server/http.mjs';
import { loginLimiter } from '../server/security.mjs';

const password = () => randomBytes(24).toString('base64url');
const project = { type: 'createProject', data: { name: 'Demo', prefix: 'DM' } };

async function fixture(t, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'rms-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const options = config({ DATA_DIR: join(dir, 'instance'), ...env });
  const admin = { email: 'admin@example.org', name: 'Administrator', password: password() };
  await initialize(options, admin);
  const db = connect(options.dbPath);
  t.after(() => db.close());
  const handler = makeHandler(db, options);
  const origin = options.origins[0];

  async function request(path, data, session = {}, headers = {}) {
    const body = data !== undefined ? [Buffer.from(JSON.stringify(data))] : [];
    const req = Object.assign(Readable.from(body), {
      method: data === undefined ? 'GET' : 'POST',
      url: path,
      socket: { remoteAddress: '127.0.0.1' },
      headers: {
        host: new URL(origin).host, origin, 'content-type': 'application/json',
        cookie: session.cookie, 'x-csrf-token': session.csrf, ...headers,
      },
    });
    const out = { headers: {} };
    await handler(req, {
      setHeader(key, value) { out.headers[key] = value; },
      writeHead(status, values) { out.status = status; Object.assign(out.headers, values); },
      end(value) { out.body = JSON.parse(value); },
    });
    return out;
  }

  async function login(account = admin) {
    const { body, headers, status } = await request('/api/login', account);
    assert.equal(status, 200, body.error);
    return { ...body, cookie: headers['Set-Cookie'].split(';')[0], fullCookie: headers['Set-Cookie'] };
  }
  return { db, dir, options, admin, request, login };
}

test('HTTP origin, session, cookie and CSRF checks run before mutations', async t => {
  const { db, options, admin, request, login } = await fixture(t, { PUBLIC_ORIGIN: 'https://reqs.example.org' });
  assert.throws(() => config({ PUBLIC_ORIGIN: 'http://reqs.example.org' }));
  assert.throws(() => config({ PUBLIC_ORIGIN: 'https://reqs.example.org/foo' }));
  await assert.rejects(initialize(options, admin), /EEXIST/);
  assert.equal((await request('/healthz', undefined, {}, { host: '127.0.0.1' })).status, 200);
  assert.equal((await request('/api/workspace')).status, 401);
  assert.deepEqual((await request('/api/session')).body, { user: null, csrf: '' });
  assert.equal((await request('/api/login', admin, {}, { origin: 'https://other.example.org' })).status, 403);
  assert.equal((await request('/api/login', admin, {}, { host: 'else.example.org' })).status, 403);
  assert.equal((await request('/api/login', admin, {}, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await request('/api/login', { ...admin, password: 'incorrect' })).status, 401);
  assert.equal((await request('/../server/cli.mjs')).status, 404);
  const actor = await login();
  assert.match(actor.fullCookie, /^__Host-rms=.*HttpOnly.*SameSite=Strict.*Secure/);
  assert.equal((await request('/api/session', undefined, actor)).body.csrf, actor.csrf);
  assert.equal((await request('/api/backup', {}, { ...actor, csrf: '' })).status, 403);
  const info = (await request('/api/workspace', undefined, actor)).body;
  assert.deepEqual(info.settings, { intervalHours: 24, retention: 14, lastBackup: null });
  assert.equal(info.state.projects.length, 0);
  assert.doesNotMatch(JSON.stringify(info), /password_hash|scrypt|token_hash/i);
  const sessionRow = db.prepare('SELECT * FROM sessions').get();
  assert(!actor.cookie.includes(sessionRow.token_hash));
  assert.equal((await request('/api/logout', {}, actor)).status, 200);
  assert.equal((await request('/api/workspace', undefined, actor)).status, 401);
});

test('roles come from the session and stale writes cannot replace history', async t => {
  const { db, request, login } = await fixture(t);
  const admin = await login();
  const light = { email: 'L@example.org', name: 'Commenter', password: password(), role: 'light' };
  const editor = { email: 'editor@example.org', name: 'Editor', password: password(), role: 'full' };
  for (const account of [light, editor]) assert.equal((await request('/api/users', account, admin)).status, 200);
  const reader = await login(light);
  const writer = await login(editor);
  const info = (await request('/api/workspace', undefined, reader)).body;
  assert.equal(info.users.length, 3);
  assert.equal(reader.user.email, 'l@example.org');
  assert(!info.settings && !info.backups);
  for (const path of ['/api/settings', '/api/users', '/api/backup']) {
    assert.equal((await request(path, {}, writer)).status, 403);
  }
  assert.equal((await request('/api/users', { id: admin.user.id, active: false }, admin)).status, 400);
  const change = (session, version, action) => request('/api/actions', { version, action, actor: admin.user }, session);
  assert.equal((await change(reader, 0, project)).status, 403);
  const writes = await Promise.all([change(writer, 0, project), change(admin, 0, project)]);
  assert.deepEqual(writes.map(out => out.status).sort(), [200, 409]);
  assert.equal((await change(writer, 1, project)).status, 400);
  assert.equal(workspace(db).version, 1);
  const requirement = { type: 'createRequirement', projectId: 'DM', data: {
    title: 'Readings', statement: 'The logger shall record hourly.', type: 'Functional',
    priority: 'High', status: 'Draft', ownerId: writer.user.id,
  } };
  assert.equal((await change(writer, 1, requirement)).status, 200);
  const comment = { type: 'comment', itemId: 'DM-001', text: 'Clarify timing.', authorId: admin.user.id };
  const saved = (await change(reader, 2, comment)).body.state;
  assert.equal(saved.comments[0].authorId, reader.user.id);
  assert.equal(saved.history.at(-1).authorId, writer.user.id);
  assert.equal((await request('/api/users', { id: reader.user.id, active: false }, admin)).status, 200);
  assert.equal((await change(reader, 3, comment)).status, 401);
  assert.equal((await request('/api/login', light)).status, 401);
  assert.equal(workspace(db).version, 3);
});

test('password change verifies the old password and revokes other sessions', async t => {
  const { db, request, login, admin } = await fixture(t);
  const here = await login();
  const elsewhere = await login();
  const next = password();
  const reset = currentPassword => request('/api/password', { currentPassword, password: next }, here);
  assert.equal((await reset('wrong')).status, 403);
  assert.equal((await reset(admin.password)).status, 200);
  assert.equal((await request('/api/workspace', undefined, here)).status, 200);
  assert.equal((await request('/api/workspace', undefined, elsewhere)).status, 401);
  assert.equal((await request('/api/login', admin)).status, 401);
  await login({ ...admin, password: next });
  db.exec('UPDATE sessions SET expires_at=0');
  assert.equal((await request('/api/workspace', undefined, here)).status, 401);
});

test('backup scheduling, rotation, session stripping and non-destructive recovery', async t => {
  const { db, dir, options, request, login } = await fixture(t);
  const actor = await login();
  assert.equal((await request('/api/actions', { action: project, version: 0 }, actor)).status, 200);
  const configure = (intervalHours, retention) => request('/api/settings', { intervalHours, retention }, actor);
  assert.equal((await configure(-1, 1)).status, 400);
  assert.equal((await configure(12, 0)).status, 400);
  assert.equal((await configure(0, 2)).status, 200);
  assert.equal(backupIfDue(db, options), null);
  assert.equal((await configure(12, 2)).status, 200);
  const first = backupIfDue(db, options);
  assert(existsSync(first));
  const when = Date.parse(settings(db).lastBackup);
  assert.equal(backupIfDue(db, options, when + 3_600_000), null);
  assert(backupIfDue(db, options, when + 12 * 3_600_000));
  const unrelated = join(options.backupDir, 'other.sqlite');
  writeFileSync(unrelated, 'not a backup');
  assert.equal((await request('/api/backup', {}, actor)).status, 200);
  assert(existsSync(unrelated));
  const files = listBackups(options);
  assert.equal(files.length, 2);
  assert(files.every(file => file.size > 0 && Number.isFinite(Date.parse(file.createdAt))));
  const file = join(options.backupDir, files[0].name);
  const copy = connect(file);
  assert.equal(copy.prepare('SELECT count(*) AS n FROM sessions').get().n, 0);
  copy.close();
  const recovery = config({ DATA_DIR: join(dir, 'recovery') });
  assert.throws(() => restore(options, file), /empty/);
  assert.throws(() => restore(recovery, unrelated));
  assert(!existsSync(recovery.dbPath));
  restore(recovery, file);
  const fresh = connect(recovery.dbPath);
  verify(fresh);
  assert.deepEqual(workspace(fresh), workspace(db));
  assert.equal(fresh.prepare('SELECT count(*) AS n FROM sessions').get().n, 0);
  fresh.close();
});

test('login limiter applies per account even when the source address changes', () => {
  const consume = loginLimiter();
  for (let i = 0; i < 10; i++) consume('ip' + i, 'account', 0);
  assert.throws(() => consume('new address', 'account', 1), { status: 429 });
  assert.doesNotThrow(() => consume('new address', 'account', 300_001));
});

test('attribute definitions and batch revisions survive the authenticated API and a SQLite restore',async t=>{
  const {db,request,login,options,dir}=await fixture(t);
  const admin=await login(),projectId='DM';
  const submit=(version,action,session=admin)=>request('/api/actions',{version,action},session);
  const reader={name:'Reader',email:'reader@example.org',password:password(),role:'light'};
  assert.equal((await request('/api/users',reader,admin)).status,200);
  const light=await login(reader);
  assert.equal((await submit(0,project)).status,200);
  const field={type:'saveAttribute',projectId,data:{name:'Memo',kind:'url'}};
  assert.equal((await submit(1,field,light)).status,403);
  assert.equal((await submit(1,field)).status,200);
  for(let i=0;i<2;i++) {
    assert.equal((await submit(2+i,{type:'createRequirement',projectId,data:{
      title:'Sample '+i,statement:'The logger shall record hourly.',type:'Functional',priority:'High',status:'Draft'
    }})).status,200);
  }
  const batch={type:'setAttributeValues',projectId,id:'DM-A001',value:'https://sharepoint.example.org/memos/1.pdf',
    targets:[{id:'DM-001',revision:1},{id:'DM-002',revision:1}]};
  assert.equal((await submit(4,batch,light)).status,403);
  assert.equal((await submit(4,{...batch,value:'file:///local/path'})).status,400);
  assert.equal((await submit(4,batch)).status,200);
  assert.equal((await submit(4,batch)).status,409);
  const result=(await request('/api/workspace',undefined,light)).body.state;
  assert.equal(result.version,5);
  assert.ok(result.requirements.every(r=>r.attributes[batch.id]===batch.value&&r.revision===2));
  assert.equal((await request('/api/backup',{},admin)).status,200);
  const restored=config({DATA_DIR:join(dir,'restored')});
  restore(restored,join(options.backupDir,listBackups(options)[0].name));
  const copy=connect(restored.dbPath);
  try {verify(copy);assert.deepEqual(workspace(copy),workspace(db));} finally {copy.close();}
});

test('hosted results and reports use the same evidence, version and access rules as the demo',async t=>{
  const {request,login}=await fixture(t);
  const {sampleAttachments}=await import('../shared/reportSample.mjs');
  const admin=await login();
  const reader={email:'reviewer@example.org',name:'Reviewer',password:password(),role:'light'};
  assert.equal((await request('/api/users',reader,admin)).status,200);
  const light=await login(reader);
  const submit=(version,action,session=admin)=>request('/api/actions',{version,action},session);
  const projectId='DM';
  const actions=[
    project,
    {type:'createRequirement',projectId,data:{title:'Time',statement:'The clock shall show UTC.',
      type:'Functional',status:'Approved',priority:'High'}},
    {type:'createTest',projectId,data:{title:'Read time',requirementIds:['DM-001'],steps:[
      {action:'Open clock',expected:'Current time appears.'}],attributes:{'DM-TA002':'check_time'}}},
    {type:'saveAttribute',projectId,scope:'run',data:{name:'Build',kind:'text'}},
    {type:'run',testId:'DM-T001',testRevision:1,requirementRevisions:{'DM-001':1},result:'Passed',
      attributes:{'DM-RA001':'s3://example-evidence/clock/510/','DM-RA002':'job-510','DM-RA003':'v2'}},
    {type:'saveReport',projectId,data:{title:'Clock review',runIds:['run-1'],attachments:sampleAttachments}},
  ];
  for(const [i,action] of actions.entries()) {
    assert.equal((await submit(i,action,light)).status,403);
    const result=await submit(i,action);
    assert.equal(result.status,200,result.body.error);
  }
  const {state}= (await request('/api/workspace',undefined,light)).body;
  assert.equal(state.reports[0].id,'DM-R001');
  assert.equal(state.runs[0].attributes['DM-RA003'],'v2');
  assert.equal(state.reportFiles[1].base64,sampleAttachments[1].base64);
  assert.equal((await submit(5,actions.at(-1))).status,409);
  assert.equal((await submit(6,{type:'saveReport',projectId,data:{title:'Bad run',runIds:['run-2']}})).status,400);
});

test('shared system evidence survives the authenticated API and SQLite restore',async t=>{
  const {request,login,dir,options,db}=await fixture(t);
  const admin=await login();
  const account={email:'read@example.org',name:'Reader',password:password(),role:'light'};
  assert.equal((await request('/api/users',account,admin)).status,200);
  const light=await login(account);
  const requirement=projectId=>({type:'createRequirement',projectId,data:{title:'Clock',
    statement:'Show UTC.',type:'Functional',priority:'High',status:'Approved'}});
  const actions=[
    project,{type:'createProject',data:{prefix:'UI',name:'Display'}},
    requirement('DM'),requirement('UI'),
    {type:'updateRequirement',id:'DM-001',revision:1,data:{...requirement('DM').data,sharedProjectIds:['UI']}},
    {type:'createTest',projectId:'UI',data:{title:'Compare clocks',sharedProjectIds:['DM'],
      requirementIds:['DM-001','UI-001'],steps:[{action:'Read clocks',expected:'Both show UTC.'}]}},
    {type:'run',testId:'UI-T001',testRevision:1,requirementRevisions:{'DM-001':2,'UI-001':1},result:'Passed'},
    {type:'saveReport',projectId:'DM',data:{title:'Comparison',runIds:['run-1']}},
    {type:'baseline',projectId:'DM',name:'System trial'},
  ];
  for(const [version,action] of actions.entries()){
    assert.equal((await request('/api/actions',{version,action},light)).status,403);
    const result=await request('/api/actions',{version,action},admin);
    assert.equal(result.status,200,result.body.error);
  }
  const {state}=(await request('/api/workspace',undefined,light)).body;
  assert.deepEqual(state.requirements[0].sharedProjectIds,['UI']);
  assert.equal(state.baselines[0].dependencies[0].id,'UI-001');
  assert.equal(state.reports[0].projectId,'DM');
  assert.equal((await request('/api/backup',{},admin)).status,200);
  const restored=config({DATA_DIR:join(dir,'restored')});
  restore(restored,join(options.backupDir,listBackups(options)[0].name));
  const copy=connect(restored.dbPath);
  try{verify(copy);assert.deepEqual(workspace(copy),workspace(db));}finally{copy.close();}
});
