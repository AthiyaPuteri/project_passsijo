// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COVER_CODES } from '../../utils/profileContract.js';
import { COVERS, coverOf } from './profileCover.js';

const root = join(import.meta.dirname, '..', '..', '..');
const src = join(root, 'src');
const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const rel = (p) => relative(root, p).split(sep).join('/');
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const read = (p) => strip(readFileSync(join(root, p), 'utf8'));
const importsOf = (p) => [...read(p).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);
const app = walk(src).map(rel).filter((p) => /\.jsx?$/.test(p) && !/\.test\./.test(p) && !p.startsWith('src/test/') && !p.startsWith('src/mocks/'));
const folder = app.filter((p) => p.startsWith('src/features/profile/'));

describe('the cover picture', () => {
  it('is drawn by ONE component, which the card, the page header and the choice in the form use: they can not differ', () => {
    expect(app.filter((p) => importsOf(p).some((i) => i.endsWith('/ProfileCover.jsx'))).sort()).toEqual(['src/features/profile/ProfileCard.jsx', 'src/features/profile/ProfileForm.jsx', 'src/features/profile/ProfileHeader.jsx']);
    expect(app.filter((p) => importsOf(p).some((i) => i.endsWith('/profileCover.js')))).toEqual(['src/features/profile/ProfileCover.jsx']);
  });

  it('is the one that was chosen, else depends on the handle only; every cover can be chosen and is used', () => {
    expect(COVER_CODES).toEqual(COVERS.map((cover) => cover.name));
    for (const code of COVER_CODES) expect(coverOf('raka_demo', code).name).toBe(code);
    expect(coverOf('raka_demo', null)).toBe(coverOf('raka_demo'));
    expect(coverOf('raka_demo')).toBe(coverOf('raka_demo'));
    const seen = new Set(Array.from({ length: 200 }, (_, index) => coverOf(`orang_${index}`).name));
    expect([...seen].sort()).toEqual(COVERS.map((cover) => cover.name).sort());
  });

  it('every cover is a picture of the app and a colour of the design tokens', () => {
    const css = readFileSync(join(src, 'styles', 'index.css'), 'utf8');
    for (const cover of COVERS) {
      expect(existsSync(join(root, 'public', 'assets', 'illustrations', cover.file)), cover.file).toBe(true);
      expect(css).toContain(`--color-${cover.surface.replace('bg-', '')}:`);
    }
  });
});

describe('who does what', () => {
  it('what is drawn knows no service, store, hook of the data layer, router, storage or timer, and never draws HTML of a person', () => {
    for (const file of folder.filter((p) => p.endsWith('.jsx'))) {
      expect(importsOf(file).filter((i) => /services\/|stores\/|hooks\/(?!leaveGuard)|react-router|mocks\//.test(i)), file).toEqual([]); // leaveGuard reads no data
      expect(read(file), file).not.toMatch(/[iI]nnerHTML|\bfetch\s*\(|localStorage|sessionStorage|\bset(Timeout|Interval)\s*\(/);
    }
  });

  it('only six hooks reach the data; only the page hook and the posts hook can change something, and useWrites sends nothing by itself', () => {
    expect(folder.filter((p) => importsOf(p).some((i) => /services\/|stores\//.test(i))).sort()).toEqual(['src/features/profile/useOwnProfile.js', 'src/features/profile/usePostFile.js', 'src/features/profile/usePostPicture.js', 'src/features/profile/usePosts.js', 'src/features/profile/useProfilePage.js', 'src/features/profile/useWrites.js']); // usePostFile and usePostPicture only read
    expect(folder.filter((p) => importsOf(p).some((i) => /communityTransport/.test(i))).sort()).toEqual(['src/features/profile/usePosts.js', 'src/features/profile/useProfilePage.js']); // the community pages: features/community/community.architecture.test.js
    expect(importsOf('src/features/profile/useWrites.js').filter((i) => /services\//.test(i))).toEqual([]); // it runs the call it is given and reads only which sign-in it belongs to
    expect(app.filter((p) => importsOf(p).some((i) => /communityWriteApi/.test(i)))).toEqual(['src/services/communityTransport.js']);
    expect(read('src/services/profileApi.js')).not.toMatch(/\.(post|put|patch|delete|request)\(/);
  });

  it('the write service names exactly the community changes of the contract', () => {
    const text = read('src/services/communityWriteApi.js');
    const calls = [...text.matchAll(/transport\.(put|post|delete)\((?:['`]([^'`]+)['`]|(\w+))/g)].map((match) => `${match[1]} ${match[2] ?? match[3]}`);
    expect(calls.sort()).toEqual([
      'delete /posts/${postId}', 'delete /posts/${postId}/reaction', 'delete path', // `path` is the follow or the block of one profile (below)
      'post /posts', 'post /posts/${postId}/replies', 'post /posts/${postId}/reports',
      'post /uploads', 'put /me/profile', 'put /posts/${postId}', 'put /posts/${postId}/reaction', 'put path',
    ]);
    expect(text.match(/transport\.(put|post|delete)\(/g)).toHaveLength(calls.length); // none is written in a way the list above misses
    expect([...text.matchAll(/relation\('(\w+)'\)/g)].map((match) => match[1]).sort()).toEqual(['block', 'follow']);
    expect(text).not.toMatch(/transport\.patch|idempotency|\/orders|\/staff/i);
  });
});
