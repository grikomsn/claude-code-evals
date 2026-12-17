/** The site's name and where its repo lives. The address it is served from is set in astro.config.mjs. */
export const site = {
  name: 'claude-code-evals',
  /** Public URL of this repo, without a trailing slash. With null, file names show without links. */
  repoUrl: 'https://github.com/grikomsn/claude-code-evals' as string | null,
  repoBranch: 'main',
  author: 'Griko Nibras',
};

/** Link to a page of this site, whatever base path it is served from. */
export function href(path: string): string {
  return import.meta.env.BASE_URL.replace(/\/$/, '') + path;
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
