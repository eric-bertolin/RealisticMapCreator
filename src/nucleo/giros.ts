/** Giros acumulados de placas e pedaços de crosta, como quatérnios [x, y, z, w]. */
import { tamanho, unitario } from './esfera';
import type { Vetor } from './grade';

export type Quat = readonly [number, number, number, number];
export const PARADO: Quat = [0, 0, 0, 1];

export function giroEm(eixo: Vetor, angulo: number): Quat {
  if (!angulo || tamanho(eixo) < 1e-12) return PARADO;
  const [x, y, z] = unitario(eixo), s = Math.sin(angulo / 2);
  return [x * s, y * s, z * s, Math.cos(angulo / 2)];
}

/** Primeiro `b`, depois `a`. */
export function juntar(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  const x = aw * bx + ax * bw + ay * bz - az * by, y = aw * by - ax * bz + ay * bw + az * bx;
  const z = aw * bz + ax * by - ay * bx + az * bw, w = aw * bw - ax * bx - ay * by - az * bz;
  const t = Math.hypot(x, y, z, w);
  return [x / t, y / t, z / t, w / t];
}
export const inverso = ([x, y, z, w]: Quat): Quat => [-x, -y, -z, w];

/** Matriz 3 × 3, linha por linha, escrita em `saida`. */
export function matriz([x, y, z, w]: Quat, saida: Float64Array, inicio = 0): void {
  saida.set([
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ], inicio);
}

/** Aplica a uma direção a matriz que começa em `i`. */
export const aplicar = (m: Float64Array, i: number, [x, y, z]: Vetor): [number, number, number] => [
  m[i]! * x + m[i + 1]! * y + m[i + 2]! * z, m[i + 3]! * x + m[i + 4]! * y + m[i + 5]! * z, m[i + 6]! * x + m[i + 7]! * y + m[i + 8]! * z,
];
