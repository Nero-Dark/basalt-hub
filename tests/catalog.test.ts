import { describe, it, expect } from 'vitest';
import { CATALOG } from '../electron/lib/catalog';

describe('CATALOG data invariants', () => {
  it('has unique model ids', () => {
    const ids = CATALOG.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every model has valid URLs and a non-empty name', () => {
    for (const m of CATALOG) {
      expect(m.name.length, m.id).toBeGreaterThan(0);
      expect(m.hfUrl.startsWith('https://huggingface.co/'), m.id).toBe(true);
      expect(m.docsUrl.startsWith('https://github.com/'), m.id).toBe(true);
    }
  });

  it('a non-empty repo always comes with downloadable packs', () => {
    for (const m of CATALOG) {
      if (m.repo) {
        expect(m.packs.length, m.id).toBeGreaterThan(0);
      } else {
        // manual-conversion-only models must explain themselves
        expect(m.manualNote, m.id).toBeTruthy();
      }
    }
  });

  it('packs are well-formed: .basalt file, positive size, label', () => {
    for (const m of CATALOG) {
      const files = new Set<string>();
      for (const p of m.packs) {
        expect(p.file.endsWith('.basalt'), `${m.id}/${p.file}`).toBe(true);
        expect(p.size, `${m.id}/${p.file}`).toBeGreaterThan(0);
        expect(p.label, `${m.id}/${p.file}`).toBeTruthy();
        files.add(p.file);
      }
      expect(files.size, m.id).toBe(m.packs.length); // no duplicate file names
    }
  });

  it('every model with packs has exactly one recommended pack', () => {
    for (const m of CATALOG) {
      if (m.packs.length > 0) {
        const rec = m.packs.filter((p) => p.recommended);
        expect(rec.length, m.id).toBe(1);
      }
    }
  });

  it('the manual-only model (GLM) has no repo and no packs', () => {
    const glm = CATALOG.find((m) => m.id === 'glm-53-flash');
    expect(glm).toBeDefined();
    expect(glm!.repo).toBe('');
    expect(glm!.packs).toEqual([]);
  });
});