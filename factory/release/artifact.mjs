import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';

const standard = 'https://nawoto.github.io/nawo.to-lab/';
const custom = 'https://lab.nawo.to/';
const [mode, sha, releasedUrl] = process.argv.slice(2);
assert.match(sha ?? '', /^[0-9a-f]{40}$/, 'Expected exact release SHA');
const marker = { repository: 'nawoto/nawo.to-lab', sha };
const markerFile = 'factory-release.json';

function releaseTarget(value = standard) {
  const destination = new URL(value);
  assert(['http:', 'https:'].includes(destination.protocol), 'Unexpected Pages protocol');
  destination.protocol = 'https:';
  if (!destination.pathname.endsWith('/')) destination.pathname += '/';
  const url = destination.toString();
  assert([standard, custom].includes(url), 'Unexpected Pages hostname or project path');
  return url;
}

function toCustom(text) {
  return text
    .replaceAll(encodeURIComponent(standard.slice(0, -1)), encodeURIComponent(custom.slice(0, -1)))
    .replaceAll(standard, custom)
    .replace(/(^|[^a-z\d._~/%-])\/nawo\.to-lab\//giu, '$1/')
    .replace(/(^|[^a-z\d._~/%-])\/nawo\.to-lab(?=["'?#\s<]|$)/giu, '$1/');
}

function adaptForCustom() {
  for (const path of readdirSync('dist', { recursive: true })) {
    if (!/\.(?:html|css|js|mjs|xml|webmanifest)$/i.test(path)) continue;
    const file = 'dist/' + path;
    const before = readFileSync(file, 'utf8');
    const after = toCustom(before);
    if (before !== after) writeFileSync(file, after);
  }
}
const canonical = releaseTarget(releasedUrl);
function checkHtml(html) {
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  if (canonical === custom) {
    assert(html.includes('href="' + custom) || html.includes('content="' + custom));
    assert.doesNotMatch(html, /(?:href|src)="\/nawo\.to-lab(?:\/|")/);
  } else {
    assert.match(html, /\/nawo\.to-lab\//);
  }
}

if (mode === 'prepare') {
  assert(!existsSync('dist/CNAME'), 'Refusing to deploy a custom-domain CNAME');
  assert(!existsSync('dist/' + markerFile), 'Release marker already exists');
  if (canonical === custom) adaptForCustom();
  checkHtml(readFileSync('dist/index.html', 'utf8'));
  checkHtml(readFileSync('dist/about/index.html', 'utf8'));
  writeFileSync('dist/' + markerFile, JSON.stringify(marker) + '\n', { flag: 'wx' });
} else if (mode === 'smoke') {
  assert(releasedUrl, 'Missing reported Pages URL');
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
        checkHtml(body);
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
