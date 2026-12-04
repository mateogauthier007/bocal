import { defineConfig, type Plugin } from 'vite';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Génère le service worker au moment du build, avec la liste exacte des fichiers
 * à mettre en cache : l'application fonctionne ensuite entièrement hors connexion.
 */
function serviceWorker(): Plugin {
  return {
    name: 'bocal-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const root = import.meta.dirname;
      const publicFiles = readdirSync(resolve(root, 'public')).map(f => './' + f);
      const assets = ['./', './index.html', ...publicFiles, ...Object.keys(bundle).map(f => './' + f)];
      const version = Date.now().toString(36);
      const source = readFileSync(resolve(root, 'src/sw-template.js'), 'utf8')
        .replace('__VERSION__', version)
        .replace('__ASSETS__', JSON.stringify([...new Set(assets)]));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [serviceWorker()],
  build: { target: 'safari16', assetsInlineLimit: 0, sourcemap: false },
  server: { port: 5174 },
  test: { environment: 'node' },
} as any);
