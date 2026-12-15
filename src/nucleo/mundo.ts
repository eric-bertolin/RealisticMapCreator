/**
 * O planeta como um todo: tamanho, órbita e ar, o que isso dá ao clima, e as
 * avaliações de vida e de pessoas. Fórmulas e fontes em `constantes.ts`.
 */
import {
  albedoDoAnao, calorDeMare, densidadeDoAnao, periodoDoSatelite, raioDoAnao, raioDoGasoso, temperaturaDeEquilibrio, type TipoDeCorpo,
} from './astros';
import { AGUA, ANAO, DEUS, ESTRELA, GASOSO, HUMANOS, METANO, PLANETA as P, SATELITE, TERRA, ZONA, type CondicoesDoPlaneta } from './constantes';
import { degrau, limitar, mistura } from './esfera';
import { distanciaDaLuz, limiteDeLuz, type DadosDaEstrela, type Estrela } from './estrela';
import { corDaLuz, hospedeiroValido, luzesEm, massaDoHospedeiro, membrosDe, type Hospedeiro } from './estrelas';

/** Escolhas do usuário. */
export interface Corpo {
  /** Em massas da Terra. */
  readonly massa: number;
  /** Parte da massa no núcleo de ferro, de 0 a 1. O resto é rocha. */
  readonly ferro: number;
  /** Semieixo maior da órbita, em UA. */
  readonly distancia: number;
  readonly excentricidade: number;
  /** Em graus. */
  readonly inclinacao: number;
  /** Duração do dia, em horas. Não vale com a face travada. */
  readonly dia: number;
  /** `auto` segue o cálculo da maré. */
  readonly giro: 'auto' | 'livre' | 'travado';
  /** Em bar. */
  readonly pressao: number;
  /** Partes do ar, de 0 a 1. O resto é nitrogênio. */
  readonly oxigenio: number;
  readonly argonio: number;
  readonly co2: number;
  readonly metano: number;
  /** Ausente: rochoso. Gasosos e anões não têm placas, continentes nem clima calculado. */
  readonly tipo?: Exclude<TipoDeCorpo, 'rochoso'>;
  /** Parte de gelo de um anão, de 0 a 1. O resto é rocha. */
  readonly gelo?: number;
  /** Em volta de quem gira, num sistema com mais de uma estrela. Sem nada, é a primeira. Num satélite, vale o do planeta. */
  readonly em?: Hospedeiro;
}

export const tipoDe = (c: Pick<Corpo, 'tipo'>): TipoDeCorpo => c.tipo ?? 'rochoso';

/** O planeta em volta do qual um satélite gira. Distâncias do satélite contam a partir dele. */
export interface Centro {
  readonly id: string;
  /** Em massas da Terra. */
  readonly massa: number;
  /** Do planeta até a estrela, em UA. */
  readonly distancia: number;
  readonly excentricidade: number;
  readonly em?: Hospedeiro;
}

export const TERRA_DE_HOJE: Corpo = {
  massa: 1, ferro: P.ferroDaTerra, distancia: 1, excentricidade: 0, inclinacao: TERRA.inclinacao, dia: 24, giro: 'auto',
  pressao: 1, oxigenio: 0.2095, argonio: 0.0093, co2: TERRA.co2, metano: METANO.daTerra,
};

export const GASES = ['oxigenio', 'argonio', 'co2', 'metano'] as const;
export type Gas = (typeof GASES)[number];
export const nitrogenio = (c: Corpo): number => Math.max(0, 1 - c.oxigenio - c.argonio - c.co2 - c.metano);

/** Muda um gás. Se o total passar de 100%, os outros diminuem na mesma proporção. */
export function mudarGas(c: Corpo, gas: Gas, valor: number): Corpo {
  const outros = GASES.filter((g) => g !== gas), soma = outros.reduce((s, g) => s + c[g], 0);
  const cabe = soma > 1 - valor ? (1 - valor) / soma : 1;
  return { ...c, ...Object.fromEntries(outros.map((g) => [g, c[g] * cabe])), [gas]: valor };
}

export type Campo = 'nenhum' | 'fraco' | 'forte';

