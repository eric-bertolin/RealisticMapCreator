/**
 * O que o terreno oferece a quem vier depois: produtividade da vegetação, solo,
 * rocha e minérios. Tudo sai de dados que já existem (clima, relevo e placas).
 * Fórmulas, limites e fontes em `constantes.ts` (PRODUTIVIDADE, SOLO e MINERIOS).
 */
import { CLIMAS } from './climas';
import { MINERIOS as M, PRODUTIVIDADE as P, SOLO as S } from './constantes';
import { degrau, limitar, mistura } from './esfera';

/** Produtividade da vegetação, em g de matéria seca por m² e ano (modelo de Miami). */
export function produtividade(mediaDoAno: number, chuvaDoAno: number): number {
  const pelaTemperatura = P.maxima / (1 + Math.exp(P.a - P.b * mediaDoAno));
  const pelaChuva = P.maxima * (1 - Math.exp(-P.c * Math.max(0, chuvaDoAno)));
  return Math.min(pelaTemperatura, pelaChuva);
}

/** O número do solo é a posição na lista. Zero é mar ou lago. */
export const SOLOS = [
  '', 'rocha', 'gelissolo', 'andissolo', 'aridissolo', 'oxissolo', 'ultissolo',
  'alfissolo', 'molissolo', 'espodossolo', 'inceptissolo', 'entissolo',
] as const;
export type Solo = Exclude<(typeof SOLOS)[number], ''>;

/** Fertilidade natural de cada solo, de 0 a 100, na ordem de SOLOS. */
export const FERTILIDADE: readonly number[] = SOLOS.map((s) => (s ? S.fertilidade[s] : 0));

const sigla = (codigo: number): string => CLIMAS[codigo] ?? '';
const solo = (nome: Solo): number => SOLOS.indexOf(nome);

export interface LugarDoSolo {
  /** Posição em CLIMAS; zero é mar. */
  clima: number;
  /** °C, ao nível do chão. */
  media: number;
  /** mm por ano. */
  chuva: number;
  /** Chuva dividida pela evaporação possível. */
  umidade: number;
  /** m. */
  altura: number;
  /** Maior desnível até uma vizinha da grade média, em m por km. */
  desnivel: number;
  /** De 0 a 1: perto de vulcões (arco ou ponto quente). */
  vulcao: number;
  /** Área que escorre por aqui, em km². */
  drenagem: number;
}

/** Solo potencial: o que se formaria com vegetação. Sem vida, é o que o terreno pode virar. */
export function soloDe(l: LugarDoSolo): number {
  if (!l.clima) return 0;
  const c = sigla(l.clima);
  if (c === 'EF' || l.chuva < S.chuvaMinima) return solo('rocha');
  if (c === 'ET' || l.media < S.permafrost) return solo('gelissolo');
  if (l.vulcao >= 1) return solo('andissolo');
  if (l.altura > S.altitudeDeMontanha || l.desnivel > S.desnivel) return solo('inceptissolo');
  if (l.drenagem > S.drenagemDaVarzea && l.altura < S.altitudeDaVarzea) return solo('entissolo');
  if (c.startsWith('BW')) return solo('aridissolo');
  if (c.startsWith('BS')) return solo(l.umidade < S.umidadeDaEstepe ? 'aridissolo' : 'molissolo');
  if (c === 'Aw' && l.umidade < S.umidadeDaSavana) return solo('alfissolo');
  if (c.startsWith('A')) return solo('oxissolo');
  if (c === 'Cfa' || c === 'Cwa') return solo('ultissolo');
  // Frio continental, sem verão longo: florestas de coníferas.
  if (c.startsWith('D') && (c.endsWith('c') || c.endsWith('d'))) return solo('espodossolo');
  return solo(l.umidade < S.umidadeDoCampo ? 'molissolo' : 'alfissolo');
}

/**
 * Onde o relevo ergue cada coisa, de 0 a 1, com as mesmas faixas de distância do limite de placas usadas em
 * `relevo.ts` (sem a torção do contorno): arco de vulcões, cordilheira de choque e dorsal no fundo do mar.
 * `limite` em km; `sobe`, `colide`, `largo` e `abre` como em `Campos`.
 */
export function faixasDasPlacas(limite: number, sobe: number, colide: number, largo: number, abre: number): { arco: number; choque: number; dorsal: number } {
  const alcance = mistura(260, 950, largo), noMar = Math.exp(-(((limite - 170) / 75) ** 2));
  return {
    arco: Math.max(sobe * degrau(20, 170, limite) * (1 - degrau(270, 620, limite)), sobe * noMar),
    choque: colide * degrau(-160, 70, limite) * (1 - degrau(alcance * 0.45, alcance, limite)),
    dorsal: abre * Math.exp(-((limite / 260) ** 2)),
  };
}

