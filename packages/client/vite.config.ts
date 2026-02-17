import { defineConfig } from 'vite';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { readFileSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

import { createRequire } from 'module';
const require = createRequire(import.meta.url);

// Resolve the absolute path of three.webgpu.js to ensure a single instance
const threeWebGpuPath = require.resolve('three/webgpu');
const rootPackageJsonPath = resolve(__dirname, '../../package.json');
const rootPackageVersion =
  JSON.parse(readFileSync(rootPackageJsonPath, 'utf-8'))?.version ?? '0.0.0';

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
      { find: '@solbit/shared', replacement: resolve(__dirname, '../../shared/src/index.ts') },
      { find: /^three$/, replacement: threeWebGpuPath },
      { find: 'three/addons/', replacement: 'three/examples/jsm/' }
    ]
  },
  optimizeDeps: {
    include: ['socket.io-client', 'tweakpane'],
    exclude: ['three', 'three/webgpu', 'three/tsl']
  },
  define: {
    __SOLBIT_ROOT_VERSION__: JSON.stringify(rootPackageVersion)
  }
});
