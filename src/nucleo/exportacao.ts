/**
 * Exportação do planeta para outros programas: um zip com `planeta.json`, mapas em
 * números puros (na grade do programa e em latitude e longitude), o histórico e
 * imagens PNG. Nada aqui depende da tela; as imagens com as cores do globo chegam prontas.
 *
 * Todos os números vão em little-endian, sem cabeçalho. O `planeta.json` descreve cada arquivo.
 */
import { strToU8, zipSync } from 'fflate';
import { BIOMA_DO_CLIMA, CLIMAS, LISTA_DE_BIOMAS, type SiglaDoClima } from './climas';
import { DIAS_DO_MES, evaporacaoDoAno } from './clima';
import { CLIMA, GELO, MONTANHAS, RAIO_DA_TERRA_KM, SOLO } from './constantes';
import { degrau, lesteNorte, limitar } from './esfera';
import { celulaDaDirecao, celulaNaGradeMenor, comMoldura, criarAmostra, ler, localizar, tabelas, totalDeCelulas, type Vetor } from './grade';
import { fazerPng } from './png';
import {
  FERTILIDADE, MINERAIS, ROCHAS, SOLOS, faixasDasPlacas, mineraisDe, produtividade, rochaDe, soloDe, type LugarDaCrosta,
} from './recursos';
import type { Tarefa } from './tarefa';

/** Versão do formato da exportação. Mudar o que vai nos arquivos exige aumentar. */
export const VERSAO_DA_EXPORTACAO = 3;
/** Mapas mensais e do histórico em latitude e longitude: 1° por pixel, mais fino que a grade de onde vêm. */
export const LATLON_PEQUENO = { largura: 360, altura: 180 } as const;
export const LARGURAS_DA_EXPORTACAO = [512, 1024, 2048] as const;

export const BIOMAS = ['', ...LISTA_DE_BIOMAS] as const;

/** Uma foto da linha do tempo, já aberta: crosta e placas na grade média. */
export interface FotoParaExportar {
  momentoMa: number;
  continentes: Uint8Array;
  placas: Uint8Array | null;
  /** Resumo do momento, como no save. */
  resumo: unknown;
  giros: readonly Vetor[];
}

export interface ImagemPronta { nome: string; largura: number; altura: number; rgba: Uint8Array }

export interface PedidoDeExportacao {
  /** O que vai no topo do `planeta.json`: planeta, ar, luz, estrela, vizinhos, marés. Já em unidades do arquivo. */
  geral: Record<string, unknown>;
  /** Descrição de cada arquivo e o texto do LEIA-ME, no idioma do programa. */
  textos: { descricoes: Record<string, string>; leiaMe: string };
  /** Largura dos mapas grandes em latitude e longitude. A altura é a metade. */
  largura: number;
  /** Em relação à Terra. */
  raio: number;
  gravidade: number;
  /** O planeta permite vida: sem ela, não há carvão nem petróleo. */
  vida: boolean;
  /** Grade fina, com moldura: altura e profundidade do lago, dois números por ponto. */
  /** `esteril`: a cor sem vida, com moldura; o quarto número é o bioma forçado no God Mode (255 é o calculado). */
  fino: { n: number; superficie: Float32Array; drenagem: Float32Array; climaComMoldura: Uint8Array; esteril?: Uint8Array };
  /** Grade do clima: 12 meses de temperatura ao nível do mar (°C) e chuva (mm por dia); vento (12 meses) e corrente com 3 números por célula. */
  clima: { temperatura: Float32Array; chuva: Float32Array; vento: Float32Array; corrente: Float32Array };
  /** Grade média com moldura, em números de 16 bits com vírgula: temperatura ao nível do mar, chuva do mês e furacão; 12 meses e a média. */
  mensal: Uint16Array;
  /** Grade média. `campos` com moldura, como em `nucleo/campos.ts`. */
  crosta: {
    n: number; costa: Float32Array; limite: Float32Array; sobe: Float32Array; colide: Float32Array; largo: Float32Array; abre: Float32Array;
    historia: { serra: Float32Array; gasto: Float32Array } | null;
    /** Vulcões e crateras: direção, raio em km e altura em m, 5 números cada. */
    marcos: Float32Array;
    idade: Uint8Array; continentes: Uint8Array; placas: Uint8Array | null;
  };
  momentoMa: number;
  historia: FotoParaExportar[];
  imagens: ImagemPronta[];
  /** Cores das imagens de solo e rocha, em #rrggbb, na ordem das listas. */
  cores: { solo: readonly string[]; rocha: readonly string[] };
}

