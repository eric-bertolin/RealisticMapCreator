/**
 * Cinturões, cometas e marés. Cinturões e cometas não têm massa na gravidade: só recebem avisos.
 * Distâncias em UA, massas em relação à Terra.
 */
import { CINTURAO, COMETA, MARE, ORBITA } from './constantes';
import type { Hospedeiro } from './estrelas';
import { limiteDaEstrela, type Astro, type Orbita, type Trajeto } from './orbitas';
import type { Sorteio } from './sorteio';

export interface Cinturao {
  readonly id: string;
  readonly nome: string;
  readonly interno: number;
  readonly externo: number;
  readonly massa: number;
  /** Parte de gelo, de 0 a 1. */
  readonly gelo: number;
  /** Inclinação típica dos asteroides, em graus. */
  readonly espessura: number;
  /** Num sistema com mais de uma estrela, em volta de quem gira. */
  readonly em?: Hospedeiro;
}

export interface Cometa {
  readonly id: string;
  readonly nome: string;
  /** Ponto mais perto e mais longe da estrela. */
  readonly periastro: number;
  readonly afastamento: number;
  /** Raio do núcleo, em km. */
  readonly raio: number;
  /** O plano pode passar de 90°: o cometa gira ao contrário dos planetas. */
  readonly orbita: Orbita;
  readonly em?: Hospedeiro;
}

/** `estrelas`: sai da faixa estável do hospedeiro, e as outras estrelas o espalham. */
export type AvisoDePequeno = { tipo: 'espalha' | 'cruza'; id: string; planetas: string[] } | { tipo: 'despedaca' | 'estrelas'; id: string; planetas: [] };

/** Aviso de quem passa da faixa estável `[menor, maior]` do hospedeiro. */
export const avisoDasEstrelas = (id: string, [perto, longe]: readonly [number, number], [menor, maior]: readonly [number, number]): AvisoDePequeno[] =>
  perto < menor || longe > maior ? [{ tipo: 'estrelas', id, planetas: [] }] : [];

/** Faixa que um planeta limpa, em UA. Num planeta de órbita alongada, vai do periastro ao afastamento. */
export function faixaLimpa(a: Pick<Astro, 'massa' | 'distancia' | 'excentricidade'>, massaDaEstrela: number): [number, number] {
  const C = CINTURAO, mu = (a.massa * ORBITA.massaDaTerra) / massaDaEstrela;
  return [a.distancia * (1 - a.excentricidade) * (1 - C.limpaDentro * mu ** C.expoenteDentro), a.distancia * (1 + a.excentricidade) * (1 + C.limpaFora * mu ** C.expoenteFora)];
}

const cruza = ([a, b]: readonly [number, number], [c, d]: readonly [number, number]) => a < d && c < b;

export function avaliarCinturao(c: Cinturao, planetas: readonly Astro[], massaDaEstrela: number): AvisoDePequeno[] {
  const quem = planetas.filter((p) => cruza([c.interno, c.externo], faixaLimpa(p, massaDaEstrela))).map((p) => p.id);
  return quem.length ? [{ tipo: 'espalha', id: c.id, planetas: quem }] : [];
}

/** O maior pedaço do cinturão que nenhum planeta limpa, ou nulo se sobrar pouco. */
export function cinturaoLivre(
  c: Cinturao, planetas: readonly Astro[], massaDaEstrela: number, [inicio, fim]: readonly [number, number] = [0, Infinity],
): [number, number] | null {
  if (c.externo <= inicio || c.interno >= fim) return null;
  let livres: [number, number][] = [[Math.max(c.interno, inicio), Math.min(c.externo, fim)]];
  for (const p of planetas) {
    const [a, b] = faixaLimpa(p, massaDaEstrela);
    livres = livres.flatMap(([x, y]): [number, number][] => (!cruza([x, y], [a, b]) ? [[x, y]] : [...(x < a ? [[x, a] as [number, number]] : []), ...(b < y ? [[b, y] as [number, number]] : [])]));
  }
  const maior = livres.sort((u, v) => v[1] - v[0] - (u[1] - u[0]))[0];
  if (!maior || maior[1] - maior[0] < CINTURAO.larguraMinima * (maior[0] + maior[1]) / 2) return null;
  const g = (v: number) => Number(v.toPrecision(4));
  // Onde um planeta cortou, um pouco para dentro, para não encostar na faixa dele.
  return [g(maior[0] === c.interno ? c.interno : maior[0] * 1.001), g(maior[1] === c.externo ? c.externo : maior[1] / 1.001)];
}

