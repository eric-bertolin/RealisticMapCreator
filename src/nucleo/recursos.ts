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

/** O número da rocha é a posição na lista. */
export const ROCHAS = ['basaltoOceanico', 'vulcanica', 'metamorfica', 'escudoAntigo', 'sedimentar', 'granito'] as const;
export type Rocha = (typeof ROCHAS)[number];
const rocha = (nome: Rocha): number => ROCHAS.indexOf(nome);

export const MINERAIS = ['cobre', 'ouro', 'zinco', 'estanho', 'ferro', 'diamante', 'sal', 'carvao', 'petroleo'] as const;
export type Mineral = (typeof MINERAIS)[number];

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
}

export function rochaDe(l: LugarDaCrosta): number {
  if (l.arco >= M.vulcanica || l.pontoQuente >= 1) return rocha('vulcanica');
  if (!l.continental) return rocha('basaltoOceanico');
  if (l.choque >= M.metamorfica || l.serraGasta >= M.metamorfica) return rocha('metamorfica');
  if (escudo(l)) return rocha('escudoAntigo');
  if (bacia(l)) return rocha('sedimentar');
  return rocha('granito');
}

const escudo = (l: LugarDaCrosta): boolean => l.continental && l.limite > M.escudoLimite && l.costa > M.escudoCosta && l.choque < 0.1;
const bacia = (l: LugarDaCrosta): boolean =>
  l.continental && l.altura > M.baciaBaixa && l.altura < M.baciaAlta && Math.abs(l.costa) < M.baciaCosta && l.arco < M.vulcanica;

/**
 * Chance de cada mineral, de 0 a 1, na ordem de MINERAIS. `vida`: houve vida, sem a qual não há carvão nem petróleo.
 * Arcos de vulcões dão cobre e ouro; dorsais, cobre e zinco; choques de continentes, ouro e estanho;
 * escudos antigos, ferro, ouro e diamante; bacias rasas, sal, carvão e petróleo.
 */
export function mineraisDe(l: LugarDaCrosta, vida: boolean, saida: Float32Array = new Float32Array(MINERAIS.length)): Float32Array {
  saida.fill(0);
  const por = (m: Mineral, chance: number) => {
    const k = MINERAIS.indexOf(m);
    saida[k] = Math.max(saida[k]!, limitar(chance, 0, 1) * M.maxima);
  };
  const arco = Math.max(l.arco, 0.6 * Math.min(1, l.pontoQuente));
  por('cobre', arco); por('ouro', 0.6 * arco);
  if (!l.continental) { por('cobre', 0.7 * l.dorsal); por('zinco', l.dorsal); }
  const choque = Math.max(l.choque, l.serraGasta);
  if (l.continental) { por('ouro', choque); por('estanho', 0.7 * choque); }
  if (escudo(l)) {
    const quanto = limitar((l.limite - M.escudoLimite) / M.escudoLimite, 0.3, 1);
    por('ferro', quanto); por('ouro', 0.5 * quanto); por('diamante', 0.6 * quanto);
  }
  if (bacia(l) || (!l.continental && l.altura > M.baciaBaixa)) {
    por('sal', limitar((M.secaDoSal - l.umidade) / M.secaDoSal, 0, 1));
    if (vida) {
      por('carvao', l.continental && l.altura > 0 ? limitar((l.umidade - M.umidadeDoCarvao) / M.umidadeDoCarvao, 0, 0.8) : 0);
      por('petroleo', 0.5);
    }
  }
  return saida;
}
