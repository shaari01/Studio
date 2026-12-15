import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// One code base, two apps:
//   vite build                 → dist/          Sketch  (https://<user>.github.io/Sketch/)
//   vite build --mode studio   → dist/studio/   Studio  (https://<user>.github.io/Sketch/studio/)
// base './' keeps each build path-independent under GitHub Pages.
export default defineConfig(({ mode }) => {
  const studio = mode === 'studio';
  const bg = '#2a2a2c';
  const title = studio ? 'Studio' : 'Sketch';
  return {
    base: './',
    publicDir: studio ? 'public-studio' : 'public',
    build: {
      target: 'es2020',
      chunkSizeWarningLimit: 1500,
      outDir: studio ? 'dist/studio' : 'dist',
      emptyOutDir: !studio,
    },
    plugins: [
      // the name under the icon on the home screen and in the app switcher
      { name: 'app-title', transformIndexHtml: (html: string) => html.replace(/&#8206;/g, title) },
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        includeAssets: ['favicon.ico'],
        manifest: {
          id: studio ? './studio' : './',
          name: title,
          short_name: title,
          description: title,
          lang: 'ar',
          dir: 'ltr',
          start_url: './',
          scope: './',
          display: 'fullscreen',
          display_override: ['fullscreen', 'standalone'],
          orientation: 'any',
          background_color: bg,
          theme_color: bg,
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            // Studio's icon stands free, with no plate behind it
            ...(studio ? [] : [
              { src: 'icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
              { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ]),
          ],
        },
        workbox: {
          globPatterns: studio ? ['**/*.{js,mjs,css,html,png,ico,svg,webmanifest,woff2,webp}'] : ['**/*.{js,css,html,png,ico,svg,webmanifest}'],
          // Sketch's service worker must not answer for the Studio app that lives under it
          // the home-screen icons are not needed offline: leaving them out makes each update lighter
          globIgnores: studio ? ['icons/**', 'fonts/**'] : ['studio/**', 'icons/**'],
          // the design fonts are fetched the first time the text tool shows them, then kept
          runtimeCaching: [{ urlPattern: /\/fonts\/[^/]+\.(woff2|css)$/, handler: 'CacheFirst', options: { cacheName: 'fonts', expiration: { maxEntries: 60 } } }],
          navigateFallbackDenylist: studio ? [] : [/\/studio\//],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          navigateFallback: 'index.html',
        },
      }),
    ],
  };
});
