/** Contas com direções (vetores unitários) na esfera. */
import type { Vetor } from './grade';

export const ponto = (a: Vetor, b: Vetor): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vetorial = (a: Vetor, b: Vetor): Vetor =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** a + escala · b */
export const soma = (a: Vetor, b: Vetor, escala = 1): Vetor =>
  [a[0] + escala * b[0], a[1] + escala * b[1], a[2] + escala * b[2]];
export const vezes = (a: Vetor, k: number): Vetor => [a[0] * k, a[1] * k, a[2] * k];
export const tamanho = (a: Vetor): number => Math.hypot(a[0], a[1], a[2]);
export const unitario = (a: Vetor): Vetor => {
  const t = tamanho(a);
  return t > 1e-12 ? vezes(a, 1 / t) : [0, 1, 0];
};

/** Ângulo entre duas direções, preciso também para pontos próximos. */
export const arco = (a: Vetor, b: Vetor): number => 2 * Math.asin(Math.min(1, tamanho(soma(a, b, -1)) / 2));

/** Leste e norte em um ponto da esfera. Nos polos, o leste é uma escolha qualquer. */
export function lesteNorte(p: Vetor): { leste: Vetor; norte: Vetor } {
  const leste = unitario(Math.abs(p[1]) > 0.99999 ? [1, 0, 0] : [p[2], 0, -p[0]]);
  return { leste, norte: vetorial(p, leste) };
}

/** Gira `p` em torno de `eixo`, pela fórmula de Rodrigues. */
export function girar(p: Vetor, eixo: Vetor, angulo: number): Vetor {
  const c = Math.cos(angulo), s = Math.sin(angulo);
  return soma(soma(vezes(p, c), vetorial(eixo, p), s), eixo, ponto(eixo, p) * (1 - c));
}

/** Ponto a `angulo` de `p`, saindo no rumo `tangente`. */
export const avancar = (p: Vetor, tangente: Vetor, angulo: number): Vetor =>
  soma(vezes(p, Math.cos(angulo)), tangente, Math.sin(angulo));

export const limitar = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
export const mistura = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Passagem suave de 0 (em a) para 1 (em b). */
export const degrau = (a: number, b: number, x: number): number => {
  const t = limitar((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
