import { app, ipcMain } from 'electron';
import os from 'node:os';
import { checkGpu, getEngineStatus } from './engine';
import { getServerLogs, getServerState, getServerStateDetail } from './server';
import { loadSettings } from './store';

/** How many trailing log lines the Server section includes. */
const MAX_LOG_LINES = 100;

function yn(v: boolean): string {
  return v ? 'yes' : 'no';
}

/** One section: `=== Title ===` header, key: value lines, trailing blank line. */
function section(title: string, lines: string[]): string[] {
  return [`=== ${title} ===`, ...lines, ''];
}

/**
 * Build the plain-text diagnostic report for bug reports: app/OS/GPU/engine/
 * server state plus the last log lines and sanitized settings. Never includes
 * secrets (the LAN API key is printed as "(set)"/"(not set)") or user content
 * (prompt texts are counted, not printed).
 */
export async function buildDiagReport(): Promise<string> {
  const out: string[] = ['Basalt Hub diagnostic report', `Generated: ${new Date().toISOString()}`, ''];

  // app
  out.push(
    ...section('App', [
      `version: ${app.getVersion()}`,
      `electron: ${process.versions.electron}`,
      `node: ${process.versions.node}`,
      `chrome: ${process.versions.chrome}`,
    ]),
  );

  // os
  out.push(
    ...section('OS', [
      `platform: ${process.platform}`,
      `release: ${os.release()}`,
      `arch: ${process.arch}`,
      `cpus: ${os.cpus().length}`,
      `ram: ${(os.totalmem() / 1024 ** 3).toFixed(1)} GiB`,
    ]),
  );

  // gpu — nvidia-smi summary (name, driver, VRAM per card); best effort
  let gpuLines: string[] = ['unavailable'];
  try {
    const gpu = await checkGpu();
    if (gpu.ok && gpu.gpus.length > 0) {
      gpuLines = gpu.gpus.map((g, i) => {
        const parts = g.split(',').map((p) => p.trim());
        const name = parts[0] ?? '';
        const driver = parts[1] ?? '';
        const vram = gpu.vramMiBs[i] !== undefined ? `${Math.round(gpu.vramMiBs[i])} MiB` : (parts[2] ?? '');
        return `gpu[${i}]: ${name} | driver ${driver} | vram ${vram}`;
      });
    }
  } catch {
    gpuLines = ['unavailable'];
  }
  out.push(...section('GPU', gpuLines));

  // engine — installed binary, version, folders, uv (best effort)
  let engineLines: string[] = ['unavailable'];
  try {
    const e = await getEngineStatus();
    engineLines = [
      `installed: ${yn(e.installed)}`,
      `version: ${e.version ?? 'unknown'}`,
      `dir: ${e.dir}`,
      `hasVenv: ${yn(e.hasVenv)}`,
      `uvPath: ${yn(!!e.uvPath)}`,
    ];
  } catch {
    engineLines = ['unavailable'];
  }
  out.push(...section('Engine', engineLines));

  // server — current state plus the tail of the engine log ring buffer
  const logs = getServerLogs().slice(-MAX_LOG_LINES);
  out.push(
    ...section('Server', [
      `state: ${getServerState()}`,
      `detail: ${getServerStateDetail() || '(none)'}`,
      `lastLogs: ${logs.length} line(s)`,
      '--- last log lines ---',
      ...(logs.length > 0 ? logs : ['(empty)']),
    ]),
  );

  // settings — sanitized: no LAN API key value, no prompt texts
  const s = loadSettings();
  const settingsLines: string[] = [
    `port: ${s.port}`,
    `lanExpose: ${yn(s.lanExpose)}`,
    `lanApiKey: ${s.lanApiKey ? '(set)' : '(not set)'}`,
    `maxRunning: ${s.maxRunning}`,
    `language: ${s.language}`,
    `engineDir: ${s.engineDir}`,
    `modelsDir: ${s.modelsDir}`,
    `prompts: ${s.prompts.length}`,
    `activatedModels: ${s.activatedModels.length}`,
  ];
  for (const m of s.activatedModels) {
    settingsLines.push(
      `- alias: ${m.alias} | file: ${m.file} | kv: ${m.kv} | maxContext: ${m.maxContext} | vision: ${m.vision ?? 'off'}`,
    );
  }
  out.push(...section('Settings', settingsLines));

  return out.join('\n').trimEnd() + '\n';
}

export function registerDiagIpc() {
  ipcMain.handle('diag:report', () => buildDiagReport());
}
