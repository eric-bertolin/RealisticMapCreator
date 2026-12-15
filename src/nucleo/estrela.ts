/** O que a massa, a idade e os metais dizem de uma estrela. Fórmulas e fontes em `constantes.ts`. */
import { DEUS, ESTRELA as E, RESTO, ZONA } from './constantes';
import { degrau, limitar, mistura } from './esfera';
import type { Orbita } from './orbitas';

/** Uma estrela comum ou o que sobra dela. */
export type TipoDeEstrela = 'estrela' | 'anaBranca' | 'neutrons' | 'buracoNegro';

/** Outra estrela do sistema. A segunda gira em volta da primeira, e a terceira, em volta do par. Idade e metais são os da primeira. */
export interface Companheira extends Orbita {
  readonly tipo: TipoDeEstrela;
  readonly massa: number;
  /** Em UA. */
  readonly distancia: number;
  readonly excentricidade: number;
}

/** Escolhas do usuário. */
export interface Estrela {
  /** Em massas do Sol. No resto de uma estrela, a massa dele. */
  readonly massa: number;
  /** Em bilhões de anos. É a do sistema: as estrelas nascem juntas. */
  readonly idade: number;
  /** Quantidade de elementos pesados, em potências de 10: 0 é igual ao Sol, −1 é um décimo. */
  readonly metais: number;
  /** Sem tipo, é uma estrela comum. */
  readonly tipo?: TipoDeEstrela;
  readonly companheiras?: readonly Companheira[];
  /**
   * God Mode, só na estrela comum: quantas vezes a luz e a temperatura calculadas. O raio sai das duas. A vida e o
   * envelhecimento continuam os da massa.
   */
  readonly livre?: Livre;
}
export interface Livre { readonly luz: number; readonly temperatura: number }

export const tipoDaEstrelaDe = (e: Pick<Estrela, 'tipo'>): TipoDeEstrela => e.tipo ?? 'estrela';
/** Cada estrela do sistema sozinha, a primeira antes. */
export const estrelasDe = (e: Estrela): Estrela[] => [
  e.tipo || e.companheiras ? { massa: e.massa, idade: e.idade, metais: e.metais, ...(e.tipo && { tipo: e.tipo }), ...(e.livre && { livre: e.livre }) } : e,
  ...(e.companheiras ?? []).map((c) => ({ massa: c.massa, idade: e.idade, metais: e.metais, tipo: c.tipo })),
];

export const SOL: Estrela = { massa: 1, idade: E.idadeDoSol, metais: 0 };

export type Erupcoes = 'fracas' | 'medias' | 'fortes';

export interface DadosDaEstrela {
  /** Em relação ao Sol, na idade escolhida. */
  luminosidade: number;
  raio: number;
  /** Em K. */
  temperatura: number;
  /** Tempo total de vida, em bilhões de anos. */
  vida: number;
  /** Parte da luz que sai em raios X. */
  raiosX: number;
  erupcoes: Erupcoes;
  /** Zona habitável para um planeta com a massa da Terra, em UA. A otimista fica por fora. */
  zona: { otimistaInterna: number; interna: number; externa: number; otimistaExterna: number };
  tipo: TipoDeEstrela;
  /** Em raios do Sol: abaixo disso, o que passa se perde. É o raio, ou a última órbita estável de um buraco negro. */
  borda: number;
  /** Numa anã branca, a massa da estrela que a formou e há quanto tempo ela esfria, em bilhões de anos. */
  origem?: number;
  resfriamento?: number;
}

/** log L, sem os pequenos degraus que as retas publicadas têm entre uma faixa e outra. */
function logDaLuz(logM: number): number {
  let i = 0;
  while (i < E.luminosidade.length - 1 && logM > Math.log10(E.luminosidade[i]![0])) i++;
  const reta = (q: number) => E.luminosidade[q]![1] * logM + E.luminosidade[q]![2];
  for (const q of [i - 1, i]) {
    if (q < 0 || q >= E.luminosidade.length - 1) continue;
    const emenda = Math.log10(E.luminosidade[q]![0]);
    if (Math.abs(logM - emenda) < E.emenda)
      return mistura(reta(q), reta(q + 1), degrau(emenda - E.emenda, emenda + E.emenda, logM));
  }
  return reta(i);
}

