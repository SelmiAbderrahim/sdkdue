// The public pages without the /guide topics. Mirrors
// @sdkdue/db/public-paths and scripts/seo-audit.config.json `indexablePages` (the web test seo-audit-config.test.ts
// holds the config equal to the prerender manifest; public-paths.test.mjs holds this list equal to the config).
export const PUBLIC_PAGES = [
  '/',
  '/deadline-check',
  '/requirements',
  '/requirements/phone-tablet',
  '/requirements/wear-os',
  '/requirements/android-tv',
  '/requirements/automotive',
  '/requirements/xr',
  '/privacy',
  '/cookies',
  '/terms',
];