export interface DadosDoMundo {
  /** Em relação à Terra. */
  raio: number;
  gravidade: number;
  densidade: number;
  luz: number;
  /** Temperatura da estrela que representa a luz recebida, em K. Com mais de uma estrela, a média pesada pela luz. */
  corDaLuz: number;
  /** Em km/s. */
  escape: number;
  /** Em anos da Terra. */
  ano: number;
  /** Tempo até a maré travar a face, em bilhões de anos. */
  tempoParaTravar: number;
  /** A maré travou a face voltada para quem ele orbita: a estrela ou, num satélite, o planeta. */
  travada: boolean;
  /** A mesma face fica sempre voltada para a estrela. */
  faceParaEstrela: boolean;
  /** Giro em torno do eixo, em horas. Com a face travada, é igual ao ano, ou à volta em torno do planeta. */
  giro: number;
  /** Alongamento da órbita em volta da estrela: num satélite, o do planeta. */
  excentricidade: number;
  /** Calor de maré, em W/m². Só em satélites. */
  mare: number;
  /** Temperatura de equilíbrio, sem efeito estufa, em K. */
  equilibrio: number;
  campo: Campo;
  /** Raios X e ultravioleta que chegam hoje, em relação à Terra. */
  raiosX: number;
  /** Luz e raios X acumulados divididos pelo máximo que um planeta assim aguenta sem perder o ar. */
  perdaPelaLuz: number;
  perdaPelosRaiosX: number;
  /** De 0 a 1. */
  nevoa: number;
}

/** Arredonda em 6 algarismos: a Terra sai exata, sem restos das contas. */
const limpar = (x: number): number => Number(x.toPrecision(6));

const G = 6.674e-11, M_SOL = 1.989e30, M_TERRA = 5.972e24, R_TERRA = 6.371e6, UA = 1.496e11, GA_S = 3.156e16;
const TERRA_SEM_ACERTO = P.raioSemFerro - P.raioPorFerro * P.ferroDaTerra;
const RAIOS_X_DO_SOL = ESTRELA.raiosXNoInicio * (ESTRELA.idadeDoSol / ESTRELA.faseAtiva.at(-1)![1]) ** -ESTRELA.quedaDosRaiosX;

/** Raio pelo tipo do corpo, em relação à Terra. */
export function raioDoCorpo(c: Pick<Corpo, 'massa' | 'ferro' | 'tipo' | 'gelo'>): number {
  const tipo = tipoDe(c);
  if (tipo === 'gasoso') return limpar(raioDoGasoso(c.massa));
  if (tipo === 'anao') return limpar(raioDoAnao(c.massa, c.gelo ?? 0));
  return limpar(((P.raioSemFerro - P.raioPorFerro * c.ferro) / TERRA_SEM_ACERTO) * c.massa ** P.expoente);
}

