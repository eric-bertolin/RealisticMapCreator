/**
 * O que o usuário escolheu para um planeta.
 * Cada mudança cria outro objeto; os mapas nunca são alterados no lugar.
 */
import type { Bloco, CamadaDaFoto, Planeta, ResumoDoMomento } from '../armazenamento/formato';
import type { Desenho } from '../nucleo/campos';
import type { Continentes } from '../nucleo/continentes';
import { GRADE_MEDIA } from '../nucleo/grade';
import { estrelaEm } from '../nucleo/envelhecer';
import { calcularEstrela, SOL, type Estrela } from '../nucleo/estrela';
import { dadosDoHospedeiro, hospedeiroValido, type Hospedeiro } from '../nucleo/estrelas';
import type { Aneis } from '../nucleo/astros';
import { calcularMundo, condicoesDe, mudarGas, TERRA_DE_HOJE, type Centro, type Corpo } from '../nucleo/mundo';
import { PLANETA, type CondicoesDoPlaneta } from '../nucleo/constantes';
import { ORBITA_PLANA, type Orbita } from '../nucleo/orbitas';
import type { Giro, Placas } from '../nucleo/placas';
import { vazio, type Retoques } from '../nucleo/retoques';

/** O que o usuário desenha, em um momento. */
export interface Mapas {
  readonly placas: Placas | null;
  readonly giros: readonly Giro[];
  readonly continentes: Continentes | null;
}

/** Foto de um momento depois do começo. */
export interface Instante {
  readonly momentoMa: number;
  /** Placas e crosta compactadas. Nulo na crosta única, em que nada anda. */
  readonly estado: Uint8Array<ArrayBuffer> | null;
  readonly giros: readonly Giro[];
  readonly resumo: ResumoDoMomento;
  /** O que o usuário redesenhou neste momento. */
  readonly edicao?: Mapas & { readonly continentes: Continentes };
}

/** `placas`, `giros` e `continentes` são os do momento que está na tela. Estrela, planeta e água são os do começo. */
export interface Escolhas extends Mapas {
  readonly id: string;
  readonly nome: string;
  /** A mesma em todos os planetas do sistema. */
  readonly estrela: Estrela;
  readonly corpo: Corpo;
  readonly orbita: Orbita;
  /** Num satélite, o planeta em volta do qual ele gira, copiado como a estrela: mudar o planeta recomeça a história do satélite. */
  readonly centro: Centro | null;
  /** Só aparência: não mudam o clima nem a história. */
  readonly aneis: Aneis | null;
  /** O usuário já confirmou o planeta. */
  readonly corpoCriado: boolean;
  readonly semente: string;
  readonly crostaUnica: boolean;
  readonly quantidadeDePlacas: number;
  /** Em oceanos da Terra. */
  readonly agua: number;
  readonly ilhas: boolean;
  /** Em milhões de anos desde o desenho dos continentes. */
  readonly momento: number;
  /** Os mapas do momento 0, quando a tela mostra outro. */
  readonly inicio: Mapas | null;
  /** Em ordem de tempo, sem o momento 0. */
  readonly fotos: readonly Instante[];
  /** Até onde a história ia antes de o usuário mudar o passado. */
  readonly refazerAte: number | null;
  /** Edições do God Mode, no máximo uma por momento. Não andam com o tempo: cada momento tem as suas. */
  readonly retoques: readonly Retoques[];
  /** No God Mode, o usuário diz que há água líquida e vida, contra o cálculo. Não muda o clima nem a história. */
  readonly vidaForcada: boolean;
  /** Planeta salvo que ainda não foi aberto: os mapas e as fotos acima estão vazios, e o que vale é isto. */
  readonly fechado?: Planeta;
}

export type Foto = Partial<Record<CamadaDaFoto, Bloco>>;

export const novaSemente = (): string => crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36);