/** Brilho, raio e temperatura no meio da vida, sem o acerto do Sol. */
function naMeiaIdade(massa: number): { luz: number; temperatura: number } {
  const logM = Math.log10(massa), luz = 10 ** logDaLuz(logM);
  const [a, b, c] = E.raio, [d, e, f] = E.temperatura;
  const peloRaio = E.temperaturaDoSol * luz ** 0.25 / Math.sqrt(a * massa * massa + b * massa + c);
  const direta = 10 ** (d * logM * logM + e * logM + f), troca = Math.log10(E.trocaDeFormula);
  return { luz, temperatura: mistura(peloRaio, direta, degrau(troca - E.emenda, troca + E.emenda, logM)) };
}

/** As fórmulas são médias de muitas estrelas e erram 1,6% no Sol. O acerto faz o Sol sair exato. */
const acerto = naMeiaIdade(1);

export function vidaDaEstrela(massa: number): number {
  return (E.vidaDoSol * massa) / (naMeiaIdade(massa).luz / acerto.luz);
}
/** Maior idade que o controle permite. */
export const idadeMaxima = (massa: number): number => Math.min(E.idadeDoUniverso, vidaDaEstrela(massa));

export function calcularEstrela(estrela: Estrela): DadosDaEstrela {
  const { massa, idade } = estrela, tipo = tipoDaEstrelaDe(estrela);
  if (tipo !== 'estrela') return calcularResto(massa, idade, tipo);
  const meia = naMeiaIdade(massa), vida = vidaDaEstrela(massa);
  const momento = limitar(idade / vida, 0, 1) / (E.idadeDoSol / E.vidaDoSol);
  const clareou = 1 / (1 + E.clareia * (1 - momento));
  const livre = estrela.livre ?? { luz: 1, temperatura: 1 };
  const luminosidade = (meia.luz / acerto.luz) * clareou * livre.luz;
  const temperatura = meia.temperatura * (E.temperaturaDoSol / acerto.temperatura) * clareou ** ((1 - 2 * E.raioComBrilho) / 4) * livre.temperatura;
  const fase = faseAtiva(massa);
  const raiosX = E.raiosXNoInicio * Math.max(1, idade / fase) ** -E.quedaDosRaiosX;
  const saida: DadosDaEstrela = {
    luminosidade, temperatura, vida, raiosX,
    raio: Math.sqrt(luminosidade) / (temperatura / E.temperaturaDoSol) ** 2,
    erupcoes: raiosX > E.erupcoesFortes ? 'fortes' : raiosX > E.erupcoesMedias ? 'medias' : 'fracas',
    zona: zonaDe(luminosidade, temperatura), tipo, borda: 0,
  };
  saida.borda = saida.raio;
  return saida;
}

function zonaDe(luminosidade: number, temperatura: number): DadosDaEstrela['zona'] {
  const em = (c: Coeficientes) => distanciaDaLuz(luminosidade, limiteDeLuz(c, temperatura));
  return { otimistaInterna: em(ZONA.venus), interna: em(ZONA.estufa), externa: em(ZONA.maxima), otimistaExterna: em(ZONA.marte) };
}

/** Massa da anã branca que uma estrela deixa. */
export function massaDaAnaBranca(origem: number): number {
  const faixa = RESTO.anaBranca.find(([ate]) => origem <= ate) ?? RESTO.anaBranca.at(-1)!;
  return faixa[1] * origem + faixa[2];
}
/** A estrela que deixou uma anã branca, dentro da faixa medida. */
export function origemDaAnaBranca(massa: number): number {
  let de: number = RESTO.origemMinima;
  for (const [ate, a, b] of RESTO.anaBranca) {
    if (massa <= a * ate + b) return limitar((massa - b) / a, de, ate);
    de = ate;
  }
  return RESTO.anaBranca.at(-1)![0];
}
/** Em raios do Sol. Perto do limite de Chandrasekhar, a fórmula vai a zero: fica um mínimo. */
export function raioDaAnaBranca(massa: number): number {
  const x = Math.min(massa / RESTO.chandrasekhar, 0.999);
  return RESTO.raioDaAnaBranca * Math.sqrt(x ** (-2 / 3) - x ** (2 / 3));
}
const S = RESTO.siriusB;
/** Constante da lei de Mestel, em bilhões de anos, tirada de Sirius B. */
const MESTEL = S.resfriamento / (S.massa ** (5 / 7) * (S.raio ** 2 * (S.temperatura / E.temperaturaDoSol) ** 4) ** (-5 / 7));
/** Brilho de uma anã branca que esfria há `tempo` bilhões de anos. */
export const brilhoDaAnaBranca = (massa: number, tempo: number): number =>
  ((MESTEL * massa ** (5 / 7)) / Math.max(tempo, RESTO.resfriamentoMinimo)) ** (7 / 5);

