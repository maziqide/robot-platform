import { defineConfig } from 'vite';
export default defineConfig({ base: './', server:{watch:{ignored:['**/release/**','**/research/**','**/test-results/**']}}, build: { chunkSizeWarningLimit: 1500 } });