/** Com `centro`, o corpo é um satélite: a distância e o alongamento dele contam a partir do planeta. */
export function calcularMundo(c: Corpo, estrela: Estrela, e: DadosDaEstrela, centro: Centro | null = null): DadosDoMundo {
  const tipo = tipoDe(c), raio = raioDoCorpo(c);
  const gravidade = limpar(c.massa / raio ** 2), escape = P.escapeDaTerra * Math.sqrt(c.massa / raio);
  const longe = centro ?? c, em = hospedeiroValido(estrela, longe.em), massaDaEstrela = massaDoHospedeiro(estrela, em);
  const ano = limpar(Math.sqrt(longe.distancia ** 3 / massaDaEstrela));
  // A órbita alongada recebe um pouco mais de luz na média do ano. As outras estrelas somam a delas.
  // Com companheiras, cada estrela é calculada aqui: `e` pode ser a estrela vista pelo planeta, e não a primeira.
  const luzes = luzesEm(estrela, em, longe.distancia, longe.excentricidade, membrosDe(estrela, estrela.companheiras?.length ? undefined : e));
  const luz = limpar(luzes.reduce((s, l) => s + l.luz, 0)), sozinha = luzes.length === 1;
  const raiosX = sozinha ? luz * e.raiosX : luzes.reduce((s, l) => s + l.luz * l.dados.raiosX, 0);
  const luzParaRaiosX = sozinha ? luz * e.luminosidade ** P.raiosXPelaLuz : luzes.reduce((s, l) => s + l.luz * l.dados.luminosidade ** P.raiosXPelaLuz, 0);
  const r = raio * R_TERRA, inicial = (2 * Math.PI) / (P.diaInicialH * 3600), qPorK2 = tipo === 'gasoso' ? 1 / GASOSO.k2PorQ : P.Q / P.k2;
  const massaDoCentro = centro ? centro.massa * M_TERRA : massaDaEstrela * M_SOL;
  const tempoParaTravar = (inicial * (c.distancia * UA) ** 6 * P.inercia * c.massa * M_TERRA * r ** 2 * qPorK2)
    / (3 * G * massaDoCentro ** 2 * r ** 5) / GA_S;
  const travada = c.giro === 'travado' || (c.giro === 'auto' && tempoParaTravar < estrela.idade);
  const giro = !travada ? c.dia : centro ? limpar(periodoDoSatelite(centro.massa, c.distancia)) : ano * 365.25 * 24;
  const vidaDoCampo = P.vidaDoCampo * c.massa;
  const campo: Campo = tipo === 'gasoso' ? 'forte' : tipo === 'anao' || c.ferro < P.ferroParaCampo || estrela.idade > vidaDoCampo ? 'nenhum'
    : giro > P.diaDoCampoFraco || estrela.idade > 0.6 * vidaDoCampo ? 'fraco' : 'forte';
  const mare = centro ? calorDeMare(centro.massa, raio, c.distancia, c.excentricidade, tipo === 'gasoso' ? GASOSO.k2PorQ : SATELITE.k2PorQ) : 0;
  const albedo = tipo === 'gasoso' ? GASOSO.albedo : tipo === 'anao' ? albedoDoAnao(c.gelo ?? 0) : 0.3;
  const aguenta = P.luzDeMarte * (escape / P.escapeDeMarte) ** 4;
  const nevoa = c.oxigenio > METANO.oxigenioMaximo ? 0 : degrau(METANO.nevoaComeca, METANO.nevoaEspessa, c.metano / c.co2);
  return {
    raio, gravidade, escape, ano, luz, corDaLuz: corDaLuz(luzes), tempoParaTravar, travada, giro, campo, nevoa, mare,
    faceParaEstrela: travada && !centro, excentricidade: longe.excentricidade, equilibrio: temperaturaDeEquilibrio(luz, albedo),
    densidade: tipo === 'anao' ? densidadeDoAnao(c.gelo ?? 0) : c.massa / raio ** 3, raiosX: raiosX / RAIOS_X_DO_SOL,
    perdaPelaLuz: luz / aguenta, perdaPelosRaiosX: luzParaRaiosX / aguenta,
  };
}

/** Calor que o metano segura, em W/m², contado a partir do zero. */
export function calorDoMetano(parte: number, pressao: number): number {
  const lerLinha = (linha: readonly number[]) => {
    const x = Math.log(limitar(parte, METANO.partes[0], METANO.partes.at(-1)!));
    let i = 0;
    while (i < METANO.partes.length - 2 && x > Math.log(METANO.partes[i + 1]!)) i++;
    const a = Math.log(METANO.partes[i]!), b = Math.log(METANO.partes[i + 1]!);
    return mistura(linha[i]!, linha[i + 1]!, (x - a) / (b - a));
  };
  const p = METANO.pressao, j = pressao < p[1] ? 0 : 1;
  return mistura(lerLinha(METANO.calor[j]!), lerLinha(METANO.calor[j + 1]!), limitar(Math.log(pressao / p[j]!) / Math.log(p[j + 1]! / p[j]!), 0, 1));
}

/** O que o clima, o relevo e os rios recebem. Com o Sol e a Terra de hoje, é igual a `TERRA`. */
export function condicoesDe(c: Corpo, m: DadosDoMundo): CondicoesDoPlaneta {
  return {
    luz: limpar(TERRA.luz * m.luz), corDaEstrela: limpar(m.corDaLuz), ano: m.ano, excentricidade: m.excentricidade,
    inclinacao: m.faceParaEstrela ? 0 : c.inclinacao, rotacao: limpar(24 / m.giro), travada: m.faceParaEstrela, mare: limpar(m.mare),
    pressao: c.pressao, co2: c.co2, nevoa: limpar(m.nevoa),
    metano: limpar(calorDoMetano(c.metano, c.pressao) - calorDoMetano(METANO.daTerra, c.pressao)),
    gravidade: m.gravidade, raio: m.raio,
  };
}

