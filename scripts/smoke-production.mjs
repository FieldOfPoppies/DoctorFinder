import assert from 'node:assert/strict';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:3100');

function get(path) {
  return fetch(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(5_000) });
}

const page = await get('/');
assert.equal(page.status, 200, 'App page must load');
assert.match(page.headers.get('content-type') ?? '', /text\/html/);
const html = await page.text();
const entry = html.match(/<script\b[^>]*\bsrc="(\/assets\/[^" ]+\.js)"/);
assert.ok(entry, 'The app page must reference its built JavaScript');

const asset = await get(entry[1]);
assert.equal(asset.status, 200, 'App JavaScript must load');
assert.match(asset.headers.get('content-type') ?? '', /javascript/);
assert.ok((await asset.text()).length > 0, 'App JavaScript must not be empty');

const fallback = await get('/smoke/nested-page');
assert.equal(fallback.status, 200, 'A nested app path must load');
assert.match(fallback.headers.get('content-type') ?? '', /text\/html/);
assert.equal(await fallback.text(), html, 'A nested app path must serve the same page as /');

const api = await get('/api/doctors?plz=invalid');
assert.equal(api.status, 400, 'Invalid PLZ must be rejected before contacting KVS');
assert.deepEqual(await api.json(), { error: 'Bitte eine fünfstellige PLZ eingeben.' });

const unknownApi = await get('/api/unknown');
assert.equal(unknownApi.status, 404, 'Unknown API paths must not fall back to the app page');
assert.deepEqual(await unknownApi.json(), { error: 'Unbekannter API-Endpunkt.' });
console.log('Production smoke passed: app page, built JavaScript, SPA fallback and API responses.');
