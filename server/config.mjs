import { resolve, join } from 'node:path';

export function config(env = process.env) {
  const dataDir = resolve(env.DATA_DIR || 'data');
  const port = Number(env.PORT || 4310);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT.');
  const origins = [`http://127.0.0.1:${port}`, `http://localhost:${port}`].map(url => new URL(url).origin);
  if (env.PUBLIC_ORIGIN) {
    const url = new URL(env.PUBLIC_ORIGIN);
    if (url.origin !== env.PUBLIC_ORIGIN.replace(/\/$/, '') ||
        (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname)))) {
      throw new Error('Set PUBLIC_ORIGIN to the exact external HTTPS origin, e.g. https://requirements.example.org.');
    }
    origins.splice(0, origins.length, url.origin);
  }
  return {
    host: env.HOST || '127.0.0.1',
    port,
    origins,
    secure: origins[0].startsWith('https:'),
    dataDir,
    dbPath: join(dataDir, 'rms.sqlite'),
    backupDir: resolve(env.BACKUP_DIR || join(dataDir, 'backups')),
  };
}
