// Builds the renderer (app/) into one classic script + one stylesheet under out/renderer/.
// A classic (non-module) script keeps the browser build working from file:// and fits the strict CSP (no inline code).
import { defineConfig } from 'vite';

function classicScript() {
  return {
    name: 'dn-classic-script',
    enforce: 'post',
    transformIndexHtml(html) {
      return html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, '<script defer src="$1"></script>')
        .replace(/ crossorigin(?=[ >])/g, '');
    }
  };
}

export default defineConfig({
  root: 'app',
  base: './',
  publicDir: 'public',
  plugins: [classicScript()],
  build: {
    outDir: '../out/renderer',
    emptyOutDir: true,
    target: 'chrome120',
    modulePreload: false,
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    sourcemap: false,
    rollupOptions: { output: { format: 'iife', entryFileNames: 'assets/app-[hash].js', assetFileNames: 'assets/[name]-[hash][extname]' } }
  }
});
