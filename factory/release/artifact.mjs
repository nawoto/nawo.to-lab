import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';

const canonical = 'https://nawoto.github.io/nawo.to-lab/';
const [mode, sha, releasedUrl] = process.argv.slice(2);
assert.match(sha ?? '', /^[0-9a-f]{40}$/, 'Expected exact release SHA');
const marker = { repository: 'nawoto/nawo.to-lab', sha };
const markerFile = 'factory-release.json';

if (mode === 'prepare') {
  assert(!existsSync('dist/CNAME'), 'Refusing to deploy a custom-domain CNAME');
  assert(!existsSync('dist/' + markerFile), 'Release marker already exists');
  const html = readFileSync('dist/index.html', 'utf8');
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(html, /\/nawo\.to-lab\//);
  writeFileSync('dist/' + markerFile, JSON.stringify(marker) + '\n', { flag: 'wx' });
} else if (mode === 'smoke') {
  const release = new URL(releasedUrl);
  if (!release.pathname.endsWith('/')) release.pathname += '/';
  assert.equal(release.toString(), canonical, 'Unexpected Pages hostname or project path');
  let lastFailure;
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const markerUrl = new URL(markerFile, canonical);
      markerUrl.searchParams.set('revision', sha);
      markerUrl.searchParams.set('try', String(attempt));
      const get = (url) =>
        fetch(url, {
          redirect: 'error',
          cache: 'no-store',
          signal: AbortSignal.timeout(7000),
        });
      const [about, home, status] = await Promise.all([
        get(new URL('about/', canonical)),
        get(canonical),
        get(markerUrl),
      ]);
      assert(
        home.ok && about.ok && status.ok,
        'Pages has not returned all expected HTTP responses'
      );
      assert.deepEqual(await status.json(), marker, 'Pages is serving a different release');
      for (const response of [about, home]) {
        const body = await response.text();
        assert.match(body, /<meta name="robots" content="noindex, nofollow">/);
        assert.match(body, /\/nawo\.to-lab\//);
      }
      console.log('Verified public lab Pages release ' + sha);
      process.exit(0);
    } catch (error) {
      lastFailure = error;
      if (attempt < 11) await setTimeout(5000);
    }
  }
  throw lastFailure;
} else {
  throw new Error('Usage: node factory/release/artifact.mjs prepare|smoke SHA [PAGE_URL]');
}
