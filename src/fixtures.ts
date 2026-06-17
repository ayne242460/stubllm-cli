import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export type Fixture = {
  match: string;
  response: string;
  status?: number;
  model?: string;
  delayMs?: number;
};

export type FixtureDefaults = {
  model: string;
  status: number;
};

export type FixtureSet = {
  defaults: FixtureDefaults;
  fixtures: Fixture[];
};

export type Match = {
  fixture: Fixture;
  score: number;
};

const MAX_DELAY_MS = 5_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

function readStatus(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return fallback;
  return value >= 100 && value <= 599 ? value : fallback;
}

function readDelay(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
  return Math.min(Math.floor(value), MAX_DELAY_MS);
}

function parseFixture(entry: unknown, index: number): Fixture {
  if (!isRecord(entry)) throw new Error(`fixture ${index} must be an object`);
  const match = readString(entry.match, '').trim();
  const response = readString(entry.response, '');
  if (!match) throw new Error(`fixture ${index} needs a match string`);
  if (!response) throw new Error(`fixture ${index} needs a response string`);
  return {
    match,
    response,
    status: readStatus(entry.status, 200),
    model: readString(entry.model, ''),
    delayMs: readDelay(entry.delayMs),
  };
}

export function parseFixtures(raw: string): FixtureSet {
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed)) throw new Error('fixture file must be an object');
  const entries = parsed.fixtures;
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error('fixture file needs a non-empty fixtures array');
  }
  const defaultsRaw = isRecord(parsed.defaults) ? parsed.defaults : {};
  return {
    defaults: {
      model: readString(defaultsRaw.model, 'stub-llm'),
      status: readStatus(defaultsRaw.status, 200),
    },
    fixtures: entries.map((entry, index) => parseFixture(entry, index)),
  };
}

export function loadFixtures(path: string): FixtureSet {
  return parseFixtures(readFileSync(resolve(path), 'utf8'));
}

export function matchFixture(fixtures: Fixture[], prompt: string): Match | null {
  const clean = prompt.trim();
  if (!clean) return null;
  let best: Match | null = null;
  for (const fixture of fixtures) {
    if (clean === fixture.match) return { fixture, score: Number.MAX_SAFE_INTEGER };
    if (!clean.includes(fixture.match)) continue;
    const score = fixture.match.length;
    if (!best || score > best.score) best = { fixture, score };
  }
  return best;
}

function hashText(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export function responseBody(fixture: Fixture, defaults: FixtureDefaults): Record<string, unknown> {
  return {
    id: `stub-${hashText(fixture.match).slice(0, 12)}`,
    object: 'chat.completion',
    model: fixture.model || defaults.model,
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content: fixture.response },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  };
}
