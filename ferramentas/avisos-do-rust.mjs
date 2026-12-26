/**
 * Junta as licenças das bibliotecas Rust que vão no programa de PC.
 * Rodar na raiz, com o Rust instalado, quando `src-tauri/Cargo.lock` mudar:
 *   node ferramentas/avisos-do-rust.mjs
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ALVO = 'x86_64-pc-windows-msvc', opcoes = { cwd: 'src-tauri', encoding: 'utf8', maxBuffer: 1e9 };
const { packages } = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', '--filter-platform', ALVO], opcoes));
// Só o que entra no executável: sem as ferramentas de montagem nem as macros.
const usados = new Set(execFileSync('cargo', ['tree', '--locked', '--target', ALVO, '-e', 'normal,no-proc-macro', '--prefix', 'none', '-f', '{p}'], opcoes)
  .split('\n').map((l) => l.split(' ').slice(0, 2).join(' ')));
const partes = [], semTexto = [], textos = new Map();
for (const p of packages.sort((a, b) => a.name.localeCompare(b.name))) {
  if (!p.source || !usados.has(`${p.name} v${p.version}`)) continue;
  const pasta = dirname(p.manifest_path), nome = `${p.name} ${p.version} (${p.license ?? 'ver o arquivo'}) ${p.repository ?? ''}`.trim();
  const arquivos = readdirSync(pasta, { withFileTypes: true }).filter((a) => a.isFile() && /^(licen[cs]e|copying|notice|unlicense|copyright)/i.test(a.name));
  if (!arquivos.length) { semTexto.push(`${nome}${p.authors.length ? `\n  Authors: ${p.authors.map((a) => a.replace(/\s*<.*>/, '')).join(', ')}` : ''}`); continue; }
  for (const a of arquivos) {
    const texto = readFileSync(join(pasta, a.name), 'utf8').replaceAll('\r\n', '\n').trim();
    textos.set(texto, [...(textos.get(texto) ?? []), nome]);
  }
}
const linha = '-'.repeat(72);
for (const [texto, nomes] of textos) partes.push([linha, ...new Set(nomes), linha, '', texto, ''].join('\n'));
const cabeca = `Third-party notices: Rust libraries
===================================

The desktop version of Realistic Map Creator includes the libraries below.
Avisos de terceiros: a versão de PC inclui as bibliotecas abaixo.
`;
const fim = semTexto.length ? `${linha}\nPackages published without a license file (license named in the package)\n${linha}\n\n${semTexto.join('\n')}\n` : '';
writeFileSync('src-tauri/THIRD-PARTY-NOTICES-RUST.txt', `${cabeca}\n${partes.join('\n')}\n${fim}`);
console.log(`${usados.size} pacotes, ${textos.size} textos de licença, ${semTexto.length} sem arquivo`);