type Tipo = 'uint8' | 'uint16' | 'int16' | 'float32';
interface Descricao {
  caminho: string; descricao: string; tipo: Tipo; unidade?: string; escala?: number;
  grade: 'programa' | 'latlon'; n?: number; largura?: number; altura?: number;
  /** Mapas empilhados: meses, ou componentes de um vetor. */
  camadas?: number; ordemDasCamadas?: string; legenda?: string; semDado?: number;
}

const MESES = 13;

export function* exportarPlaneta(p: PedidoDeExportacao): Tarefa<Uint8Array> {
  const arquivos: Record<string, Uint8Array> = {}, lista: Descricao[] = [];
  const { largura } = p, altura = largura / 2;
  const guardar = (d: Omit<Descricao, 'descricao'>, dados: ArrayBufferView) => {
    arquivos[d.caminho] = new Uint8Array(dados.buffer, dados.byteOffset, dados.byteLength);
    lista.push({ ...d, descricao: p.textos.descricoes[nomeDe(d.caminho)] ?? '' });
  };
  // Dois tamanhos de latitude e longitude: o escolhido e o pequeno.
  const grande = direcoesLatLon(largura, altura), pequeno = direcoesLatLon(LATLON_PEQUENO.largura, LATLON_PEQUENO.altura);
  const ambos = (nome: string, campo: Float32Array | Uint8Array, n: number, tipo: Tipo, extra: Partial<Descricao>, suave: boolean, latlon = grande, pasta = '') => {
    guardar({ caminho: `${pasta}grade/${nome}.bin`, tipo, grade: 'programa', n, ...extra }, converter(campo, tipo, extra.escala));
    const plano = suave ? latLonSuave(Float32Array.from(campo), n, latlon) : latLonDireto(campo, n, latlon);
    const { largura: l, altura: a } = latlon;
    guardar({ caminho: `${pasta}latlon/${nome}.bin`, tipo, grade: 'latlon', largura: l, altura: a, ...extra }, converter(plano, tipo, extra.escala));
    return plano;
  };

  // --- Grade fina: relevo, clima, solo e produtividade ---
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
    if ((k & 0x3ffff) === 0) yield 0.05 + (0.2 * k) / total;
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
  yield 0.3;

  ambos('altura', fundo, n, 'float32', { unidade: 'm' }, true);
  ambos('lago', lago, n, 'float32', { unidade: 'm' }, true);
  ambos('drenagem', p.fino.drenagem, n, 'float32', { unidade: 'km²' }, true);
  ambos('clima', climaFino, n, 'uint8', { legenda: 'clima' }, false);
  ambos('bioma', bioma, n, 'uint8', { legenda: 'bioma' }, false);
  ambos('biomaForcado', forcado, n, 'uint8', { unidade: '0 ou 1' }, false);
  ambos('solo', solo, n, 'uint8', { legenda: 'solo' }, false);
  ambos('fertilidade', fertilidade, n, 'uint8', { unidade: '0 a 100' }, false);
  const nppPlano = ambos('produtividade', npp, n, 'uint16', { unidade: 'g/m²/ano' }, true);
  ambos('temperaturaMediaDoAno', media, n, 'int16', { unidade: '°C', escala: 0.1 }, true);
  ambos('chuvaDoAno', chuva, n, 'uint16', { unidade: 'mm' }, true);
  yield 0.45;

  // --- Grade média: rocha, minérios, placas e distância da costa ---
  const c = p.crosta, mt = totalDeCelulas(mn);
  const interior = (campo: Float32Array) => semMoldura(campo, mn);
  const costa = interior(c.costa), limite = interior(c.limite), sobe = interior(c.sobe), colide = interior(c.colide), largo = interior(c.largo), abre = interior(c.abre);
  const serra = c.historia && interior(c.historia.serra), gasto = c.historia && interior(c.historia.gasto);
  const pontoQuente = pertoDeVulcoes(c.marcos, mn, p.raio, SOLO.pertoDoVulcao);
  const rocha = new Uint8Array(mt), minerais = MINERAIS.map(() => new Float32Array(mt)), chances = new Float32Array(MINERAIS.length);
  const dirMedia = tabelas.direcoes(mn);
  for (let k = 0; k < mt; k++) {
    lugarDoClima(dirMedia[3 * k]!, dirMedia[3 * k + 1]!, dirMedia[3 * k + 2]!, Math.max(0, nivelMedio[k]!));
    const l: LugarDaCrosta = {
      continental: c.continentes[k] === 1, altura: alturaMedia[k]!, costa: costa[k]!, limite: limite[k]!,
      ...faixasDasPlacas(limite[k]!, sobe[k]!, colide[k]!, largo[k]!, abre[k]!), pontoQuente: pontoQuente[k]!, umidade: lugarDoClima.umidade,
      serraGasta: serra && gasto ? limitar(gasto[k]!, 0, 1) * limitar(serra[k]! / MONTANHAS.antigas, 0, 1) : 0,
    };
    rocha[k] = rochaDe(l);
    mineraisDe(l, p.vida, chances);
    for (let m = 0; m < MINERAIS.length; m++) minerais[m]![k] = chances[m]!;
  }
  ambos('rocha', rocha, mn, 'uint8', { legenda: 'rocha' }, false);
  MINERAIS.forEach((nome, m) => ambos(`minerios/${nome}`, minerais[m]!, mn, 'uint8', { unidade: 'chance', escala: 1 / 255 }, true));
  ambos('distanciaDaCosta', costa, mn, 'float32', { unidade: 'km' }, true);
  ambos('crosta', c.continentes, mn, 'uint8', { legenda: 'crosta' }, false);
  ambos('idadeDoFundoDoMar', c.idade, mn, 'uint8', { unidade: 'milhões de anos' }, false);
  if (c.placas) ambos('placa', c.placas, mn, 'uint8', {}, false);
  yield 0.6;

  // --- Mapas mensais, na grade média: 12 meses e a média do ano ---
  const meses = mensais(p, nivelMedio, mn);
  const mes = (nome: string, campos: Float32Array[], tipo: Tipo, extra: Partial<Descricao>, suave = true) => {
    const plano = campos.map((m) => (suave ? latLonSuave(m, mn, pequeno) : latLonDireto(m, mn, pequeno)));
    const todos = { camadas: campos.length, ordemDasCamadas: campos.length === MESES ? 'meses' : 'componentes', ...extra };
    guardar({ caminho: `grade/mensal/${nome}.bin`, tipo, grade: 'programa', n: mn, ...todos }, converter(juntar(campos), tipo, extra.escala));
    guardar({ caminho: `latlon/mensal/${nome}.bin`, tipo, grade: 'latlon', ...LATLON_PEQUENO, ...todos }, converter(juntar(plano), tipo, extra.escala));
  };
  mes('temperatura', meses.temperatura, 'int16', { unidade: '°C', escala: 0.1 });
  mes('chuva', meses.chuva, 'uint16', { unidade: 'mm/mês' });
  mes('ventoLeste', meses.ventoLeste, 'int16', { unidade: 'm/s', escala: 0.01 });
  mes('ventoNorte', meses.ventoNorte, 'int16', { unidade: 'm/s', escala: 0.01 });
  mes('gelo', meses.gelo, 'uint8', { unidade: '0 a 1', escala: 1 / 255 });
  mes('furacao', meses.furacao, 'uint8', { unidade: '0 a 1', escala: 1 / 255 });
  mes('corrente', [meses.correnteLeste, meses.correnteNorte], 'int16', { unidade: 'm/s', escala: 0.001, ordemDasCamadas: 'leste, norte' });
  yield 0.75;

  // --- Histórico: onde estavam os continentes e as placas ---
  const historia = p.historia.map((f) => {
    const pasta = `historia/${String(f.momentoMa).padStart(5, '0')}Ma/`;
    ambos('crosta', f.continentes, mn, 'uint8', { legenda: 'crosta' }, false, pequeno, pasta);
    if (f.placas) ambos('placa', f.placas, mn, 'uint8', {}, false, pequeno, pasta);
    return { momentoMa: f.momentoMa, pasta, resumo: f.resumo, giros: f.giros };
  });
  yield 0.85;

  // --- Imagens ---
  const png = (nome: string, l: number, a: number, pixels: Uint8Array | Uint16Array, tipo: Parameters<typeof fazerPng>[3]) => {
    arquivos[`imagens/${nome}.png`] = fazerPng(l, a, pixels, tipo);
    lista.push({ caminho: `imagens/${nome}.png`, descricao: p.textos.descricoes[`imagens/${nome}`] ?? '', tipo: 'uint8', grade: 'latlon', largura: l, altura: a });
  };
  for (const i of p.imagens) png(i.nome, i.largura, i.altura, i.rgba, 'rgba');
  const alturaPlana = latLonSuave(fundo, n, grande);
  let menor = Infinity, maior = -Infinity;
  for (const h of alturaPlana) { if (h < menor) menor = h; if (h > maior) maior = h; }
  const passo = Math.max(1e-6, maior - menor);
  png('mapaDeAltura', largura, altura, Uint16Array.from(alturaPlana, (h) => Math.round(((h - menor) / passo) * 65535)), 'cinza16');
  png('solo', largura, altura, colorir(latLonDireto(solo, n, grande), p.cores.solo), 'rgba');
  png('rocha', largura, altura, colorir(latLonDireto(rocha, mn, grande), p.cores.rocha), 'rgba');
  png('produtividade', largura, altura, Uint8Array.from(nppPlano, (v) => Math.round(limitar(v / 3000, 0, 1) * 255)), 'cinza8');
  yield 0.95;

  const json = {
    formato: 'realistic-map-creator/planeta', versao: VERSAO_DA_EXPORTACAO, criadoEm: new Date().toISOString(),
    momentoMa: p.momentoMa, ...p.geral,
    grades: {
      programa: {
        descricao: 'cubo projetado na esfera (equiangular), 6 faces de n × n; célula (face, i, j) no índice face·n² + j·n + i; eixo dos polos em +Y',
        faces: [
          { normal: [1, 0, 0], i: [0, 1, 0], j: [0, 0, 1] }, { normal: [-1, 0, 0], i: [0, 0, 1], j: [0, 1, 0] },
          { normal: [0, 1, 0], i: [0, 0, 1], j: [1, 0, 0] }, { normal: [0, -1, 0], i: [1, 0, 0], j: [0, 0, 1] },
          { normal: [0, 0, 1], i: [1, 0, 0], j: [0, 1, 0] }, { normal: [0, 0, -1], i: [0, 1, 0], j: [1, 0, 0] },
        ],
        centroDaCelula: 'a = tan((2(i + 0,5)/n − 1)·π/4), b = tan((2(j + 0,5)/n − 1)·π/4); direção = normalizar(normal + a·i + b·j)',
        kmPorCelula: { [n]: kmPorCelula, [mn]: kmMedio },
      },
      latlon: {
        descricao: 'equirretangular; linha 0 no polo norte; coluna 0 em −180°; centro do pixel em (x + 0,5, y + 0,5)',
        direcao: 'latitude = asin(y), longitude = atan2(−z, x), com a direção (x, y, z) da grade do programa',
      },
    },
    legendas: {
      clima: CLIMAS.map((s, i) => [i, s || 'mar']), bioma: BIOMAS.map((s, i) => [i, s || 'mar']),
      solo: SOLOS.map((s, i) => [i, s || 'água', FERTILIDADE[i]]), rocha: ROCHAS.map((s, i) => [i, s]),
      crosta: [[0, 'oceânica'], [1, 'continental']], minerios: MINERAIS,
    },
    mapaDeAltura: { menor, maior, unidade: 'm', descricao: '0 = menor, 65535 = maior, em escala linear' },
    arquivos: lista, historia,
  };
  arquivos['planeta.json'] = strToU8(JSON.stringify(json, null, 1));
  arquivos['LEIA-ME.txt'] = strToU8(p.textos.leiaMe);
  return zipSync(arquivos, { level: 6 });
}

