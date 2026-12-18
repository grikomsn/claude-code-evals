import type { APIRoute } from 'astro';
import { pilot } from '@/lib/pilot';

/** The pilot's numbers, as the site reads them. */
export const GET: APIRoute = () =>
  new Response(JSON.stringify(pilot, null, 1), { headers: { 'Content-Type': 'application/json' } });
