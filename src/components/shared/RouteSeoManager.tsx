import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import {
  buildCanonicalUrl,
  DEFAULT_OG_IMAGE_ALT,
  getRouteSeoFallback,
  resolveAbsoluteMediaUrl,
  SITE_DOMAIN,
  SITE_LOCALE,
  SITE_NAME,
  SITE_ORGANIZATION,
  SITE_URL,
  type RouteSeoMeta,
} from '../../config/site';

function upsertMetaByAttr(
  attrName: 'name' | 'property',
  attrValue: string,
  content: string
): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(
    `meta[${attrName}="${attrValue}"]`
  );
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonicalLink(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function upsertRouteJsonLd(payload: Record<string, unknown> | undefined): void {
  if (typeof document === 'undefined') return;
  const selector = 'script[type="application/ld+json"][data-seo-jsonld="route"]';
  const existing = document.head.querySelector<HTMLScriptElement>(selector);

  if (!payload) {
    existing?.remove();
    return;
  }

  const scriptEl = existing ?? document.createElement('script');
  scriptEl.type = 'application/ld+json';
  scriptEl.setAttribute('data-seo-jsonld', 'route');
  scriptEl.textContent = JSON.stringify(payload);
  if (!existing) {
    document.head.appendChild(scriptEl);
  }
}

export function applyDocumentSeo(meta: RouteSeoMeta): void {
  if (typeof document === 'undefined') return;

  const canonicalUrl = buildCanonicalUrl(meta.path);
  const imageUrl = resolveAbsoluteMediaUrl(meta.image);
  const imageAlt = meta.imageAlt || meta.title || DEFAULT_OG_IMAGE_ALT;
  const ogType = meta.ogType || 'website';
  const robots = meta.robots || 'index, follow';

  document.title = meta.title;
  upsertCanonicalLink(canonicalUrl);

  upsertMetaByAttr('name', 'description', meta.description);
  upsertMetaByAttr('name', 'robots', robots);

  // OpenGraph
  upsertMetaByAttr('property', 'og:type', ogType);
  upsertMetaByAttr('property', 'og:locale', SITE_LOCALE);
  upsertMetaByAttr('property', 'og:site_name', SITE_NAME);
  upsertMetaByAttr('property', 'og:url', canonicalUrl);
  upsertMetaByAttr('property', 'og:title', meta.title);
  upsertMetaByAttr('property', 'og:description', meta.description);
  upsertMetaByAttr('property', 'og:image', imageUrl);
  upsertMetaByAttr('property', 'og:image:secure_url', imageUrl);
  upsertMetaByAttr('property', 'og:image:alt', imageAlt);

  // Twitter / X
  upsertMetaByAttr('name', 'twitter:card', 'summary_large_image');
  upsertMetaByAttr('name', 'twitter:domain', SITE_DOMAIN);
  upsertMetaByAttr('name', 'twitter:url', canonicalUrl);
  upsertMetaByAttr('name', 'twitter:title', meta.title);
  upsertMetaByAttr('name', 'twitter:description', meta.description);
  upsertMetaByAttr('name', 'twitter:image', imageUrl);
  upsertMetaByAttr('name', 'twitter:image:alt', imageAlt);

  const defaultPageLd: Record<string, unknown> = meta.jsonLd ?? {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: meta.title,
    description: meta.description,
    url: canonicalUrl,
    inLanguage: 'id-ID',
    isPartOf: {
      '@type': 'WebSite',
      name: SITE_NAME,
      url: `${SITE_URL}/`,
    },
    publisher: {
      '@type': 'Organization',
      name: SITE_ORGANIZATION,
      url: `${SITE_URL}/`,
    },
  };

  upsertRouteJsonLd(robots.startsWith('noindex') ? undefined : defaultPageLd);
}

/**
 * Allows detail pages (Berita, Prestasi, Galeri, Program Kerja, Aspirasi)
 * to override route SEO & OpenGraph metadata dynamically once item data loads.
 */
export function usePageSeo(meta: RouteSeoMeta | null): void {
  const serialized = meta ? JSON.stringify(meta) : '';
  useEffect(() => {
    if (!meta) return;
    applyDocumentSeo(meta);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized]);
}

export default function RouteSeoManager() {
  const { pathname } = useLocation();

  useEffect(() => {
    applyDocumentSeo(getRouteSeoFallback(pathname));
  }, [pathname]);

  return null;
}
