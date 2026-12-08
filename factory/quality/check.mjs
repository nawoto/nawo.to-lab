import { readFile, readdir, mkdir, lstat } from 'node:fs/promises';
import { basename, extname, join, relative, resolve } from 'node:path';
import assert from 'node:assert/strict';

const ORIGIN = process.env.FACTORY_SITE_ORIGIN ?? 'https://nawoto.github.io';
assert.equal(new URL(ORIGIN).origin, ORIGIN, 'FACTORY_SITE_ORIGIN must be a bare origin');
const ROUTES = ['/', '/about/', '/texts/', '/backtrace/'];
const MAX_CHECKS = 8;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.css': 'text/css',
  '.xml': 'application/xml',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

function assertBase(base) {
  assert.match(
    base,
    /^\/(?:[A-Za-z0-9._-]+\/)?$/u,
    'expected a project base such as /nawo.to-lab/'
  );
  assert(!base.includes('/./') && !base.includes('/../'), 'invalid base');
  return base;
}

function stripBase(base, pathname) {
  if (pathname === base.slice(0, -1) && base !== '/') return '/';
  if (!pathname.startsWith(base)) return null;
  const rest = decodeURIComponent(pathname.slice(base.length));
  if (
    rest.startsWith('/') ||
    rest.split('/').some((s) => s === '.' || s === '..' || s.includes('\\') || s.includes('\0'))
  )
    return null;
  return '/' + rest;
}

async function inventory(dir) {
  const root = resolve(dir);
  assert((await lstat(root)).isDirectory(), 'build directory required');
  const files = new Map();
  async function walk(at) {
    for (const child of await readdir(at, { withFileTypes: true })) {
      const file = join(at, child.name);
      if (child.isDirectory()) await walk(file);
      else if (child.isFile()) files.set('/' + relative(root, file), file);
      else throw new Error('non-regular build output: ' + relative(root, file));
    }
  }
  await walk(root);
  assert(files.has('/index.html'), 'build does not contain index.html');
  return files;
}
function output(files, pathname) {
  if (pathname === null) return undefined;
  const slash = pathname.endsWith('/') ? pathname : pathname + '/';
  for (const key of [pathname, slash + 'index.html', pathname + '.html'])
    if (files.has(key)) return files.get(key);
}
const scenarioUrl = (base, path) => ORIGIN + base + path.slice(1);

function pageRoute(outputName) {
  return outputName.endsWith('/index.html')
    ? outputName.slice(0, -'index.html'.length)
    : outputName;
}

async function links(dist, base) {
  const { parse } = await import('parse5');
  const files = await inventory(dist);
  const documents = new Map();
  for (const [name, file] of files) {
    if (!name.endsWith('.html')) continue;
    const anchors = new Set(),
      refs = [];
    const walk = (node) => {
      const at = Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name, value]));
      if (at.id) anchors.add(at.id);
      if (node.tagName === 'a' && at.name) anchors.add(at.name);
      if (['a', 'area', 'link'].includes(node.tagName) && at.href) refs.push(at.href);
      if (['img', 'script', 'source', 'video', 'audio', 'iframe'].includes(node.tagName) && at.src)
        refs.push(at.src);
      for (const child of node.childNodes ?? []) walk(child);
    };
    walk(parse(await readFile(file, 'utf8')));
    documents.set(file, { name, anchors, refs });
  }
  const errors = [];
  let count = 0;
  for (const { name, refs } of documents.values()) {
    for (const href of refs) {
      let u;
      try {
        u = new URL(href, scenarioUrl(base, pageRoute(name)));
      } catch {
        errors.push(name + ' invalid URL: ' + href);
        continue;
      }
      if (u.origin !== ORIGIN) continue;
      count++;
      let dest;
      try {
        dest = output(files, stripBase(base, u.pathname));
      } catch {
        errors.push(name + ' invalid encoding: ' + href);
        continue;
      }
      if (!dest) {
        errors.push(name + ' unresolved or escaped lab base: ' + href);
        continue;
      }
      const target = documents.get(dest);
      if (target && u.hash.length > 1 && !u.hash.includes(':~:text=')) {
        try {
          if (!target.anchors.has(decodeURIComponent(u.hash.slice(1))))
            errors.push(name + ' missing fragment: ' + href);
        } catch {
          errors.push(name + ' invalid fragment encoding: ' + href);
        }
      }
    }
  }
  if (errors.length)
    throw new Error(
      errors.length + ' invalid internal references:\n' + errors.slice(0, 30).join('\n')
    );
  console.log('Internal references: ' + count + ' across ' + documents.size + ' HTML files');
}

