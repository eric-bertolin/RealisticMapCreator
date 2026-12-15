/** A estrela e os planetas em volta dela. Como em `planeta.ts`, cada mudança cria outro objeto. */
import { AGUA, ORBITA, PLANETA } from '../nucleo/constantes';
import { estrelaEm } from '../nucleo/envelhecer';
import { calcularEstrela, SOL, type Estrela } from '../nucleo/estrela';
import { LUGAR_DO_SOL, type Lugar } from '../nucleo/galaxia';
import type { Desfecho } from '../nucleo/gravidade';
import { astroDe, avaliarOrbitas, distanciaEstavel, type Astro, type Orbita, type Problema, type Trajeto } from '../nucleo/orbitas';
import { envelhecidos, escolhasIniciais, mudarEscolhas, novaSemente, trocarEstrela, ultimoMomento, type Escolhas } from './planeta';

export interface Sistema {
  readonly id: string;
  readonly nome: string;
  /** Na galáxia, em raios dela. Não muda depois de criado. */
  readonly lugar: Lugar;
  readonly estrela: Estrela;
  /** O usuário já confirmou a estrela. */
  readonly estrelaCriada: boolean;
  /** Milhões de anos desde o começo, iguais para todos. Cada planeta só é calculado até ele quando é aberto. */
  readonly momento: number;
  /** Na ordem de criação. No máximo um ainda está sendo criado. */
  readonly planetas: readonly Escolhas[];
}

export const sistemaInicial = (dados: Partial<Sistema> = {}): Sistema =>
  ({ id: crypto.randomUUID(), nome: '', lugar: LUGAR_DO_SOL, estrela: SOL, estrelaCriada: false, momento: 0, planetas: [], ...dados });
export const criados = (s: Sistema): Escolhas[] => s.planetas.filter((p) => p.corpoCriado);
export const acharPlaneta = (s: Sistema, id: string | null): Escolhas | undefined => s.planetas.find((p) => p.id === id);
/** Até onde alguma história já vai. */
export const alcance = (s: Sistema): number => Math.max(s.momento, ...s.planetas.map(ultimoMomento));
/** O sistema já avançou, e a história deste planeta ainda não chegou lá. */
export const atrasado = (s: Sistema, e: Escolhas): boolean => ultimoMomento(e) < s.momento;

/** Quem muda de momento leva o sistema junto. */
export function trocarPlaneta(s: Sistema, novo: Escolhas): Sistema {
  const antes = acharPlaneta(s, novo.id);
  return {
    ...s, planetas: antes ? s.planetas.map((p) => (p === antes ? novo : p)) : [...s.planetas, novo],
    momento: antes && antes.momento !== novo.momento ? novo.momento : s.momento,
  };
}

/** A estrela vale desde o começo, então as histórias dos planetas recomeçam. */
export function mudarEstrela(s: Sistema, estrela: Estrela): Sistema {
  const mudancas = s.planetas.map((p) => mudarEscolhas(p, trocarEstrela(p, estrela)));
  return { ...s, estrela, planetas: mudancas.map((m) => m.novas), momento: mudancas.some((m) => m.perde === 'tudo') ? 0 : s.momento };
}

/** O primeiro número livre. */
export function nomeLivre(usados: readonly { readonly nome: string }[], nome: (numero: number) => string): string {
  for (let n = 1; ; n++) if (!usados.some((p) => p.nome === nome(n))) return nome(n);
}

export const estrelaDoMomento = (s: Sistema): Estrela => estrelaEm(s.estrela, s.momento);

/** Um planeta no momento do sistema, pela foto mais próxima que ele tiver. */
export function planetaNoMomento(s: Sistema, e: Escolhas): ReturnType<typeof envelhecidos> {
  const momento = momentoMaisPerto(e, s.momento);
  return { ...envelhecidos({ ...e, momento }), estrela: estrelaDoMomento(s) };
}
export const momentoMaisPerto = (e: Escolhas, momento: number): number =>
  [0, ...e.fotos.map((f) => f.momentoMa)].reduce((a, b) => (Math.abs(b - momento) < Math.abs(a - momento) ? b : a));

