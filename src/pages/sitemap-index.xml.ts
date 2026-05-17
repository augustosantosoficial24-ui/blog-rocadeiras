/**
 * sitemap-index.xml.ts
 *
 * Rota SSR que gera o sitemap XML dinamicamente.
 * Inclui: paginas estaticas, posts e paginas locais (location x service).
 * Autores removidos do sitemap (thin content, noindex via meta).
 * Paginas estaticas sem lastmod (sem data real de modificacao).
 * Posts usam publishedDate como lastmod.
 *
 * Configuravel no Admin -> Configuracoes -> SEO Tecnico.
 */

import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { readSiteSettings } from '../utils/read-site-settings';
import { listLocations } from '../utils/location-utils';
import { listServices } from '../utils/service-utils';
import { getPostUrl, type BlogPermalinkStructure, type BlogUrlPrefix } from '../utils/blog-permalink';

function esc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function urlNode(base: string, path: string, lastmod?: string): string {
  const full = base.replace(/\/$/, '') + '/' + path.replace(/^\//, '');
  const loc = esc(full);
  const lm = lastmod ? `\n    <lastmod>${esc(lastmod)}</lastmod>` : '';
  return `  <url>\n    <loc>${loc}</loc>${lm}\n  </url>`;
}

export const GET: APIRoute = async ({ request }) => {
  const settings = await readSiteSettings();
  const generate = settings.generateSitemap !== false;
  const siteMode = (settings.siteMode as string) || 'blog';
  let base = (settings.canonicalUrl as string)?.trim();
  if (!base) {
    try {
      const url = new URL(request.url);
      base = `${url.protocol}//${url.host}`;
    } catch {
      base = 'https://example.com';
    }
  }

  const stylesheet = '<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>';
  if (!generate) {
    return new Response(
      `<?xml version="1.0" encoding="UTF-8"?>\n${stylesheet}\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNode(base, '/')}\n</urlset>`,
      {
        status: 200,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      },
    );
  }

  const urls: string[] = [];

  // Paginas estaticas — sem lastmod (nao temos data real de modificacao)
  const staticPaths = ['/', '/blog', '/servicos', '/contato', '/sobre', '/lp1', '/curso-vendas'];
  for (const p of staticPaths) {
    urls.push(urlNode(base, p));
  }

  // Posts — usa publishedDate real como lastmod
  try {
    const posts = await getCollection('posts');
    const permalinkStructure = (settings.blogPermalinkStructure as BlogPermalinkStructure) || 'postname';
    const urlPrefix = (settings.blogUrlPrefix as BlogUrlPrefix) || 'blog';
    for (const post of posts) {
      const postPath = getPostUrl({ ...post, data: { ...post.data, slug: post.data.slug || post.id } }, permalinkStructure, urlPrefix);
      const lastmod = (post.data.publishedDate as string) || undefined;
      urls.push(urlNode(base, postPath, lastmod));
    }
  } catch (e) {
    console.error('Erro ao coletar posts para sitemap:', e);
  }

  // NOTA: Autores REMOVIDOS do sitemap — paginas thin content com noindex via meta

  // Paginas locais: [location]/[service] - apenas no modo local
  // Sem lastmod (nao temos data de modificacao por pagina local)
  if (siteMode === 'local') {
    try {
      const [locations, services] = await Promise.all([listLocations(), listServices()]);
      const activeServices = services.filter(s => s.data.active !== false);
      const validLocations = locations.filter(
        l => l.data.active || l.data.type === 'cidade',
      );

      if (validLocations.length > 0 && activeServices.length > 0) {
        for (const loc of validLocations) {
          for (const svc of activeServices) {
            urls.push(urlNode(base, `/${loc.data.slug}/${svc.data.slug}`));
          }
        }
      } else if (activeServices.length > 0) {
        for (const svc of activeServices) {
          urls.push(urlNode(base, `/servicos/${svc.data.slug}`));
        }
      }
    } catch (e) {
      console.error('Erro ao coletar paginas locais para sitemap:', e);
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n${stylesheet}\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
