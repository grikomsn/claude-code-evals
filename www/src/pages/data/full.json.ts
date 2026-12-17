import type { APIRoute } from 'astro';
import { results } from '@/lib/data';

/** The same file the site is built from, for anyone who wants the numbers. */
export const GET: APIRoute = () =>
  new Response(JSON.stringify(results, null, 1), { headers: { 'Content-Type': 'application/json' } });
