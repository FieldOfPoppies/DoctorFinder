import assert from 'node:assert/strict';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:3100');

function get(path) {
  return fetch(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(5_000) });
}

const page = await get('/');
assert.equal(page.status, 200, 'App page must load');
assert.match(page.headers.get('content-type') ?? '', /text\/html/);
const entry = (await page.text()).match(/<script\b[^>]*\bsrc="(\/assets\/[^" ]+\.js)"/);
assert.ok(entry, 'The app page must reference its built JavaScript');

const asset = await get(entry[1]);
assert.equal(asset.status, 200, 'App JavaScript must load');
assert.match(asset.headers.get('content-type') ?? '', /javascript/);
assert.ok((await asset.text()).length > 0, 'App JavaScript must not be empty');

const api = await get('/api/doctors?plz=invalid');
assert.equal(api.status, 400, 'Invalid PLZ must be rejected before contacting KVS');
assert.deepEqual(await api.json(), { error: 'Bitte eine fünfstellige PLZ eingeben.' });
console.log('Production smoke passed: app page, built JavaScript and API validation.');
