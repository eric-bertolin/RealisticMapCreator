/**
 * Exportação do planeta para outros programas: um zip com `planeta.json`, mapas em
 * números puros (na grade do programa e em latitude e longitude), o histórico e
 * imagens PNG. Nada aqui depende da tela; as imagens com as cores do globo chegam prontas.
 *
 * Todos os números vão em little-endian, sem cabeçalho. O `planeta.json` descreve cada arquivo.
 */
import { strToU8, zipSync } from 'fflate';
import { CLIMAS } from './climas';
import { CLIMA, GELO, RAIO_DA_TERRA_KM, RIOS } from './constantes';
import { degrau, lesteNorte, limitar } from './esfera';
import { celulaDaDirecao, comMoldura, criarAmostra, ler, localizar, tabelas, totalDeCelulas, type Vetor } from './grade';
import { BIOMAS, calcularRecursos, ladoDaGrade, type PedidoDeRecursos, type Recursos } from './mapaDeRecursos';
import { fazerPng, type TipoDeImagem } from './png';
import { FERTILIDADE, GEMAS, MINERAIS, ROCHAS, SOLOS } from './recursos';
import { NUMEROS_POR_TRECHO, areaDoRio } from './rios';
import type { Tarefa } from './tarefa';

/** Versão do formato da exportação. Mudar o que vai nos arquivos exige aumentar. */
export const VERSAO_DA_EXPORTACAO = 5;
/** Mapas mensais e do histórico em latitude e longitude: 1° por pixel, mais fino que a grade de onde vêm. */
export const LATLON_PEQUENO = { largura: 360, altura: 180 } as const;
export const LARGURAS_DA_EXPORTACAO = [512, 1024, 2048, 8192] as const;
/**
 * Largura máxima dos mapas em números. 2048 já é mais fino que a grade de onde vêm (512 células por face, ou 2048 na
 * volta do planeta): acima disso, só as imagens crescem, porque os números ocupariam alguns GB sem trazer nada novo.
 */
export const MAIOR_LARGURA_DOS_NUMEROS = 2048;
/** Códigos do mapa `agua`. */
export const AGUA = ['terra', 'mar', 'lago', 'rio'] as const;
const SEGUNDOS_NO_ANO = 365.25 * 86400;
/** Vazão média, em m³/s, de um ponto com esta área drenada (km² com o escoamento médio da Terra). */
export const vazaoDe = (drenagemKm2: number): number => (drenagemKm2 * 1e6 * (RIOS.escoamentoDaTerra / 1000)) / SEGUNDOS_NO_ANO;

export { BIOMAS };

/** Uma foto da linha do tempo, já aberta: crosta e placas na grade média. */
export interface FotoParaExportar {
  momentoMa: number;
  continentes: Uint8Array;
  placas: Uint8Array | null;
  /** Resumo do momento, como no save. */
  resumo: unknown;
  giros: readonly Vetor[];
}

/** Imagem já em PNG. */
export interface ImagemPronta { nome: string; largura: number; altura: number; png: Uint8Array }

export interface PedidoDeExportacao extends PedidoDeRecursos {
  /** O que vai no topo do `planeta.json`: planeta, ar, luz, estrela, vizinhos, marés. Já em unidades do arquivo. */
  geral: Record<string, unknown>;
  /** Descrição de cada arquivo e o texto do LEIA-ME, no idioma do programa. */
  textos: { descricoes: Record<string, string>; leiaMe: string };
  /** Largura das imagens e, até `MAIOR_LARGURA_DOS_NUMEROS`, dos mapas em números. A altura é a metade. */
  largura: number;
  /** Grade do clima: 12 meses de temperatura ao nível do mar (°C) e chuva (mm por dia); vento (12 meses) e corrente com 3 números por célula. */
  clima: { temperatura: Float32Array; chuva: Float32Array; vento: Float32Array; corrente: Float32Array };
  /** Grade média com moldura, em números de 16 bits com vírgula: temperatura ao nível do mar, chuva do mês e furacão; 12 meses e a média. */
  mensal: Uint16Array;
  crosta: PedidoDeRecursos['crosta'] & { placas: Uint8Array | null };
  /** Trechos de rio como os desenhados no globo (`trechosDeRio`), `NUMEROS_POR_TRECHO` números cada. */
  rios: Float32Array;
  momentoMa: number;
  historia: FotoParaExportar[];
  imagens: ImagemPronta[];
  /** Cores das imagens de solo e rocha, em #rrggbb, na ordem das listas. */
  cores: { solo: readonly string[]; rocha: readonly string[] };
}