/** Temperatura em que a água ferve, em °C (Clausius-Clapeyron, com calor de vaporização de 40,7 kJ/mol). */
export const fervura = (pressao: number): number =>
  1 / (1 / 373.15 - (8.314 / 40_700) * Math.log(Math.max(1e-6, pressao) / 1.013)) - 273.15;

/** Como a água da superfície fica, pela temperatura média e pela do lugar mais quente, em °C. */
export type EstadoDaAgua = 'liquida' | 'gelo' | 'vapor';
export function estadoDaAgua(media: number, maisQuente: number, pressao: number): EstadoDaAgua {
  if (pressao < P.pressaoMinimaDaAgua) return media < 0 ? 'gelo' : 'vapor';
  if (media >= Math.min(P.marSePerde, fervura(pressao))) return 'vapor';
  return maisQuente < 0 ? 'gelo' : 'liquida';
}

/** Temperaturas rápidas, ou as do clima completo quando já existem. Em °C. */
export interface Termometro { media: number; minima: number; maxima: number }

export type Nivel = 'bom' | 'aviso' | 'grave';
export interface Motivo<M extends string> { motivo: M; nivel: Nivel }

export type MotivoDaVida =
  | 'estrela' | 'dentroDaEstrela' | 'massaBaixa' | 'massaAlta' | 'retemGas' | 'quente' | 'frio' | 'bordaQuente' | 'bordaFria'
  | 'ferve' | 'congela' | 'semAr' | 'perdeAr' | 'raiosX' | 'faceTravada' | 'poucaAgua' | 'soMar' | 'orbita' | 'nevoa' | 'crostaUnica'
  | 'gasoso' | 'mare' | 'vulcoes';

export interface Situacao {
  corpo: Corpo; estrela: Estrela; dados: DadosDaEstrela; mundo: DadosDoMundo;
  /** Em oceanos da Terra. */
  agua: number;
  crostaUnica: boolean;
  /** Nulo enquanto a estimativa não fica pronta. */
  termometro: Termometro | null;
  /** Só em satélites. */
  centro?: Centro | null;
}

/** Limites da zona habitável em luz, conforme a massa do planeta. Entre as massas publicadas, interpola. */
export function zonaDoPlaneta(massa: number, temperatura: number) {
  const s = (c: Parameters<typeof limiteDeLuz>[0]) => limiteDeLuz(c, temperatura), x = Math.log10(limitar(massa, 0.1, 5));
  const interna = x < 0 ? mistura(s(ZONA.estufaLeve), s(ZONA.estufa), x + 1) : mistura(s(ZONA.estufa), s(ZONA.estufaPesado), x / Math.log10(5));
  return { venus: s(ZONA.venus), interna, externa: s(ZONA.maxima), marte: s(ZONA.marte) };
}

const pior = (motivos: readonly { nivel: Nivel }[]): Nivel =>
  motivos.some((m) => m.nivel === 'grave') ? 'grave' : motivos.length ? 'aviso' : 'bom';

