import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function sanitizeBasePath(rawBase?: string): string {
  const trimmed = (rawBase || '').trim();
  if (!trimmed || /^https?:\/\//i.test(trimmed)) {
    return '/';
  }
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export default defineConfig(() => {
  const base = sanitizeBasePath(process.env.VITE_BASE_PATH);
  const buildVersion =
    process.env.CPA_BUILD_VERSION ||
    `10.0.${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}`;

  let resolvedOutDir = path.resolve(import.meta.dirname, 'dist');

  return {
    base,
    define: {
      __CPA_APP_VERSION__: JSON.stringify(buildVersion),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        configResolved(config): void {
          resolvedOutDir = path.resolve(config.root, config.build.outDir);
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(resolvedOutDir, 'src/assets');
          if (fs.existsSync(resolvedOutDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const dist404 = path.resolve(resolvedOutDir, '404.html');
          if (fs.existsSync(dist404)) {
            const segments = base.split('/').filter(Boolean).length;
            const html404 = fs.readFileSync(dist404, 'utf8').replace(
              /var pathSegmentsToKeep\s*=\s*[^;]+;/,
              `var pathSegmentsToKeep = ${segments};`
            );
            fs.writeFileSync(dist404, html404, 'utf8');
          }
          const distSw = path.resolve(resolvedOutDir, 'sw.js');
          if (fs.existsSync(distSw)) {
            const swContent = fs
              .readFileSync(distSw, 'utf8')
              .replace(/__CPA_SW_VERSION__/g, buildVersion);
            fs.writeFileSync(distSw, swContent, 'utf8');
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': import.meta.dirname,
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