/** Uma célula da grade média, com as faixas de `faixasDasPlacas` (de 0 a 1) e as distâncias em km. */
export interface LugarDaCrosta {
  continental: boolean;
  /** m; abaixo de zero é mar. */
  altura: number;
  /** Distância até a costa: positiva em terra, negativa no mar. */
  costa: number;
  /** Distância até o limite de placas mais próximo. */
  limite: number;
  arco: number;
  choque: number;
  dorsal: number;
  /** Cordilheira antiga já gasta, de 0 a 1. Só depois que a linha do tempo avança. */
  serraGasta: number;
  /** De 0 a 1: perto de um ponto quente. */
  pontoQuente: number;
  /** Chuva dividida pela evaporação possível. */
  umidade: number;
  /** °C, média do ano no chão ou na superfície do mar. */
  media: number;
  /** mm por ano. */
  chuva: number;
  /** Graus, sem sinal. */
  latitude: number;
  /** Idade do fundo do mar, em milhões de anos. */
  idade: number;
  /** O planeta permite vida: sem ela, não há carvão, petróleo, calcário, vasas nem âmbar. */
  vida: boolean;
}

/** O número da rocha é a posição na lista. */
export const ROCHAS = [
  'basaltoOceanico', 'argilaVermelha', 'vasaCalcaria', 'vasaSilicosa', 'basalto', 'andesito', 'granito', 'gnaisse',
  'xisto', 'ardosia', 'peridotito', 'arenito', 'calcario', 'folhelho', 'evaporito',
] as const;
export type Rocha = (typeof ROCHAS)[number];
const rocha = (nome: Rocha): number => ROCHAS.indexOf(nome);

export const MINERAIS = [
  'cobre', 'molibdenio', 'ouro', 'prata', 'zinco', 'chumbo', 'estanho', 'tungstenio', 'ferro', 'niquel', 'cobalto', 'cromo',
  'platina', 'aluminio', 'manganes', 'titanio', 'uranio', 'litio', 'terrasRaras', 'grafite', 'sal', 'potassio', 'gipsita',
  'fosfato', 'carvao', 'petroleo', 'gas',
] as const;
export type Mineral = (typeof MINERAIS)[number];

export const GEMAS = [
  'diamante', 'rubi', 'safira', 'esmeralda', 'aguaMarinha', 'turmalina', 'topazio', 'jade', 'opala', 'ametista',
  'turquesa', 'peridoto', 'granada', 'ambar',
] as const;
export type Gema = (typeof GEMAS)[number];

const escudo = (l: LugarDaCrosta): boolean => l.continental && l.limite > M.escudoLimite && l.costa > M.escudoCosta && l.choque < 0.1;
const bacia = (l: LugarDaCrosta): boolean =>
  l.continental && l.altura > M.baciaBaixa && l.altura < M.baciaAlta && Math.abs(l.costa) < M.baciaCosta && l.arco < M.vulcanica;
/** Mar raso, onde se acumula sedimento, sobre qualquer crosta. */
const plataforma = (l: LugarDaCrosta): boolean => l.altura < 0 && l.altura > M.baciaBaixa;
const sedimentar = (l: LugarDaCrosta): boolean => bacia(l) || plataforma(l);
/** Ofiolito: pedaço do fundo do mar empurrado sobre o continente no meio da cordilheira de choque. */
const sutura = (l: LugarDaCrosta): number => (l.continental ? l.choque * Math.exp(-((l.limite / M.suturaKm) ** 2)) : 0);
/** Mar quente e raso, com vida, onde se forma calcário. */
const marQuente = (l: LugarDaCrosta): boolean => l.vida && l.media >= M.marQuente;
const aridez = (l: LugarDaCrosta): number => limitar((M.secaDoSal - l.umidade) / M.secaDoSal, 0, 1);
const grauDoChoque = (l: LugarDaCrosta): number => (l.continental ? Math.max(l.choque, l.serraGasta) : 0);

