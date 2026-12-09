import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    ssr: 'server/production.ts',
    outDir: 'dist-ssr',
    target: 'node22',
  },
  ssr: { noExternal: true },
});
