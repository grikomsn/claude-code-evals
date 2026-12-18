import type { APIRoute, GetStaticPaths } from 'astro';
import type { ReactNode } from 'react';
import { tasks } from '@/lib/data';
import { docCard, homeCard, resultsCard, taskCard, tasksCard } from '@/lib/og/cards';
import { renderPng } from '@/lib/og/render';
import { cardPath, docs } from '@/lib/site';

const frontmatter = import.meta.glob<{ title: string; description: string }>('../docs/*.mdx', { eager: true, import: 'frontmatter' });

/** One share card per page, at the address cardPath() gives that page. The home page's is also the default. */
export const getStaticPaths = (() => {
  const cards: [page: string, card: ReactNode][] = [
    ['/', homeCard()],
    ['/results/', resultsCard()],
    ['/tasks/', tasksCard()],
    ...tasks.map((t, i): [string, ReactNode] => [`/tasks/${t.id}/`, taskCard(t, i + 1)]),
    ...Object.entries(frontmatter).map(([file, doc]): [string, ReactNode] => {
      const name = file.slice('../docs/'.length, -'.mdx'.length);
      const page = name === 'index' ? '/docs/' : `/docs/${name}/`;
      const no = docs.findIndex((d) => d.path === page) + 1;
      if (!no) throw new Error(`${page} is missing from the docs list in src/lib/site.ts`);
      return [page, docCard(doc, no, docs.length)];
    }),
  ];
  return cards.map(([page, card]) => ({ params: { card: cardPath(page).slice('/og/'.length, -'.png'.length) }, props: { card } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute<{ card: ReactNode }> = async ({ props }) =>
  new Response(await renderPng(props.card), { headers: { 'Content-Type': 'image/png' } });
