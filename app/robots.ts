import type { MetadataRoute } from 'next';

const SITE_URL = 'https://preflight-pro.vercel.app';

// Written once at build time: the app is a static export (next.config.mjs).
export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
