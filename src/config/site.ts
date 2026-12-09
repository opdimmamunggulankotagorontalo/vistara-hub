export const SITE_DOMAIN = 'opdim.my.id';
export const SITE_NAME = 'OPDIM VISTARA';
export const SITE_ALT_NAME = 'VISTARA Hub';
export const SITE_LOCALE = 'id_ID';
export const SITE_ORGANIZATION = 'OPDIM VISTARA MAM Unggulan Kota Gorontalo';
export const SITE_EMAIL = 'opdimmamunggulankotagorontalo@gmail.com';
export const SITE_SLOGAN = 'Satu Pilihan, Seribu Perubahan';

const ENV_SITE_URL =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_SITE_URL
    ? String(import.meta.env.VITE_SITE_URL)
    : '';

export const SITE_URL = (ENV_SITE_URL || `https://${SITE_DOMAIN}`)
  .trim()
  .replace(/\/+$/, '');

export const DEFAULT_OG_IMAGE_PATH = '/og-image.png';
export const DEFAULT_OG_IMAGE_URL = `${SITE_URL}${DEFAULT_OG_IMAGE_PATH}`;
export const DEFAULT_OG_IMAGE_ALT =
  'Tampilan Portal Digital Resmi OPDIM VISTARA MAM Unggulan Kota Gorontalo';
export const DEFAULT_TITLE =
  'OPDIM VISTARA — Portal Digital Resmi MAM Unggulan Kota Gorontalo';
export const DEFAULT_DESCRIPTION =
  'Portal digital resmi OPDIM VISTARA MAM Unggulan Kota Gorontalo 2026–2027. Suarakan aspirasi, pantau program kerja, jadwal event, dan prestasi siswa.';

export function normalizeSitePath(pathOrUrl?: string): string {
  if (!pathOrUrl) return '/beranda';
  const raw = pathOrUrl.trim();
  if (!raw || raw === '/') return '/';

  let path = raw;
  try {
    if (/^https?:\/\//i.test(raw)) {
      path = new URL(raw).pathname || '/';
    }
  } catch {
    path = raw;
  }

  const withLeadingSlash = path.startsWith('/') ? path : `/${path}`;
  if (withLeadingSlash.length > 1 && withLeadingSlash.endsWith('/')) {
    return withLeadingSlash.slice(0, -1);
  }
  return withLeadingSlash;
}

export function buildCanonicalUrl(pathOrUrl?: string): string {
  const normalized = normalizeSitePath(pathOrUrl);
  if (normalized === '/') return `${SITE_URL}/`;
  return `${SITE_URL}${normalized}`;
}

