/** Cores das camadas. A legenda da tela e a placa de vídeo usam estas mesmas listas. */
import { BIOMA_DO_CLIMA, CLIMAS, LISTA_DE_BIOMAS, type Bioma, type SiglaDoClima } from '../nucleo/climas';

export type Camada =
  | 'natural' | 'altitude' | 'temperatura' | 'chuva' | 'ventos' | 'correntes' | 'climas' | 'biomas' | 'furacoes';
export const CAMADAS: readonly Camada[] =
  ['natural', 'altitude', 'temperatura', 'chuva', 'ventos', 'correntes', 'climas', 'biomas', 'furacoes'];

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

export const LARGURA_DA_PALETA = 256;
/** Na linha dos biomas, os forçados no God Mode ficam a partir daqui, na ordem de LISTA_DE_BIOMAS. */
export const INICIO_DOS_FORCADOS = 32;
const numeros = (cor: string) => [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));

/** Quatro linhas de 256 cores: temperatura, chuva, climas e biomas (pelo número do clima). */
export function montarPaleta(): Uint8Array<ArrayBuffer> {
  const saida = new Uint8Array(4 * LARGURA_DA_PALETA * 4).fill(255);
  const por = (linha: number, i: number, cor: number[]) => saida.set(cor, 4 * (linha * LARGURA_DA_PALETA + i));
  [TEMPERATURA.cores, CHUVA_MENSAL.cores].forEach((cores, linha) => {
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
  return saida;
}

export const degrade = (cores: Escala): string =>
  `linear-gradient(90deg, ${cores.map(([p, cor]) => `${cor} ${p * 100}%`).join(', ')})`;

/** Cores das imagens de solo e rocha da exportação, na ordem de SOLOS e ROCHAS (`nucleo/recursos.ts`). */
export const COR_DO_SOLO: readonly string[] = [
  '#1f4e79', '#8c8c8c', '#b9c7d3', '#8e2c5c', '#e3c58f', '#c0392b', '#d98c3f',
  '#9c7a3c', '#3b2a1a', '#a9a17a', '#7a8b6f', '#3f9a8f',
];
export const COR_DA_ROCHA: readonly string[] = ['#2c3e50', '#a93226', '#7d3c98', '#784212', '#d4ac0d', '#b2babb'];