function exact(value, keys) {
  assert(value && typeof value === 'object' && !Array.isArray(value), 'expected object');
  assert.deepEqual(Object.keys(value).sort(), [...keys].sort(), 'unexpected contract fields');
}

async function contract(file) {
  const bytes = await readFile(file);
  assert(bytes.length <= 8192, 'contract exceeds size limit');
  const value = JSON.parse(bytes);
  exact(value, ['schemaVersion', 'checks']);
  assert.equal(value.schemaVersion, 1);
  assert(
    Array.isArray(value.checks) && value.checks.length >= 1 && value.checks.length <= MAX_CHECKS,
    'invalid number of assertions'
  );
  for (const check of value.checks) {
    assert(check?.kind === 'link' || check?.kind === 'heading', 'unknown assertion kind');
    exact(
      check,
      check.kind === 'link' ? ['path', 'kind', 'name', 'destination'] : ['path', 'kind', 'name']
    );
    assert(ROUTES.includes(check.path), 'unsupported test route');
    assert(
      typeof check.name === 'string' &&
        check.name.length >= 1 &&
        check.name.length <= 80 &&
        !/[\u0000-\u001f\u007f]/u.test(check.name),
      'invalid accessible name'
    );
    if (check.kind === 'link')
      assert(ROUTES.includes(check.destination), 'unsupported link destination');
  }
  assert.equal(
    new Set(value.checks.map((c) => JSON.stringify([c.path, c.kind, c.name, c.destination]))).size,
    value.checks.length,
    'duplicate assertions'
  );
  return value.checks;
}

async function open(browser, files, base, viewport) {
  const ctx = await browser.newContext({
    viewport,
    screen: viewport,
    deviceScaleFactor: 1,
    colorScheme: 'light',
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  await ctx.route('**/*', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.origin !== ORIGIN || !['GET', 'HEAD'].includes(req.method()))
      return route.abort('blockedbyclient');
    let file;
    try {
      file = output(files, stripBase(base, u.pathname));
    } catch {
      /* Invalid pathname. */
    }
    if (!file) return route.fulfill({ status: 404, body: 'Missing build output' });
    return route.fulfill({
      path: file,
      contentType: TYPES[extname(file)] ?? 'application/octet-stream',
    });
  });
  await ctx.routeWebSocket('**/*', (socket) => socket.close());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (res) => {
    if (
      new URL(res.url()).origin === ORIGIN &&
      res.status() >= 400 &&
      !res.url().endsWith('/favicon.ico')
    )
      errors.push(res.status() + ' ' + res.url());
  });
  return { ctx, page, errors };
}

async function visit(env, base, path) {
  const response = await env.page.goto(scenarioUrl(base, path), {
    waitUntil: 'load',
    timeout: 10000,
  });
  assert.equal(response?.status(), 200, 'cannot open ' + path);
  let main = env.page.getByRole('main');
  if (path === '/about/' && (await main.count()) === 0)
    main = env.page.locator('body > article.about-page');
  assert.equal(await main.count(), 1, 'expected exactly one main landmark at ' + path);
  assert(await main.isVisible(), 'main is hidden at ' + path);
  return main;
}

async function checkContract(env, base, checks, negative = false) {
  let matches = 0;
  for (const check of checks) {
    const main = await visit(env, base, check.path);
    const node = main.getByRole(check.kind, { name: check.name, exact: true });
    let matchesCheck = false;
    if ((await node.count()) === 1 && (await node.isVisible())) {
      matchesCheck = true;
      if (check.kind === 'link') {
        const href = await node.getAttribute('href');
        const target = scenarioUrl(base, check.destination);
        matchesCheck = !!href && new URL(href, env.page.url()).href === target;
        if (matchesCheck && !negative) {
          await node.click({ timeout: 3000 });
          await env.page.waitForURL(target, { timeout: 5000 });
          assert(await env.page.getByRole('main').isVisible(), 'link failed to navigate');
        }
      }
    }
    matches += Number(matchesCheck);
    if (!negative)
      assert(
        matchesCheck,
        'missing visible acceptance assertion on ' + check.path + ': ' + check.name
      );
  }
  if (negative) assert.equal(matches, 0, 'an acceptance assertion already passes against baseline');
  assert.deepEqual(env.errors, [], 'runtime exceptions or missing site assets');
}

