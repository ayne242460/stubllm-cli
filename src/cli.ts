#!/usr/bin/env -S node --experimental-strip-types
import { parseArgs } from 'node:util';
import { loadFixtures } from './fixtures.ts';
import { createStubServer } from './server.ts';

export type CliOptions = {
  port: number;
  host: string;
  fixtures: string;
  quiet: boolean;
};

function parseCli(argv: string[]): CliOptions {
  const { values } = parseArgs({
    args: argv,
    allowPositionals: false,
    options: {
      port: { type: 'string', default: '8787' },
      host: { type: 'string', default: '127.0.0.1' },
      fixtures: { type: 'string', default: 'fixtures.json' },
      quiet: { type: 'boolean', default: false },
    },
  });
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('port must be an integer from 0 to 65535');
  }
  return { port, host: values.host, fixtures: values.fixtures, quiet: values.quiet };
}

export function main(argv: string[] = process.argv.slice(2)): void {
  const options = parseCli(argv);
  const fixtures = loadFixtures(options.fixtures);
  const server = createStubServer({ fixtures });
  server.listen(options.port, options.host, () => {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : options.port;
    if (!options.quiet) console.log(`stubllm listening on http://${options.host}:${port}`);
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