/** Onde um cinturão novo fica: no lugar do principal, ou fora do último planeta. */
export function lugarDoCinturao(
  planetas: readonly Astro[], massaDaEstrela: number, luminosidade: number, faixa: readonly [number, number] = [0, Infinity],
): [number, number] {
  const C = CINTURAO, f = Math.sqrt(luminosidade), base = { id: '', nome: '', massa: 0, gelo: 0, espessura: 0 };
  const principal = { ...base, interno: C.principal[0] * f, externo: C.principal[1] * f };
  const livre = cinturaoLivre(principal, planetas, massaDaEstrela, faixa);
  if (livre) return livre;
  const fim = Math.max(faixa[0], ...planetas.map((p) => faixaLimpa(p, massaDaEstrela)[1]));
  return [Number((fim * C.depoisDoUltimo[0]).toPrecision(3)), Number((fim * C.depoisDoUltimo[1]).toPrecision(3))];
}

export const trajetoDoCometa = (c: Cometa): Trajeto => ({
  ...c.orbita, distancia: (c.periastro + c.afastamento) / 2, excentricidade: (c.afastamento - c.periastro) / (c.afastamento + c.periastro),
});

/** Distância da estrela em que a cauda aparece. */
export const inicioDaCauda = (luminosidade: number): number => COMETA.agua * Math.sqrt(luminosidade);

export function avaliarCometa(c: Cometa, planetas: readonly Astro[], massaDaEstrela: number, raioDaEstrela: number): AvisoDePequeno[] {
  const saida: AvisoDePequeno[] = [];
  if (c.periastro < limiteDaEstrela(massaDaEstrela, raioDaEstrela, COMETA.densidade)) saida.push({ tipo: 'despedaca', id: c.id, planetas: [] });
  const quem = planetas.filter((p) => cruza([c.periastro, c.afastamento], [p.distancia * (1 - p.excentricidade), p.distancia * (1 + p.excentricidade)])).map((p) => p.id);
  if (quem.length) saida.push({ tipo: 'cruza', id: c.id, planetas: quem });
  return saida;
}

/** Um cometa de órbita sorteada, de curto ou de longo período. A órbita fica entre a do Halley e a dos que vêm de longe. */
export function sortearCometa(s: Sorteio, luminosidade: number): Pick<Cometa, 'periastro' | 'afastamento' | 'raio' | 'orbita'> {
  const f = Math.sqrt(luminosidade), periastro = 10 ** s.entre(Math.log10(0.2), Math.log10(4)) * f;
  const afastamento = Math.min(COMETA.afastamentoMaximo, periastro * 10 ** s.entre(Math.log10(4), Math.log10(300)));
  const g = (v: number) => Number(v.toPrecision(3));
  return {
    periastro: g(periastro), afastamento: g(afastamento), raio: g(10 ** s.entre(Math.log10(COMETA.raioMinimo), Math.log10(20))),
    // Os de longe chegam de qualquer direção; os de perto ficam mais no plano dos planetas.
    orbita: { periastro: Math.round(s.entre(0, 360)), posicao: Math.round(s.entre(0, 360)), no: Math.round(s.entre(0, 360)),
      plano: Math.round(afastamento > 50 ? Math.acos(1 - 2 * s.proximo()) * 180 / Math.PI : s.entre(0, 35)) },
  };
}

export interface FonteDeMare {
  readonly nome: string;
  readonly massa: number;
  readonly distancia: number;
  /** Quem recebe a maré tem a face travada nesta fonte. */
  readonly travada: boolean;
  readonly excentricidade: number;
}

const METROS_POR_RAIO = 6.371e6, RAIOS_POR_UA = 1 / ORBITA.raioDaTerra;

/** Altura da maré em mar aberto, em metros, por fonte e somada. Raio e massa de quem recebe, em relação à Terra. */
export function maresDe(raio: number, massa: number, fontes: readonly FonteDeMare[]): { total: number; partes: { nome: string; altura: number }[] } {
  const partes = fontes.map((f) => {
    const h = (f.massa / massa) * (raio / (f.distancia * RAIOS_POR_UA)) ** 3 * raio * METROS_POR_RAIO;
    return { nome: f.nome, altura: f.travada ? MARE.travada * f.excentricidade * h : h };
  }).sort((a, b) => b.altura - a.altura);
  return { total: partes.reduce((t, p) => t + p.altura, 0), partes };
}