export function resolveAbsoluteMediaUrl(src?: string | null): string {
  if (!src) return DEFAULT_OG_IMAGE_URL;
  const trimmed = src.trim();
  if (!trimmed) return DEFAULT_OG_IMAGE_URL;

  // Social crawlers cannot render inline data URIs or browser blob URLs
  if (/^(data|blob):/i.test(trimmed)) {
    return DEFAULT_OG_IMAGE_URL;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${SITE_URL}${normalized}`;
}

export interface RouteSeoMeta {
  title: string;
  description: string;
  path: string;
  ogType?: 'website' | 'article';
  image?: string;
  imageAlt?: string;
  robots?: string;
  keywords?: string;
  jsonLd?: Record<string, unknown>;
}

export const STATIC_ROUTE_SEO: Record<string, RouteSeoMeta> = {
  '/': {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    path: '/',
    ogType: 'website',
  },
  '/beranda': {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    path: '/beranda',
    ogType: 'website',
  },
  '/beranda/tentang': {
    title: 'Tentang OPDIM VISTARA — Visi, Misi & Profil Resmi | opdim.my.id',
    description:
      'Pelajari visi, misi, filosofi VISTARA, dan identitas resmi OPDIM MAM Unggulan Kota Gorontalo periode kepengurusan 2026–2027.',
    path: '/beranda/tentang',
    ogType: 'website',
  },
  '/beranda/anggota': {
    title: 'Struktur & Anggota OPDIM VISTARA 2026–2027 | opdim.my.id',
    description:
      'Susunan pengurus inti, pimpinan komisi, dan anggota lengkap OPDIM VISTARA MAM Unggulan Kota Gorontalo masa bakti 2026–2027.',
    path: '/beranda/anggota',
    ogType: 'website',
  },
  '/beranda/program-kerja': {
    title: 'Program Kerja OPDIM VISTARA 2026–2027 | opdim.my.id',
    description:
      'Jelajahi daftar lengkap program kerja lintas komisi, status pelaksanaan, sasaran, dan inovasi OPDIM VISTARA 2026–2027.',
    path: '/beranda/program-kerja',
    ogType: 'website',
  },
  '/beranda/aspirasi': {
    title: 'Kotak Aspirasi & Polling Siswa — OPDIM VISTARA | opdim.my.id',
    description:
      'Sampaikan kritik, saran, ide, atau keluhan secara anonim maupun terbuka, lacak status tindak lanjut, dan ikuti polling resmi siswa.',
    path: '/beranda/aspirasi',
    ogType: 'website',
  },
  '/beranda/berita': {
    title: 'Berita & Warta Resmi OPDIM VISTARA | opdim.my.id',
    description:
      'Kabar terbaru, laporan kegiatan, rilis resmi, dan liputan jurnalistik siswa MAM Unggulan Kota Gorontalo dari Komisi 5 Humas.',
    path: '/beranda/berita',
    ogType: 'website',
  },
  '/beranda/galeri': {
    title: 'Galeri Dokumentasi Kegiatan — OPDIM VISTARA | opdim.my.id',
    description:
      'Arsip visual dan album dokumentasi resmi seluruh kegiatan, festival, dan momen penting OPDIM VISTARA MAM Unggulan Kota Gorontalo.',
    path: '/beranda/galeri',
    ogType: 'website',
  },
  '/beranda/event': {
    title: 'Agenda & Kalender Event — OPDIM VISTARA | opdim.my.id',
    description:
      'Pantau jadwal kegiatan mendatang, unduh pengingat kalender ICS, dan aktifkan pengingat acara resmi OPDIM VISTARA 2026–2027.',
    path: '/beranda/event',
    ogType: 'website',
  },
  '/beranda/prestasi': {
    title: 'Hall of Fame Prestasi Siswa — OPDIM VISTARA | opdim.my.id',
    description:
      'Daftar capaian medali dan prestasi akademik maupun non-akademik siswa MAM Unggulan Kota Gorontalo di tingkat kota hingga nasional.',
    path: '/beranda/prestasi',
    ogType: 'website',
  },
  '/beranda/arsip': {
    title: 'Pusat Arsip & Dokumen Resmi — OPDIM VISTARA | opdim.my.id',
    description:
      'Akses transparan SK kepengurusan, notulen rapat paripurna, AD/ART, dan laporan pertanggungjawaban resmi OPDIM VISTARA.',
    path: '/beranda/arsip',
    ogType: 'website',
  },
  '/beranda/kontak': {
    title: 'Kontak & Sekretariat — OPDIM VISTARA | opdim.my.id',
    description:
      'Informasi lokasi sekretariat, jam layanan piket, email resmi, dan kanal media sosial OPDIM VISTARA MAM Unggulan Kota Gorontalo.',
    path: '/beranda/kontak',
    ogType: 'website',
  },
};

export function getRouteSeoFallback(pathname: string): RouteSeoMeta {
  const normalized = normalizeSitePath(pathname);

  if (normalized.startsWith('/admin')) {
    return {
      title: 'Panel Admin OPDIM VISTARA | opdim.my.id',
      description: 'Area manajemen konten dan administrasi internal OPDIM VISTARA.',
      path: normalized,
      ogType: 'website',
      robots: 'noindex, nofollow',
    };
  }

  if (STATIC_ROUTE_SEO[normalized]) {
    return STATIC_ROUTE_SEO[normalized];
  }

  return {
    ...STATIC_ROUTE_SEO['/beranda'],
    path: normalized,
  };
}
