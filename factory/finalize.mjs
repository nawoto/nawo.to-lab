import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, serialize } from 'parse5';

const base = '/nawo.to-lab';
const origin = 'https://nawoto.github.io';
const dist = 'dist';
const prefix = (value) => {
  if (value === base) return base + '/';
  if (value.startsWith('/') && !value.startsWith('//') && !value.startsWith(base + '/')) {
    return base + value;
  }
  if (value.startsWith(origin + '/')) return origin + prefix(value.slice(origin.length));
  return value;
};
const attrs = new Set(['href', 'src', 'action', 'poster', 'data-src', 'xlink:href']);
function transform(node) {
  if (node.attrs) {
    const attributes = Object.fromEntries(node.attrs.map(({ name, value }) => [name, value]));
    for (const attr of node.attrs) {
      if (attrs.has(attr.name)) attr.value = prefix(attr.value);
      if (attr.name === 'srcset' && !attr.value.includes('data:')) {
        attr.value = attr.value.replace(/(^|,\s*)(\/[^\s,]*)/g, (_, gap, url) => gap + prefix(url));
      }
      if (
        attr.name === 'content' &&
        (['og:url', 'og:image', 'twitter:image'].includes(attributes.property ?? attributes.name) ||
          attributes.itemprop === 'url')
      ) {
        attr.value = prefix(attr.value);
      }
    }
    if (node.tagName === 'script' && attributes.type === 'application/ld+json') {
      for (const child of node.childNodes ?? []) {
        if (child.nodeName !== '#text') continue;
        child.value = child.value.replaceAll('https://nawoto.github.io/', (match, offset, text) =>
          text.slice(offset + match.length).startsWith('nawo.to-lab/') ? match : origin + base + '/'
        );
      }
    }
  }
  if (!node.childNodes) return;
  node.childNodes = node.childNodes.filter((child) => {
    const a = Object.fromEntries((child.attrs ?? []).map(({ name, value }) => [name, value]));
    if (['iframe', 'object', 'embed', 'applause-button'].includes(child.tagName)) return false;
    if (child.tagName === 'meta' && ['robots', 'googlebot'].includes(a.name?.toLowerCase()))
      return false;
    if (child.tagName === 'script' && /^(?:https?:)?\/\//i.test(a.src ?? '')) return false;
    if (
      child.tagName === 'link' &&
      /^(?:https?:)?\/\//i.test(a.href ?? '') &&
      !['canonical', 'alternate', 'license', 'me', 'author'].includes(a.rel)
    )
      return false;
    return true;
  });
  for (const child of node.childNodes) transform(child);
}
for (const file of readdirSync(dist, { recursive: true }).filter((file) =>
  file.endsWith('.html')
)) {
  const p = join(dist, file);
  const document = parse(readFileSync(p, 'utf8'));
  transform(document);
  // The migrated Hatena footnotes have both links but no fragment IDs.
  // Restore anchors only for exact matched pairs, without suppressing the link gate.
  const footnotes = new Map();
  const ids = new Set();
  const visit = (node, fn) => {
    fn(node);
    for (const child of node.childNodes ?? []) visit(child, fn);
  };
  visit(document, (node) => {
    const a = Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name, value]));
    if (a.id) ids.add(a.id);
    if (node.tagName === 'a' && /^#(?:f|fn)-[a-f0-9]{8}$/.test(a.href ?? '')) {
      const key = a.href.slice(1);
      if (!footnotes.has(key)) footnotes.set(key, node);
    }
    if (file === '404.html' && node.tagName === 'link' && a.rel === 'canonical') {
      node.attrs.find((attr) => attr.name === 'href').value = origin + base + '/404.html';
    }
  });
  for (const [destination, node] of footnotes) {
    const reverse = destination.startsWith('fn-')
      ? 'f-' + destination.slice(3)
      : 'fn-' + destination.slice(2);
    if (
      footnotes.has(reverse) &&
      !ids.has(reverse) &&
      !node.attrs.some((attr) => attr.name === 'id')
    ) {
      node.attrs.push({ name: 'id', value: reverse });
      ids.add(reverse);
    }
  }
  const html = serialize(document);
  const policy =
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; form-action 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'\">";
  // A static duplicate must not be indexed and must not call production at runtime.
  writeFileSync(
    p,
    html.replace('<head>', '<head><meta name="robots" content="noindex, nofollow">' + policy)
  );
}
for (const file of readdirSync(dist).filter((file) => file.endsWith('.xml'))) {
  const p = join(dist, file);
  const xml = readFileSync(p, 'utf8').replaceAll(origin + '/', (match, off, value) =>
    value.slice(off + match.length).startsWith('nawo.to-lab/') ? match : origin + base + '/'
  );
  writeFileSync(p, xml);
}

const manifestPath = join(dist, 'manifest.webmanifest');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
for (const key of ['start_url', 'scope', 'id']) {
  if (typeof manifest[key] === 'string') manifest[key] = prefix(manifest[key]);
}
for (const icon of manifest.icons ?? []) icon.src = prefix(icon.src);
writeFileSync(manifestPath, JSON.stringify(manifest));
