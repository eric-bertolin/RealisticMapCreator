/** Cores das camadas. A legenda da tela e a placa de vídeo usam estas mesmas listas. */
import { BIOMA_DO_CLIMA, CLIMAS, LISTA_DE_BIOMAS, type Bioma, type SiglaDoClima } from '../nucleo/climas';

export type CamadaDoClima =
  | 'natural' | 'altitude' | 'temperatura' | 'chuva' | 'ventos' | 'correntes' | 'climas' | 'biomas' | 'furacoes';
/** As do clima, e a dos recursos, que mostra o mapa escolhido na aba Recursos. */
export type Camada = CamadaDoClima | 'recurso';
export const CAMADAS_DO_CLIMA: readonly CamadaDoClima[] =
  ['natural', 'altitude', 'temperatura', 'chuva', 'ventos', 'correntes', 'climas', 'biomas', 'furacoes'];
export const CAMADAS: readonly Camada[] = [...CAMADAS_DO_CLIMA, 'recurso'];

/** Posição de 0 a 1 e cor. */
type Escala = readonly (readonly [number, string])[];

/** De −50 a 50 °C. O branco marca 0 °C. */
export const TEMPERATURA = { minimo: -50, maximo: 50, cores: [
  [0, '#3b1e6e'], [0.2, '#3056b8'], [0.36, '#6fb4e0'], [0.5, '#f4f4ee'], [0.62, '#f6d776'], [0.75, '#ee8a3a'], [0.88, '#bf2a26'], [1, '#5c0a1c'],
] as Escala };
/** A escala segue a raiz da chuva, para separar bem os lugares secos. Em mm por mês. */
export const CHUVA_MENSAL = { maximo: 500, cores: [
  [0, '#efe3c4'], [0.2, '#dfdc9e'], [0.4, '#8fc98c'], [0.6, '#2f9a9a'], [0.8, '#1f5c9e'], [1, '#2b1a5c'],
] as Escala };

/** Cores habituais dos mapas de Köppen-Geiger (Peel et al., 2007). */
export const COR_DO_CLIMA: Record<SiglaDoClima, string> = {
  Af: '#0000ff', Am: '#0078ff', Aw: '#46aafa', BWh: '#ff0000', BWk: '#ff9696', BSh: '#f5a500', BSk: '#ffdc64',
  Csa: '#ffff00', Csb: '#c8c800', Csc: '#969600', Cwa: '#96ff96', Cwb: '#64c864', Cwc: '#329632',
  Cfa: '#c8ff50', Cfb: '#64ff50', Cfc: '#32c800', Dsa: '#ff00ff', Dsb: '#c800c8', Dsc: '#963296', Dsd: '#966496',
  Dwa: '#aaafff', Dwb: '#5a78dc', Dwc: '#4b50b4', Dwd: '#320087', Dfa: '#00ffff', Dfb: '#37c8ff', Dfc: '#007d7d', Dfd: '#00465f',
  ET: '#b2b2b2', EF: '#666666',
};
export const COR_DO_BIOMA: Record<Bioma, string> = {
  florestaTropical: '#0b6b35', savana: '#b9b13a', desertoQuente: '#e8b26a', desertoFrio: '#b58a6c', estepe: '#d9d08a',
  mediterraneo: '#9a5f9e', florestaSubtropical: '#3fa34d', florestaTemperada: '#7cc36b', florestaMista: '#3d8a86',
  taiga: '#2d5673', tundra: '#a9b7ad', gelo: '#eef4f8',
};

/** Chance de um mineral ou gema, de 0 a 1: do apagado ao vivo. */
export const CHANCE = { cores: [
  [0, '#30343c'], [0.15, '#3d3f5c'], [0.35, '#6b3f86'], [0.55, '#c0477a'], [0.75, '#f08a3c'], [1, '#ffe7a0'],
] as Escala };
/** Fertilidade do solo, de 0 a 100. */
export const FERTILIDADE_NA_TELA = { cores: [
  [0, '#6e4a2c'], [0.2, '#a9774a'], [0.45, '#d9c27a'], [0.7, '#7fb55a'], [1, '#1f6b34'],
] as Escala };
/** Produtividade, de 0 a 3000 g/m²/ano. */
export const PRODUTIVIDADE_NA_TELA = { cores: [
  [0, '#efe6cc'], [0.25, '#cfdc8e'], [0.5, '#86bf5d'], [0.75, '#3e8f3c'], [1, '#0e4a22'],
] as Escala };

