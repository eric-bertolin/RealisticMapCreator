/**
 * Mapas do que o terreno oferece: solo, fertilidade e produtividade na grade fina; rocha, minerais e gemas na grade
 * média. A exportação e a aba Recursos do planeta usam este mesmo cálculo. Nada aqui depende da tela.
 */
import { BIOMA_DO_CLIMA, CLIMAS, LISTA_DE_BIOMAS, type SiglaDoClima } from './climas';
import { DIAS_DO_MES, evaporacaoDoAno } from './clima';
import { CLIMA, MONTANHAS, RAIO_DA_TERRA_KM, SOLO } from './constantes';
import { limitar } from './esfera';
import { celulaNaGradeMenor, comMoldura, criarAmostra, ler, localizar, tabelas, totalDeCelulas } from './grade';
import {
  FERTILIDADE, GEMAS, MINERAIS, ROCHAS, faixasDasPlacas, gemasDe, mineraisDe, produtividade, rochaDe, soloDe, type LugarDaCrosta,
} from './recursos';
import type { Tarefa } from './tarefa';

export const BIOMAS = ['', ...LISTA_DE_BIOMAS] as const;

export interface PedidoDeRecursos {
  /** Em relação à Terra. */
  raio: number;
  gravidade: number;
  /** O planeta permite vida: sem ela, não há carvão, petróleo, calcário, vasas nem âmbar. */
  vida: boolean;
  /** Grade fina, com moldura: altura e profundidade do lago, dois números por ponto. */
  /** `esteril`: a cor sem vida, com moldura; o quarto número é o bioma forçado no God Mode (255 é o calculado). */
  fino: { n: number; superficie: Float32Array; drenagem: Float32Array; climaComMoldura: Uint8Array; esteril?: Uint8Array };
  /** Grade do clima: 12 meses de temperatura ao nível do mar (°C) e chuva (mm por dia). */
  clima: { temperatura: Float32Array; chuva: Float32Array };
  /** Grade média. `campos` com moldura, como em `nucleo/campos.ts`. */
  crosta: {
    n: number; costa: Float32Array; limite: Float32Array; sobe: Float32Array; colide: Float32Array; largo: Float32Array; abre: Float32Array;
    historia: { serra: Float32Array; gasto: Float32Array } | null;
    /** Vulcões e crateras: direção, raio em km e altura em m, 5 números cada. */
    marcos: Float32Array;
    idade: Uint8Array; continentes: Uint8Array;
  };
}

export interface Recursos {
  /** Lado da grade fina e da média. */
  n: number; mn: number;
  kmPorCelula: number; kmMedio: number;
  // Grade fina, sem moldura.
  fundo: Float32Array; lago: Float32Array; nivel: Float32Array; climaFino: Uint8Array;
  media: Float32Array; chuva: Float32Array;
  solo: Uint8Array; fertilidade: Uint8Array; npp: Float32Array; bioma: Uint8Array; forcado: Uint8Array;
  // Grade média, sem moldura.
  alturaMedia: Float32Array; nivelMedio: Float32Array; costa: Float32Array;
  rocha: Uint8Array; minerais: Float32Array[]; gemas: Float32Array[];
}

