import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { loadFixtures, matchFixture, parseFixtures } from '../src/fixtures.ts';
import { createStubServer } from '../src/server.ts';

const fixtureSet = parseFixtures(
  JSON.stringify({
    defaults: { model: 'stub-llm', status: 200 },
    fixtures: [
      { match: 'hello', response: 'hi from the stub' },
      { match: 'hello there', response: 'exact reply' },
      { match: 'refund policy', response: 'refunds take 5 days', status: 201 },
    ],
  }),
);

let server: Server;
let baseUrl = '';

before(async () => {
  server = createStubServer({ fixtures: fixtureSet });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

describe('fixture loading', () => {
  it('loads a fixture file from disk', () => {
    const directory = mkdtempSync(join(tmpdir(), 'stubllm-'));
    try {
      const file = join(directory, 'fixtures.json');
      writeFileSync(file, JSON.stringify({ fixtures: [{ match: 'ping', response: 'pong' }] }));
      const loaded = loadFixtures(file);
      assert.equal(loaded.fixtures.length, 1);
      assert.equal(loaded.defaults.model, 'stub-llm');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('prefers an exact prompt match', () => {
    const match = matchFixture(fixtureSet.fixtures, 'hello there');
    assert.equal(match?.fixture.response, 'exact reply');
  });

  it('uses the longest contained match', () => {
    const match = matchFixture(fixtureSet.fixtures, 'please hello there now');
    assert.equal(match?.fixture.response, 'exact reply');
  });

  it('returns null for an unknown prompt', () => {
    assert.equal(matchFixture(fixtureSet.fixtures, 'nothing here'), null);
  });
});

describe('http routes', () => {
  it('reports health and fixture count', async () => {
    const response = await fetch(`${baseUrl}/health`);
    assert.equal(response.status, 200);
    const body = (await response.json()) as { ok: boolean; fixtures: number };
    assert.equal(body.ok, true);
    assert.equal(body.fixtures, 3);
  });

  it('returns a canned completion', async () => {
    const response = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hello there' }] }),
    });
    assert.equal(response.status, 200);
    const body = (await response.json()) as {
      choices: Array<{ message: { content: string } }>;
    };
    assert.equal(body.choices[0]?.message.content, 'exact reply');
  });

  it('honors fixture status codes', async () => {
    const response = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: 'refund policy' }),
    });
    assert.equal(response.status, 201);
  });

  it('rejects a missing prompt', async () => {
    const response = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [] }),
    });
    assert.equal(response.status, 400);
  });

  it('returns 404 for an unknown prompt', async () => {
    const response = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: 'missing fixture' }),
    });
    assert.equal(response.status, 404);
  });
});
