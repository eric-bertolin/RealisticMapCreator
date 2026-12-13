/**
 * Estado das placas em bytes, para o histórico e o save. Guarda só as células
 * que têm crosta. Abrir devolve exatamente os mesmos números.
 */
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { totalDeCelulas } from './grade';
import type { Estado, PlacaViva } from './tectonica';

const NUMEROS = ['nasceu', 'erguida', 'serra'] as const;

/** Tamanho e valor de cada trecho repetido, com o limite de 16 bits por trecho. */
function emTrechos(tipo: Uint8Array): number[] {
  const trechos: number[] = [];
  for (let l = 0; l < tipo.length;) {
    let fim = l + 1;
    while (fim < tipo.length && tipo[fim] === tipo[l] && fim - l < 0xffff) fim++;
    trechos.push(fim - l, tipo[l]!);
    l = fim;
  }
  return trechos;
}

export function empacotar(e: Estado): Uint8Array<ArrayBuffer> {
  const cheias = e.placas.map((p) => p.tipo.reduce((s, t) => s + (t ? 1 : 0), 0)), total = cheias.reduce((a, b) => a + b, 0);
  const mapas = e.placas.map((p) => emTrechos(p.tipo)), trechos = Uint8Array.from(mapas.flat().flatMap((v) => [v & 255, v >> 8]));
  const texto = strToU8(JSON.stringify({
    n: e.n, momentoMa: e.momentoMa, blocos: e.blocos, pares: e.pares, choques: e.choques, eventos: e.eventos,
    placas: e.placas.map((p, i) => ({ q: p.q, giro: p.giro, cheias: cheias[i], trechos: mapas[i]!.length })),
  }));
  // Números iguais ficam juntos, e os de 16 bits viram diferenças divididas em dois bytes: assim compactam muito mais.
  const celulas = new Uint8Array(total * (1 + 2 * NUMEROS.length));
  let s = 0;
  for (const p of e.placas) {
    const antes = [0, 0, 0];
    for (let l = 0; l < p.tipo.length; l++) {
      if (!p.tipo[l]) continue;
      celulas[s] = p.bloco[l]!;
      NUMEROS.forEach((nome, c) => {
        const v = p[nome][l]!, dif = (v - antes[c]!) & 0xffff;
        antes[c] = v;
        celulas[total * (1 + 2 * c) + s] = dif & 255; celulas[total * (2 + 2 * c) + s] = dif >> 8;
      });
      s++;
    }
  }
  const tudo = new Uint8Array(4 + texto.length + trechos.length + celulas.length);
  new DataView(tudo.buffer).setUint32(0, texto.length, true);
  tudo.set(texto, 4); tudo.set(trechos, 4 + texto.length); tudo.set(celulas, 4 + texto.length + trechos.length);
  return deflateSync(tudo, { level: 1 }) as Uint8Array<ArrayBuffer>;
}

export function desempacotar(bytes: Uint8Array): Estado {
  const tudo = inflateSync(bytes), tamanho = new DataView(tudo.buffer, tudo.byteOffset).getUint32(0, true);
  const { placas: lidas, ...resto } = JSON.parse(strFromU8(tudo.subarray(4, 4 + tamanho))) as
    Omit<Estado, 'placas'> & { placas: (Pick<PlacaViva, 'q' | 'giro'> & { cheias: number; trechos: number })[] };
  const porPlaca = totalDeCelulas(resto.n), total = lidas.reduce((a, p) => a + p.cheias, 0);
  let m = 4 + tamanho, s = 0;
  const celulas = tudo.subarray(m + 2 * lidas.reduce((a, p) => a + p.trechos, 0)), dois = () => tudo[m++]! | (tudo[m++]! << 8);
  const placas = lidas.map(({ q, giro }): PlacaViva => {
    const p: PlacaViva = {
      q, giro, tipo: new Uint8Array(porPlaca), bloco: new Uint8Array(porPlaca),
      nasceu: new Int16Array(porPlaca), erguida: new Int16Array(porPlaca), serra: new Int16Array(porPlaca),
    };
    for (let l = 0; l < porPlaca;) { const quantas = dois(); p.tipo.fill(dois(), l, (l += quantas)); }
    const antes = [0, 0, 0];
    for (let l = 0; l < porPlaca; l++) {
      if (!p.tipo[l]) continue;
      p.bloco[l] = celulas[s]!;
      NUMEROS.forEach((nome, c) => {
        antes[c]! += celulas[total * (1 + 2 * c) + s]! | (celulas[total * (2 + 2 * c) + s]! << 8);
        p[nome][l] = antes[c]!; // a conta em 16 bits dá a volta sozinha
        antes[c] = p[nome][l]!;
      });
      s++;
    }
    return p;
  });
  return { ...resto, placas };
}