type Tipo = 'uint8' | 'uint16' | 'int16' | 'float32';
interface Descricao {
  caminho: string; descricao: string; tipo: Tipo | 'geojson'; unidade?: string; escala?: number;
  grade: 'programa' | 'latlon'; n?: number; largura?: number; altura?: number;
  /** Mapas empilhados: meses, ou componentes de um vetor. */
  camadas?: number; ordemDasCamadas?: string; legenda?: string; semDado?: number;
}

const MESES = 13;

export function* exportarPlaneta(p: PedidoDeExportacao): Tarefa<Uint8Array> {
  const arquivos: Record<string, Uint8Array> = {}, lista: Descricao[] = [];
  const guardar = (d: Omit<Descricao, 'descricao'>, dados: ArrayBufferView) => {
    arquivos[d.caminho] = new Uint8Array(dados.buffer, dados.byteOffset, dados.byteLength);
    lista.push({ ...d, descricao: p.textos.descricoes[nomeDe(d.caminho)] ?? '' });
  };
  // Tamanhos de latitude e longitude: o das imagens, o dos números e o pequeno.
  const daImagem = latLon(p.largura, p.largura / 2), { largura, altura } = daImagem;
  const larguraDosNumeros = Math.min(largura, MAIOR_LARGURA_DOS_NUMEROS), grande = latLon(larguraDosNumeros, larguraDosNumeros / 2);
  const pequeno = latLon(LATLON_PEQUENO.largura, LATLON_PEQUENO.altura);
  const ambos = (nome: string, campo: Float32Array | Uint8Array, n: number, tipo: Tipo, extra: Partial<Descricao>, suave: boolean, latlon = grande, pasta = '') => {
    guardar({ caminho: `${pasta}grade/${nome}.bin`, tipo, grade: 'programa', n, ...extra }, converter(campo, tipo, extra.escala));
    const plano = suave ? latLonSuave(Float32Array.from(campo), n, latlon) : latLonDireto(campo, n, latlon);
    const { largura: l, altura: a } = latlon;
    guardar({ caminho: `${pasta}latlon/${nome}.bin`, tipo, grade: 'latlon', largura: l, altura: a, ...extra }, converter(plano, tipo, extra.escala));
  };

  // --- Grade fina: relevo, clima, solo e produtividade ---
  let r: Recursos | undefined;
  for (const tarefa = calcularRecursos(p); ;) {
    const passo = tarefa.next();
    if (passo.done) { r = passo.value; break; }
    yield 0.5 * passo.value;
  }
  const { n, mn, fundo, lago, climaFino, media, chuva, solo, fertilidade, npp, bioma, forcado, nivelMedio, kmPorCelula, kmMedio, costa, rocha } = r;
  ambos('altura', fundo, n, 'float32', { unidade: 'm' }, true);
  ambos('lago', lago, n, 'float32', { unidade: 'm' }, true);
  ambos('drenagem', p.fino.drenagem, n, 'float32', { unidade: 'km²' }, true);
  ambos('clima', climaFino, n, 'uint8', { legenda: 'clima' }, false);
  ambos('bioma', bioma, n, 'uint8', { legenda: 'bioma' }, false);
  ambos('biomaForcado', forcado, n, 'uint8', { unidade: '0 ou 1' }, false);
  ambos('solo', solo, n, 'uint8', { legenda: 'solo' }, false);
  ambos('fertilidade', fertilidade, n, 'uint8', { unidade: '0 a 100' }, false);
  ambos('produtividade', npp, n, 'uint16', { unidade: 'g/m²/ano' }, true);
  // Água e declividade, para quem vai desenhar cidades e estradas por cima do mapa.
  const rioDe = areaDoRio(n, p.raio), agua = new Uint8Array(fundo.length);
  for (let k = 0; k < agua.length; k++)
    agua[k] = r.nivel[k]! <= 0 ? 1 : lago[k]! > 0 ? 2 : p.fino.drenagem[k]! >= rioDe ? 3 : 0;
  ambos('agua', agua, n, 'uint8', { legenda: 'agua' }, false);
  ambos('declividade', declividade(r.nivel, n, p.raio), n, 'uint16', { unidade: '°', escala: 0.01 }, true);
  ambos('temperaturaMediaDoAno', media, n, 'int16', { unidade: '°C', escala: 0.1 }, true);
  ambos('chuvaDoAno', chuva, n, 'uint16', { unidade: 'mm' }, true);
  yield 0.55;

  // --- Grade média: rocha, minerais, gemas, placas e distância da costa ---
  const c = p.crosta;
  ambos('rocha', rocha, mn, 'uint8', { legenda: 'rocha' }, false);
  MINERAIS.forEach((nome, m) => ambos(`minerios/${nome}`, r.minerais[m]!, mn, 'uint8', { unidade: 'chance', escala: 1 / 255 }, true));
  GEMAS.forEach((nome, g) => ambos(`gemas/${nome}`, r.gemas[g]!, mn, 'uint8', { unidade: 'chance', escala: 1 / 255 }, true));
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
  yield 0.8;

  // --- Imagens ---
  const guardarPng = (nome: string, l: number, a: number, bytes: Uint8Array) => {
    arquivos[`imagens/${nome}.png`] = bytes;
    lista.push({ caminho: `imagens/${nome}.png`, descricao: p.textos.descricoes[`imagens/${nome}`] ?? '', tipo: 'uint8', grade: 'latlon', largura: l, altura: a });
  };
  for (const i of p.imagens) guardarPng(i.nome, i.largura, i.altura, i.png);
  let feitas = 0;
  const png = function* (nome: string, pixels: Uint8Array | Uint16Array, tipo: TipoDeImagem): Tarefa<void> {
    for (const tarefa = fazerPng(largura, altura, pixels, tipo); ;) {
      const passo = tarefa.next();
      if (passo.done) { guardarPng(nome, largura, altura, passo.value); break; }
      yield 0.8 + (0.15 * (feitas + passo.value)) / 4;
    }
    feitas++;
  };
  const alturaPlana = latLonSuave(fundo, n, daImagem);
  let menor = Infinity, maior = -Infinity;
  for (const h of alturaPlana) { if (h < menor) menor = h; if (h > maior) maior = h; }
  const passo = Math.max(1e-6, maior - menor);
  const cinza = new Uint16Array(alturaPlana.length);
  for (let q = 0; q < cinza.length; q++) cinza[q] = Math.round(((alturaPlana[q]! - menor) / passo) * 65535);
  yield* png('mapaDeAltura', cinza, 'cinza16');
  yield* png('solo', colorir(latLonDireto(solo, n, daImagem), p.cores.solo), 'rgba');
  yield* png('rocha', colorir(latLonDireto(rocha, mn, daImagem), p.cores.rocha), 'rgba');
  const nppPlano = latLonSuave(npp, n, daImagem), verde = new Uint8Array(nppPlano.length);
  for (let q = 0; q < verde.length; q++) verde[q] = Math.round(limitar(nppPlano[q]! / 3000, 0, 1) * 255);
  yield* png('produtividade', verde, 'cinza8');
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
      crosta: [[0, 'oceânica'], [1, 'continental']], agua: AGUA.map((s, i) => [i, s]), minerios: MINERAIS, gemas: GEMAS,
    },
    mapaDeAltura: { menor, maior, unidade: 'm', descricao: '0 = menor, 65535 = maior, em escala linear' },
    agua: {
      nivelDoMarM: 0, rioAPartirDeKm2: Math.round(rioDe), escoamentoMmAno: RIOS.escoamentoDaTerra,
      vazao: `vazão em m³/s = drenagem em km² × ${RIOS.escoamentoDaTerra / 1000} × 10⁶ ÷ ${SEGUNDOS_NO_ANO}`,
    },
    medidas: {
      raioKm: Number((RAIO_DA_TERRA_KM * p.raio).toFixed(1)),
      kmPorGrau: Number(((Math.PI / 180) * RAIO_DA_TERRA_KM * p.raio).toFixed(3)),
      areaDoPixelLatLon: 'km² = (raioKm · 2π / largura) · (raioKm · π / altura) · cos(latitude do centro do pixel)',
    },
    arquivos: lista, historia,
  };
  arquivos['rios.json'] = strToU8(JSON.stringify(linhasDosRios(p.rios)));
  lista.push({ caminho: 'rios.json', descricao: p.textos.descricoes['rios'] ?? '', tipo: 'geojson', grade: 'latlon' });
  arquivos['planeta.json'] = strToU8(JSON.stringify(json, null, 1));
  arquivos['LEIA-ME.txt'] = strToU8(p.textos.leiaMe);
  // Os PNG já estão comprimidos.
  return zipSync(Object.fromEntries(Object.entries(arquivos).map(([nome, bytes]) => [nome, [bytes, { level: nome.endsWith('.png') ? 0 : 6 }]])));
}

