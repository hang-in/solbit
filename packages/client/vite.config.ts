import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true
      }
    }
  },
  build: {
    target: 'esnext'
  },
  resolve: {
    dedupe: ['three', 'three/webgpu', 'three/tsl', 'three/examples/jsm', 'three/addons'],
    alias: [
      { find: /^three$/, replacement: 'three/webgpu' },
      { find: 'three/addons/', replacement: 'three/examples/jsm/' }
    ]
  },
  optimizeDeps: {
    include: ['socket.io-client', 'tweakpane'],
    exclude: ['three', 'three/webgpu', 'three/tsl']
  }
});
