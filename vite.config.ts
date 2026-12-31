import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { directorExport } from './server/directorExport';
import { directorAgent } from './server/directorAgent';

export default defineConfig({
  plugins: [react(), tailwindcss(), directorExport(), directorAgent()],
  build: { manifest: true },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    host: true,
  },
});