/** Nome usado nas descrições: o caminho sem pasta da grade nem extensão. */
const nomeDe = (caminho: string): string =>
  caminho.replace(/^historia\/\d+Ma\//, 'historia/').replace(/(^|\/)(grade|latlon)\//, '$1').replace(/\.bin$/, '');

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

/** Maior inclinação até as 4 vizinhas, em graus, com a superfície da água plana. */
function declividade(nivel: Float32Array, n: number, raio: number): Float32Array {
  const viz = tabelas.vizinhas(n), d = tabelas.direcoes(n), raioM = RAIO_DA_TERRA_KM * raio * 1000, saida = new Float32Array(nivel.length);
  for (let k = 0; k < nivel.length; k++) {
    const h = Math.max(0, nivel[k]!);
    let maior = 0;
    for (let v = 0; v < 4; v++) {
      const o = viz[4 * k + v]!, cos = d[3 * k]! * d[3 * o]! + d[3 * k + 1]! * d[3 * o + 1]! + d[3 * k + 2]! * d[3 * o + 2]!;
      const metros = Math.acos(limitar(cos, -1, 1)) * raioM;
      if (metros > 0) maior = Math.max(maior, Math.abs(Math.max(0, nivel[o]!) - h) / metros);
    }
    saida[k] = (Math.atan(maior) * 180) / Math.PI;
  }
  return saida;
}

/**
 * Os rios como no globo, em GeoJSON: cada linha vai da nascente (ou de uma confluência) até a foz ou até
 * encontrar um rio maior, com longitude e latitude em graus. `drenagem` e `vazao` têm um número por ponto.
 */
function linhasDosRios(trechos: Float32Array) {
  const total = Math.floor(trechos.length / NUMEROS_POR_TRECHO);
  const chave = (t: number, ponta: number) => { const i = t * NUMEROS_POR_TRECHO + 4 * ponta; return `${trechos[i]},${trechos[i + 1]},${trechos[i + 2]}`; };
  const comeca = new Map<string, number>();
  for (let t = 0; t < total; t++) comeca.set(chave(t, 0), t);
  // O trecho seguinte continua a mesma linha só para o afluente com mais água; os outros terminam na confluência.
  const principal = new Map<number, number>(), seguinte = new Int32Array(total).fill(-1);
  const agua = (t: number) => trechos[t * NUMEROS_POR_TRECHO + 8]!;
  for (let t = 0; t < total; t++) {
    const s = comeca.get(chave(t, 1));
    if (s === undefined || s === t) continue;
    seguinte[t] = s;
    const atual = principal.get(s);
    if (atual === undefined || agua(t) > agua(atual)) principal.set(s, t);
  }
  const continua = (t: number) => (seguinte[t]! >= 0 && principal.get(seguinte[t]!) === t ? seguinte[t]! : -1);
  const ponto = (t: number, ponta: number): [number, number] => {
    const i = t * NUMEROS_POR_TRECHO + 4 * ponta, x = trechos[i]!, y = trechos[i + 1]!, z = trechos[i + 2]!;
    return [arredondar((Math.atan2(-z, x) * 180) / Math.PI), arredondar((Math.asin(limitar(y, -1, 1)) * 180) / Math.PI)];
  };
  const continuado = new Uint8Array(total);
  for (let t = 0; t < total; t++) if (continua(t) >= 0) continuado[continua(t)] = 1;
  const linhas: object[] = [], visto = new Uint8Array(total);
  for (let t0 = 0; t0 < total; t0++) {
    if (continuado[t0]) continue;
    const coordenadas = [ponto(t0, 0)], drenagem: number[] = [];
    let t = t0, ultimo = t0;
    for (; t >= 0 && !visto[t]; ultimo = t, t = continua(t)) {
      visto[t] = 1;
      drenagem.push(Math.round(agua(t)));
      coordenadas.push(ponto(t, 1));
    }
    // O último ponto recebe a água do trecho seguinte, se houver, ou a do próprio trecho.
    const fim = seguinte[ultimo]!;
    drenagem.push(Math.round(fim >= 0 ? agua(fim) : agua(ultimo)));
    linhas.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: coordenadas },
      properties: { drenagem, vazao: drenagem.map((a) => Math.round(vazaoDe(a))), desaguaEmOutro: fim >= 0 },
    });
  }
  return { type: 'FeatureCollection', features: linhas };
}