function calcularResto(massa: number, idade: number, tipo: Exclude<TipoDeEstrela, 'estrela'>): DadosDaEstrela {
  const base = { vida: Infinity, raiosX: 0, erupcoes: 'fracas' as const, tipo };
  if (tipo === 'anaBranca') {
    const origem = origemDaAnaBranca(massa), resfriamento = Math.max(RESTO.resfriamentoMinimo, idade - vidaDaEstrela(origem));
    const luminosidade = brilhoDaAnaBranca(massa, resfriamento), raio = raioDaAnaBranca(massa);
    const temperatura = E.temperaturaDoSol * (luminosidade / raio ** 2) ** 0.25;
    return { ...base, luminosidade, raio, temperatura, borda: raio, origem, resfriamento, zona: zonaDe(luminosidade, temperatura) };
  }
  // Sem luz que aqueça um planeta: a estrela de nêutrons brilha em raios X, e o buraco negro sozinho não brilha.
  const raio = tipo === 'neutrons' ? RESTO.neutrons.raio : RESTO.raioPorMassa * massa;
  return { ...base, luminosidade: 0, raio, temperatura: 0, borda: tipo === 'neutrons' ? raio : RESTO.ultimaOrbita * raio, zona: zonaDe(0, 0) };
}

/** Por quanto tempo a estrela emite o máximo de raios X, em bilhões de anos. */
function faseAtiva(massa: number): number {
  const f = E.faseAtiva;
  if (massa <= f[0][0]) return f[0][1];
  for (let i = 1; i < f.length; i++)
    if (massa <= f[i]![0]) {
      const [m0, t0] = f[i - 1]!, [m1, t1] = f[i]!;
      return t0 * (t1 / t0) ** ((massa - m0) / (m1 - m0));
    }
  return f.at(-1)![1];
}

type Coeficientes = readonly [number, number, number, number, number];
/** Luz do limite, em relação à que a Terra recebe. Fora da faixa publicada, usa a temperatura mais próxima. */
export function limiteDeLuz([s, a, b, c, d]: Coeficientes, temperatura: number): number {
  const t = limitar(temperatura, ZONA.temperaturaMinima, ZONA.temperaturaMaxima) - 5780;
  return s + t * (a + t * (b + t * (c + t * d)));
}
/** Em UA. */
export const distanciaDaLuz = (luminosidade: number, luz: number): number => Math.sqrt(luminosidade / luz);

export type MotivoDaEstrela =
  | 'massaBaixa' | 'massaAlta' | 'jovem' | 'fimDaVida' | 'vidaCurta' | 'erupcoes' | 'faceTravada' | 'metais' | 'anaBranca' | 'semLuz';
/** `impede`: a estrela não permite planetas earthlike. Os outros motivos são só avisos. */
export interface ParecerDaEstrela { permite: boolean; motivos: { motivo: MotivoDaEstrela; impede: boolean }[] }

/** Só a estrela, sem as companheiras: veja `avaliarEstrelas`. */
export function avaliarEstrela(e: Estrela, d = calcularEstrela(e)): ParecerDaEstrela {
  const motivos: ParecerDaEstrela['motivos'] = [];
  const se = (condicao: boolean, motivo: MotivoDaEstrela, impede = false) => { if (condicao) motivos.push({ motivo, impede }); };
  // Planetas earthlike em volta de uma anã branca: só muito perto, enquanto ela esfria (Agol, 2011).
  if (d.tipo === 'anaBranca') {
    se(true, 'anaBranca');
    se(true, 'faceTravada');
    se(e.metais < E.metalParaRochosos, 'metais');
    return { permite: true, motivos };
  }
  if (d.tipo !== 'estrela') return { permite: false, motivos: [{ motivo: 'semLuz', impede: true }] };
  se(e.massa < E.earthlikeMinima, 'massaBaixa', true);
  se(e.massa > E.earthlikeMaxima, 'massaAlta', true);
  se(e.idade >= d.vida * 0.999, 'fimDaVida', true);
  se(e.idade < E.idadeMinimaParaVida && d.vida > E.idadeMinimaParaVida, 'jovem');
  se(d.vida < 5 && e.massa <= E.earthlikeMaxima, 'vidaCurta');
  se(d.erupcoes !== 'fracas', 'erupcoes');
  se(e.massa < 0.6, 'faceTravada');
  se(e.metais < E.metalParaRochosos, 'metais');
  return { permite: !motivos.some((m) => m.impede), motivos };
}