/** Rocha que aflora no lugar, a mais comum. */
export function rochaDe(l: LugarDaCrosta): number {
  if (l.pontoQuente >= 1) return rocha('basalto');
  if (l.arco >= M.vulcanica) return rocha('andesito');
  if (!l.continental) {
    if (l.dorsal >= M.dorsalNua || l.idade < M.fundoNovo) return rocha('basaltoOceanico');
    if (!l.vida) return rocha('argilaVermelha');
    if (-l.altura < M.ccd) return rocha('vasaCalcaria');
    return rocha(l.latitude > M.latitudeSilicosa ? 'vasaSilicosa' : 'argilaVermelha');
  }
  if (l.dorsal >= M.vulcanica) return rocha('basalto');
  if (sutura(l) >= M.sutura) return rocha('peridotito');
  const choque = grauDoChoque(l);
  if (choque >= M.gnaisse) return rocha('gnaisse');
  if (choque >= M.xisto) return rocha('xisto');
  if (choque >= M.metamorfica) return rocha('ardosia');
  if (escudo(l)) return rocha('gnaisse');
  if (l.altura < 0) return rocha(marQuente(l) ? 'calcario' : 'folhelho');
  if (bacia(l)) {
    if (l.umidade < M.secaDoPotassio) return rocha('evaporito');
    if (marQuente(l)) return rocha('calcario');
    return rocha(l.umidade < M.secaDoSal ? 'arenito' : 'folhelho');
  }
  if (l.umidade < M.deserto) return rocha('arenito');
  return rocha('granito');
}

function anotador(lista: readonly string[], saida: Float32Array) {
  saida.fill(0);
  return (nome: string, chance: number) => {
    const k = lista.indexOf(nome);
    saida[k] = Math.max(saida[k]!, limitar(chance, 0, 1) * M.maxima);
  };
}

/** Partes comuns às regras dos minerais e das gemas. */
function ambiente(l: LugarDaCrosta) {
  const pq = Math.min(1, l.pontoQuente), choque = grauDoChoque(l), esc = escudo(l) ? limitar((l.limite - M.escudoLimite) / M.escudoLimite, 0.3, 1) : 0;
  const rift = l.continental ? l.dorsal : 0;
  return {
    pq, choque, esc, rift, sut: sutura(l), arid: aridez(l),
    // Onde a cordilheira ou o escudo afloram, a bacia não chega a guardar sedimento.
    sed: sedimentar(l) && choque < M.metamorfica && !esc,
    arco: Math.max(l.arco, 0.6 * pq), arcoContinental: l.continental ? l.arco : 0, dorsalNoMar: l.continental ? 0 : l.dorsal,
    /** Basaltos alcalinos: pontos quentes e rifts no continente. */
    alcalino: l.continental ? Math.max(pq, rift) : 0,
    terra: l.altura > 0,
  };
}

/**
 * Chance de cada mineral, de 0 a 1, na ordem de MINERAIS. Regras e fontes na nota da etapa 2, seção 11.
 * Arcos de vulcões dão pórfiros (cobre, molibdênio, ouro, prata); dorsais, sulfetos (cobre, zinco, chumbo, prata);
 * cordilheiras de choque, ouro, estanho, tungstênio e grafite; ofiolitos, cromo, níquel e platina; escudos antigos,
 * ferro, ouro, níquel, platina, urânio e terras raras; bacias, sal, potássio, gipsita, fosfato, carvão, petróleo e gás;
 * o clima tropical forma bauxita e níquel de laterita; o fundo do mar antigo, nódulos de manganês.
 */
