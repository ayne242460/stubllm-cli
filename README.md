# stubllm-cli

Deterministic stub server for local prompt tests. It reads a JSON fixture file and serves canned chat-completion responses over HTTP, so tests do not call a real model.

## What it does

- `GET /health` returns fixture count and readiness.
- `POST /v1/chat/completions` accepts either `prompt` or a `messages` array.
- Exact prompt matches win; otherwise the longest matching substring is used.
- Response status, model, and optional delay come from the fixture entry.
- Unknown prompts return `404` with a small error body.
- Malformed JSON or a missing prompt returns `400`.

## Fixture format

```json
{
  "defaults": { "model": "stub-llm", "status": 200 },
  "fixtures": [
    { "match": "hello", "response": "hi from the stub" },
    { "match": "refund policy", "response": "refunds take 5 days", "status": 201 }
  ]
}
```

## Run it

```sh
node --experimental-strip-types src/cli.ts --port 8787 --fixtures fixtures.json
```

Then post a prompt:

```sh
curl -s localhost:8787/v1/chat/completions -H 'content-type: application/json' -d '{"messages":[{"role":"user","content":"hello"}]}'
```

## Edge cases

- Fixture entries need non-empty `match` and `response` strings.
- Delays are capped at 5 seconds to keep test runs predictable.
- Matching is case-sensitive and does not use a model.
- The server binds to `127.0.0.1` unless `--host` is passed.

## Tests

```sh
npm test
```

The suite uses the Node test runner and exercises fixture loading, matching, health, and completion routes.
