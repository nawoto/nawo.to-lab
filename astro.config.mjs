// @ts-check
import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import remarkToc from 'remark-toc';
import rehypeRaw from 'rehype-raw';
import react from '@astrojs/react';
import tailwind from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  site: 'https://nawoto.github.io',
  base: '/nawo.to-lab',
  // Preserve Astro 6's whitespace handling between inline elements.
  compressHTML: true,
  integrations: [react()],
  vite: {
    plugins: [tailwind()],
  },
  markdown: {
    processor: unified({
      remarkPlugins: [remarkToc],
      rehypePlugins: [rehypeRaw],
    }),
  },
  trailingSlash: 'ignore',
});