/** Planetas vistos pela gravidade. `trocar` mostra um deles com outros valores, ainda não confirmados. */
export function astrosDe(s: Sistema, trocar?: Pick<Escolhas, 'id' | 'corpo' | 'orbita'>): Astro[] {
  const estrela = estrelaDoMomento(s), dados = calcularEstrela(estrela);
  return s.planetas.filter((p) => p.corpoCriado || p.id === trocar?.id).map((p) => {
    const { id, corpo, orbita } = p.id === trocar?.id ? trocar : p;
    return astroDe(id, corpo, orbita, estrela, dados);
  });
}
const medidas = (s: Sistema): [number, number] => [s.estrela.massa, calcularEstrela(estrelaDoMomento(s)).raio];
export const problemasDe = (s: Sistema, astros: readonly Astro[], folgado?: boolean): Problema[] => avaliarOrbitas(astros, ...medidas(s), folgado);
export const distanciaCorrigida = (
  s: Sistema, astros: readonly Astro[], id: string, faixa: readonly [number, number] = [PLANETA.distanciaMinima, PLANETA.distanciaMaxima],
): number | null => distanciaEstavel(astros, id, ...medidas(s), faixa);

/** Um planeta novo, ainda não confirmado, em um lugar livre. */
export function comPlanetaNovo(s: Sistema, nome: string): { sistema: Sistema; id: string } {
  const novo = escolhasIniciais(s.estrela, nome), sistema = { ...s, planetas: [...s.planetas, novo] };
  const distancia = distanciaCorrigida(sistema, astrosDe(sistema, novo), novo.id) ?? novo.corpo.distancia;
  // Longe do lugar que o próximo ocuparia, para os planetas não ficarem em fila.
  const orbita = { ...novo.orbita, posicao: (s.planetas.length * 137) % 360 };
  return { sistema: trocarPlaneta(sistema, { ...novo, orbita, corpo: { ...novo.corpo, distancia } }), id: novo.id };
}

const arredondar = (t: Trajeto): Pick<Trajeto, 'distancia' | 'excentricidade'> & { orbita: Orbita } => {
  const g = (v: number) => Number(v.toFixed(3));
  return {
    distancia: Number(t.distancia.toPrecision(4)), excentricidade: Number(t.excentricidade.toFixed(3)),
    orbita: { periastro: g(t.periastro), posicao: g(t.posicao), plano: g(t.plano), no: g(t.no) },
  };
};

/**
 * O sistema depois do que a gravidade fez. Quem caiu ou fugiu some. Dois que colidem viram um, sem placas nem
 * continentes, porque a superfície derrete. `mudaram` são os outros planetas que foram parar em uma órbita diferente.
 */
export function aplicarDesfecho(s: Sistema, d: Desfecho): { sistema: Sistema; mudaram: string[] } {
  if (d.tipo === 'estavel') return { sistema: s, mudaram: [] };
  const mudaram: string[] = [], [maior, menor] = d.envolvidos.map((id) => acharPlaneta(s, id)!);
  const planetas = s.planetas.flatMap((e): Escolhas[] => {
    if (!e.corpoCriado) return [e];
    const fica = d.restantes.find((r) => r.id === e.id);
    if (!fica) return [];
    const { distancia, excentricidade, orbita } = arredondar(fica.trajeto);
    if (d.tipo === 'colisao' && e === maior) {
      const a = maior.corpo, b = menor!.corpo, massa = a.massa + b.massa;
      return [{
        ...escolhasIniciais(s.estrela, e.nome), id: e.id, corpoCriado: true, orbita, semente: novaSemente(),
        crostaUnica: e.crostaUnica, quantidadeDePlacas: e.quantidadeDePlacas, ilhas: e.ilhas,
        agua: Math.min(AGUA.maxima, e.agua + menor!.agua),
        corpo: { ...a, massa: Number(massa.toPrecision(4)), ferro: (a.ferro * a.massa + b.ferro * b.massa) / massa, distancia, excentricidade },
      }];
    }
    const outra = Math.abs(distancia / e.corpo.distancia - 1) > ORBITA.mudancaNotavel || Math.abs(excentricidade - e.corpo.excentricidade) > ORBITA.mudancaNotavel;
    if (!outra) return [{ ...e, orbita }];
    mudaram.push(e.id);
    return [{ ...mudarEscolhas(e, { corpo: { ...e.corpo, distancia, excentricidade } }).novas, orbita }];
  });
  return { sistema: { ...s, planetas }, mudaram };
}
