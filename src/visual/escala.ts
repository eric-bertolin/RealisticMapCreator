/** Barra de escala do globo e do mapa plano. Só para a tela. */

/** Maior comprimento redondo (1, 2 ou 5 vezes uma potência de 10) que cabe em `maximoPx`. */
export function medidaRedonda(unidadesPorPixel: number, maximoPx: number): { valor: number; px: number } | null {
  if (!(unidadesPorPixel > 0) || !Number.isFinite(unidadesPorPixel) || !(maximoPx > 0)) return null;
  const maximo = unidadesPorPixel * maximoPx;
  const potencia = 10 ** Math.floor(Math.log10(maximo));
  const valor = [5, 2, 1].map((m) => m * potencia).find((v) => v <= maximo * (1 + 1e-9)) ?? potencia;
  return { valor, px: valor / unidadesPorPixel };
}

/**
 * Ângulo do planeta (raio 1, no centro da cena) que cabe em um pixel, no ponto
 * mais perto da câmera. `distancia` é a da câmera ao centro; `alturaPx`, a da tela.
 */
export const radianosPorPixelNoGlobo = (distancia: number, campoDeVisaoGraus: number, alturaPx: number): number =>
  ((distancia - 1) * 2 * Math.tan((campoDeVisaoGraus * Math.PI) / 360)) / alturaPx;
