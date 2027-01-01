/// <reference types="vitest/config" />
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const API_PROXY_TARGET = process.env.VITE_API_PROXY_TARGET || 'http://localhost:8787';

/**
 * @fontsource-variable/noto-sans-sc ships a 4.5 MB "extra" subset covering rare
 * CJK extensions and symbols. Every character in the bundled content is covered
 * by the normal subsets, so dropping that @font-face + asset keeps the APK
 * ~4.5 MB smaller while leaving system CJK fallback for rare user-entered chars.
 */
function stripNotoExtraFontAsset() {
  return {
    name: 'strip-noto-extra-font-asset',
    generateBundle(_options: unknown, bundle: Record<string, any>) {
      for (const [fileName, output] of Object.entries(bundle)) {
        if (fileName.includes('noto-sans-sc-extra-')) {
          delete bundle[fileName];
          continue;
        }
        if (fileName.endsWith('.css') && output.type === 'asset') {
          const css =
            typeof output.source === 'string'
              ? output.source
              : Buffer.from(output.source).toString('utf8');
          const next = css.replace(
            /@font-face\{[^}]*noto-sans-sc-extra-[^}]*\}/g,
            '',
          );
          if (next !== css) output.source = next;
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), stripNotoExtraFontAsset()],
  server: {
    port: 5173,
    strictPort: true,
    host: '0.0.0.0',
    proxy: {
      '/api': API_PROXY_TARGET,
      '/media': API_PROXY_TARGET,
    },
  },
  preview: {
    port: 4173,
    strictPort: true,
    host: '0.0.0.0',
    proxy: {
      '/api': API_PROXY_TARGET,
      '/media': API_PROXY_TARGET,
    },
  },
  build: {
    outDir: 'dist',
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
  },
  test: {
    environment: 'jsdom',
    // Some integration-style tests (packs, settings) read/write IndexedDB and
    // can exceed Vitest's 5s default on a loaded CI runner.
    testTimeout: 20_000,
    setupFiles: './src/test/setup.ts',
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['node_modules', 'dist', 'e2e'],
    css: false,
  },
});
