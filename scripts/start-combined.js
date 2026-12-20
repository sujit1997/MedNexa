const { spawn } = require('node:child_process');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..');
const webPort = process.env.PORT || '3000';
const apiPort = process.env.INTERNAL_API_PORT || '4000';

const nextBin = require.resolve('next/dist/bin/next', {
  paths: [path.join(rootDir, 'apps', 'web'), rootDir],
});

const api = spawn(process.execPath, ['dist/src/main.js'], {
  cwd: path.join(rootDir, 'apps', 'api'),
  env: { ...process.env, PORT: apiPort },
  stdio: 'inherit',
});

const web = spawn(
  process.execPath,
  [nextBin, 'start', '-p', webPort, '-H', '0.0.0.0'],
  {
    cwd: path.join(rootDir, 'apps', 'web'),
    env: {
      ...process.env,
      PORT: webPort,
      INTERNAL_API_URL: `http://127.0.0.1:${apiPort}`,
    },
    stdio: 'inherit',
  },
);

function shutdown(code = 0) {
  if (!api.killed) api.kill('SIGTERM');
  if (!web.killed) web.kill('SIGTERM');
  process.exit(code);
}

api.on('exit', (code) => {
  console.error(`API exited with code ${code}`);
  shutdown(code || 1);
});

web.on('exit', (code) => {
  console.error(`Web exited with code ${code}`);
  shutdown(code || 1);
});

process.on('SIGTERM', () => shutdown(0));
process.on('SIGINT', () => shutdown(0));
