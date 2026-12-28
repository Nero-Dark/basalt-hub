import { describe, it, expect } from 'vitest';
import { CATALOG, KNOWN_KV_FORMATS } from '../electron/lib/catalog';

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

  it('kv lists are well-formed: known formats, default and experimental inside supported', () => {
    const known = KNOWN_KV_FORMATS as readonly string[];
    for (const m of CATALOG) {
      const kf = m.kvFormats;
      if (!kf) continue; // GLM takes no --kv flag; the UI falls back
      expect(kf.supported.length, m.id).toBeGreaterThan(0);
      for (const f of kf.supported) expect(known.includes(f), `${m.id}/${f}`).toBe(true);
      expect(new Set(kf.supported).size, m.id).toBe(kf.supported.length);
      if (kf.default) expect(kf.supported.includes(kf.default), `${m.id}/default`).toBe(true);
      for (const f of kf.experimental ?? []) expect(kf.supported.includes(f), `${m.id}/experimental/${f}`).toBe(true);
    }
  });

  it('every description exists in all four UI languages', () => {
    // The base field is English; ru/es/zh live in descriptionI18n. A missing
    // translation would silently show English to the user — catch it here.
    for (const m of CATALOG) {
      expect(m.description.length, m.id).toBeGreaterThan(0);
      for (const lang of ['ru', 'es', 'zh'] as const) {
        const v = m.descriptionI18n?.[lang];
        expect(typeof v, `${m.id}/${lang}`).toBe('string');
        expect((v ?? '').length, `${m.id}/${lang}`).toBeGreaterThan(0);
      }
    }
  });

  it('localizes non-numeric context strings and manual notes', () => {
    const numeric = /^[\d.,]+[KM]?$/;
    for (const m of CATALOG) {
      if (!numeric.test(m.context)) {
        for (const lang of ['ru', 'es', 'zh'] as const) {
          expect(m.contextI18n?.[lang], `${m.id}/context/${lang}`).toBeTruthy();
        }
      }
      if (m.manualNote) {
        for (const lang of ['ru', 'es', 'zh'] as const) {
          expect(m.manualNoteI18n?.[lang], `${m.id}/manualNote/${lang}`).toBeTruthy();
        }
      }
    }
  });
});