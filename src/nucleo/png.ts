/** Imagens PNG sem depender do navegador: RGBA de 8 bits, ou cinza de 8 ou 16 bits. */
import { zlibSync } from 'fflate';

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array, crc = 0xffffffff): number {
  for (let i = 0; i < bytes.length; i++) crc = TABELA_CRC[(crc ^ bytes[i]!) & 255]! ^ (crc >>> 8);
  return crc;
}

function pedaco(tipo: string, dados: Uint8Array): Uint8Array {
  const saida = new Uint8Array(12 + dados.length), v = new DataView(saida.buffer);
  v.setUint32(0, dados.length);
  for (let i = 0; i < 4; i++) saida[4 + i] = tipo.charCodeAt(i);
  saida.set(dados, 8);
  v.setUint32(8 + dados.length, (crc32(saida.subarray(4, 8 + dados.length)) ^ 0xffffffff) >>> 0);
  return saida;
}

export type TipoDeImagem = 'rgba' | 'cinza8' | 'cinza16';

/** `pixels`: linha a linha, de cima para baixo. Em `cinza16`, um número de 0 a 65535 por pixel. */
export function fazerPng(largura: number, altura: number, pixels: Uint8Array | Uint16Array, tipo: TipoDeImagem): Uint8Array<ArrayBuffer> {
  const porPixel = tipo === 'rgba' ? 4 : tipo === 'cinza16' ? 2 : 1, linha = largura * porPixel;
  const cru = new Uint8Array((linha + 1) * altura);
  for (let y = 0; y < altura; y++) {
    const s = y * (linha + 1);
    cru[s] = 0; // sem filtro
    if (tipo === 'cinza16') {
      for (let x = 0; x < largura; x++) {
        const v = pixels[y * largura + x]!;
        cru[s + 1 + 2 * x] = v >> 8; cru[s + 2 + 2 * x] = v & 255;
      }
    } else cru.set((pixels as Uint8Array).subarray(y * linha, (y + 1) * linha), s + 1);
  }
  const cabecalho = new Uint8Array(13), v = new DataView(cabecalho.buffer);
  v.setUint32(0, largura); v.setUint32(4, altura);
  cabecalho[8] = tipo === 'cinza16' ? 16 : 8;
  cabecalho[9] = tipo === 'rgba' ? 6 : 0;
  const partes = [
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), pedaco('IHDR', cabecalho), pedaco('IDAT', zlibSync(cru, { level: 6 })), pedaco('IEND', new Uint8Array()),
  ];
  const saida = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
  let m = 0;
  for (const p of partes) { saida.set(p, m); m += p.length; }
  return saida;
}