/** Nome usado nas descrições: o caminho sem pasta da grade nem extensão. */
const nomeDe = (caminho: string): string =>
  caminho.replace(/^historia\/\d+Ma\//, 'historia/').replace(/(^|\/)(grade|latlon)\//, '$1').replace(/\.bin$/, '');

type Lista = Float32Array | Uint8Array;

function semMoldura<T extends Lista = Float32Array>(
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
function criarLeitorDoClima(p: PedidoDeExportacao): LeitorDoClima {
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

const ladoDaGrade = (celulas: number): number => Math.round(Math.sqrt(celulas / 6));

/** 1 perto de vulcões (arco de placas ou ponto quente), 0 longe, na grade fina. */
function vulcoesNoFino(p: PedidoDeExportacao, n: number): Float32Array {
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

const meio = new Uint32Array(1), numero = new Float32Array(meio.buffer);
/** Número de 16 bits com vírgula, como o programa guarda os mapas mensais da tela. */
function deMeio(h: number): number {
  const sinal = (h & 0x8000) << 16, e = (h >> 10) & 31, f = h & 0x3ff;
  if (!e) return 0;
  meio[0] = sinal | ((e + 112) << 23) | (f << 13);
  return numero[0]!;
}

function mensais(p: PedidoDeExportacao, nivelMedio: Float32Array, mn: number) {
  const m = mn + 2, lado = m * m, total = totalDeCelulas(mn), porMetro = (CLIMA.quedaPorKm * p.gravidade) / 1000;
  const lerMensal = (mes: number, parte: number): Float32Array => {
    const saida = new Float32Array(total);
    for (let face = 0, k = 0; face < 6; face++)
      for (let j = 0; j < mn; j++)
        for (let i = 0; i < mn; i++, k++)
          saida[k] = deMeio(p.mensal[4 * ((face * MESES + mes) * lado + (j + 1) * m + i + 1) + parte]!);
    return saida;
  };
  const temperatura: Float32Array[] = [], chuva: Float32Array[] = [], furacao: Float32Array[] = [], gelo: Float32Array[] = [];
  for (let mes = 0; mes < MESES; mes++) {
    temperatura.push(lerMensal(mes, 0).map((t, k) => t - porMetro * Math.max(0, nivelMedio[k]!)));
    chuva.push(lerMensal(mes, 1));
    furacao.push(lerMensal(mes, 2).map((v) => limitar(v, 0, 1)));
  }
  const chuvaMedia = chuva[MESES - 1]!;
  for (let mes = 0; mes < MESES; mes++)
    gelo.push(temperatura[mes]!.map((t, k) => nivelMedio[k]! > 0
      ? degrau(GELO.neveDe, GELO.neveAte, t) * degrau(GELO.chuvaDe, GELO.chuvaAte, chuvaMedia[k]!)
      : degrau(GELO.marDe, GELO.marAte, t)));
  const d = tabelas.direcoes(mn), base = (k: number): Vetor => [d[3 * k]!, d[3 * k + 1]!, d[3 * k + 2]!];
  const g = ladoDaGrade(p.clima.corrente.length / 3);
  /** Vetor 3D da grade do clima para leste e norte na grade média. */
  const separar = (campo: Float32Array): [Float32Array, Float32Array] => {
    const pronto = levarVetor(campo, g, mn), leste = new Float32Array(total), norte = new Float32Array(total);
    for (let k = 0; k < total; k++) {
      const { leste: l, norte: nn } = lesteNorte(base(k)), v = [pronto[3 * k]!, pronto[3 * k + 1]!, pronto[3 * k + 2]!];
      leste[k] = v[0]! * l[0] + v[1]! * l[1] + v[2]! * l[2];
      norte[k] = v[0]! * nn[0] + v[1]! * nn[1] + v[2]! * nn[2];
    }
    return [leste, norte];
  };
  const ventoLeste: Float32Array[] = [], ventoNorte: Float32Array[] = [];
  const somaL = new Float32Array(total), somaN = new Float32Array(total), gv = ladoDaGrade(p.clima.vento.length / 36), ov = totalDeCelulas(gv);
  for (let mes = 0; mes < 12; mes++) {
    const [l, nn] = separar(p.clima.vento.subarray(3 * mes * ov, 3 * (mes + 1) * ov));
    ventoLeste.push(l); ventoNorte.push(nn);
    for (let k = 0; k < total; k++) { somaL[k]! += l[k]! / 12; somaN[k]! += nn[k]! / 12; }
  }
  ventoLeste.push(somaL); ventoNorte.push(somaN);
  const [correnteLeste, correnteNorte] = separar(p.clima.corrente);
  return { temperatura, chuva, furacao, gelo, ventoLeste, ventoNorte, correnteLeste, correnteNorte };
}

/** Leva 3 números por célula para outra grade, com leitura suave. */
function levarVetor(campo: Float32Array, de: number, para: number): Float32Array {
  const origem = totalDeCelulas(de), total = totalDeCelulas(para), d = tabelas.direcoes(para), a = criarAmostra();
  const partes = [0, 1, 2].map((e) => comMoldura(Float32Array.from({ length: origem }, (_, k) => campo[3 * k + e]!), de));
  const saida = new Float32Array(3 * total);
  for (let k = 0; k < total; k++) {
    localizar(de, d[3 * k]!, d[3 * k + 1]!, d[3 * k + 2]!, a);
    for (let e = 0; e < 3; e++) saida[3 * k + e] = ler(partes[e]!, a);
  }
  return saida;
}

interface LatLon { largura: number; altura: number; direcoes: Float64Array }

function direcoesLatLon(largura: number, altura: number): LatLon {
  const direcoes = new Float64Array(3 * largura * altura);
  for (let y = 0, q = 0; y < altura; y++) {
    const lat = Math.PI / 2 - ((y + 0.5) / altura) * Math.PI, c = Math.cos(lat), s = Math.sin(lat);
    for (let x = 0; x < largura; x++, q += 3) {
      const lon = -Math.PI + ((x + 0.5) / largura) * 2 * Math.PI;
      direcoes[q] = c * Math.cos(lon); direcoes[q + 1] = s; direcoes[q + 2] = -c * Math.sin(lon);
    }
  }
  return { largura, altura, direcoes };
}

/** Para números que não se misturam, como códigos: o valor da célula que contém cada pixel. */
function latLonDireto(campo: ArrayLike<number>, n: number, { largura, altura, direcoes: d }: LatLon): Float32Array {
  const saida = new Float32Array(largura * altura);
  for (let q = 0; q < saida.length; q++) saida[q] = campo[celulaDaDirecao(n, d[3 * q]!, d[3 * q + 1]!, d[3 * q + 2]!)]!;
  return saida;
}

/** Para números contínuos: leitura suave, sem emendas entre as faces. */
function latLonSuave(campo: Float32Array, n: number, { largura, altura, direcoes: d }: LatLon): Float32Array {
  const pronto = comMoldura(campo, n), a = criarAmostra(), saida = new Float32Array(largura * altura);
  for (let q = 0; q < saida.length; q++) {
    localizar(n, d[3 * q]!, d[3 * q + 1]!, d[3 * q + 2]!, a);
    saida[q] = ler(pronto, a);
  }
  return saida;
}

function juntar(campos: Float32Array[]): Float32Array {
  const saida = new Float32Array(campos.reduce((s, c) => s + c.length, 0));
  let m = 0;
  for (const c of campos) { saida.set(c, m); m += c.length; }
  return saida;
}

/** Valor do arquivo = valor real / escala, arredondado e limitado ao tipo. */
function converter(campo: ArrayLike<number>, tipo: Tipo, escala = 1): ArrayBufferView {
  if (tipo === 'float32') return Float32Array.from(campo as ArrayLike<number>);
  const [Classe, menor, maior] = tipo === 'uint8' ? [Uint8Array, 0, 255] as const
    : tipo === 'uint16' ? [Uint16Array, 0, 65535] as const : [Int16Array, -32768, 32767] as const;
  const saida = new Classe(campo.length);
  for (let k = 0; k < campo.length; k++) saida[k] = Math.round(limitar(campo[k]! / escala, menor, maior));
  return saida;
}

function colorir(codigos: Float32Array, cores: readonly string[]): Uint8Array {
  const rgb = cores.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  const saida = new Uint8Array(4 * codigos.length);
  for (let q = 0; q < codigos.length; q++) {
    const c = rgb[codigos[q]!] ?? [0, 0, 0];
    saida[4 * q] = c[0]!; saida[4 * q + 1] = c[1]!; saida[4 * q + 2] = c[2]!; saida[4 * q + 3] = 255;
  }
  return saida;
}