async function screenshot(env, base, path, scope) {
  await visit(env, base, path);
  await env.page.evaluate(async () => {
    document.querySelectorAll('img[loading=lazy]').forEach((img) => {
      img.loading = 'eager';
    });
    await document.fonts.ready;
    await Promise.race([
      Promise.allSettled([...document.images].map((img) => img.decode())),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
  });
  return env.page.screenshot({ ...scope, animations: 'disabled', caret: 'hide', timeout: 10000 });
}

async function browserChecks(command, baselineDir, candidateDir, base, contractFile, artifactDir) {
  const checks = await contract(contractFile);
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({
    executablePath: process.env.FACTORY_CHROMIUM_EXECUTABLE || undefined,
  });
  const candidate = await inventory(candidateDir);
  const baseline = baselineDir ? await inventory(baselineDir) : null;
  const profiles = ['desktop', 'mobile'];
  try {
    for (const profile of profiles) {
      const viewport =
        profile === 'desktop' ? { width: 1366, height: 900 } : { width: 390, height: 844 };
      const env = await open(browser, candidate, base, viewport);
      const baseEnv = baseline ? await open(browser, baseline, base, viewport) : null;
      try {
        await checkContract(env, base, checks);
        if (!baseEnv) continue;
        await checkContract(baseEnv, base, checks, true);
        const pathsWithChanges = new Set(checks.map((c) => c.path));
        for (const path of ROUTES) {
          const scope = pathsWithChanges.has(path)
            ? { clip: { x: 0, y: 0, width: viewport.width, height: 240 } }
            : { fullPage: true };
          const a = await screenshot(baseEnv, base, path, scope);
          const b = await screenshot(env, base, path, scope);
          if (!a.equals(b)) {
            await mkdir(artifactDir, { recursive: true });
            const { writeFile } = await import('node:fs/promises');
            const name = profile + '-' + (basename(path) || 'home');
            await Promise.all([
              writeFile(join(artifactDir, name + '.baseline.png'), a),
              writeFile(join(artifactDir, name + '.candidate.png'), b),
            ]);
            throw new Error('Unexpected visual change on ' + profile + ' at ' + path);
          }
          console.log(
            'Visual match: ' +
              profile +
              ' ' +
              path +
              (scope.clip ? ' (top 240 px)' : ' (full page)')
          );
        }
        assert.deepEqual(baseEnv.errors, [], 'baseline runtime faults');
        assert.deepEqual(env.errors, [], 'candidate runtime faults');
      } finally {
        await Promise.all([env.ctx.close(), baseEnv?.ctx.close()]);
      }
    }
  } finally {
    await browser.close();
  }
  console.log(command + ' passed for desktop and mobile');
}

async function smoke(dist, base) {
  const files = await inventory(dist);
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({
    executablePath: process.env.FACTORY_CHROMIUM_EXECUTABLE || undefined,
  });
  try {
    for (const viewport of [
      { width: 1366, height: 900 },
      { width: 390, height: 844 },
    ]) {
      const env = await open(browser, files, base, viewport);
      try {
        for (const path of ROUTES) await visit(env, base, path);
        await visit(env, base, '/');
        const texts = env.page.getByRole('main').getByRole('link', { name: 'TEXTS', exact: true });
        await texts.click({ timeout: 3000 });
        await env.page.waitForURL(
          (url) =>
            url.origin === ORIGIN &&
            stripBase(base, url.pathname)?.replace(/\/$/u, '') === '/texts',
          { timeout: 5000 }
        );
        assert(
          await env.page
            .getByRole('main')
            .getByRole('link', { name: 'TEXTS', exact: true })
            .isVisible()
        );
        assert.deepEqual(env.errors, [], 'runtime exceptions or missing site assets');
        console.log('Smoke passed for ' + viewport.width + 'px');
      } finally {
        await env.ctx.close();
      }
    }
  } finally {
    await browser.close();
  }
}

const [command, ...args] = process.argv.slice(2);
if (command === 'links' && args.length === 2) await links(args[0], assertBase(args[1]));
else if (command === 'smoke' && args.length === 2) await smoke(args[0], assertBase(args[1]));
else if (command === 'validate' && args.length === 1) await contract(args[0]);
else if (command === 'acceptance' && args.length === 3)
  await browserChecks(command, null, args[0], assertBase(args[1]), args[2]);
else if (command === 'regress' && args.length === 5)
  await browserChecks(command, args[0], args[1], assertBase(args[2]), args[3], args[4]);
else
  throw new Error(
    'usage: check.mjs links DIR BASE | smoke DIR BASE | validate CONTRACT | acceptance DIR BASE CONTRACT | regress BASELINE CANDIDATE BASE CONTRACT ARTIFACTS'
  );
