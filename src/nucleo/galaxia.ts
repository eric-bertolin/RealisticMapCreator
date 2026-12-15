/** Metais e chance de vida em cada lugar da galáxia. Fórmulas e fontes em `constantes.ts`. */
import { ESTRELA, GALAXIA as G } from './constantes';
import { degrau, limitar, mistura } from './esfera';
import { criarSorteio, type Sorteio } from './sorteio';

export const TIPOS_DE_GALAXIA = ['espiral', 'eliptica', 'lenticular', 'irregular'] as const;
export type TipoDeGalaxia = (typeof TIPOS_DE_GALAXIA)[number];

/** Escolhas do usuário. `raio` e `metais` mudam a chance de vida; o resto é só aparência. */
export interface Galaxia {
  readonly tipo: TipoDeGalaxia;
  readonly semente: string;
  /** Em kpc. */
  readonly raio: number;
  /** No lugar equivalente ao do Sol, em potências de 10: 0 é igual ao Sol. */
  readonly metais: number;
  /** Em #rrggbb. */
  readonly corDoCentro: string;
  readonly corDoDisco: string;
  /** Os controles abaixo vão de 0 a 1, menos `bracos`. Cada tipo usa só alguns. */
  readonly nucleo: number;
  readonly bracos: number;
  readonly abertura: number;
  readonly barra: number;
  readonly poeira: number;
  readonly achatamento: number;
  readonly desordem: number;
}

/** No plano da galáxia, em raios dela. O centro é [0, 0]. */
export type Lugar = readonly [number, number];
export const longeDoCentro = ([x, y]: Lugar): number => Math.hypot(x, y);

const DO_SOL = G.lugarDoSol / G.raioDaViaLactea;
/** Lugar equivalente ao do Sol. Vale para os sistemas criados antes de existir a galáxia. */
export const LUGAR_DO_SOL: Lugar = [Number((DO_SOL * Math.cos(0.7)).toFixed(4)), Number((DO_SOL * Math.sin(0.7)).toFixed(4))];

export const FORMAS = ['nucleo', 'bracos', 'abertura', 'barra', 'poeira', 'achatamento', 'desordem'] as const;
export type Forma = (typeof FORMAS)[number];
/** Os controles de forma que mudam alguma coisa em cada tipo. */
export const FORMAS_DO_TIPO: Record<TipoDeGalaxia, readonly Forma[]> = {
  espiral: ['bracos', 'abertura', 'barra', 'nucleo', 'poeira'],
  eliptica: ['achatamento', 'nucleo'],
  lenticular: ['nucleo', 'barra', 'poeira'],
  irregular: ['desordem', 'nucleo', 'poeira'],
};
export const limitesDaForma = (f: Forma): readonly [number, number] => (f === 'bracos' ? [2, 6] : [0, 1]);

const BASE = { semente: 'galaxia', raio: G.raioDaViaLactea, corDoCentro: '#ffd9a0', corDoDisco: '#8fb6ff', nucleo: 0.4, bracos: 4, abertura: 0.35, barra: 0.35, poeira: 0.5, achatamento: 0.3, desordem: 0.5 };
/** Ponto de partida de cada tipo. A espiral é parecida com a Via Láctea. */
export const GALAXIAS: Record<TipoDeGalaxia, Galaxia> = {
  espiral: { ...BASE, tipo: 'espiral', metais: G.metais.espiral },
  eliptica: { ...BASE, tipo: 'eliptica', metais: G.metais.eliptica, raio: 25, corDoCentro: '#ffdcae', corDoDisco: '#f2b27a' },
  lenticular: { ...BASE, tipo: 'lenticular', metais: G.metais.lenticular, nucleo: 0.6, barra: 0, poeira: 0.3, corDoCentro: '#ffe0b5', corDoDisco: '#d9b48c' },
  irregular: { ...BASE, tipo: 'irregular', metais: G.metais.irregular, raio: 5, nucleo: 0.3, corDoCentro: '#ffe9d0', corDoDisco: '#86a8ff' },
};
export const VIA_LACTEA = GALAXIAS.espiral;

/** Distância do centro, em kpc de uma galáxia do tamanho da Via Láctea. */
const equivalente = (x: number): number => x * G.raioDaViaLactea;

/** Metais esperados em uma estrela a `x` raios do centro. */
export function metaisEm({ tipo, metais }: Galaxia, x: number): number {
  return metais + (tipo === 'espiral' || tipo === 'irregular'
    ? G.quedaDoDisco[tipo] * (equivalente(x) - G.lugarDoSol)
    : G.quedaSemDisco * Math.log10(Math.max(G.centro, x) / DO_SOL));
}
/** Supernovas por perto, em relação às que a Terra enfrenta. */
export const perigoEm = ({ tipo }: Galaxia, x: number): number =>
  G.supernovas[tipo] * Math.exp((G.lugarDoSol - equivalente(x)) / G.escalaDoDisco);

