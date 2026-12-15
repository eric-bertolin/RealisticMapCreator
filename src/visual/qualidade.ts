/**
 * Qualidade do desenho, escolhida nos ajustes. `tela`: pontos da imagem por ponto da tela, no máximo; `divisoes`:
 * quadrados de cada face do globo, que dão o relevo em 3D; `pontos`: parte das estrelas da galáxia e dos asteroides.
 * A nitidez muda na hora; o resto, ao abrir a vista de novo. Escolha.
 */
export const DETALHE = {
  alta: { tela: 2, divisoes: 160, pontos: 1 },
  media: { tela: 1, divisoes: 112, pontos: 0.6 },
  baixa: { tela: 0.75, divisoes: 64, pontos: 0.3 },
} as const;
export type Qualidade = keyof typeof DETALHE;

export const detalhe: { tela: number; divisoes: number; pontos: number } = { ...DETALHE.alta };
export function usarQualidade(q: Qualidade): void { Object.assign(detalhe, DETALHE[q]); }

/** Pontos da imagem por ponto da tela. */
export const nitidez = (): number => Math.min(globalThis.devicePixelRatio || 1, detalhe.tela);
