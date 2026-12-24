import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // Split the heavy third-party code out of the startup bundle: react is
        // shared by every lazy-loaded page, while highlight.js and the
        // markdown stack only ship with the pages that import them.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('highlight.js')) return 'vendor-hljs';
          if (id.includes('/marked/') || id.includes('/dompurify/')) return 'vendor-markdown';
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/'))
            return 'vendor-react';
          return 'vendor';
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
