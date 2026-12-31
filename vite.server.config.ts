import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    copyPublicDir: false,
    ssr: 'server/production.ts',
    outDir: 'dist-ssr',
    target: 'node22',
  },
  ssr: { noExternal: true },
});