/** O sistema permite earthlike se alguma estrela permitir. */
export function avaliarEstrelas(e: Estrela): ParecerDaEstrela & { cada: ParecerDaEstrela[] } {
  const cada = estrelasDe(e).map((q) => avaliarEstrela(q));
  return { ...cada[0]!, permite: cada.some((p) => p.permite), cada };
}

/** Maior massa de estrela comum que ainda vive na idade dada. */
export function massaQueVive(idade: number): number {
  if (vidaDaEstrela(E.massaMaxima) >= idade) return E.massaMaxima;
  let a = Math.log(E.massaMinima), b = Math.log(E.massaMaxima);
  for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (vidaDaEstrela(Math.exp(m)) >= idade) a = m; else b = m; }
  return Math.exp(a);
}

type Faixa = readonly [number, number];
const UNIVERSO = [RESTO.idadeMinima, E.idadeDoUniverso] as const;

/** Faixa de massa de cada tipo. Numa anã branca, a estrela que a formou já precisa ter morrido na idade dada. */
export function massasDoTipo(tipo: TipoDeEstrela, idade: number, earthlike = false): Faixa {
  if (tipo === 'neutrons') return [RESTO.neutrons.minima, RESTO.neutrons.maxima];
  if (tipo === 'buracoNegro') return [RESTO.buracoMinimo, RESTO.buracoMaximo];
  if (tipo === 'anaBranca') {
    const maior = RESTO.anaBranca.at(-1)![0], origem = Math.max(RESTO.origemMinima, Math.min(maior, massaQueVive(idade - RESTO.resfriamentoMinimo)));
    return [massaDaAnaBranca(origem), massaDaAnaBranca(maior)];
  }
  return earthlike ? [E.earthlikeMinima, E.earthlikeMaxima] : [E.massaMinima, Math.min(E.massaMaxima, Math.max(E.massaMinima, massaQueVive(idade)))];
}

/**
 * Limites dos controles da primeira estrela. Com `earthlike`, só o que permite planetas com água líquida e vida.
 * Uma estrela comum limita a idade pela vida dela; as companheiras se ajustam à idade escolhida. No God Mode
 * (`deus`), a estrela comum passa das faixas medidas, e `earthlike` não vale.
 */
export function limitesDaEstrela(e: Pick<Estrela, 'massa' | 'tipo' | 'idade'>, earthlike: boolean, deus = false): { massa: Faixa; idade: Faixa; metais: Faixa } {
  earthlike &&= !deus;
  const tipo = tipoDaEstrelaDe(e), metais = deus ? [DEUS.metalMinimo, DEUS.metalMaximo] as const
    : earthlike ? [E.metalParaRochosos, E.metalMaximo] as const : [E.metalMinimo, E.metalMaximo] as const;
  if (tipo !== 'estrela') return { massa: massasDoTipo(tipo, e.idade), idade: UNIVERSO, metais };
  const vida = vidaDaEstrela(e.massa);
  return {
    massa: deus ? [DEUS.estrelaMinima, DEUS.estrelaMaxima] as const : earthlike ? [E.earthlikeMinima, E.earthlikeMaxima] as const : [E.massaMinima, E.massaMaxima] as const,
    idade: deus ? [DEUS.idadeMinima, idadeMaxima(e.massa)] as const : earthlike
      ? [E.idadeMinimaParaVida, Math.min(E.idadeDoUniverso, vida * E.parteDaVida)] as const
      : [Math.min(E.idadeMinima, vida / 10), idadeMaxima(e.massa)] as const,
    metais,
  };
}

/** Faixa da luz e da temperatura livres do God Mode, em vezes a calculada. */
export const LIMITES_LIVRES = { luz: [1 / DEUS.luzLivre, DEUS.luzLivre], temperatura: [1 / DEUS.temperaturaLivre, DEUS.temperaturaLivre] } as const;

