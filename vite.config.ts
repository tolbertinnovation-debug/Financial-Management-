import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { serviceWorker } from './pwa/vite-plugin';

// base './' so the build works from any static host or sub-path (e.g. GitHub Pages).
export default defineConfig({
  plugins: [react(), serviceWorker()],
  base: './',
});
