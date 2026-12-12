import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Caminhos relativos: funciona no GitHub Pages e em um futuro programa de PC.
  base: './',
  plugins: [svelte()],
  worker: { format: 'es' },
  build: { target: 'es2023', chunkSizeWarningLimit: 800 },
  test: { include: ['src/**/*.test.ts'], testTimeout: 60_000 },
});