/** Pode ter água líquida e alguma vida? `grave` quer dizer que não. */
export function avaliarVida(s: Situacao, estrelaPermite: boolean): { nivel: Nivel; motivos: Motivo<MotivoDaVida>[] } {
  const { corpo: c, mundo: m, termometro: t } = s, motivos: Motivo<MotivoDaVida>[] = [];
  const se = (condicao: boolean, motivo: MotivoDaVida, nivel: Nivel = 'aviso') => { if (condicao) motivos.push({ motivo, nivel }); return condicao; };
  const zona = zonaDoPlaneta(c.massa, s.dados.temperatura);
  // Nuvens espessas no lado do dia deixam um planeta travado receber até o dobro da luz (Yang et al., 2013).
  const folga = m.travada ? 2 : 1;
  se(!estrelaPermite, 'estrela', 'grave');
  if (se(tipoDe(c) === 'gasoso', 'gasoso', 'grave')) return { nivel: 'grave', motivos };
  const orbita = s.centro ?? c;
  se(orbita.distancia * (1 - orbita.excentricidade) < s.dados.raio * 0.00465 * 1.5, 'dentroDaEstrela', 'grave');
  se(m.mare > SATELITE.fluxoDeIo, 'vulcoes', 'grave') || se(m.mare > SATELITE.fluxoNotavel, 'mare');
  se(c.massa < P.massaParaVida, 'massaBaixa', 'grave');
  se(c.massa > P.massaMaximaParaVida, 'massaAlta', 'grave') || se(c.massa > P.massaDosGasosos, 'retemGas');
  se(m.luz > Math.max(zona.venus, zona.interna * folga), 'quente', 'grave') || se(m.luz > zona.interna, 'bordaQuente');
  se(m.luz < zona.marte, 'frio', 'grave') || se(m.luz < zona.externa, 'bordaFria');
  if (!se(c.pressao < P.pressaoMinimaDaAgua * 2, 'semAr', 'grave') && t) {
    const agua = estadoDaAgua(t.media, t.maxima, c.pressao);
    se(agua === 'vapor', 'ferve', 'grave');
    se(agua === 'gelo', 'congela', 'grave');
  }
  if (!se(m.perdaPelaLuz > 1, 'perdeAr', 'grave')) se(m.perdaPelosRaiosX > 1, 'raiosX');
  se(m.faceParaEstrela, 'faceTravada');
  se(s.agua < 0.15, 'poucaAgua');
  // Com muita água por área, as placas deixam de manter terra seca (Cowan e Abbot, 2014).
  se((s.agua * m.gravidade) / m.raio ** 2 > 0.9 * AGUA.maxima, 'soMar');
  se(c.excentricidade > 0.3, 'orbita');
  se(m.nevoa > 0.3, 'nevoa');
  se(s.crostaUnica, 'crostaUnica');
  return { nivel: pior(motivos), motivos };
}

export type MotivoHumano =
  | 'semAr' | 'poucoOxigenio' | 'muitoOxigenio' | 'co2' | 'nitrogenio' | 'argonio' | 'metano' | 'pressao'
  | 'gravidade' | 'frio' | 'quente' | 'radiacao' | 'erupcoes' | 'ozonio' | 'semChao';

/** Pessoas viveriam lá? `bom`: sem proteção; `aviso`: com equipamento; `grave`: impossível. */
export function avaliarHumanos(s: Situacao): { nivel: Nivel; motivos: Motivo<MotivoHumano>[] } {
  const { corpo: c, mundo: m, termometro: t } = s, H = HUMANOS, motivos: Motivo<MotivoHumano>[] = [];
  const se = (condicao: boolean, motivo: MotivoHumano, nivel: Nivel = 'aviso') => { if (condicao) motivos.push({ motivo, nivel }); return condicao; };
  if (se(tipoDe(c) === 'gasoso', 'semChao', 'grave')) return { nivel: 'grave', motivos };
  const respirada = (parte: number) => Math.max(0, c.pressao - H.vaporNoPulmao) * parte;
  if (!se(c.pressao < H.vaporNoPulmao, 'semAr')) {
    se(respirada(c.oxigenio) < H.oxigenioMinimo, 'poucoOxigenio');
    se(respirada(c.oxigenio) > H.oxigenioMaximo, 'muitoOxigenio');
    se(respirada(c.co2) > H.co2Maximo, 'co2');
    se(respirada(nitrogenio(c)) > H.nitrogenioMaximo, 'nitrogenio');
    se(respirada(c.argonio) > H.argonioMaximo, 'argonio');
    // Limite inferior de explosividade do metano no ar.
    se(c.metano >= 0.05 && c.oxigenio > 0.12, 'metano');
  }
  se(c.pressao > H.pressaoImpossivel, 'pressao', 'grave');
  se(m.gravidade > H.gravidadeImpossivel, 'gravidade', 'grave') || se(m.gravidade > H.gravidadeMaxima, 'gravidade');
  if (t) {
    // Basta existir uma região boa: o lugar mais quente ou mais frio do ano também conta.
    se(t.minima > H.quenteImpossivel, 'quente', 'grave') || se(t.minima > H.mediaMaxima, 'quente');
    se(t.maxima < H.frioImpossivel, 'frio', 'grave') || se(t.maxima < H.mediaMinima, 'frio');
  }
  se(m.campo === 'nenhum' && c.pressao < 0.5, 'radiacao');
  se(m.raiosX > 30 && m.campo !== 'forte', 'erupcoes');
  se(c.oxigenio * c.pressao < 0.02, 'ozonio');
  return { nivel: pior(motivos), motivos };
}

