import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { matchFixture, responseBody, type FixtureSet } from './fixtures.ts';

export type ServerOptions = {
  fixtures: FixtureSet;
  host?: string;
};

const MAX_BODY_BYTES = 1_000_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sendJson(response: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
  });
  response.end(body);
}

function readJson(request: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('request body is too large'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('request body must be valid JSON'));
      }
    });
    request.on('error', reject);
  });
}

function promptFrom(body: unknown): string | null {
  if (!isRecord(body)) return null;
  if (typeof body.prompt === 'string') return body.prompt;
  if (!Array.isArray(body.messages)) return null;
  for (let index = body.messages.length - 1; index >= 0; index -= 1) {
    const message = body.messages[index];
    if (isRecord(message) && typeof message.content === 'string') return message.content;
  }
  return null;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createStubServer(options: ServerOptions): Server {
  const { fixtures } = options;
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://stub.local');
      if (request.method === 'GET' && url.pathname === '/health') {
        sendJson(response, 200, { ok: true, fixtures: fixtures.fixtures.length });
        return;
      }
      if (request.method !== 'POST' || url.pathname !== '/v1/chat/completions') {
        sendJson(response, 404, { error: 'not_found' });
        return;
      }
      const body = await readJson(request);
      const prompt = promptFrom(body);
      if (!prompt) {
        sendJson(response, 400, { error: 'prompt_required' });
        return;
      }
      const match = matchFixture(fixtures.fixtures, prompt);
      if (!match) {
        sendJson(response, 404, { error: 'fixture_not_found' });
        return;
      }
      const status = match.fixture.status ?? fixtures.defaults.status;
      if (match.fixture.delayMs) await delay(match.fixture.delayMs);
      sendJson(response, status, responseBody(match.fixture, fixtures.defaults));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      sendJson(response, 400, { error: 'bad_request', message });
    }
  });
}
