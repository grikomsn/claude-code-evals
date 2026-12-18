/**
 * Turns a share card into a PNG at build time with Takumi, which lays out JSX and CSS and
 * draws the image itself. Nothing here runs in the browser, and no server is needed.
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import type { ReactNode } from 'react';
import { render } from 'takumi-js';
import { CARD_SIZE } from '@/lib/site';

// The same files the site serves, read from the @fontsource packages. Takumi never uses system fonts.
const require = createRequire(import.meta.url);
const read = (file: string) => readFile(require.resolve(`${file}-normal.woff2`));
const dir = (pkg: string, scope = '@fontsource') => `${scope}/${pkg}/files/${pkg}`;

/** Kanji on the cards, by the slice of Shippori Mincho B1 that holds them, as in src/styles/mincho.css. */
const KANJI: Record<number, string> = { 100: '課', 112: '題', 114: '引', 116: '手' };

async function loadFonts() {
  const face = async (name: string, weight: number, file: string) => ({ name, weight, data: await read(file) });
  return Promise.all([
    read(`${dir('archivo', '@fontsource-variable')}-latin-wght`).then((data) => ({ name: 'Archivo', data })),
    face('Barlow Condensed', 500, `${dir('barlow-condensed')}-latin-500`),
    face('Barlow Condensed', 700, `${dir('barlow-condensed')}-latin-700`),
    face('Newsreader', 700, `${dir('newsreader')}-latin-700`),
    face('League Gothic', 400, `${dir('league-gothic')}-latin-400`),
    face('Share Tech Mono', 400, `${dir('share-tech-mono')}-latin-400`),
    ...Object.entries(KANJI).map(async ([slice, chars]) => ({
      ...(await face('Shippori Mincho B1', 800, `${dir('shippori-mincho-b1')}-${slice}-800`)),
      unicodeRange: [...chars].map((c): [number, number] => [c.codePointAt(0)!, c.codePointAt(0)!]),
    })),
  ]);
}
let fonts: ReturnType<typeof loadFonts> | undefined;

export async function renderPng(card: ReactNode): Promise<Uint8Array<ArrayBuffer>> {
  fonts ??= loadFonts();
  return new Uint8Array(await render(card, { ...CARD_SIZE, fonts: await fonts, emoji: false }));
}
