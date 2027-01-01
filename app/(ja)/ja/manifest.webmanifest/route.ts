import { manifestResponse } from '@/lib/manifest';

// Written once at build time: the app is a static export (next.config.mjs).
export const dynamic = 'force-static';

export const GET = () => manifestResponse('ja');
