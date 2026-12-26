import { readFileSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// As licenças MIT e ISC das bibliotecas e das tabelas do HEXTOR exigem o aviso
// em toda cópia do programa, então a versão montada leva os dois arquivos.
function avisosDeLicenca(): Plugin {
  return {
    name: 'avisos-de-licenca',
    apply: 'build',
    generateBundle() {
      for (const arquivo of ['LICENSE', 'THIRD-PARTY-NOTICES.txt']) {
        this.emitFile({ type: 'asset', fileName: arquivo, source: readFileSync(arquivo, 'utf8') });
      }
    },
  };
}

export default defineConfig({
  // Caminhos relativos: funciona no GitHub Pages e em um futuro programa de PC.
  base: './',
  plugins: [svelte(), avisosDeLicenca()],
  worker: { format: 'es' },
  build: { target: 'es2023', chunkSizeWarningLimit: 800 },
  // O Rust escreve milhares de arquivos nesta pasta ao montar.
  server: { watch: { ignored: ['**/src-tauri/**'] } },
  test: { include: ['src/**/*.test.ts'], testTimeout: 60_000 },
});
