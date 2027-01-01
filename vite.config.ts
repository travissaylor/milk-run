import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Fills in the offline list of the service worker once the site is built. */
const offline = (): Plugin => ({
  name: 'offline',
  apply: 'build',
  closeBundle() {
    const skip = /^(sw\.js|card\.jpg)$/;
    const files = readdirSync('dist', { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => join(f.parentPath, f.name).replaceAll('\\', '/').slice(5))
      .filter((f) => !skip.test(f))
      .sort();
    const id = createHash('sha256');
    for (const f of files) id.update(f).update(readFileSync(`dist/${f}`));
    const list = JSON.stringify(files.map((f) => (f === 'index.html' ? './' : f))).slice(1, -1);
    writeFileSync('dist/sw.js', readFileSync('src/sw.js', 'utf8').replace('__VERSION__', id.digest('hex').slice(0, 12)).replace("'__FILES__'", list));
  },
});

export default defineConfig({
  base: '/milk-run/',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
  plugins: [offline()],
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 300000, maxWorkers: 4 },
} as Parameters<typeof defineConfig>[0]);