/** Por que os resultados do clima valem menos neste planeta. Vazio perto da Terra. Faixas de Vladilo et al. (2013). */
export type Incerteza = 'pressao' | 'co2' | 'giro' | 'inclinacao' | 'tamanho' | 'estrela' | 'metano' | 'faceTravada' | 'orbita';
export function incertezas(c: CondicoesDoPlaneta, metano: number): Incerteza[] {
  const casos: [boolean, Incerteza][] = [
    [c.pressao < 0.5 || c.pressao > 2, 'pressao'], [c.co2 > 0.5, 'co2'], [!c.travada && (c.rotacao < 0.5 || c.rotacao > 2), 'giro'],
    [c.inclinacao > 45, 'inclinacao'], [c.raio < 0.5 || c.raio > 2 || c.gravidade > 2 || c.gravidade < 0.35, 'tamanho'],
    [c.corDaEstrela > 6300 || c.corDaEstrela < 3000, 'estrela'], [metano > 0.01 || c.nevoa > 0, 'metano'], [c.travada, 'faceTravada'], [c.excentricidade > 0.2, 'orbita'],
  ];
  return casos.filter(([vale]) => vale).map(([, nome]) => nome);
}

export type Faixa = readonly [menor: number, maior: number];

/**
 * Limites dos controles. Com `earthlike`, a faixa deixa espaço para água líquida; o CO₂ é achado pela
 * busca de `acharCo2`, então não tem limite próprio.
 */
export function limitesDoCorpo(c: Pick<Corpo, 'massa' | 'tipo'>, e: DadosDaEstrela, earthlike: boolean, faixaDoSatelite: Faixa | null = null, deus = false) {
  const tipo = tipoDe(c), rochoso = tipo === 'rochoso';
  earthlike &&= rochoso && !deus;
  const zona = zonaDoPlaneta(c.massa, e.temperatura), em = (luz: number) => distanciaDaLuz(e.luminosidade, luz);
  const massa: Faixa = tipo === 'gasoso' ? [GASOSO.massaMinima, GASOSO.massaMaxima] : tipo === 'anao' ? [ANAO.massaMinima, ANAO.massaMaxima]
    : deus ? [DEUS.massaMinima, DEUS.massaMaxima] : earthlike ? [P.massaParaVida * 3, P.massaMaximaParaVida] : [P.massaMinima, P.massaMaxima];
  if (deus) return {
    massa,
    ferro: [0, DEUS.ferroMaximo],
    distancia: faixaDoSatelite ? [faixaDoSatelite[0] * DEUS.sateliteDentro, faixaDoSatelite[1] * DEUS.sateliteFora] : [DEUS.distanciaMinima, DEUS.distanciaMaxima],
    excentricidade: [0, DEUS.excentricidadeMaxima],
    inclinacao: [0, 90],
    dia: [DEUS.diaMinimo, DEUS.diaMaximo],
    pressao: [DEUS.pressaoMinima, DEUS.pressaoMaxima],
    oxigenio: [0, DEUS.oxigenioMaximo],
    argonio: [0, DEUS.argonioMaximo],
    co2: [DEUS.co2Minimo, DEUS.co2Maximo],
    metano: [DEUS.metanoMinimo, DEUS.metanoMaximo],
    gelo: [0, 1],
  } satisfies Record<string, Faixa> as Record<Exclude<keyof Corpo, 'giro' | 'tipo' | 'em'>, Faixa>;
  return {
    massa,
    ferro: [0, P.ferroMaximo],
    distancia: faixaDoSatelite ?? (earthlike ? [em(0.97 * zona.interna), em(LUZ_MINIMA * zona.interna)] : [P.distanciaMinima, P.distanciaMaxima]),
    excentricidade: [0, faixaDoSatelite ? (earthlike ? 0.1 : SATELITE.excentricidadeMaxima) : earthlike ? 0.2 : P.excentricidadeMaxima],
    inclinacao: [0, earthlike ? 45 : 90],
    dia: earthlike ? [8, 120] : [P.diaMinimo, P.diaMaximo],
    pressao: earthlike ? [0.5, 5] : [P.pressaoMinima, P.pressaoMaxima],
    oxigenio: [0, earthlike ? 0.35 : P.oxigenioMaximo],
    argonio: [0, P.argonioMaximo],
    co2: [P.co2Minimo, earthlike ? 0.5 : P.co2Maximo],
    metano: [P.metanoMinimo, earthlike ? 1e-3 : P.metanoMaximo],
    gelo: [0, 1],
  } satisfies Record<string, Faixa> as Record<Exclude<keyof Corpo, 'giro' | 'tipo' | 'em'>, Faixa>;
}
/** Escolha: menor luz da opção earthlike, em relação ao limite interno. Abaixo disso, só CO₂ demais para o resto da vida aquece. */
const LUZ_MINIMA = 0.82;