/**
 * Traz a estrela para dentro dos limites. A vida depende da massa, então a idade pode mudar junto, e as companheiras depois dela.
 * A luz e a temperatura livres do God Mode continuam, mesmo fora dele: são dados da estrela.
 */
export function ajustarEstrela(e: Estrela, earthlike: boolean, deus = false): Estrela {
  const tipo = tipoDaEstrelaDe(e), dele = (massa: number) => limitesDaEstrela({ massa, tipo, idade: e.idade }, earthlike, deus);
  let massa = e.massa, l = dele(massa);
  if (tipo === 'estrela') { massa = limitar(e.massa, l.massa[0], l.massa[1]); l = dele(massa); }
  const idade = limitar(e.idade, l.idade[0], l.idade[1]);
  if (tipo !== 'estrela') { l = limitesDaEstrela({ massa, tipo, idade }, earthlike, deus); massa = limitar(massa, l.massa[0], l.massa[1]); }
  const livre = tipo === 'estrela' && e.livre ? {
    luz: limitar(e.livre.luz, ...LIMITES_LIVRES.luz), temperatura: limitar(e.livre.temperatura, ...LIMITES_LIVRES.temperatura),
  } : null;
  const saida: Estrela = {
    massa, idade, metais: limitar(e.metais, l.metais[0], l.metais[1]), ...(e.tipo && e.tipo !== 'estrela' && { tipo: e.tipo }),
    ...(livre && (livre.luz !== 1 || livre.temperatura !== 1) && { livre }),
  };
  return e.companheiras?.length ? { ...saida, companheiras: e.companheiras.map((c) => ajustarCompanheira(c, idade)) } : saida;
}

/** A massa da companheira cabe no tipo dela e na idade do sistema. */
export function ajustarCompanheira(c: Companheira, idade: number): Companheira {
  const [menor, maior] = massasDoTipo(c.tipo, idade);
  return { ...c, massa: limitar(c.massa, menor, maior) };
}

export function sortearEstrela(s: { entre(a: number, b: number): number }, earthlike: boolean): Estrela {
  const [menor, maior] = limitesDaEstrela(SOL, earthlike).massa;
  // No logaritmo, para as pequenas, que são a maioria, também saírem bastante.
  const massa = 10 ** s.entre(Math.log10(menor), Math.log10(maior)), l = limitesDaEstrela({ massa, idade: 0 }, earthlike);
  return { massa, idade: s.entre(l.idade[0], l.idade[1]), metais: s.entre(Math.max(-0.5, l.metais[0]), 0.35) };
}

/** Letra da classe, pela temperatura da superfície, em K. */
export const tipoDaEstrela = (temperatura: number) =>
  ([[3700, 'M'], [5200, 'K'], [6000, 'G'], [7500, 'F'], [10_000, 'A'], [30_000, 'B']] as const).find(([ate]) => temperatura < ate)?.[1] ?? 'O';

/** Vida da estrela que acaba primeiro, em bilhões de anos. Restos não acabam. */
export const vidaMaisCurta = (e: Estrela): number => Math.min(...estrelasDe(e).map((q) => calcularEstrela({ ...q, idade: 0 }).vida));

/** Classe para mostrar: a letra pela temperatura, ou a marca do resto. */
export const classeDaEstrela = (d: Pick<DadosDaEstrela, 'tipo' | 'temperatura'>) =>
  d.tipo === 'anaBranca' ? 'D' as const : d.tipo === 'neutrons' ? 'N' as const : d.tipo === 'buracoNegro' ? 'BN' as const : tipoDaEstrela(d.temperatura);

/** Cor aparente, em luz linear de 0 a 1: luz de um corpo quente vista pelas três cores da tela. */
export function corDaEstrela(kelvin: number): [number, number, number] {
  // Restos sem luz própria: um branco azulado, só para aparecerem.
  if (!(kelvin > 0)) return [0.75, 0.85, 1];
  // Planck em 610, 550 e 465 nm, dividido pelo branco de 6500 K.
  const planck = (nm: number, t: number) => 1 / (Math.exp(1.4388e7 / (nm * t)) - 1);
  const c = [610, 550, 465].map((nm) => planck(nm, kelvin) / planck(nm, 6500)), maior = Math.max(...c);
  return [c[0]! / maior, c[1]! / maior, c[2]! / maior];
}
