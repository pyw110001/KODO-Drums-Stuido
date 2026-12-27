import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        // A stage edit should not invalidate the 3D renderer or the player.
        // Keep React and shared helpers in their original entry chunks.
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) {
            return id.endsWith('/three.core.js') ? 'three-core' : 'three-webgl';
          }
          if (id.includes('/node_modules/remotion/') || id.includes('/node_modules/@remotion/player/')) {
            return 'remotion-player';
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3080',
        changeOrigin: true,
      },
    },
  },
  optimizeDeps: {
    include: ['gsap', '@gsap/react', '@remotion/player', 'lucide-react'],
  },
});
