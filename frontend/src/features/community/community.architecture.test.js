// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..', '..');
const src = join(root, 'src');
const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const rel = (p) => relative(root, p).split(sep).join('/');
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const read = (p) => strip(readFileSync(join(root, p), 'utf8'));
const importsOf = (p) => [...read(p).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);
const app = walk(src).map(rel).filter((p) => /\.jsx?$/.test(p) && !/\.test\./.test(p) && !p.startsWith('src/test/') && !p.startsWith('src/mocks/'));
const folder = app.filter((p) => p.startsWith('src/features/community/'));

describe('who does what on the community pages', () => {
  it('what is drawn knows no service, store, hook of the data layer, router, storage or timer, and never draws HTML of a person', () => {
    for (const file of folder.filter((p) => p.endsWith('.jsx'))) {
      expect(importsOf(file).filter((i) => /services\/|stores\/|hooks\/|react-router|mocks\//.test(i)), file).toEqual([]);
      expect(read(file), file).not.toMatch(/[iI]nnerHTML/);
    }
  });

  it('a draft lives on the page only, and nothing repeats a call by itself', () => {
    for (const file of folder) expect(read(file), file).not.toMatch(/localStorage|sessionStorage|\bset(Timeout|Interval)\s*\(|usePolling|\bfetch\s*\(/);
  });

  it('four hooks (the page, the post, the research a post can cite, the holdings the affiliation starts from), the edit history and the sender reach the data; posts, replies and edits are written by the sender only', () => {
    expect(folder.filter((p) => importsOf(p).some((i) => /services\/|stores\//.test(i))).sort()).toEqual(['src/features/community/useCitableResearch.js', 'src/features/community/useCommunityPage.js', 'src/features/community/useHeldSymbols.js', 'src/features/community/usePostDetail.js', 'src/features/community/usePostRevisions.js', 'src/features/community/writing.js']);
    expect(app.filter((p) => /\.(createPost|createReply|editPost)\(/.test(read(p)))).toEqual(['src/features/community/writing.js']);
    expect(read('src/features/community/writing.js').match(/\.(createPost|createReply|editPost)\(/g)).toHaveLength(3); // each is sent at one place, once
  });

  it('everything that can change community data goes through these files', () => {
    expect(app.filter((p) => importsOf(p).some((i) => /communityTransport/.test(i))).sort()).toEqual([
      'src/features/community/useCommunityPage.js',
      'src/features/community/usePostDetail.js',
      'src/features/community/writing.js',
      'src/features/profile/usePosts.js',
      'src/features/profile/useProfilePage.js',
    ]);
  });
});
