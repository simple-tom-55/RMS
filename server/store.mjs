import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, unlinkSync } from 'node:fs';
import { emptyState, applyAction } from '../shared/domain.mjs';
import { RequestError, displayName, emailAddress, hashPassword, requireValue } from './security.mjs';

const schema = `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK(role IN ('admin','full','light')),
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
    password_hash TEXT NOT NULL
  ) STRICT;
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX sessions_expiry ON sessions(expires_at);
  CREATE TABLE workspace (
    id INTEGER PRIMARY KEY CHECK(id=1),
    document TEXT NOT NULL CHECK(json_valid(document))
  ) STRICT;
  CREATE TABLE settings (
    id INTEGER PRIMARY KEY CHECK(id=1),
    intervalHours INTEGER NOT NULL DEFAULT 24,
    retention INTEGER NOT NULL DEFAULT 14,
    lastBackup TEXT
  ) STRICT;
  INSERT INTO settings (id) VALUES (1);
  CREATE TABLE audit (
    seq INTEGER PRIMARY KEY,
    created_at TEXT NOT NULL,
    actor TEXT,
    event TEXT NOT NULL,
    details TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version=1;
`;

// All transaction callbacks must be synchronous. Acquire a write lock *before*
// reading the workspace version so concurrent edits cannot overwrite each other.
export function transaction(db, callback) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = callback();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

export function audit(db, actor, event, details = {}) {
  db.prepare('INSERT INTO audit (created_at,actor,event,details) VALUES (?,?,?,?)')
    .run(new Date().toISOString(), actor, event, JSON.stringify(details));
}

export async function initialize(options, admin) {
  const email = emailAddress(admin.email);
  const name = displayName(admin.name);
  const passwordHash = await hashPassword(admin.password);
  mkdirSync(options.dataDir, { recursive: true, mode: 0o700 });
  closeSync(openSync(options.dbPath, 'wx', 0o600)); // Never reinitialize a live instance.
  let db;
  try {
    db = connect(options.dbPath);
    transaction(db, () => {
      db.exec(schema);
      db.prepare('INSERT INTO workspace VALUES (1,?)').run(JSON.stringify(emptyState()));
      insertAccount(db, { name, email, role: 'admin' }, passwordHash, null);
    });
  } catch (error) {
    db?.close();
    unlinkSync(options.dbPath);
    throw error;
  }
  db.close();
}

export function connect(path) {
  if (!existsSync(path)) throw new Error('No RMS database. Run the init command first.');
  const db = new DatabaseSync(path);
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;');
  return db;
}

export function verify(db) {
  if (db.prepare('PRAGMA user_version').get().user_version !== 1 ||
      db.prepare('PRAGMA quick_check').get().quick_check !== 'ok' ||
      db.prepare('PRAGMA foreign_key_check').get() ||
      !db.prepare("SELECT 1 FROM users WHERE active=1 AND role='admin'").get() ||
      !settings(db)) {
    throw new Error('Invalid or incompatible RMS database.');
  }
  const state = workspace(db);
  if (state.schema !== emptyState().schema || !Number.isSafeInteger(state.version) ||
      Object.keys(emptyState()).some(key => Array.isArray(emptyState()[key]) && !Array.isArray(state[key]))) {
    throw new Error('Invalid or incompatible workspace schema.');
  }
}

export function workspace(db) {
  return JSON.parse(db.prepare('SELECT document FROM workspace WHERE id=1').get().document);
}

export function publicUser(row) {
  return { id: row.id, email: row.email, name: row.name, role: row.role, active: Boolean(row.active) };
}

export function users(db) {
  return db.prepare('SELECT id,email,name,role,active FROM users ORDER BY rowid').all().map(publicUser);
}

export function settings(db) {
  return db.prepare('SELECT intervalHours,retention,lastBackup FROM settings WHERE id=1').get();
}

export function changeSettings(db, { intervalHours, retention }, actor) {
  requireValue(Number.isInteger(intervalHours) && intervalHours >= 0 && intervalHours <= 8760,
    'Use a whole number of hours from 0 (off) to 8760.');
  requireValue(Number.isInteger(retention) && retention >= 1 && retention <= 365,
    'Keep between 1 and 365 backups.');
  db.prepare('UPDATE settings SET intervalHours=?, retention=? WHERE id=1').run(intervalHours, retention);
  audit(db, actor, 'backup.settings', { intervalHours, retention });
}

export function insertAccount(db, account, hash, actor) {
  const name = displayName(account.name);
  const email = emailAddress(account.email);
  const role = account.role;
  requireValue(['admin', 'full', 'light'].includes(role), 'Choose an account role.');
  requireValue(!db.prepare('SELECT 1 FROM users WHERE email=?').get(email), 'Email already in use.', 409);
  const id = randomUUID();
  db.prepare('INSERT INTO users (id,name,email,role,password_hash) VALUES (?,?,?,?,?)')
    .run(id, name, email, role, hash);
  audit(db, actor, 'account.create', { id, role });
}

export function changeAccount(db, account, hash, actor) {
  const id = account.id;
  requireValue(typeof id === 'string' && id !== actor, 'Use Change password to update your own account.');
  const current = db.prepare('SELECT role,active FROM users WHERE id=?').get(id);
  requireValue(current, 'Account not found.', 404);
  const role = account.role === undefined ? current.role : account.role;
  const active = account.active === undefined ? Boolean(current.active) : account.active;
  requireValue(['admin', 'full', 'light'].includes(role), 'Choose an account role.');
  requireValue(typeof active === 'boolean', 'Active must be true or false.');
  db.prepare('UPDATE users SET role=?, active=?, password_hash=coalesce(?,password_hash) WHERE id=?')
    .run(role, Number(active), hash, id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
  audit(db, actor, 'account.update', { id, role, active, resetPassword: Boolean(hash) });
}

export function changeWorkspace(db, { version, action }, actor) {
  requireValue(action && typeof action === 'object' && typeof action.type === 'string', 'Missing action.');
  requireValue(actor.role !== 'light' || action.type === 'comment', 'Light accounts may only comment.', 403);
  const current = workspace(db);
  requireValue(version === current.version, 'Someone else saved changes. Refresh and try again.', 409);
  let state;
  try {
    state = applyAction(current, action, actor, users(db));
  } catch (error) {
    if (error.constructor !== Error) throw error;
    throw new RequestError(400, error.message);
  }
  db.prepare('UPDATE workspace SET document=? WHERE id=1').run(JSON.stringify(state));
  audit(db, actor.id, 'workspace.' + action.type, { version: state.version });
  return { state };
}
