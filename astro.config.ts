import { writeFile } from 'node:fs/promises';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';
import type { AstroIntegration } from 'astro';
import { loadEventStaticPaths } from './src/lib/presentation/site.ts';
import { createSitemapSerializer, sitemapPageFilter } from './src/lib/presentation/sitemap.ts';
import { eventPath, FULL_AGENDA_FRAGMENT_PATH } from './src/lib/presentation/urls.ts';

function fullAgendaFragment(): AstroIntegration {
  return {
    name: 'full-agenda-fragment',
    hooks: {
      'astro:config:setup': ({ injectRoute }) => {
        injectRoute({
          pattern: FULL_AGENDA_FRAGMENT_PATH.replace(/\/$/, ''),
          prerender: true,
          entrypoint: './src/fragments/full-agenda.astro',
        });
      },
    },
  };
}

function eventAliasRedirects(): AstroIntegration {
  return {
    name: 'event-alias-redirects',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const rules: string[] = [];
        for (const { slug, redirectTo } of await loadEventStaticPaths()) {
          if (!redirectTo) continue;
          const alias = eventPath(slug);
          const canonical = eventPath(redirectTo);
          rules.push(`${alias.slice(0, -1)} ${canonical} 301`, `${alias} ${canonical} 301`);
        }
        if (rules.length) {
          await writeFile(new URL('_redirects', dir), rules.join('\n') + '\n');
        }
      },
    },
  };
}

// Capture the catalogue cutoff once, before either prerendering or sitemap generation.
const buildTime = Date.now();

export default defineConfig({
  site: 'https://clasicamadrid.com',
  trailingSlash: 'always',
  integrations: [
    mdx(),
    fullAgendaFragment(),
    eventAliasRedirects(),
    sitemap({
      filter: sitemapPageFilter,
      serialize: createSitemapSerializer({ now: () => new Date(buildTime) }),
    }),
  ],
  markdown: {
    syntaxHighlight: false,
  },
  // Keep HTML-aware whitespace; Astro 7 defaults to JSX collapsing.
  compressHTML: true,
  vite: {
    define: { __CATALOG_BUILD_TIME__: buildTime },
    plugins: [tailwindcss()],
  },
});