const arredondar = (graus: number): number => Math.round(graus * 1e4) / 1e4;

/** Seno e cosseno da longitude de cada coluna e da latitude de cada linha: a direção de um pixel sai deles. */
interface LatLon { largura: number; altura: number; cosLon: Float64Array; senLon: Float64Array; cosLat: Float64Array; senLat: Float64Array }

function latLon(largura: number, altura: number): LatLon {
  const lon = Float64Array.from({ length: largura }, (_, x) => -Math.PI + ((x + 0.5) / largura) * 2 * Math.PI);
  const lat = Float64Array.from({ length: altura }, (_, y) => Math.PI / 2 - ((y + 0.5) / altura) * Math.PI);
  return { largura, altura, cosLon: lon.map(Math.cos), senLon: lon.map(Math.sin), cosLat: lat.map(Math.cos), senLat: lat.map(Math.sin) };
}

/** Para números que não se misturam, como códigos: o valor da célula que contém cada pixel. */
function latLonDireto(campo: ArrayLike<number>, n: number, { largura, altura, cosLon, senLon, cosLat, senLat }: LatLon): Float32Array {
  const saida = new Float32Array(largura * altura);
  for (let y = 0, q = 0; y < altura; y++) {
    const c = cosLat[y]!, s = senLat[y]!;
    for (let x = 0; x < largura; x++, q++) saida[q] = campo[celulaDaDirecao(n, c * cosLon[x]!, s, -c * senLon[x]!)]!;
  }
  return saida;
}

/** Para números contínuos: leitura suave, sem emendas entre as faces. */
function latLonSuave(campo: Float32Array, n: number, { largura, altura, cosLon, senLon, cosLat, senLat }: LatLon): Float32Array {
  const pronto = comMoldura(campo, n), a = criarAmostra(), saida = new Float32Array(largura * altura);
  for (let y = 0, q = 0; y < altura; y++) {
    const c = cosLat[y]!, s = senLat[y]!;
    for (let x = 0; x < largura; x++, q++) {
      localizar(n, c * cosLon[x]!, s, -c * senLon[x]!, a);
      saida[q] = ler(pronto, a);
    }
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

