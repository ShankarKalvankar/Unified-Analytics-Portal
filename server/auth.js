// Password hashing and credential rules. Passwords are never stored or logged in readable form.
import { randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { QueryError } from './engine.js';
const derive = promisify(scrypt);
export const hashSync = (pw) => { const salt = randomBytes(16).toString('hex'); return `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`; };
export const hash = async (pw) => { const salt = randomBytes(16).toString('hex'); return `${salt}:${(await derive(pw, salt, 32)).toString('hex')}`; };
const DUMMY = hashSync(randomBytes(12).toString('hex'));
/** Does the same work when the user is unknown, so timing does not reveal which usernames exist. */
export async function verify(pw, stored) {
  const [salt, want] = (stored || DUMMY).split(':');
  const ok = timingSafeEqual(await derive(pw, salt, 32), Buffer.from(want, 'hex'));
  return ok && !!stored;
}
export function readUsername(body) {
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(username)) throw new QueryError('Username needs 3 to 30 characters: letters, numbers, dots, hyphens or underscores.');
  return username;
}
export function readCredentials(body) {
  const username = readUsername(body), { password } = body;
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw new QueryError('Password needs 8 to 128 characters.');
  return { username, password };
}
