import { describe, it, expect } from 'vitest';
import { findChangelog, changelogBetween, whatsNewMarkdown, allChangelogMarkdown } from '../src/changelog';

describe('findChangelog', () => {
  it('returns the bare entry for an exact version', () => {
    const en = findChangelog('1.0.2', 'en');
    expect(en).not.toBeNull();
    expect(en).toContain('Engine update actually updates now');
  });

  it('returns null for a version without an entry', () => {
    expect(findChangelog('0.0.1', 'en')).toBeNull();
  });
});

describe('changelogBetween', () => {
  it('returns the bare entry for a single-version range', () => {
    expect(changelogBetween('1.0.1', '1.0.2', 'en')).toBe(findChangelog('1.0.2', 'en'));
  });

  it('skips versions the range excludes', () => {
    const md = changelogBetween('1.0.0', '1.0.2', 'en');
    expect(md).toContain('## v1.0.2');
    expect(md).toContain('## v1.0.1');
    expect(md).not.toContain('## v1.0.0');
    expect(md).not.toContain('## v0.9.0');
  });

  it('orders cumulative blocks newest first', () => {
    const md = changelogBetween('0.9.0', '1.0.2', 'en');
    expect(md).not.toBeNull();
    expect(md!.indexOf('## v1.0.2')).toBeLessThan(md!.indexOf('## v1.0.1'));
    expect(md!.indexOf('## v1.0.1')).toBeLessThan(md!.indexOf('## v1.0.0'));
    expect(md).not.toContain('## v0.9.0'); // the lower bound is exclusive
  });

  it('returns null for an empty range', () => {
    expect(changelogBetween('1.0.1', '1.0.1', 'en')).toBeNull();
    expect(changelogBetween('2.0.0', '1.0.2', 'en')).toBeNull();
  });
});

describe('whatsNewMarkdown', () => {
  it('shows the bare entry on a fresh install (no last-seen version)', () => {
    expect(whatsNewMarkdown('1.0.2', '', 'en')).toBe(findChangelog('1.0.2', 'en'));
  });

  it('shows the bare entry when nothing was skipped', () => {
    expect(whatsNewMarkdown('1.0.2', '1.0.1', 'en')).toBe(findChangelog('1.0.2', 'en'));
  });

  it('shows the bare entry when last-seen is not older (downgrade, equal)', () => {
    expect(whatsNewMarkdown('1.0.2', '1.0.2', 'en')).toBe(findChangelog('1.0.2', 'en'));
    expect(whatsNewMarkdown('1.0.1', '1.0.2', 'en')).toBe(findChangelog('1.0.1', 'en'));
  });

  it('shows the cumulative range when versions were skipped', () => {
    const md = whatsNewMarkdown('1.0.2', '0.9.0', 'en');
    expect(md).toContain('## v1.0.2');
    expect(md).toContain('## v1.0.0');
    expect(md).not.toContain('## v0.9.0'); // already seen, lower bound exclusive
  });

  it('falls back to the bare entry when the range has no entries', () => {
    // 0.7.0 has no bundled entry; the range (0.7.0, 0.8.0] still contains 0.8.1? no:
    // 0.8.1 > 0.8.0 so the range (0.7.0, 0.8.0] is empty -> bare entry for 0.8.0 (null here)
    expect(whatsNewMarkdown('0.8.0', '0.7.0', 'en')).toBeNull();
  });
});

describe('allChangelogMarkdown', () => {
  it('lists every bundled version, newest first', () => {
    const md = allChangelogMarkdown('en');
    expect(md.indexOf('## v1.0.2')).toBeLessThan(md.indexOf('## v1.0.1'));
    expect(md).toContain('## v0.8.1');
    expect(md.split('## v').length).toBe(11); // 10 bundled versions + the leading empty part
  });

  it('follows the requested language', () => {
    const ru = allChangelogMarkdown('ru');
    expect(ru).toContain('Обновление движка теперь действительно обновляет');
  });
});