export const escolhasIniciais = (estrela: Estrela = SOL, nome = '', em: Hospedeiro = 'A'): Escolhas => ({
  id: crypto.randomUUID(), nome, estrela, corpo: corpoPara(estrela, em === 'A' ? TERRA_DE_HOJE : { ...TERRA_DE_HOJE, em }), orbita: ORBITA_PLANA, centro: null, aneis: null, corpoCriado: false,
  semente: novaSemente(), crostaUnica: false, quantidadeDePlacas: 12, placas: null, giros: [],
  continentes: null, agua: 1, ilhas: true, momento: 0, inicio: null, fotos: [], refazerAte: null, retoques: [], vidaForcada: false,
});

const ZONA_DO_SOL = calcularEstrela(SOL).zona.interna;

/** No mesmo lugar da zona habitável em que a Terra está. Sem zona (um resto sem luz), fica a 1 UA. */
function corpoPara(estrela: Estrela, corpo: Corpo): Corpo {
  const zona = dadosDoHospedeiro(estrela, hospedeiroValido(estrela, corpo.em)).zona.interna;
  const distancia = zona > 0 ? Math.max(PLANETA.distanciaMinima, Math.min(PLANETA.distanciaMaxima, Number((zona / ZONA_DO_SOL).toPrecision(3)))) : 1;
  return { ...corpo, distancia };
}

/** Enquanto o planeta não é criado, ele acompanha a estrela. */
export const trocarEstrela = (e: Escolhas, estrela: Estrela): Partial<Escolhas> =>
  e.corpoCriado || e.centro ? { estrela } : { estrela, corpo: corpoPara(estrela, e.corpo) };

export const instanteDe = (e: Escolhas): Instante | null => e.fotos.find((f) => f.momentoMa === e.momento) ?? null;
export const ultimoMomento = (e: Escolhas): number => e.fotos.at(-1)?.momentoMa ?? 0;
/** Edições do God Mode no momento da tela. */
export const retoquesDe = (e: Pick<Escolhas, 'retoques' | 'momento'>): Retoques | null => e.retoques.find((r) => r.momentoMa === e.momento) ?? null;
/** Troca as edições do momento da tela. Sem nenhuma edição, o momento sai da lista. */
export const trocarRetoques = (e: Escolhas, r: Omit<Retoques, 'momentoMa'>): Pick<Escolhas, 'retoques'> => ({
  retoques: [...e.retoques.filter((q) => q.momentoMa !== e.momento), ...(vazio(r) ? [] : [{ ...r, momentoMa: e.momento }])]
    .sort((a, b) => a.momentoMa - b.momentoMa),
});
export const mapasDe = ({ placas, giros, continentes }: Mapas): Mapas => ({ placas, giros, continentes });
export const mapasDoInicio = (e: Escolhas): Mapas => e.inicio ?? mapasDe(e);

/** Estrela, planeta e parte da água que resta no momento da tela. */
export function envelhecidos(e: Escolhas): { estrela: Estrela; corpo: Corpo; restante: number } {
  const i = instanteDe(e);
  if (!i) return { estrela: e.estrela, corpo: e.corpo, restante: 1 };
  return {
    estrela: estrelaEm(e.estrela, e.momento), corpo: mudarGas(e.corpo, 'co2', i.resumo.co2),
    restante: Math.max(0, 1 - i.resumo.perdida / e.agua),
  };
}

const DO_COMECO = ['estrela', 'corpo', 'centro', 'semente', 'crostaUnica'] as const, DO_MOMENTO = ['placas', 'giros', 'continentes'] as const;

/**
 * Aplica uma mudança do usuário. O que vem depois dela no tempo deixa de valer:
 * `perde` diz se são só as fotos seguintes ou a história toda.
 */