/** Linhas da paleta, na ordem em que são montadas. */
export const LINHA = { temperatura: 0, chuva: 1, climas: 2, biomas: 3, chance: 4, rocha: 5, solo: 6, fertilidade: 7, produtividade: 8 } as const;
export const LINHAS_DA_PALETA = 9;
export const LARGURA_DA_PALETA = 256;
/** Na linha dos biomas, os forçados no God Mode ficam a partir daqui, na ordem de LISTA_DE_BIOMAS. */
export const INICIO_DOS_FORCADOS = 32;
const numeros = (cor: string) => [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));

/**
 * Linhas de 256 cores, na ordem de LINHA: temperatura, chuva, climas e biomas (pelo número do clima), chance, rocha e solo
 * (pelo número), fertilidade e produtividade.
 */
export function montarPaleta(): Uint8Array<ArrayBuffer> {
  const saida = new Uint8Array(LINHAS_DA_PALETA * LARGURA_DA_PALETA * 4).fill(255);
  const por = (linha: number, i: number, cor: number[]) => saida.set(cor, 4 * (linha * LARGURA_DA_PALETA + i));
  const degrades: [number, Escala][] = [
    [LINHA.temperatura, TEMPERATURA.cores], [LINHA.chuva, CHUVA_MENSAL.cores], [LINHA.chance, CHANCE.cores],
    [LINHA.fertilidade, FERTILIDADE_NA_TELA.cores], [LINHA.produtividade, PRODUTIVIDADE_NA_TELA.cores],
  ];
  degrades.forEach(([linha, cores]) => {
    for (let i = 0; i < LARGURA_DA_PALETA; i++) {
      const x = i / (LARGURA_DA_PALETA - 1), b = Math.max(1, cores.findIndex(([p]) => p >= x));
      const [p0, c0] = cores[b - 1]!, [p1, c1] = cores[b]!, t = (x - p0) / (p1 - p0), fim = numeros(c1);
      por(linha, i, numeros(c0).map((v, e) => Math.round(v + (fim[e]! - v) * t)));
    }
  });
  CLIMAS.forEach((sigla, i) => {
    if (!sigla) return;
    por(2, i, numeros(COR_DO_CLIMA[sigla]));
    por(3, i, numeros(COR_DO_BIOMA[BIOMA_DO_CLIMA[sigla]]));
  });
  LISTA_DE_BIOMAS.forEach((bioma, b) => por(3, INICIO_DOS_FORCADOS + b, numeros(COR_DO_BIOMA[bioma])));
  COR_DA_ROCHA.forEach((cor, i) => por(LINHA.rocha, i, numeros(cor)));
  COR_DO_SOLO.forEach((cor, i) => por(LINHA.solo, i, numeros(cor)));
  return saida;
}

export const degrade = (cores: Escala): string =>
  `linear-gradient(90deg, ${cores.map(([p, cor]) => `${cor} ${p * 100}%`).join(', ')})`;

/** Cores das imagens de solo e rocha da exportação, na ordem de SOLOS e ROCHAS (`nucleo/recursos.ts`). */
export const COR_DO_SOLO: readonly string[] = [
  '#1f4e79', '#8c8c8c', '#b9c7d3', '#8e2c5c', '#e3c58f', '#c0392b', '#d98c3f',
  '#9c7a3c', '#3b2a1a', '#a9a17a', '#7a8b6f', '#3f9a8f',
];
export const COR_DA_ROCHA: readonly string[] = [
  '#2c3e50', '#8c4a3c', '#9fc3d6', '#5f8fa8', '#3b3b3b', '#a93226', '#e3c9b8', '#8e5aa8',
  '#b07cc6', '#55606e', '#4f7a3a', '#e3b85d', '#f1ead2', '#7d6b5a', '#f2f2f2',
];
