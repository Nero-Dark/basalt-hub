// Dev script: start Vite, then launch Electron pointing at the dev server.
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const server = await createServer({ root: projectRoot, server: { port: 5173, strictPort: true } });
await server.listen();
const url = server.resolvedUrls.local[0];

// compile electron main first
const tsc = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['tsc', '-p', 'tsconfig.electron.json', '--watch', '--preserveWatchOutput'], {
  cwd: projectRoot,
  stdio: 'inherit',
  shell: false,
});

// wait a moment for the first compile
await new Promise((r) => setTimeout(r, 2500));

const electronBin = path.join(projectRoot, 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron');
const child = spawn(electronBin, ['.'], {
  cwd: projectRoot,
  stdio: 'inherit',
  env: { ...process.env, VITE_DEV_SERVER_URL: url },
  shell: false,
});

const cleanup = () => {
  try { child.kill(); } catch {}
  try { tsc.kill(); } catch {}
  server.close();
  process.exit(0);
};
child.on('exit', cleanup);
process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
