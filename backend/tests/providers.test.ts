import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { afterEach, test } from 'node:test';
import { HyperVergeProvider } from '../src/providers/hyperverge.js';
import { ProviderError } from '../src/providers/provider.js';
import { StampMitraProvider } from '../src/providers/stampmitra.js';

const savedFetch = globalThis.fetch;
const fixture = async (name: string) => JSON.parse(await readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')) as unknown;
afterEach(() => { globalThis.fetch = savedFetch; });

test('StampMitra parser normalizes documented fields and omits owner data', async () => {
  const payload = await fixture('stampmitra-success.json');
  globalThis.fetch = (async () => new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;
  const provider = new StampMitraProvider('sk_live_test-only-key');
  const result = await provider.lookup('XX00XX0000', new AbortController().signal);
  assert.equal(result?.dataSource, 'stampmitra');
  assert.equal(result?.registrationDate, '2022-08-12');
  assert.equal(result?.insuranceValidUntil, '2027-08-11');
  assert.equal(result?.fuelType, null);
  assert.equal(result?.isMock, false);
  assert.equal(Object.hasOwn(result ?? {}, 'ownerName'), false);
});

test('StampMitra sandbox responses remain marked as mock data', async () => {
  const payload = await fixture('stampmitra-success.json');
  globalThis.fetch = (async () => new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;
  const provider = new StampMitraProvider('sk_test_synthetic-key');
  const result = await provider.lookup('XX00XX0000', new AbortController().signal);
  assert.equal(provider.isMock, true);
  assert.equal(result?.dataSource, 'stampmitra_sandbox');
  assert.equal(result?.isMock, true);
});

test('HyperVerge parser maps nullable fields and discards sensitive response fields', async () => {
  const payload = await fixture('hyperverge-success.json');
  globalThis.fetch = (async () => new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;
  const provider = new HyperVergeProvider('test-app-id', 'test-app-key');
  const result = await provider.lookup('XX00XX0000', new AbortController().signal);
  assert.equal(result?.dataSource, 'hyperverge');
  assert.equal(result?.rtoName, 'Demo RTO (sample)');
  assert.equal(result?.pucValidUntil, '2026-09-30');
  assert.equal(result?.fitnessValidUntil, '2037-08-11');
  assert.equal(result?.isMock, false);
  assert.equal(Object.hasOwn(result ?? {}, 'owner_name'), false);
  assert.equal(Object.hasOwn(result ?? {}, 'mobile_no'), false);
});

test('provider auth failures are mapped without exposing provider response bodies', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'private details' } }), { status: 401 })) as typeof fetch;
  await assert.rejects(
    new StampMitraProvider('bad-key').lookup('XX00XX0000', new AbortController().signal),
    (error: unknown) => error instanceof ProviderError && error.kind === 'authentication' && !error.message.includes('private details'),
  );
});

test('malformed provider JSON is rejected', async () => {
  globalThis.fetch = (async () => new Response('not-json', { status: 200 })) as typeof fetch;
  await assert.rejects(
    new HyperVergeProvider('id', 'key').lookup('XX00XX0000', new AbortController().signal),
    (error: unknown) => error instanceof ProviderError && error.kind === 'malformed_response',
  );
});

test('explicit negative provider result becomes not found', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ status: 'failure', statusCode: 404 }), { status: 200 })) as typeof fetch;
  const result = await new HyperVergeProvider('id', 'key').lookup('XX00XX0000', new AbortController().signal);
  assert.equal(result, null);
});

test('HyperVerge string status codes map 404 to a definitive not-found result', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ status: 'failure', statusCode: '404' }), { status: 200 })) as typeof fetch;
  const result = await new HyperVergeProvider('id', 'key').lookup('XX00XX0000', new AbortController().signal);
  assert.equal(result, null);
});
