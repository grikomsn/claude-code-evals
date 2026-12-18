import type { APIRoute } from 'astro';
import { absolute } from '@/lib/site';

/**
 * Everything may be crawled. Crawlers only read robots.txt at the root of a host, so on a host that
 * serves the site from a subfolder this file is for people; give the sitemap to the search engine directly.
 */
export const GET: APIRoute = () => {
  const sitemap = absolute('/sitemap-index.xml');
  const lines = ['User-agent: *', 'Allow: /', ...(sitemap ? ['', `Sitemap: ${sitemap}`] : [])];
  return new Response(`${lines.join('\n')}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
