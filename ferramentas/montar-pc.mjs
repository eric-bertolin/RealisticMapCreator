/**
 * Monta o programa de PC para distribuir: instalador e zip portátil, em `lancamento/`.
 *   npm run pc:montar
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { strToU8, zipSync } from 'fflate';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
// O Rust escreve no executável o caminho dos arquivos, com o nome do usuário do computador.
const trocas = [[process.cwd(), 'programa'], [homedir(), 'casa']].map(([de, para]) => `--remap-path-prefix=${de}=${para}`);
const montagem = spawnSync('npx tauri build', {
  shell: true, stdio: 'inherit', env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: trocas.reverse().join('\x1f') },
});
if (montagem.status) process.exit(montagem.status);

const saida = 'src-tauri/target/release', programa = readFileSync(`${saida}/realistic-map-creator.exe`);
if (programa.toString('latin1').toLowerCase().includes(`\\${userInfo().username.toLowerCase()}\\`))
  throw new Error('O executável ainda tem o nome do usuário do computador.');

const leiaMe = `Realistic Map Creator ${version} (versão portátil)

Abra "Realistic Map Creator.exe". Não precisa instalar nada.
Extraia o zip antes de abrir. Windows 10 ou 11, de 64 bits.

- O programa ainda não tem assinatura digital. Se o Windows avisar, clique em
  "Mais informações" e depois em "Executar assim mesmo".
- Se ele não abrir, instale o WebView2, da Microsoft (já vem no Windows 11):
  https://developer.microsoft.com/microsoft-edge/webview2/
- As galáxias ficam salvas no computador, não nesta pasta. Para levar uma a
  outro computador, use "Baixar galáxia" e "Abrir arquivo".
- Licença MIT (LICENSE.txt). As licenças das bibliotecas estão nos arquivos
  THIRD-PARTY-NOTICES.

----------------------------------------------------------------------------

Realistic Map Creator ${version} (portable version)

Extract the zip and open "Realistic Map Creator.exe". Nothing to install.
Windows 10 or 11, 64-bit. The interface is in Portuguese.

- The program is not digitally signed yet. If Windows shows a warning, click
  "More info" and then "Run anyway".
- If it does not open, install Microsoft's WebView2 (included in Windows 11):
  https://developer.microsoft.com/microsoft-edge/webview2/
- Galaxies are saved on the computer, not in this folder.
`;
const pasta = 'Realistic Map Creator', nome = `RealisticMapCreator-${version}-windows`;
mkdirSync('lancamento', { recursive: true });
writeFileSync(`lancamento/${nome}-portatil.zip`, zipSync({
  [`${pasta}/Realistic Map Creator.exe`]: programa,
  [`${pasta}/LEIA-ME.txt`]: strToU8('\ufeff' + leiaMe.replaceAll('\n', '\r\n')),
  [`${pasta}/LICENSE.txt`]: readFileSync('LICENSE'),
  [`${pasta}/THIRD-PARTY-NOTICES.txt`]: readFileSync('THIRD-PARTY-NOTICES.txt'),
  [`${pasta}/THIRD-PARTY-NOTICES-RUST.txt`]: readFileSync('src-tauri/THIRD-PARTY-NOTICES-RUST.txt'),
}, { level: 9 }));
copyFileSync(`${saida}/bundle/nsis/Realistic Map Creator_${version}_x64-setup.exe`, `lancamento/${nome}-instalador.exe`);
console.log(`Pronto: lancamento/${nome}-instalador.exe e lancamento/${nome}-portatil.zip`);
