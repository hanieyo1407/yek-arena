import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const server = process.env.DEV_SERVER ?? 'http://127.0.0.1:8080';
const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };
export default defineConfig({
  define: { __VERSION__: JSON.stringify(version) },
  // Relative paths, because the same build is loaded from a web server, an Android asset folder and a desktop bundle.
  base: './',
  plugins: [react(), tailwindcss()],
  server: { host: '0.0.0.0', port: 5173, strictPort: true, allowedHosts: true, proxy: { '/api': server, '/ws': { target: server.replace('http', 'ws'), ws: true } } },
  build: { target: ['es2022', 'chrome100', 'safari15.4'], chunkSizeWarningLimit: 700 },
});
