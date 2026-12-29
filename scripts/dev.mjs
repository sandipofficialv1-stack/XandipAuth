import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const nextBin = require.resolve('next/dist/bin/next');

const rawArgs = process.argv.slice(2);
const translatedArgs = [];
let port = null;
let hostname = null;

for (let i = 0; i < rawArgs.length; i += 1) {
  const arg = rawArgs[i];
  if (arg === '--host' || arg === '-H' || arg === '--hostname') {
    hostname = rawArgs[i + 1] ?? '0.0.0.0';
    i += 1;
  } else if (arg.startsWith('--host=')) {
    hostname = arg.slice('--host='.length) || '0.0.0.0';
  } else if (arg.startsWith('--hostname=')) {
    hostname = arg.slice('--hostname='.length) || '0.0.0.0';
  } else if (arg === '--port' || arg === '-p') {
    port = rawArgs[i + 1] ?? '3000';
    i += 1;
  } else if (arg.startsWith('--port=')) {
    port = arg.slice('--port='.length) || '3000';
  } else {
    translatedArgs.push(arg);
  }
}

const finalArgs = [
  'dev',
  '-p',
  port ?? process.env.PORT ?? '3000',
  '-H',
  hostname ?? '0.0.0.0',
  ...translatedArgs,
];

const child = spawn(process.execPath, [nextBin, ...finalArgs], {
  stdio: 'inherit',
  env: process.env,
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 0);
  }
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (!child.killed) {
      child.kill(sig);
    }
  });
}