/** Calcula os recursos. Avança de 0 a 1. */
export function* calcularRecursos(p: PedidoDeRecursos): Tarefa<Recursos> {
  // --- Grade fina: solo, fertilidade e produtividade ---
  const { n } = p.fino, total = totalDeCelulas(n);
  const fundo = semMoldura(p.fino.superficie, n, 2, 0), lago = semMoldura(p.fino.superficie, n, 2, 1);
  const nivel = fundo.map((h, k) => h + lago[k]!), climaFino = semMoldura(p.fino.climaComMoldura, n, 4, 3, Uint8Array);
  const forcadoFino = p.fino.esteril ? semMoldura(p.fino.esteril, n, 4, 3, Uint8Array) : null, forcado = new Uint8Array(total);
  yield 0.05;
  const lugarDoClima = criarLeitorDoClima(p);
  const media = new Float32Array(total), chuva = new Float32Array(total), umidade = new Float32Array(total);
  const dir = tabelas.direcoes(n);
  for (let k = 0; k < total; k++) {
    if (nivel[k]! <= 0) continue;
    lugarDoClima(dir[3 * k]!, dir[3 * k + 1]!, dir[3 * k + 2]!, nivel[k]!);
    media[k] = lugarDoClima.media; chuva[k] = lugarDoClima.chuva; umidade[k] = lugarDoClima.umidade;
    if ((k & 0x3ffff) === 0) yield 0.05 + (0.4 * k) / total;
  }
  const kmPorCelula = (Math.PI / 2) * RAIO_DA_TERRA_KM * p.raio / n, vulcao = vulcoesNoFino(p, n), mn = p.crosta.n;
  // O desnível é medido na grade média, a mesma usada para calibrar os solos com a Terra.
  const alturaMedia = reduzirPara(fundo, n, mn), nivelMedio = reduzirPara(nivel, n, mn), vizMedia = tabelas.vizinhas(mn);
  const desnivelMedio = new Float32Array(totalDeCelulas(mn)), kmMedio = (kmPorCelula * n) / mn;
  for (let k = 0; k < desnivelMedio.length; k++)
    for (let v = 0; v < 4; v++) desnivelMedio[k] = Math.max(desnivelMedio[k]!, Math.abs(nivelMedio[k]! - nivelMedio[vizMedia[4 * k + v]!]!) / kmMedio);
  const solo = new Uint8Array(total), fertilidade = new Uint8Array(total), npp = new Float32Array(total), bioma = new Uint8Array(total);
  for (let k = 0; k < total; k++) {
    const c = climaFino[k]!;
    if (nivel[k]! <= 0 || !c) continue;
    const b = forcadoFino?.[k] ?? 255;
    // O bioma forçado no God Mode vale como dado, e fica marcado.
    if (b < LISTA_DE_BIOMAS.length) { bioma[k] = b + 1; forcado[k] = 1; }
    else bioma[k] = BIOMAS.indexOf(BIOMA_DO_CLIMA[CLIMAS[c] as SiglaDoClima]);
    if (lago[k]! > 0) continue; // dentro do lago não há solo
    const s = (solo[k] = soloDe({
      clima: c, media: media[k]!, chuva: chuva[k]!, umidade: umidade[k]!, altura: nivel[k]!, desnivel: desnivelMedio[celulaNaGradeMenor(k, n, mn)]!,
      vulcao: vulcao[k]!, drenagem: p.fino.drenagem[k]!,
    }));
    fertilidade[k] = FERTILIDADE[s]!;
    npp[k] = CLIMAS[c] === 'EF' ? 0 : produtividade(media[k]!, chuva[k]!);
  }
  yield 0.6;

  // --- Grade média: rocha, minerais e gemas ---
  const c = p.crosta, mt = totalDeCelulas(mn);
  const interior = (campo: Float32Array) => semMoldura(campo, mn);
  const costa = interior(c.costa), limite = interior(c.limite), sobe = interior(c.sobe), colide = interior(c.colide), largo = interior(c.largo), abre = interior(c.abre);
  const serra = c.historia && interior(c.historia.serra), gasto = c.historia && interior(c.historia.gasto);
  const pontoQuente = pertoDeVulcoes(c.marcos, mn, p.raio, SOLO.pertoDoVulcao);
  const rocha = new Uint8Array(mt), minerais = MINERAIS.map(() => new Float32Array(mt)), gemas = GEMAS.map(() => new Float32Array(mt));
  const chances = new Float32Array(MINERAIS.length), dasGemas = new Float32Array(GEMAS.length);
  const dirMedia = tabelas.direcoes(mn);
  for (let k = 0; k < mt; k++) {
    const y = dirMedia[3 * k + 1]!;
    lugarDoClima(dirMedia[3 * k]!, y, dirMedia[3 * k + 2]!, Math.max(0, nivelMedio[k]!));
    const l: LugarDaCrosta = {
      continental: c.continentes[k] === 1, altura: alturaMedia[k]!, costa: costa[k]!, limite: limite[k]!,
      ...faixasDasPlacas(limite[k]!, sobe[k]!, colide[k]!, largo[k]!, abre[k]!), pontoQuente: pontoQuente[k]!,
      umidade: lugarDoClima.umidade, media: lugarDoClima.media, chuva: lugarDoClima.chuva,
      latitude: Math.abs(Math.asin(limitar(y, -1, 1))) * (180 / Math.PI), idade: c.idade[k]!, vida: p.vida,
      serraGasta: serra && gasto ? limitar(gasto[k]!, 0, 1) * limitar(serra[k]! / MONTANHAS.antigas, 0, 1) : 0,
    };
    rocha[k] = rochaDe(l);
    mineraisDe(l, chances);
    gemasDe(l, dasGemas);
    for (let m = 0; m < MINERAIS.length; m++) minerais[m]![k] = chances[m]!;
    for (let g = 0; g < GEMAS.length; g++) gemas[g]![k] = dasGemas[g]!;
    if ((k & 0x1fff) === 0) yield 0.6 + (0.4 * k) / mt;
  }
  yield 1;
  return {
    n, mn, kmPorCelula, kmMedio, fundo, lago, nivel, climaFino, media, chuva, solo, fertilidade, npp, bioma, forcado,
    alturaMedia, nivelMedio, costa, rocha, minerais, gemas,
  };
}

