/** O que a massa, a idade e os metais dizem de uma estrela. Fórmulas e fontes em `constantes.ts`. */
import { ESTRELA as E, ZONA } from './constantes';
import { degrau, limitar, mistura } from './esfera';

/** Escolhas do usuário. */
export interface Estrela {
  /** Em massas do Sol. */
  readonly massa: number;
  /** Em bilhões de anos. */
  readonly idade: number;
  /** Quantidade de elementos pesados, em potências de 10: 0 é igual ao Sol, −1 é um décimo. */
  readonly metais: number;
}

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

export function calcularEstrela({ massa, idade }: Estrela): DadosDaEstrela {
  const meia = naMeiaIdade(massa), vida = vidaDaEstrela(massa);
  const momento = limitar(idade / vida, 0, 1) / (E.idadeDoSol / E.vidaDoSol);
  const clareou = 1 / (1 + E.clareia * (1 - momento));
  const luminosidade = (meia.luz / acerto.luz) * clareou;
  const temperatura = meia.temperatura * (E.temperaturaDoSol / acerto.temperatura) * clareou ** ((1 - 2 * E.raioComBrilho) / 4);
  const fase = faseAtiva(massa);
  const raiosX = E.raiosXNoInicio * Math.max(1, idade / fase) ** -E.quedaDosRaiosX;
  const em = (c: Coeficientes) => distanciaDaLuz(luminosidade, limiteDeLuz(c, temperatura));
  return {
    luminosidade, temperatura, vida, raiosX,
    raio: Math.sqrt(luminosidade) / (temperatura / E.temperaturaDoSol) ** 2,
    erupcoes: raiosX > E.erupcoesFortes ? 'fortes' : raiosX > E.erupcoesMedias ? 'medias' : 'fracas',
    zona: { otimistaInterna: em(ZONA.venus), interna: em(ZONA.estufa), externa: em(ZONA.maxima), otimistaExterna: em(ZONA.marte) },
  };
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

export type MotivoDaEstrela = 'massaBaixa' | 'massaAlta' | 'jovem' | 'fimDaVida' | 'vidaCurta' | 'erupcoes' | 'faceTravada' | 'metais';
/** `impede`: a estrela não permite planetas earthlike. Os outros motivos são só avisos. */
export interface ParecerDaEstrela { permite: boolean; motivos: { motivo: MotivoDaEstrela; impede: boolean }[] }

export function avaliarEstrela(e: Estrela, d = calcularEstrela(e)): ParecerDaEstrela {
  const motivos: ParecerDaEstrela['motivos'] = [];
  const se = (condicao: boolean, motivo: MotivoDaEstrela, impede = false) => { if (condicao) motivos.push({ motivo, impede }); };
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

/** Limites dos controles. Com `earthlike`, só o que permite planetas com água líquida e vida. */
export function limitesDaEstrela(massa: number, earthlike: boolean) {
  const vida = vidaDaEstrela(massa);
  return {
    massa: earthlike ? [E.earthlikeMinima, E.earthlikeMaxima] as const : [E.massaMinima, E.massaMaxima] as const,
    idade: earthlike
      ? [E.idadeMinimaParaVida, Math.min(E.idadeDoUniverso, vida * E.parteDaVida)] as const
      : [Math.min(E.idadeMinima, vida / 10), idadeMaxima(massa)] as const,
    metais: earthlike ? [E.metalParaRochosos, E.metalMaximo] as const : [E.metalMinimo, E.metalMaximo] as const,
  };
}

/** Traz a estrela para dentro dos limites. A vida depende da massa, então a idade pode mudar junto. */
export function ajustarEstrela(e: Estrela, earthlike: boolean): Estrela {
  const [menor, maior] = limitesDaEstrela(1, earthlike).massa, massa = limitar(e.massa, menor, maior), l = limitesDaEstrela(massa, earthlike);
  return { massa, idade: limitar(e.idade, l.idade[0], l.idade[1]), metais: limitar(e.metais, l.metais[0], l.metais[1]) };
}

export function sortearEstrela(s: { entre(a: number, b: number): number }, earthlike: boolean): Estrela {
  const [menor, maior] = limitesDaEstrela(1, earthlike).massa;
  // No logaritmo, para as pequenas, que são a maioria, também saírem bastante.
  const massa = 10 ** s.entre(Math.log10(menor), Math.log10(maior)), l = limitesDaEstrela(massa, earthlike);
  return { massa, idade: s.entre(l.idade[0], l.idade[1]), metais: s.entre(Math.max(-0.5, l.metais[0]), 0.35) };
}

/** Letra da classe, pela temperatura da superfície, em K. */
export const tipoDaEstrela = (temperatura: number) =>
  ([[3700, 'M'], [5200, 'K'], [6000, 'G'], [7500, 'F'], [10_000, 'A'], [30_000, 'B']] as const).find(([ate]) => temperatura < ate)?.[1] ?? 'O';

/** Cor aparente, em luz linear de 0 a 1: luz de um corpo quente vista pelas três cores da tela. */
export function corDaEstrela(kelvin: number): [number, number, number] {
  // Planck em 610, 550 e 465 nm, dividido pelo branco de 6500 K.
  const planck = (nm: number, t: number) => 1 / (Math.exp(1.4388e7 / (nm * t)) - 1);
  const c = [610, 550, 465].map((nm) => planck(nm, kelvin) / planck(nm, 6500)), maior = Math.max(...c);
  return [c[0]! / maior, c[1]! / maior, c[2]! / maior];
}
