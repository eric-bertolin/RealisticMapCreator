/**
 * Sorteio repetível: a mesma semente sempre produz a mesma sequência.
 *
 * Cada uso recebe um nome ("placas", "relevo"...). Assim, acrescentar um
 * sorteio novo em uma parte do programa não muda o resultado das outras.
 */
export interface Sorteio {
  /** Número entre 0 (incluído) e 1 (excluído). */
  proximo(): number;
  entre(minimo: number, maximo: number): number;
  /** Inteiro entre os limites, ambos incluídos. */
  inteiro(minimo: number, maximo: number): number;
}

/** Mistura de texto em 4 números de 32 bits (cyrb128, domínio público). */
function misturar(texto: string): [number, number, number, number] {
  let a = 1779033703, b = 3144134277, c = 1013904242, d = 2773480762;
  for (let i = 0; i < texto.length; i++) {
    const k = texto.charCodeAt(i);
    a = b ^ Math.imul(a ^ k, 597399067);
    b = c ^ Math.imul(b ^ k, 2869860233);
    c = d ^ Math.imul(c ^ k, 951274213);
    d = a ^ Math.imul(d ^ k, 2716044179);
  }
  a = Math.imul(c ^ (a >>> 18), 597399067);
  b = Math.imul(d ^ (b >>> 22), 2869860233);
  c = Math.imul(a ^ (c >>> 17), 951274213);
  d = Math.imul(b ^ (d >>> 19), 2716044179);
  a ^= b ^ c ^ d;
  return [a >>> 0, (b ^ a) >>> 0, (c ^ a) >>> 0, (d ^ a) >>> 0];
}

export function criarSorteio(semente: string, uso: string): Sorteio {
  // Gerador sfc32, domínio público.
  let [a, b, c, d] = misturar(`${semente}\u0000${uso}`);
  const proximo = () => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) proximo();
  return {
    proximo,
    entre: (minimo, maximo) => minimo + (maximo - minimo) * proximo(),
    inteiro: (minimo, maximo) => minimo + Math.floor((maximo - minimo + 1) * proximo()),
  };
}
