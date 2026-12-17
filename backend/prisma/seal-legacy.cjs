// Only used by upgrade-v3.py. Card IDs can change during seed, so bind to the
// stable member ID until the first boot converts each record to a sealed chip.
const { createCipheriv, randomBytes } = require('node:crypto');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const dotenv = require('dotenv');

const backend = resolve(__dirname, '..');
dotenv.config({ path: resolve(backend, '.env.local') });
dotenv.config({ path: resolve(backend, '.env') });
const file = resolve(backend, process.env.MOCK_KEY_FILE || 'prisma/mock.key');
if (!existsSync(file)) writeFileSync(file, randomBytes(32), { mode: 0o600, flag: 'wx' });
const key = readFileSync(file);

const records = JSON.parse(readFileSync(0, 'utf8')).map(([id, pin]) => {
  if (!/^\d{4,8}$/.test(pin)) throw new Error('Invalid PIN in legacy mock card');
  const ref = 'legacy:' + id;
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(ref));
  const bytes = Buffer.concat([nonce, cipher.update(pin, 'ascii'), cipher.final(), cipher.getAuthTag()]);
  return [ref, bytes.toString('hex')];
});
process.stdout.write(JSON.stringify(records));
