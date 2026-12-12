import type { Sorteio } from './sorteio';

/** Os 12 meios das arestas de um cubo. */
const GRADIENTES = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1],
  [1, 0, -1], [-1, 0, -1], [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
] as const;

export type Ruido = (x: number, y: number, z: number) => number;

/** Ruído de gradiente em 3D (Perlin, 2002), entre cerca de −1 e 1. */
export function criarRuido(sorteio: Sorteio): Ruido {
  const p = new Uint8Array(512);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = sorteio.inteiro(0, i);
    const t = p[i]!; p[i] = p[j]!; p[j] = t;
  }
  p.copyWithin(256, 0, 256);

  // Gradientes já sorteados para cada posição: evita contas dentro do laço.
  const gx = new Float64Array(512), gy = new Float64Array(512), gz = new Float64Array(512);
  for (let i = 0; i < 512; i++) {
    const [a, b, c] = GRADIENTES[p[i]! % 12]!;
    gx[i] = a; gy[i] = b; gz[i] = c;
  }

  return (x, y, z) => {
    const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
    const X = fx & 255, Y = fy & 255, Z = fz & 255;
    const x0 = x - fx, y0 = y - fy, z0 = z - fz;
    const x1 = x0 - 1, y1 = y0 - 1, z1 = z0 - 1;
    const u = x0 * x0 * x0 * (x0 * (x0 * 6 - 15) + 10);
    const v = y0 * y0 * y0 * (y0 * (y0 * 6 - 15) + 10);
    const w = z0 * z0 * z0 * (z0 * (z0 * 6 - 15) + 10);
    const A = p[X]! + Y, B = p[X + 1]! + Y;
    const a = p[A]! + Z, b = p[B]! + Z, c = p[A + 1]! + Z, d = p[B + 1]! + Z;

    const n000 = gx[a]! * x0 + gy[a]! * y0 + gz[a]! * z0;
    const n100 = gx[b]! * x1 + gy[b]! * y0 + gz[b]! * z0;
    const n010 = gx[c]! * x0 + gy[c]! * y1 + gz[c]! * z0;
    const n110 = gx[d]! * x1 + gy[d]! * y1 + gz[d]! * z0;
    const n001 = gx[a + 1]! * x0 + gy[a + 1]! * y0 + gz[a + 1]! * z1;
    const n101 = gx[b + 1]! * x1 + gy[b + 1]! * y0 + gz[b + 1]! * z1;
    const n011 = gx[c + 1]! * x0 + gy[c + 1]! * y1 + gz[c + 1]! * z1;
    const n111 = gx[d + 1]! * x1 + gy[d + 1]! * y1 + gz[d + 1]! * z1;

    const e0 = n000 + u * (n100 - n000), e1 = n010 + u * (n110 - n010);
    const e2 = n001 + u * (n101 - n001), e3 = n011 + u * (n111 - n011);
    const f0 = e0 + v * (e1 - e0), f1 = e2 + v * (e3 - e2);
    return f0 + w * (f1 - f0);
  };
}

/** Soma de oitavas: cada uma com o dobro da frequência e metade da força. */
export function fractal(ruido: Ruido, x: number, y: number, z: number, oitavas: number): number {
  let soma = 0, forca = 1, total = 0;
  for (let o = 0; o < oitavas; o++) {
    // O deslocamento evita que os zeros das oitavas coincidam.
    soma += forca * ruido(x + o * 19.37, y - o * 7.91, z + o * 3.53);
    total += forca;
    x *= 2; y *= 2; z *= 2;
    forca *= 0.5;
  }
  return soma / total;
}

/** Fractal em cristas, com valores de 0 a 1. Lembra cadeias de montanhas. */
export function cristas(ruido: Ruido, x: number, y: number, z: number, oitavas: number): number {
  let soma = 0, forca = 1, total = 0, anterior = 1;
  for (let o = 0; o < oitavas; o++) {
    const c = 1 - Math.abs(ruido(x + o * 11.3, y + o * 5.7, z - o * 17.1));
    const s = c > 0 ? c * c * c * anterior : 0;
    soma += s * forca;
    total += forca;
    anterior = Math.min(1, s * 1.6);
    x *= 2; y *= 2; z *= 2;
    forca *= 0.5;
  }
  return soma / total;
}
