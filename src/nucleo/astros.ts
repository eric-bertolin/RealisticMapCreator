/**
 * Gigantes gasosos, planetas anões, satélites e anéis: tamanho, cor, faixas, calor de maré e limites.
 * Fórmulas e fontes em `constantes.ts`. Massas e raios em relação à Terra, distâncias em UA.
 */
import { ANAO, ANEL, GASOSO, ORBITA, SATELITE } from './constantes';
import { limitar, mistura } from './esfera';

export type TipoDeCorpo = 'rochoso' | 'gasoso' | 'anao';

/** Raio de um gigante gasoso. */
export function raioDoGasoso(massa: number): number {
  const p = GASOSO.pontos, [m0, r0] = p[0]!, [m1, r1] = p.at(-1)!;
  if (massa <= m0) return r0 * (massa / m0) ** GASOSO.inclinacaoAbaixo;
  if (massa >= m1) return r1 * (massa / m1) ** GASOSO.inclinacaoAcima;
  let i = 0;
  while (massa > p[i + 1]![0]) i++;
  const [ma, ra] = p[i]!, [mb, rb] = p[i + 1]!;
  return ra * (rb / ra) ** (Math.log(massa / ma) / Math.log(mb / ma));
}

/** Densidade de um corpo de rocha e gelo, em relação à Terra. */
export const densidadeDoAnao = (gelo: number): number => mistura(ANAO.densidadeDaRocha, ANAO.densidadeDoGelo, gelo) / ANAO.densidadeDaTerra;
export const raioDoAnao = (massa: number, gelo: number): number => Math.cbrt(massa / densidadeDoAnao(gelo));
/** A própria gravidade já deixou o astro redondo. */
export const redondo = (raioKm: number, gelo: number): boolean => raioKm >= mistura(ANAO.redondoDeRocha, ANAO.redondoDeGelo, gelo);

/** Temperatura de equilíbrio, em K, com a luz em relação à que a Terra recebe. */
export const temperaturaDeEquilibrio = (luz: number, albedo: number): number => 278.5 * (1 - albedo) ** 0.25 * luz ** 0.25;
/** Escolha: albedo de Bond de um anão, entre a Lua (rocha) e Plutão (gelo). */
export const albedoDoAnao = (gelo: number): number => mistura(0.12, 0.65, gelo);

export type ClasseDoGasoso = 'gelo' | 'amonia' | 'agua' | 'limpo' | 'escuro' | 'silicato';
export function classeDoGasoso(temperatura: number, massa: number): ClasseDoGasoso {
  const c = GASOSO.classes, g = GASOSO.gigantesDeGeloAbaixoDe;
  if (temperatura < g.temperatura && massa < g.massa) return 'gelo';
  return temperatura < c.amonia ? 'amonia' : temperatura < c.agua ? 'agua' : temperatura < c.limpo ? 'limpo' : temperatura < c.escuro ? 'escuro' : 'silicato';
}

/** Vento típico, em m/s, e quantidade de faixas de polo a polo (escala de Rhines). Giro em horas. */
export function ventosDoGasoso(raio: number, giro: number, temperatura: number): { vento: number; faixas: number } {
  const { ventoDeJupiter: uj, temperaturaDeJupiter: tj } = GASOSO;
  const vento = limitar(temperatura <= tj ? uj * (tj / temperatura) ** 3 : uj * (temperatura / tj) ** 2, GASOSO.ventoMinimo, GASOSO.ventoMaximo);
  const omega = (2 * Math.PI) / (giro * 3600);
  return { vento, faixas: Math.max(1, Math.sqrt((raio * RAIO_DA_TERRA_M * omega) / vento)) };
}

const G = 6.674e-11, M_TERRA = 5.972e24, RAIO_DA_TERRA_M = 6.371e6, UA = 1.496e11;

/**
 * Calor de maré de um satélite em órbita alongada, em W/m² da superfície: (21/2)·(k₂/Q)·(nR)⁵/G·e² (Heller e Barnes, 2013,
 * na forma de Peale et al., 1979). Vale para alongamento até cerca de 0,1.
 */
export function calorDeMare(massaDoCentro: number, raio: number, distancia: number, excentricidade: number, k2PorQ: number): number {
  const a = distancia * UA, r = raio * RAIO_DA_TERRA_M, n = Math.sqrt((G * massaDoCentro * M_TERRA) / a ** 3);
  return ((10.5 * k2PorQ * (n * r) ** 5) / G) * excentricidade ** 2 / (4 * Math.PI * r * r);
}

/** Período da órbita de um satélite, em horas. */
export const periodoDoSatelite = (massaDoCentro: number, distancia: number): number =>
  Math.sqrt(distancia ** 3 / (massaDoCentro * ORBITA.massaDaTerra)) * 8766;

/** Raio de Hill de um planeta, em UA. */
export const raioDeHill = (massa: number, distancia: number, excentricidade: number, massaDaEstrela: number): number =>
  distancia * (1 - excentricidade) * Math.cbrt((massa * ORBITA.massaDaTerra) / (3 * massaDaEstrela));

/** Maior distância em que um satélite continua preso ao planeta, em UA (Domingos et al., 2006). */
export function limiteDosSatelites(planeta: { massa: number; distancia: number; excentricidade: number }, massaDaEstrela: number, excentricidade: number): number {
  const S = SATELITE, hill = planeta.distancia * Math.cbrt((planeta.massa * ORBITA.massaDaTerra) / (3 * massaDaEstrela));
  return Math.max(0, S.limite * hill * (1 - S.porPlaneta * planeta.excentricidade - S.porSatelite * excentricidade));
}

/** Distância em que o planeta despedaça um corpo, em raios do planeta: 2,44 · (ρ planeta / ρ corpo)^(1/3) (Roche). */
export const rocheEmRaios = (densidadeDoPlaneta: number, densidade: number): number => ORBITA.roche * Math.cbrt(densidadeDoPlaneta / densidade);

/** Distâncias em raios do planeta. */
export interface Aneis {
  readonly interno: number;
  readonly externo: number;
  /** Parte de gelo, de 0 a 1. O resto é rocha. */
  readonly gelo: number;
  /** Quanto o anel cobre o que está atrás, de 0 a 1. */
  readonly densidade: number;
}

export const densidadeDoAnel = (gelo: number): number => mistura(ANEL.densidadeDaRocha, ANEL.densidadeDoGelo, gelo) / ANAO.densidadeDaTerra;
/** Até onde o material do anel não se junta em satélites, em raios do planeta. */
export const limiteDosAneis = (densidadeDoPlaneta: number, gelo: number): number => rocheEmRaios(densidadeDoPlaneta, densidadeDoAnel(gelo));

/** Anéis de gelo, como os de Saturno, até perto do limite. */
export function aneisIniciais(densidadeDoPlaneta: number): Aneis {
  const externo = Number(limitar(0.97 * limiteDosAneis(densidadeDoPlaneta, 1), ANEL.internoMinimo + 0.3, ANEL.externoMaximo).toFixed(2));
  return { interno: Number(Math.max(ANEL.internoMinimo, 0.55 * externo).toFixed(2)), externo, gelo: 1, densidade: 0.7 };
}