// --- Para a tela ---

/** Recursos prontos para o globo: cada mapa com moldura de uma célula, em bytes, e o resumo de cada item. */
export interface RecursosParaTela {
  n: number; mn: number;
  /** Grade fina com moldura: solo; fertilidade e produtividade de 0 a 255 (100 de fertilidade; 3000 g/m²/ano). */
  solo: Uint8Array; fertilidade: Uint8Array; produtividade: Uint8Array;
  /** Grade média com moldura: rocha; minerais e gemas empilhados, um mapa depois do outro, com a chance de 0 a 255. */
  rocha: Uint8Array; minerais: Uint8Array; gemas: Uint8Array;
  resumo: ResumoDosRecursos;
}

export interface ResumoDosRecursos {
  /** Parte da superfície de cada rocha, na ordem de ROCHAS. */
  rochas: number[];
  /** Parte da terra de cada solo, na ordem de SOLOS. */
  solos: number[];
  /** Parte da superfície com chance boa (acima de `CHANCE_BOA`) e a maior chance, de cada mineral e gema. */
  minerais: { parte: number; maior: number }[];
  gemas: { parte: number; maior: number }[];
  /** Médias na terra sem gelo. */
  fertilidade: number; produtividade: number;
}

/** Chance a partir da qual um lugar conta como bom para um minério, no resumo. Escolha. */
export const CHANCE_BOA = 0.4;
export const PRODUTIVIDADE_NA_TELA = 3000;

export function paraTela(r: Recursos): RecursosParaTela {
  const comMolduraEmBytes = (campo: ArrayLike<number>, n: number, escala: number) =>
    Uint8Array.from(comMoldura(Float32Array.from(campo), n), (v) => Math.round(limitar(v * escala, 0, 255)));
  const pilha = (campos: Float32Array[]) => {
    const m = 6 * (r.mn + 2) ** 2, saida = new Uint8Array(m * campos.length);
    campos.forEach((c, i) => saida.set(comMolduraEmBytes(c, r.mn, 255), i * m));
    return saida;
  };
  const mt = r.rocha.length, resumir = (campos: Float32Array[]) => campos.map((c) => {
    let boas = 0, maior = 0;
    for (const v of c) { if (v >= CHANCE_BOA) boas++; if (v > maior) maior = v; }
    return { parte: boas / mt, maior };
  });
  const rochas = ROCHAS.map(() => 0);
  for (const v of r.rocha) rochas[v]! += 1 / mt;
  const solos = new Array<number>(FERTILIDADE.length).fill(0);
  let terra = 0, fert = 0, npp = 0;
  for (let k = 0; k < r.solo.length; k++) {
    const s = r.solo[k]!;
    if (!s) continue;
    solos[s]! += 1;
    terra++; fert += r.fertilidade[k]!; npp += r.npp[k]!;
  }
  return {
    n: r.n, mn: r.mn,
    solo: comMolduraEmBytes(r.solo, r.n, 1), fertilidade: comMolduraEmBytes(r.fertilidade, r.n, 2.55),
    produtividade: comMolduraEmBytes(r.npp, r.n, 255 / PRODUTIVIDADE_NA_TELA),
    rocha: comMolduraEmBytes(r.rocha, r.mn, 1), minerais: pilha(r.minerais), gemas: pilha(r.gemas),
    resumo: {
      rochas, solos: solos.map((v) => (terra ? v / terra : 0)), minerais: resumir(r.minerais), gemas: resumir(r.gemas),
      fertilidade: terra ? fert / terra : 0, produtividade: terra ? npp / terra : 0,
    },
  };
}

// --- Ajudantes, também usados pela exportação ---

type Lista = Float32Array | Uint8Array;

export function semMoldura<T extends Lista = Float32Array>(
  campo: ArrayLike<number>, n: number, partes = 1, parte = 0, Classe: new (t: number) => T = Float32Array as never,
): T {
  const m = n + 2, saida = new Classe(totalDeCelulas(n));
  for (let face = 0, k = 0; face < 6; face++)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++, k++) saida[k] = campo[partes * (face * m * m + (j + 1) * m + i + 1) + parte]!;
  return saida;
}

