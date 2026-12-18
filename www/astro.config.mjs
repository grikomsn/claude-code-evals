import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

// Both are optional. SITE_URL is the public origin: without it pages get no canonical link, share card,
// structured data or sitemap, because those need full addresses. BASE_PATH is for a host that serves from
// a subfolder.
export default defineConfig({
  output: 'static',
  site: process.env.SITE_URL || undefined,
  base: process.env.BASE_PATH || undefined,
  integrations: [react(), mdx(), sitemap()],
  markdown: { shikiConfig: { theme: 'vesper' } },
  vite: { plugins: [tailwindcss()] },
});
