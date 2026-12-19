import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { flattenSingleDir, replaceEntries, removeStaleReleaseDirs } from '../electron/lib/extract';

const made: string[] = [];
function tmp(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'extract-test-'));
  made.push(d);
  return d;
}
afterEach(() => {
  for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('flattenSingleDir', () => {
  it('flattens a single top-level directory into the destination', () => {
    const d = tmp();
    fs.mkdirSync(path.join(d, 'basalt-v0.9.0-windows-x64', 'bin'), { recursive: true });
    fs.writeFileSync(path.join(d, 'basalt-v0.9.0-windows-x64', 'bin', 'basalt.exe'), 'new');
    flattenSingleDir(d);
    expect(fs.readFileSync(path.join(d, 'bin', 'basalt.exe'), 'utf8')).toBe('new');
    expect(fs.existsSync(path.join(d, 'basalt-v0.9.0-windows-x64'))).toBe(false);
  });

  it('leaves a directory with several entries alone', () => {
    const d = tmp();
    fs.writeFileSync(path.join(d, 'a.txt'), 'a');
    fs.mkdirSync(path.join(d, 'only'), { recursive: true });
    flattenSingleDir(d);
    expect(fs.existsSync(path.join(d, 'only'))).toBe(true);
    expect(fs.existsSync(path.join(d, 'a.txt'))).toBe(true);
  });
});

describe('replaceEntries', () => {
  it('replaces same-named entries whole and keeps the rest', () => {
    const src = tmp();
    const dest = tmp();
    // old install: bin/ with a stale dll, a keep-file and a venv
    fs.mkdirSync(path.join(dest, 'bin'), { recursive: true });
    fs.writeFileSync(path.join(dest, 'bin', 'basalt.exe'), 'old');
    fs.writeFileSync(path.join(dest, 'bin', 'stale.dll'), 'stale');
    fs.writeFileSync(path.join(dest, 'keep.txt'), 'keep');
    fs.mkdirSync(path.join(dest, '.venv'), { recursive: true });
    // new tree
    fs.mkdirSync(path.join(src, 'bin'), { recursive: true });
    fs.writeFileSync(path.join(src, 'bin', 'basalt.exe'), 'new');
    fs.writeFileSync(path.join(src, 'README.md'), 'r');

    replaceEntries(src, dest);

    expect(fs.readFileSync(path.join(dest, 'bin', 'basalt.exe'), 'utf8')).toBe('new');
    expect(fs.existsSync(path.join(dest, 'bin', 'stale.dll'))).toBe(false);
    expect(fs.readFileSync(path.join(dest, 'keep.txt'), 'utf8')).toBe('keep');
    expect(fs.existsSync(path.join(dest, '.venv'))).toBe(true);
    expect(fs.readFileSync(path.join(dest, 'README.md'), 'utf8')).toBe('r');
  });

  it('regression: an update over a non-empty engine dir lands the new binary', () => {
    // stage as extracted (single top-level release dir), dest as a live install
    const stage = tmp();
    const dest = tmp();
    fs.mkdirSync(path.join(stage, 'rel', 'bin'), { recursive: true });
    fs.writeFileSync(path.join(stage, 'rel', 'bin', 'basalt.exe'), 'v0.9.0');
    fs.mkdirSync(path.join(dest, 'bin'), { recursive: true });
    fs.writeFileSync(path.join(dest, 'bin', 'basalt.exe'), 'v0.8.0');
    fs.writeFileSync(path.join(dest, 'basalt_config.json'), '{}');

    flattenSingleDir(stage);
    replaceEntries(stage, dest);

    expect(fs.readFileSync(path.join(dest, 'bin', 'basalt.exe'), 'utf8')).toBe('v0.9.0');
    expect(fs.existsSync(path.join(dest, 'basalt_config.json'))).toBe(true);
  });
});
describe('removeStaleReleaseDirs', () => {
  it('removes release folders left by older buggy updates and keeps everything else', () => {
    const d = tmp();
    fs.mkdirSync(path.join(d, 'basalt-v0.9.0-windows-x64', 'bin'), { recursive: true });
    fs.writeFileSync(path.join(d, 'basalt-v0.9.0-windows-x64', 'bin', 'basalt.exe'), 'stale');
    fs.mkdirSync(path.join(d, 'basalt-v0.8.0-linux-x64'), { recursive: true });
    fs.mkdirSync(path.join(d, '.venv'), { recursive: true });
    fs.writeFileSync(path.join(d, 'keep.txt'), 'keep');
    removeStaleReleaseDirs(d);
    expect(fs.existsSync(path.join(d, 'basalt-v0.9.0-windows-x64'))).toBe(false);
    expect(fs.existsSync(path.join(d, 'basalt-v0.8.0-linux-x64'))).toBe(false);
    expect(fs.existsSync(path.join(d, '.venv'))).toBe(true);
    expect(fs.readFileSync(path.join(d, 'keep.txt'), 'utf8')).toBe('keep');
  });
});
