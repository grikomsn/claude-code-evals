/** schema.org data for search engines. Each function returns null when the build doesn't know the site's address. */
import { entries, results, tasks } from './data';
import { pilot } from './pilot';
import { absolute, site } from './site';

const person = { '@type': 'Person', name: site.author, url: site.authorUrl };

export function website(description: string) {
  const url = absolute('/');
  return url ? { '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, alternateName: site.question, url, description, inLanguage: 'en', author: person } : null;
}

/** The two result files, so dataset search can find them. */
export function dataset() {
  const url = absolute('/results/');
  const file = (name: string, path: string) => ({ '@type': 'DataDownload', name, encodingFormat: 'application/json', contentUrl: absolute(path) });
  if (!url) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: `${site.name}: Claude Code runs of merged fixes, by model`,
    description:
      `${results.runs.length} unattended Claude Code runs of ${tasks.length} tasks by ${entries.length} models (${entries.map((e) => e.label).join(', ')}). ` +
      'Each task is a merged fix replayed with only the model changed, and hidden tests decide pass or fail. ' +
      'Every run lists its result, the tests it failed, token counts, computed cost, wall time and turns. ' +
      `A second file holds a pilot of ${pilot.runs.length} runs by ${Object.keys(pilot.entries).length} models.`,
    url,
    ...(site.repoUrl && { isBasedOn: site.repoUrl }),
    creator: person,
    license: 'https://spdx.org/licenses/MIT.html',
    isAccessibleForFree: true,
    dateModified: results.exported,
    inLanguage: 'en',
    keywords: ['Claude Code', 'coding agents', 'model comparison', 'evaluation', ...entries.map((e) => e.label)],
    variableMeasured: ['pass or fail', 'failed tests', 'tokens by type', 'cost in US dollars', 'wall time in seconds', 'turns', 'tool calls and tool errors'],
    distribution: [file('Full run', '/data/full.json'), file('Pilot', '/data/pilot.json')],
  };
}

/** The way down to a page, from the home page. */
export function breadcrumbs(trail: { name: string; path: string }[]) {
  if (!absolute('/')) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [{ name: site.name, path: '/' }, ...trail].map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: absolute(t.path) })),
  };
}
