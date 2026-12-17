// Checks that every internal link, asset and #anchor in dist/ points at something that was built.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dist = resolve(import.meta.dirname, '../dist');
const base = (process.env.BASE_PATH ?? '').replace(/^\/*/, '/').replace(/\/+$/, '');
const pages = readdirSync(dist, { recursive: true }).map(String).filter((f) => f.endsWith('.html'));
const ids = new Map();
const idsOf = (file) => {
  if (!ids.has(file)) ids.set(file, new Set([...readFileSync(file, 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  return ids.get(file);
};

let checked = 0;
const broken = [];
for (const page of pages) {
  const at = `http://x${base}/${page.replace(/(^|\/)index\.html$/, '$1')}`;
  for (const [, link] of readFileSync(join(dist, page), 'utf8').matchAll(/\s(?:href|src|component-url|renderer-url)="([^"]+)"/g)) {
    const url = new URL(link.replaceAll('&amp;', '&'), at);
    if (url.host !== 'x') continue;
    checked++;
    const path = decodeURIComponent(url.pathname);
    let file = path.startsWith(`${base}/`) ? join(dist, path.slice(base.length)) : '';
    if (file && existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    const ok = file && existsSync(file) && (!url.hash || idsOf(file).has(url.hash.slice(1)));
    if (!ok) broken.push(`${page}: ${link}`);
  }
}
if (broken.length) {
  console.error(`Broken internal links:\n  ${broken.join('\n  ')}`);
  process.exit(1);
}
console.log(`${checked} internal links on ${pages.length} pages, none broken.`);