export function mudarEscolhas(e: Escolhas, mudancas: Partial<Escolhas>): { novas: Escolhas; perde: 'nada' | 'depois' | 'tudo' } {
  if (e.fechado) throw new Error('O planeta precisa ser aberto antes de mudar');
  const ultimo = ultimoMomento(e);
  const mudou = (nomes: readonly (keyof Escolhas)[]) => nomes.some((nome) =>
    nome in mudancas && mudancas[nome] !== e[nome] && (nome in SO_TEXTO ? JSON.stringify(mudancas[nome]) !== JSON.stringify(e[nome]) : true));
  // As edições do God Mode de um momento que deixa de existir vão junto com ele.
  if (ultimo && mudou(DO_COMECO))
    return { novas: { ...e, ...mapasDoInicio(e), momento: 0, inicio: null, fotos: [], refazerAte: ultimo, retoques: e.retoques.filter((r) => !r.momentoMa), ...mudancas }, perde: 'tudo' };
  if (!ultimo || !mudou(DO_MOMENTO)) return { novas: { ...e, ...mudancas }, perde: 'nada' };
  const perde = ultimo > e.momento, novas: Escolhas = { ...e, ...mudancas }, { continentes } = novas;
  const fotos = e.fotos.filter((f) => f.momentoMa <= e.momento);
  if (e.momento && continentes) fotos[fotos.length - 1] = { ...fotos.at(-1)!, edicao: { ...mapasDe(novas), continentes } };
  const retoques = novas.retoques.filter((r) => r.momentoMa <= e.momento);
  return { novas: { ...novas, fotos, retoques, refazerAte: perde ? ultimo : e.refazerAte }, perde: perde ? 'depois' : 'nada' };
}
const SO_TEXTO = { estrela: 1, corpo: 1, centro: 1 };

/** Cópia com outro nome, no começo da história: leva os dados, o desenho e as edições do começo, e a história é refeita quando pedida. */
export const copiaDoComeco = (e: Escolhas, nome: string): Escolhas => ({
  ...e, ...mapasDoInicio(e), id: crypto.randomUUID(), nome, momento: 0, inicio: null, fotos: [], refazerAte: null,
  retoques: e.retoques.filter((r) => !r.momentoMa),
});

export function condicoesDasEscolhas(e: Escolhas): CondicoesDoPlaneta {
  const { estrela, corpo } = envelhecidos(e), dados = calcularEstrela(estrela);
  return condicoesDe(corpo, calcularMundo(corpo, estrela, dados, e.centro));
}

function mesmasCondicoes(a: Escolhas, b: Escolhas): boolean {
  if (a.estrela === b.estrela && a.corpo === b.corpo && a.centro === b.centro && instanteDe(a) === instanteDe(b)) return true;
  const x = condicoesDasEscolhas(a), y = condicoesDasEscolhas(b);
  return (Object.keys(x) as (keyof CondicoesDoPlaneta)[]).every((nome) => x[nome] === y[nome]);
}

/** O relevo precisa de continentes e, se houver placas móveis, delas também. */
export function paraDesenho(e: Escolhas): Desenho | null {
  if (!e.continentes || (!e.crostaUnica && !e.placas)) return null;
  return {
    semente: e.semente, crostaUnica: e.crostaUnica, placas: e.crostaUnica ? null : e.placas, giros: e.giros,
    continentes: e.continentes, ilhas: e.ilhas, n: GRADE_MEDIA,
  };
}

/** As duas escolhas dão o mesmo planeta? A quantidade de água não muda a forma, só gera aviso. */
export function mesmoRelevo(a: Escolhas, b: Escolhas): boolean {
  return a.momento === b.momento && instanteDe(a)?.estado === instanteDe(b)?.estado && retoquesDe(a) === retoquesDe(b) && envelhecidos(a).restante === envelhecidos(b).restante
    && a.semente === b.semente && a.crostaUnica === b.crostaUnica && a.continentes === b.continentes
    && a.ilhas === b.ilhas && (a.crostaUnica || (a.placas === b.placas && a.giros === b.giros)) && mesmasCondicoes(a, b);
}
