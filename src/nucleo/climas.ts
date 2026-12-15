/**
 * Climas de Köppen-Geiger, a partir da temperatura e da chuva de cada mês, e o
 * bioma de cada um. Critérios da tabela 1 de Peel et al. (2007), os mesmos que
 * Beck et al. (2018) usam como base. O grupo B é testado primeiro.
 */

/** O número do clima é a posição na lista. Zero é mar. */
export const CLIMAS = [
  '', 'Af', 'Am', 'Aw', 'BWh', 'BWk', 'BSh', 'BSk', 'Csa', 'Csb', 'Csc', 'Cwa', 'Cwb', 'Cwc', 'Cfa', 'Cfb', 'Cfc',
  'Dsa', 'Dsb', 'Dsc', 'Dsd', 'Dwa', 'Dwb', 'Dwc', 'Dwd', 'Dfa', 'Dfb', 'Dfc', 'Dfd', 'ET', 'EF',
] as const;
export type SiglaDoClima = Exclude<(typeof CLIMAS)[number], ''>;

export type Bioma =
  | 'florestaTropical' | 'savana' | 'desertoQuente' | 'desertoFrio' | 'estepe' | 'mediterraneo'
  | 'florestaSubtropical' | 'florestaTemperada' | 'florestaMista' | 'taiga' | 'tundra' | 'gelo';

/** Vegetação que cada clima permite. A correspondência é escolha; o Köppen descreve só o clima. */
export const BIOMA_DO_CLIMA: Record<SiglaDoClima, Bioma> = {
  Af: 'florestaTropical', Am: 'florestaTropical', Aw: 'savana',
  BWh: 'desertoQuente', BWk: 'desertoFrio', BSh: 'estepe', BSk: 'estepe',
  Csa: 'mediterraneo', Csb: 'mediterraneo', Csc: 'mediterraneo',
  Cwa: 'florestaSubtropical', Cwb: 'florestaSubtropical', Cwc: 'florestaTemperada',
  Cfa: 'florestaSubtropical', Cfb: 'florestaTemperada', Cfc: 'florestaTemperada',
  Dsa: 'florestaMista', Dsb: 'florestaMista', Dsc: 'taiga', Dsd: 'taiga',
  Dwa: 'florestaMista', Dwb: 'florestaMista', Dwc: 'taiga', Dwd: 'taiga',
  Dfa: 'florestaMista', Dfb: 'florestaMista', Dfc: 'taiga', Dfd: 'taiga',
  ET: 'tundra', EF: 'gelo',
};

/** Os biomas em ordem fixa: a posição é o número do bioma forçado no God Mode e na exportação. */
export const LISTA_DE_BIOMAS: readonly Bioma[] = [...new Set(Object.values(BIOMA_DO_CLIMA))];

const codigo = (sigla: SiglaDoClima): number => CLIMAS.indexOf(sigla);
const [AF, BWH, BSH, CSA, DSA, ET, EF] = (['Af', 'BWh', 'BSh', 'Csa', 'Dsa', 'ET', 'EF'] as const).map(codigo) as
  [number, number, number, number, number, number, number];

/** Meses de outubro a março: verão no sul, inverno no norte. */
const doFimDoAno = (mes: number): boolean => mes < 3 || mes > 8;

/** `t` em °C e `p` em mm, ambos com 12 meses a partir de janeiro. */
export function classificar(t: ArrayLike<number>, p: ArrayLike<number>): number {
  let media = 0, total = 0, quente = -Infinity, frio = Infinity, acimaDe10 = 0, seco = Infinity;
  let tFim = 0, tMeio = 0, pFim = 0, pMeio = 0;
  let secoFim = Infinity, secoMeio = Infinity, molhadoFim = 0, molhadoMeio = 0;
  for (let m = 0; m < 12; m++) {
    const g = t[m]!, c = p[m]!;
    media += g / 12; total += c;
    if (g > quente) quente = g;
    if (g < frio) frio = g;
    if (g > 10) acimaDe10++;
    if (c < seco) seco = c;
    if (doFimDoAno(m)) { tFim += g; pFim += c; if (c < secoFim) secoFim = c; if (c > molhadoFim) molhadoFim = c; }
    else { tMeio += g; pMeio += c; if (c < secoMeio) secoMeio = c; if (c > molhadoMeio) molhadoMeio = c; }
  }
  const fimEVerao = tFim > tMeio;
  const pVerao = fimEVerao ? pFim : pMeio, pInverno = total - pVerao;
  const limiar = 2 * media + (pInverno > 0.7 * total ? 0 : pVerao > 0.7 * total ? 28 : 14);
  if (total < 10 * limiar) return (total < 5 * limiar ? BWH : BSH) + (media >= 18 ? 0 : 1);
  if (quente <= 10) return quente > 0 ? ET : EF;
  if (frio >= 18) return AF + (seco >= 60 ? 0 : seco >= 100 - total / 25 ? 1 : 2);

  const secoVerao = fimEVerao ? secoFim : secoMeio, secoInverno = fimEVerao ? secoMeio : secoFim;
  const molhadoVerao = fimEVerao ? molhadoFim : molhadoMeio, molhadoInverno = fimEVerao ? molhadoMeio : molhadoFim;
  let veraoSeco = secoVerao < 40 && secoVerao < molhadoInverno / 3;
  let invernoSeco = secoInverno < molhadoVerao / 10;
  // Se os dois valem, decide a metade do ano que recebe mais chuva.
  if (veraoSeco && invernoSeco) { veraoSeco = pInverno > pVerao; invernoSeco = !veraoSeco; }
  const chuva = veraoSeco ? 0 : invernoSeco ? 1 : 2;
  if (frio > 0) return CSA + 3 * chuva + (quente >= 22 ? 0 : acimaDe10 >= 4 ? 1 : 2);
  return DSA + 4 * chuva + (quente >= 22 ? 0 : acimaDe10 >= 4 ? 1 : frio < -38 ? 3 : 2);
}
