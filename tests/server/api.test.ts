// @vitest-environment node
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import express from 'express';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../../server/api.ts';

const nativeFetch = fetch;
const form = '<form id="searchForm" action="/arztsuche/pages/search.jsf"><input name="javax.faces.ViewState" value="initial"></form>';
const update = (plz: string) => readFileSync(`fixtures/kvs/radii-${plz}.xml`, 'utf8');
const list = '<form id="listForm"></form>';
const upstream = vi.fn<typeof fetch>();
let server: Server;
let base: string;

beforeEach(async () => {
  server = express().use('/api', api).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing test server address');
  base = `http://127.0.0.1:${address.port}/api`;
  upstream.mockReset();
  upstream.mockRejectedValue(new Error('Unexpected upstream request'));
  vi.stubGlobal('fetch', upstream);
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const bodyAt = (index: number) => new URLSearchParams(String(upstream.mock.calls[index]?.[1]?.body));

it('rejects malformed or repeated PLZ before touching KVS', async () => {
  for (const query of ['plz=123', 'plz=01187&plz=01917']) {
    expect((await nativeFetch(`${base}/radii?${query}`)).status).toBe(400);
  }
  expect(upstream).not.toHaveBeenCalled();
});

it('returns options using only itemSelect and rejects a formerly available radius in a fresh search session', async () => {
  upstream.mockResolvedValueOnce(new Response(form, { headers: { 'set-cookie': 'JSESSIONID=discovery' } }))
    .mockResolvedValueOnce(new Response(update('01187')))
    .mockResolvedValueOnce(new Response(form, { headers: { 'set-cookie': 'JSESSIONID=search' } }))
    .mockResolvedValueOnce(new Response(update('01917')));
  const discovery = await nativeFetch(`${base}/radii?plz=01187`);
  expect(discovery.status).toBe(200);
  expect(await discovery.json()).toMatchObject({ plz: '01187', options: expect.arrayContaining([{ value: '3', label: '3 km' }]) });
  expect(upstream).toHaveBeenCalledTimes(2);
  expect(bodyAt(1).get('searchForm:plz_itemSelect')).toBe('01187');
  expect(bodyAt(1).has('searchForm:searchButton')).toBe(false);
  const search = await nativeFetch(`${base}/doctors?plz=01187&umkreis=3`, { headers: { Accept: 'application/x-ndjson' } });
  expect(search.status).toBe(400);
  expect(await search.json()).toMatchObject({ error: expect.stringContaining('nicht verfügbar') });
  expect(upstream).toHaveBeenCalledTimes(4);
  expect(upstream.mock.calls[2]?.[1]?.headers).not.toHaveProperty('Cookie');
  expect(upstream.mock.calls[3]?.[1]?.headers).toHaveProperty('Cookie', 'JSESSIONID=search');
});

it('submits a freshly verified selection with the updated ViewState and streams progress and results', async () => {
  for (const payload of [form, update('01917'), list]) upstream.mockResolvedValueOnce(new Response(payload));
  const search = await nativeFetch(`${base}/doctors?plz=01917&umkreis=10`, { headers: { Accept: 'application/x-ndjson' } });
  const events = (await search.text()).trim().split('\n').map((line) => JSON.parse(line));
  expect(search.status).toBe(200);
  expect(search.headers.get('content-type')).toContain('application/x-ndjson');
  expect(events.map(({ type }) => type)).toEqual(['progress', 'progress', 'result']);
  expect(events.at(-1)?.result).toMatchObject({ plz: '01917', umkreis: '10', doctors: [] });
  expect(bodyAt(2).get('searchForm:distance_input')).toBe('10');
  expect(bodyAt(2).get('javax.faces.ViewState')).toBe('fixture-v2');
});

it('reports failed discovery and validation but still allows PLZ-only search without itemSelect', async () => {
  for (const payload of [form, 'bad XML', form, 'bad XML', form, list]) upstream.mockResolvedValueOnce(new Response(payload));
  for (const path of ['radii?plz=01917', 'doctors?plz=01917&umkreis=10']) {
    const response = await nativeFetch(`${base}/${path}`);
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: expect.stringContaining('KVS') });
  }
  const search = await nativeFetch(`${base}/doctors?plz=01917`);
  expect(search.status).toBe(200);
  expect(await search.json()).toMatchObject({ umkreis: '-SAXONY-', doctors: [] });
  expect(bodyAt(5).get('javax.faces.ViewState')).toBe('initial');
  expect(bodyAt(5).has('searchForm:searchButton')).toBe(true);
});
