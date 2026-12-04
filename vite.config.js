import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` → dist/ (multi-file, for GitHub Pages or any static host)
// `SINGLE=1 npm run build` → dist-single/index.html (one self-contained file)
const single = !!process.env.SINGLE;

export default defineConfig({
  base: './',
  plugins: [react(), ...(single ? [viteSingleFile()] : [])],
  build: { outDir: single ? 'dist-single' : 'dist', emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
