import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function requireValue(value, message, status = 400) {
  if (!value) throw new RequestError(status, message);
}

const derive = promisify(scrypt);
const scryptOptions = { N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };
let hashing = 0;

async function key(password, salt) {
  // Bound memory use when many users try to sign in at the same time.
  requireValue(hashing < 2, 'Sign-in is busy. Try again in a moment.', 503);
  hashing++;
  try {
    return await derive(password, salt, 32, scryptOptions);
  } finally {
    hashing--;
  }
}

export async function hashPassword(password) {
  requireValue(typeof password === 'string' && password.trim().length >= 14 && password.length <= 256,
    'Passwords must have 14–256 characters.');
  const salt = randomBytes(16);
  const hash = await key(password, salt);
  return ['scrypt-v1', salt.toString('hex'), hash.toString('hex')].join('$');
}

export async function matchesPassword(password, record) {
  // Do the same memory-hard work for unknown or disabled accounts.
  const [version, salt, hash] = (record || '').split('$');
  const valid = typeof password === 'string' && password.length <= 256;
  const result = await key(valid ? password : '', salt ? Buffer.from(salt, 'hex') : randomBytes(16));
  return valid && version === 'scrypt-v1' && timingSafeEqual(result, Buffer.from(hash, 'hex'));
}

export const newToken = () => randomBytes(32).toString('base64url');
export const digest = token => createHash('sha256').update(token).digest('hex');

export function emailAddress(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  requireValue(email.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(email), 'Enter a valid email address.');
  return email;
}

export function displayName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  requireValue(name.length >= 1 && name.length <= 80 && !/[\u0000-\u001f]/.test(name),
    'Enter a display name up to 80 characters.');
  return name;
}

export function loginLimiter() {
  const buckets = new Map();
  const window = 5 * 60_000;

  function consume(key, limit, now) {
    let bucket = buckets.get(key);
    if (!bucket || bucket.until <= now) {
      if (buckets.size >= 10_000) {
        for (const [id, entry] of buckets) if (entry.until <= now) buckets.delete(id);
        requireValue(buckets.size < 10_000, 'Too many sign-in attempts. Try again later.', 429);
      }
      bucket = { count: 0, until: now + window };
      buckets.set(key, bucket);
    }
    requireValue(++bucket.count <= limit, 'Too many sign-in attempts. Wait five minutes.', 429);
    return bucket;
  }

  return (address, email, now = Date.now()) => {
    const source = consume('ip/' + address, 80, now);
    consume('user/' + email, 10, now);
    return () => {
      source.count--;
      buckets.delete('user/' + email);
    };
  };
}
