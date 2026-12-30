import type { MetadataRoute } from 'next';

const SITE_URL = 'https://preflight-pro.vercel.app';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_URL,
      changeFrequency: 'monthly',
      priority: 1,
    },
    {
      url: `${SITE_URL}/licenses`,
      changeFrequency: 'yearly',
      priority: 0.1,
    },
  ];
}
