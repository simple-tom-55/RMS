import { randomUUID } from 'node:crypto';
import {
  chmodSync, copyFileSync, constants, existsSync, linkSync, mkdirSync, readdirSync, statSync, unlinkSync,
} from 'node:fs';
import { join } from 'node:path';
import { audit, connect, settings, transaction, verify } from './store.mjs';

const filePattern = /^rms-(\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z)-[0-9a-f]{8}\.sqlite$/;

export function listBackups({ backupDir }) {
  if (!existsSync(backupDir)) return [];
  return readdirSync(backupDir, { withFileTypes: true })
    .filter(entry => entry.isFile() && filePattern.test(entry.name))
    .flatMap(({ name }) => {
      const stat = statSync(join(backupDir, name), { throwIfNoEntry: false });
      if (!stat) return []; // Pruned by a concurrent CLI backup.
      return [{
        name,
        createdAt: name.match(filePattern)[1].replace(/T(\d\d)-(\d\d)-/, 'T$1:$2:'),
        size: stat.size,
      }];
    })
    .sort((a, b) => b.name.localeCompare(a.name));
}

// Stage a consistent SQLite snapshot, strip login sessions and verify it
// before publishing. Only completed snapshots count toward retention.
export function backup(db, options, actor = null) {
  const { backupDir } = options;
  mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  const createdAt = new Date().toISOString();
  const name = `rms-${createdAt.replaceAll(':', '-')}-${randomUUID().slice(0, 8)}.sqlite`;
  const destination = join(backupDir, name);
  const temp = destination + '.partial';
  let snapshot;
  try {
    db.prepare('VACUUM INTO ?').run(temp);
    chmodSync(temp, 0o600);
    snapshot = connect(temp);
    snapshot.exec('PRAGMA secure_delete=ON; DELETE FROM sessions;');
    snapshot.prepare('UPDATE settings SET lastBackup=? WHERE id=1').run(createdAt);
    verify(snapshot);
    snapshot.close();
    snapshot = null;
    // Serialize publication and retention when CLI and scheduled backups overlap.
    transaction(db, () => {
      linkSync(temp, destination); // Atomic and does not overwrite another snapshot.
      db.prepare('UPDATE settings SET lastBackup=? WHERE id=1').run(createdAt);
      audit(db, actor, 'backup.create', { name });
      const others = listBackups(options).filter(file => file.name !== name);
      for (const old of others.slice(settings(db).retention - 1)) {
        unlinkSync(join(backupDir, old.name));
      }
    });
  } finally {
    snapshot?.close();
    if (existsSync(temp)) unlinkSync(temp);
  }
  return destination;
}

export function backupIfDue(db, options, now = Date.now()) {
  const { intervalHours, lastBackup } = settings(db);
  if (intervalHours && (!lastBackup || now >= Date.parse(lastBackup) + intervalHours * 3_600_000)) {
    return backup(db, options);
  }
  return null;
}

export function restore(options, source) {
  if (!source) throw new Error('Specify a trusted backup file to restore.');
  const { dbPath, dataDir } = options;
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  if (readdirSync(dataDir).length) throw new Error('Restore only into an empty DATA_DIR.');
  const staging = join(dataDir, '.restore-' + randomUUID());
  let db;
  try {
    copyFileSync(source, staging, constants.COPYFILE_EXCL);
    chmodSync(staging, 0o600);
    db = connect(staging);
    verify(db);
    transaction(db, () => {
      db.exec('DELETE FROM sessions');
      audit(db, null, 'backup.restore');
    });
    db.close();
    db = null;
    linkSync(staging, dbPath);
  } finally {
    db?.close();
    if (existsSync(staging)) unlinkSync(staging);
  }
}