function reduzirPara(campo: Float32Array, de: number, para: number): Float32Array {
  const saida = new Float32Array(totalDeCelulas(para)), razao = de / para, porCelula = razao * razao;
  for (let k = 0; k < campo.length; k++) {
    const face = Math.floor(k / (de * de)), resto = k - face * de * de, j = Math.floor(resto / de), i = resto - j * de;
    saida[face * para * para + Math.floor(j / razao) * para + Math.floor(i / razao)]! += campo[k]! / porCelula;
  }
  return saida;
}

interface LeitorDoClima {
  (x: number, y: number, z: number, altura: number): void;
  media: number; chuva: number; umidade: number;
}

/** Média do ano, chuva e umidade em um lugar, com a temperatura caindo com a altitude, como em `superficie.ts`. */
function criarLeitorDoClima(p: Pick<PedidoDeRecursos, 'clima' | 'gravidade'>): LeitorDoClima {
  const g = ladoDaGrade(p.clima.temperatura.length / 12), origem = totalDeCelulas(g);
  const meses = (campo: Float32Array) => Array.from({ length: 12 }, (_, m) => comMoldura(campo.subarray(m * origem, (m + 1) * origem), g));
  const temperatura = meses(p.clima.temperatura), chuva = meses(p.clima.chuva);
  const porMetro = (CLIMA.quedaPorKm * p.gravidade) / 1000, a = criarAmostra(), t = new Float64Array(12);
  const leitor = ((x: number, y: number, z: number, altura: number) => {
    localizar(g, x, y, z, a);
    let soma = 0, ano = 0;
    for (let m = 0; m < 12; m++) {
      t[m] = ler(temperatura[m]!, a) - porMetro * altura;
      soma += t[m]! / 12;
      ano += Math.max(0, ler(chuva[m]!, a)) * DIAS_DO_MES;
    }
    leitor.media = soma; leitor.chuva = ano; leitor.umidade = ano / Math.max(60, evaporacaoDoAno(t));
  }) as LeitorDoClima;
  leitor.media = leitor.chuva = leitor.umidade = 0;
  return leitor;
}

export const ladoDaGrade = (celulas: number): number => Math.round(Math.sqrt(celulas / 6));

/** 1 perto de vulcões (arco de placas ou ponto quente), 0 longe, na grade fina. */
function vulcoesNoFino(p: PedidoDeRecursos, n: number): Float32Array {
  const { crosta } = p, mn = crosta.n, total = totalDeCelulas(n), saida = new Float32Array(total), a = criarAmostra(), d = tabelas.direcoes(n);
  const perto = pertoDeVulcoes(crosta.marcos, n, p.raio, SOLO.pertoDoVulcao);
  for (let k = 0; k < total; k++) {
    localizar(mn, d[3 * k]!, d[3 * k + 1]!, d[3 * k + 2]!, a);
    const { arco } = faixasDasPlacas(ler(crosta.limite, a), ler(crosta.sobe, a), 0, 0, 0);
    saida[k] = arco >= SOLO.arcoVulcanico || perto[k]! >= 1 ? 1 : 0;
  }
  return saida;
}

/** De 0 a 1 em cada célula: 1 até `raios` vezes o raio de um vulcão (marco de altura positiva), caindo até o dobro disso. */
function pertoDeVulcoes(marcos: Float32Array, n: number, raio: number, raios: number): Float32Array {
  const total = totalDeCelulas(n), saida = new Float32Array(total), d = tabelas.direcoes(n), raioKm = RAIO_DA_TERRA_KM * raio;
  for (let m = 0; m + 4 < marcos.length; m += 5) {
    if (marcos[m + 4]! <= 0) continue;
    const alcance = (raios * marcos[m + 3]!) / raioKm, cosLonge = Math.cos(2 * alcance);
    for (let k = 0; k < total; k++) {
      const c = d[3 * k]! * marcos[m]! + d[3 * k + 1]! * marcos[m + 1]! + d[3 * k + 2]! * marcos[m + 2]!;
      if (c < cosLonge) continue;
      const angulo = Math.acos(Math.min(1, c));
      saida[k] = Math.max(saida[k]!, angulo <= alcance ? 1 : 1 - (angulo - alcance) / alcance);
    }
  }
  return saida;
}
