#!/usr/bin/env node
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { config } from './config.mjs';
import { emailAddress, hashPassword } from './security.mjs';
import { audit, connect, initialize, transaction, verify } from './store.mjs';
import { backup, backupIfDue, restore } from './backups.mjs';
import { makeHandler } from './http.mjs';

process.umask(0o077);
const [command, argument] = process.argv.slice(2);

function password() {
  const path = process.env.ADMIN_PASSWORD_FILE;
  if (path && process.env.ADMIN_PASSWORD) throw new Error('Provide only one password source.');
  if (path) return readFileSync(path, 'utf8').replace(/\r?\n$/, '');
  if (!process.env.ADMIN_PASSWORD) throw new Error('Set ADMIN_PASSWORD_FILE or ADMIN_PASSWORD for this command.');
  return process.env.ADMIN_PASSWORD;
}

function serve(db, options) {
  const server = createServer({ requestTimeout: 30_000, headersTimeout: 15_000 }, makeHandler(db, options));
  let timer;
  function runSchedule() {
    try {
      const path = backupIfDue(db, options);
      if (path) console.log('Saved scheduled backup', path);
    } catch (error) {
      console.error('Scheduled backup failed', error.message);
    }
  }
  function stop() {
    clearInterval(timer);
    server.close(() => db.close());
  }
  server.on('error', error => {
    console.error('RMS could not listen', error.message);
    process.exitCode = 1;
    stop();
  });
  server.listen(options.port, options.host, () => {
    console.log('RMS is ready at', options.origins[0]);
    runSchedule();
    timer = setInterval(runSchedule, 60_000);
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
  });
}

async function main() {
  const options = config();
  if (command === 'init') {
    await initialize(options, {
      email: process.env.ADMIN_EMAIL,
      name: process.env.ADMIN_NAME || 'Administrator',
      password: password(),
    });
    console.log('Created empty RMS workspace', options.dbPath);
    return;
  }
  if (command === 'restore') {
    restore(options, argument);
    console.log('Restored workspace', options.dbPath, 'and cleared all sessions.');
    return;
  }
  if (!['serve', 'backup', 'audit', 'reset-password'].includes(command)) {
    throw new Error('Usage: node server/cli.mjs init | serve | backup | restore <file> | audit | reset-password <email>');
  }
  const db = connect(options.dbPath);
  let running = false;
  try {
    verify(db);
    if (command === 'serve') {
      serve(db, options);
      running = true;
    } else if (command === 'backup') {
      console.log(backup(db, options));
    } else if (command === 'audit') {
      for (const row of db.prepare('SELECT * FROM audit ORDER BY seq').iterate()) {
        console.log(JSON.stringify({ ...row, details: JSON.parse(row.details) }));
      }
    } else {
      const email = emailAddress(argument);
      const hash = await hashPassword(password());
      transaction(db, () => {
        const user = db.prepare('SELECT id FROM users WHERE email=? AND active=1').get(email);
        if (!user) throw new Error('Active user not found.');
        db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hash, user.id);
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
        audit(db, null, 'account.recover', { id: user.id });
      });
      console.log('Password changed. Sign in again.');
    }
  } finally {
    if (!running) db.close();
  }
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
