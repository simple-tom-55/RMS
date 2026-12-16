import {
  RequestError, digest, emailAddress, hashPassword, loginLimiter, matchesPassword, newToken, requireValue,
} from './security.mjs';
import {
  audit, changeAccount, changeSettings, changeWorkspace, insertAccount, publicUser, settings,
  transaction, users, workspace,
} from './store.mjs';
import { backup, listBackups } from './backups.mjs';

const lifetime = 12 * 60 * 60;
const ok = { ok: true };

export function makeApi(db, options) {
  const cookieName = options.secure ? '__Host-rms' : 'rms_session';
  const limitLogin = loginLimiter();
  const lookup = db.prepare(`
    SELECT users.* FROM sessions JOIN users ON users.id=sessions.user_id
    WHERE token_hash=? AND expires_at>? AND active=1
  `);

  function cookie(token = '') {
    return `${cookieName}=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${token ? lifetime : 0}` +
      (options.secure ? '; Secure' : '');
  }

  function session(headers) {
    const raw = (headers.cookie || '').split(';').map(s => s.trim())
      .find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    if (!raw || !/^[A-Za-z0-9_-]{43}$/.test(raw)) return null;
    const hash = digest(raw);
    const row = lookup.get(hash, Date.now());
    return row ? { hash, user: publicUser(row), csrf: digest('csrf:' + raw) } : null;
  }

  async function login(req, res, { email, password }) {
    const canonical = emailAddress(email);
    const clearLimit = limitLogin(req.socket.remoteAddress, canonical);
    const find = db.prepare('SELECT * FROM users WHERE active=1 AND email=?');
    const before = find.get(canonical);
    const match = await matchesPassword(password, before?.password_hash);
    const token = newToken();
    const user = transaction(db, () => {
      // A reset or disable could have happened during password verification.
      const row = find.get(canonical);
      requireValue(match && row && row.password_hash === before.password_hash, 'Invalid email or password.', 401);
      db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(Date.now());
      db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token), row.id, Date.now() + lifetime * 1000);
      audit(db, row.id, 'session.login');
      return publicUser(row);
    });
    clearLimit();
    res.setHeader('Set-Cookie', cookie(token));
    return { user, csrf: digest('csrf:' + token) };
  }

  function checkSession(req, post = false) {
    const current = session(req.headers);
    requireValue(current, 'Sign in to continue.', 401);
    requireValue(!post || current.csrf === req.headers['x-csrf-token'], 'Refresh and try again.', 403);
    return current;
  }

  async function passwordChange(req, body, current) {
    const id = current.user.id;
    const clearLimit = limitLogin(req.socket.remoteAddress, current.user.email);
    const lookupPassword = db.prepare('SELECT password_hash FROM users WHERE id=?');
    const original = lookupPassword.get(id).password_hash;
    requireValue(await matchesPassword(body.currentPassword, original), 'Incorrect current password.', 403);
    requireValue(body.password !== body.currentPassword, 'Choose a different password.');
    const next = await hashPassword(body.password);
    transaction(db, () => {
      checkSession(req, true);
      requireValue(lookupPassword.get(id).password_hash === original, 'Password recently changed. Retry.', 409);
      db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(next, id);
      db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(id, current.hash);
      audit(db, id, 'account.password');
    });
    clearLimit();
    return ok;
  }

  return async (req, res, path, body) => {
    if (req.method === 'GET') {
      if (path === '/api/session') {
        const current = session(req.headers);
        return { user: current?.user ?? null, csrf: current?.csrf ?? '' };
      }
      if (path === '/api/workspace') {
        const { user } = checkSession(req);
        const data = { state: workspace(db), users: users(db) };
        if (user.role === 'admin') {
          data.settings = settings(db);
          data.backups = listBackups(options);
        }
        return data;
      }
      throw new RequestError(404, 'Not found.');
    }
    if (path === '/api/login') return login(req, res, body);
    const current = checkSession(req, true);
    const actor = current.user;
    if (path === '/api/logout') {
      transaction(db, () => {
        db.prepare('DELETE FROM sessions WHERE token_hash=?').run(current.hash);
        audit(db, actor.id, 'session.logout');
      });
      res.setHeader('Set-Cookie', cookie());
      return ok;
    }
    if (path === '/api/password') return passwordChange(req, body, current);
    if (path === '/api/actions') return transaction(db, () => changeWorkspace(db, body, actor));

    requireValue(actor.role === 'admin', 'Administrator access required.', 403);
    if (path === '/api/users') {
      const adding = body.id === undefined;
      const hash = adding || body.password !== undefined ? await hashPassword(body.password) : null;
      transaction(db, () => {
        requireValue(checkSession(req, true).user.role === 'admin', 'Administrator access required.', 403);
        if (adding) insertAccount(db, body, hash, actor.id);
        else changeAccount(db, body, hash, actor.id);
      });
      return ok;
    }
    if (path === '/api/settings') {
      transaction(db, () => changeSettings(db, body, actor.id));
      return ok;
    }
    if (path === '/api/backup') {
      backup(db, options, actor.id);
      return ok;
    }
    throw new RequestError(404, 'Not found.');
  };
}
