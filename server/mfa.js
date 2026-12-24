// Authenticator app codes (TOTP, RFC 6238: SHA-1, 6 digits, 30 seconds).
import { createHmac, randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', STEP = 30000, ISSUER = 'OICL Portal';
export const newSecret = () => [...randomBytes(32)].map((b) => B32[b & 31]).join('');
const decode = (s) => { let bits = ''; for (const c of s) bits += B32.indexOf(c).toString(2).padStart(5, '0'); return Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2))); };
export function codeAt(secret, step) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', decode(secret)).update(counter).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
/** Returns the matching time step, or null. Allows one step of clock drift, and never a step already used. */
export function matchStep(secret, code, now, lastStep = 0) {
  const at = Math.floor(now / STEP);
  return [at, at - 1, at + 1].find((s) => s > lastStep && codeAt(secret, s) === code) ?? null;
}
export async function setupDetails(secret, username) {
  const uri = `otpauth://totp/${encodeURIComponent(`${ISSUER}:${username}`)}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=6&period=30`;
  const svg = await QRCode.toString(uri, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
  return { key: secret.match(/.{4}/g).join(' '), qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` };
}
