import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import extractZip from 'extract-zip';

/** Extract an archive; for zip use extract-zip, for tar.gz use system tar. */
export async function extractArchive(file: string, kind: 'zip' | 'targz', destDir: string): Promise<void> {
  if (kind === 'zip') {
    await extractZip(file, { dir: destDir });
    return;
  }
  fs.mkdirSync(destDir, { recursive: true });
  await new Promise<void>((resolve, reject) => {
    const child = spawn('tar', ['-xzf', file, '-C', destDir], { windowsHide: true });
    let err = '';
    child.stderr.on('data', (d) => (err += d));
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`tar: ${err}`))));
    child.on('error', reject);
  });
}

/** If extraction produced a single top-level directory, flatten it into destDir. */
export function flattenSingleDir(destDir: string): void {
  const entries = fs.readdirSync(destDir);
  if (entries.length !== 1) return;
  const only = path.join(destDir, entries[0]);
  if (!fs.statSync(only).isDirectory()) return;
  for (const e of fs.readdirSync(only)) {
    fs.renameSync(path.join(only, e), path.join(destDir, e));
  }
  fs.rmSync(only, { recursive: true, force: true });
}

/**
 * Move every top-level entry of src over dest, replacing same-named entries
 * whole. Entries dest keeps that src does not carry (.venv, .tools, config
 * files) are untouched. Copy rather than rename: the staging dir and the
 * engine dir can live on different volumes.
 */
export function replaceEntries(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, e.name);
    const to = path.join(dest, e.name);
    fs.rmSync(to, { recursive: true, force: true });
    fs.cpSync(from, to, { recursive: true });
  }
}

/**
 * Remove release folders left inside the engine dir by older, buggy updates
 * (they extracted the archive as `basalt-<tag>-<os>-<arch>/` instead of
 * flattening it). The pattern is specific enough not to touch user data.
 */
export function removeStaleReleaseDirs(dir: string): void {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory() && /^basalt-v\d[\w.-]*$/.test(e.name)) {
      fs.rmSync(path.join(dir, e.name), { recursive: true, force: true });
    }
  }
}