export function mineraisDe(l: LugarDaCrosta, saida: Float32Array = new Float32Array(MINERAIS.length)): Float32Array {
  const por = anotador(MINERAIS, saida), a = ambiente(l);
  const tropical = a.terra ? degrau(M.tropicalDe, M.tropicalAte, l.media) * degrau(M.chuvaTropicalDe, M.chuvaTropicalAte, l.chuva) : 0;
  const ultramafica = Math.max(a.sut, 0.5 * a.esc);
  const fundo = -l.altura;
  const nodulos = !l.continental && fundo > M.nodulosDe && fundo < M.nodulosAte && l.idade >= M.nodulosIdade && l.costa < -M.nodulosCosta ? 1 : 0;
  const praia = l.continental && Math.abs(l.costa) < M.praia && l.arco < M.vulcanica ? 1 : 0;
  const chumboZinco = l.continental && a.sed ? (marQuente(l) ? 0.6 : 0.35) + 0.3 * a.rift : 0;
  const seco = a.sed ? aridez(l) : 0, muitoSeco = a.sed ? limitar((M.secaDoPotassio - l.umidade) / M.secaDoPotassio, 0, 1) : 0;

  por('cobre', a.arco); por('cobre', 0.7 * a.dorsalNoMar); por('cobre', 0.5 * a.rift); por('cobre', 0.2 * nodulos);
  por('molibdenio', 0.4 * a.arco + 0.4 * a.arcoContinental);
  por('ouro', 0.6 * a.arco); por('ouro', a.choque); por('ouro', 0.5 * a.esc);
  por('prata', 0.7 * a.arco); por('prata', 0.4 * a.dorsalNoMar); por('prata', 0.6 * chumboZinco);
  por('zinco', a.dorsalNoMar); por('zinco', chumboZinco);
  por('chumbo', 0.5 * a.dorsalNoMar); por('chumbo', chumboZinco);
  por('estanho', 0.7 * a.choque);
  por('tungstenio', 0.6 * a.choque); por('tungstenio', 0.3 * a.arcoContinental);
  por('ferro', a.esc);
  por('niquel', ultramafica * (0.3 + 0.7 * tropical)); por('niquel', 0.4 * a.esc); por('niquel', l.continental ? 0.4 * a.pq : 0); por('niquel', 0.3 * nodulos);
  por('cobalto', 0.5 * ultramafica * tropical); por('cobalto', a.rift * (a.sed ? 0.6 : 0.3)); por('cobalto', l.continental ? 0 : 0.4 * a.pq); por('cobalto', 0.3 * nodulos);
  por('cromo', 0.8 * a.sut); por('cromo', 0.4 * a.esc);
  por('platina', 0.5 * a.esc); por('platina', 0.3 * a.sut);
  por('aluminio', l.continental ? tropical * (1 - degrau(M.bauxitaAltura, 2 * M.bauxitaAltura, l.altura)) : 0);
  por('manganes', 0.4 * a.esc); por('manganes', 0.6 * nodulos);
  por('titanio', 0.5 * praia);
  por('uranio', 0.4 * a.esc); por('uranio', l.continental ? 0.4 * seco : 0);
  por('litio', l.continental && a.terra ? 0.8 * a.arid * limitar(l.arco / 0.2, 0, 1) : 0); por('litio', 0.4 * a.choque);
  por('terrasRaras', 0.6 * a.rift); por('terrasRaras', 0.3 * a.esc); por('terrasRaras', 0.2 * praia);
  if (rochaDe(l) === rocha('granito') && l.media >= M.argilaIonica && l.umidade >= 1) por('terrasRaras', 0.4);
  if (l.vida) por('grafite', 0.5 * Math.max(a.choque >= M.gnaisse ? 1 : 0, a.esc > 0 ? 1 : 0));
  por('sal', seco); por('gipsita', 0.9 * seco); por('potassio', 0.7 * muitoSeco);
  if (l.vida && a.sed) {
    if (l.latitude < M.fosfatoLatitude) por('fosfato', 0.5);
    const carvao = l.continental && a.terra ? limitar((l.umidade - M.umidadeDoCarvao) / M.umidadeDoCarvao, 0, 0.8) : 0;
    por('carvao', carvao); por('petroleo', 0.5); por('gas', 0.5); por('gas', 0.6 * carvao);
  }
  return saida;
}

/** Chance de cada gema, de 0 a 1, na ordem de GEMAS. Regras e fontes na nota da etapa 2, seção 11. */
export function gemasDe(l: LugarDaCrosta, saida: Float32Array = new Float32Array(GEMAS.length)): Float32Array {
  const por = anotador(GEMAS, saida), a = ambiente(l);
  const pegmatito = Math.max(a.choque, 0.5 * a.esc), metamorfica = a.choque >= M.metamorfica ? a.choque : 0;
  por('diamante', 0.6 * a.esc);
  por('rubi', a.choque >= M.xisto ? 0.5 * a.choque : 0); por('rubi', 0.3 * a.alcalino);
  por('safira', 0.6 * a.alcalino); por('safira', 0.3 * a.choque);
  por('esmeralda', 0.6 * a.sut); por('esmeralda', 0.4 * metamorfica * (1 - degrau(M.xisto, M.gnaisse, a.choque)));
  por('aguaMarinha', 0.6 * pegmatito); por('turmalina', 0.7 * pegmatito); por('topazio', 0.5 * pegmatito);
  por('jade', 0.6 * a.sut);
  if (l.continental && a.sed && a.terra) por('opala', 0.5 * a.arid);
  por('opala', 0.2 * a.arco);
  por('ametista', l.continental ? 0.6 * Math.max(a.pq >= 1 ? 1 : 0, a.rift) : 0);
  if (a.terra) por('turquesa', 0.7 * a.arco * a.arid);
  por('peridoto', 0.5 * a.alcalino); por('peridoto', 0.3 * a.sut);
  por('granada', 0.5 * metamorfica); por('granada', 0.3 * a.esc);
  if (l.vida && l.continental && a.sed && Math.abs(l.costa) < M.costaDoAmbar && l.umidade >= M.umidadeDoAmbar) por('ambar', 0.4);
  return saida;
}
