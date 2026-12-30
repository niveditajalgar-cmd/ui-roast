import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './', // relative paths, so the build also works on GitHub Pages
  plugins: [react()],
  server: { proxy: { '/api': `http://localhost:${process.env.API_PORT || 3001}` } },
});