function chanceDoPerigo(perigo: number): number {
  const v = Math.log2(perigo), [a, b, c] = [G.perigoBaixo, G.perigoMedio, G.perigoAlto].map(Math.log2) as [number, number, number];
  return v < b ? mistura(1, 0.5, limitar((v - a) / (b - a), 0, 1)) : mistura(0.5, 0, limitar((v - b) / (c - b), 0, 1));
}
const chanceDosMetais = (metais: number): number =>
  degrau(G.semRochosos, 0, metais) * (1 - G.perdaPorMetais * degrau(G.muitosMetais, G.metaisDemais, metais));

export type MotivoDoLugar = 'supernovas' | 'poucosMetais' | 'muitosMetais';
export interface ParecerDoLugar {
  metais: number;
  perigo: number;
  /** De 0 a 1: quanto o lugar favorece a vida. É uma comparação entre lugares, não uma probabilidade. */
  chance: number;
  nivel: 'bom' | 'medio' | 'ruim';
  motivos: MotivoDoLugar[];
}

export function avaliarLugar(g: Galaxia, x: number): ParecerDoLugar {
  const metais = metaisEm(g, x), perigo = perigoEm(g, x), chance = chanceDosMetais(metais) * chanceDoPerigo(perigo);
  const motivos: MotivoDoLugar[] = [];
  if (perigo >= G.perigoMedio) motivos.push('supernovas');
  if (metais < ESTRELA.metalParaRochosos) motivos.push('poucosMetais');
  if (metais > G.muitosMetais) motivos.push('muitosMetais');
  return { metais, perigo, chance, nivel: chance >= G.favoravel ? 'bom' : chance >= G.desfavoravel ? 'medio' : 'ruim', motivos };
}

/** `impossivel`: nem o lugar mais rico em metais, o centro, teria planetas rochosos. `pobre`: só parte da galáxia teria. */
export function avaliarGalaxia(g: Galaxia): 'boa' | 'pobre' | 'impossivel' {
  if (metaisEm(g, 0) < G.semRochosos) return 'impossivel';
  return metaisEm(g, DO_SOL) < ESTRELA.metalParaRochosos ? 'pobre' : 'boa';
}

/** Metais de uma estrela que nasce neste lugar, dentro do que o programa calcula. */
export const metaisDaEstrela = (g: Galaxia, lugar: Lugar): number =>
  limitar(Number(metaisEm(g, longeDoCentro(lugar)).toFixed(2)), ESTRELA.metalMinimo, ESTRELA.metalMaximo);
/** A estrela tem mais ou menos metais do que se espera ali? */
export function metaisEstranhos(g: Galaxia, lugar: Lugar, metais: number): 'muitos' | 'poucos' | null {
  const d = metais - metaisDaEstrela(g, lugar);
  return Math.abs(d) <= G.diferencaNotavel + 1e-9 ? null : d > 0 ? 'muitos' : 'poucos';
}

const CORES = {
  centro: ['#ffd9a0', '#ffcf8a', '#ffe6c4', '#ffc49a', '#fff0dc'],
  disco: ['#8fb6ff', '#7fa0ff', '#a9c8ff', '#b8a6ff', '#8fd0f0'],
  velho: ['#f2b27a', '#e8a878', '#d9b48c', '#f0c49a'],
};
/** Aparência e tamanho ao acaso. Os metais ficam perto do normal do tipo. */
export function sortearGalaxia(tipo: TipoDeGalaxia, semente: string): Galaxia {
  const s: Sorteio = criarSorteio(semente, 'galaxia'), de = (lista: readonly string[]) => lista[s.inteiro(0, lista.length - 1)]!;
  const base = GALAXIAS[tipo], duas = (v: number) => Number(v.toFixed(2)), velha = tipo === 'eliptica' || tipo === 'lenticular';
  return {
    ...base, semente, raio: Number((base.raio * 2 ** s.entre(-1, 1)).toPrecision(3)), metais: duas(base.metais + s.entre(-0.2, 0.2)),
    corDoCentro: de(CORES.centro), corDoDisco: de(velha ? CORES.velho : CORES.disco),
    nucleo: duas(s.entre(0.15, 0.9)), bracos: s.inteiro(2, 6), abertura: duas(s.entre(0.1, 0.9)), barra: duas(Math.max(0, s.entre(-0.5, 0.9))),
    poeira: duas(s.entre(0.1, 0.9)), achatamento: duas(s.entre(0, 0.9)), desordem: duas(s.entre(0.1, 1)),
  };
}

/** Confere dados que vieram de um arquivo. */
export function galaxiaValida(g: Galaxia): boolean {
  const cor = (c: unknown) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  return TIPOS_DE_GALAXIA.includes(g?.tipo) && typeof g.semente === 'string' && cor(g.corDoCentro) && cor(g.corDoDisco)
    && Number.isFinite(g.metais) && g.raio > 0 && Number.isFinite(g.raio)
    && FORMAS.every((f) => { const [a, b] = limitesDaForma(f); return g[f] >= a && g[f] <= b; });
}
