/** The site's name and where its repo lives. The address it is served from is set in astro.config.mjs. */
export const site = {
  name: 'claude-code-evals',
  /** Public URL of this repo, without a trailing slash. With null, file names show without links. */
  repoUrl: 'https://github.com/grikomsn/claude-code-evals' as string | null,
  repoBranch: 'main',
  author: 'Griko Nibras',
  authorUrl: 'https://github.com/grikomsn',
  /** Shown in the tab on the home page and on its share card. */
  question: 'Which model should run Claude Code?',
};

/** Share cards are drawn at the size Open Graph and X ask for. */
export const CARD_SIZE = { width: 1200, height: 630 };

/** Link to a page of this site, whatever base path it is served from. */
export function href(path: string): string {
  return import.meta.env.BASE_URL.replace(/\/$/, '') + path;
}

/**
 * The public address of a page or file of this site. It is null when SITE_URL isn't set, because then the
 * build doesn't know where the site will be served.
 */
export function absolute(path: string): string | null {
  const origin = import.meta.env.SITE;
  return origin ? new URL(href(path), origin).href : null;
}

/** The share card (Open Graph image) of the page at `path`. Every page has one, built by src/pages/og/. */
export function cardPath(path: string): string {
  const name = path.replace(/^\/|\/$/g, '');
  return `/og/${name || 'default'}.png`;
}

export function repoFile(path: string): string | null {
  return site.repoUrl && `${site.repoUrl}/blob/${site.repoBranch}/${path}`;
}

export const docs = [
  { path: '/docs/', title: 'How it works' },
  { path: '/docs/run/', title: 'Run it' },
  { path: '/docs/add-a-task/', title: 'Add a task' },
  { path: '/docs/safety/', title: 'Safety' },
  { path: '/docs/limits/', title: 'Known limits' },
];