export function ajustarCorpo(c: Corpo, e: DadosDaEstrela, earthlike: boolean, faixaDoSatelite: Faixa | null = null, deus = false): Corpo {
  const massa = limitar(c.massa, ...limitesDoCorpo(c, e, earthlike, faixaDoSatelite, deus).massa), l = limitesDoCorpo({ massa, tipo: c.tipo }, e, earthlike, faixaDoSatelite, deus);
  const novo = { ...c, massa };
  for (const nome of Object.keys(l) as (keyof typeof l)[]) {
    const v = novo[nome];
    if (v !== undefined) novo[nome] = limitar(v, ...l[nome]);
  }
  return novo;
}

interface Dado { entre(a: number, b: number): number; proximo(): number }

/**
 * Sorteia um corpo do tipo pedido. Com `earthlike`, o CO₂ ainda precisa ser achado com `acharCo2`. Um satélite recebe a
 * faixa de distâncias em volta do planeta.
 */
export function sortearCorpo(s: Dado, e: DadosDaEstrela, earthlike: boolean, tipo: TipoDeCorpo = 'rochoso', faixaDoSatelite: Faixa | null = null): Corpo {
  const log = (a: number, b: number) => 10 ** s.entre(Math.log10(a), Math.log10(b));
  earthlike &&= tipo === 'rochoso';
  const faixa = limitesDoCorpo({ massa: 1 }, e, true).distancia;
  // Em estrelas frias a face costuma travar, e o lado escuro esfria o planeta: melhor ficar mais perto.
  const [perto, longe] = faixaDoSatelite ? [faixaDoSatelite[0] * 1.5, faixaDoSatelite[1] / 2] : earthlike ? [faixa[0], e.temperatura < 4800 ? faixa[0] * 1.04 : faixa[1]]
    : tipo === 'gasoso' ? [0.5 * e.zona.externa, 8 * e.zona.externa] : [0.3 * e.zona.interna, 4 * e.zona.externa];
  const oxigenio = earthlike ? s.entre(0.12, 0.3) : s.proximo() < 0.25 ? s.entre(0, 0.4) : 0;
  const massa = tipo === 'gasoso' ? log(10, 1500) : tipo === 'anao' ? log(faixaDoSatelite ? 1e-6 : 1e-4, ANAO.massaMaxima)
    : earthlike ? log(0.4, 2) : log(P.massaMinima, P.massaMaxima);
  const c: Corpo = {
    massa, ferro: s.entre(earthlike ? 0.2 : 0, P.ferroMaximo),
    distancia: log(perto, Math.max(perto, longe)), excentricidade: (earthlike || faixaDoSatelite ? 0.1 : 0.4) * s.proximo() ** 2,
    inclinacao: earthlike ? s.entre(0, 40) : s.entre(0, 90), dia: earthlike ? log(14, 48) : log(6, 400), giro: 'auto',
    pressao: earthlike ? log(0.8, 2.5) : log(0.02, 15), oxigenio, argonio: s.entre(0, 0.02),
    co2: earthlike ? 4e-4 : log(1e-5, 0.9), metano: log(1e-7, earthlike ? 1e-5 : 1e-2),
    ...(tipo === 'gasoso' && { tipo, dia: log(8, 30), pressao: 1, oxigenio: 0 }),
    ...(tipo === 'anao' && { tipo, gelo: s.proximo(), pressao: P.pressaoMinima, oxigenio: 0 }),
  };
  return ajustarCorpo(mudarGas(c, 'co2', c.co2), e, earthlike, faixaDoSatelite);
}
