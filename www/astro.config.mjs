import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import tailwindcss from '@tailwindcss/vite';

// Both are optional. SITE_URL adds canonical links; BASE_PATH is for a host that serves from a subfolder.
export default defineConfig({
  output: 'static',
  site: process.env.SITE_URL || undefined,
  base: process.env.BASE_PATH || undefined,
  integrations: [react(), mdx()],
  markdown: { shikiConfig: { theme: 'vesper' } },
  vite: { plugins: [tailwindcss()] },
});
