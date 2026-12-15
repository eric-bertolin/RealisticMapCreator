/** A estrela e os planetas em volta dela. Como em `planeta.ts`, cada mudança cria outro objeto. */
import { raioDeHill } from '../nucleo/astros';
import { AGUA, CINTURAO, COMETA, ORBITA, PLANETA } from '../nucleo/constantes';
import { estrelaEm } from '../nucleo/envelhecer';
import { calcularEstrela, SOL, type Estrela } from '../nucleo/estrela';
import {
  avaliarComEstrelas, dadosDoHospedeiro, faixaDoHospedeiro, hospedeiroDe, hospedeiroSemCompanheira, hospedeiroValido, medidasDoHospedeiro, type Hospedeiro,
} from '../nucleo/estrelas';
import { LUGAR_DO_SOL, type Lugar } from '../nucleo/galaxia';
import type { Desfecho } from '../nucleo/gravidade';
import { calcularMundo, type Centro } from '../nucleo/mundo';
import {
  astroDe, avaliarSatelites, distanciaSemProblema, type Astro, type Orbita, type Planetario, type Problema, type Trajeto,
} from '../nucleo/orbitas';
import {
  avaliarCinturao, avaliarCometa, avisoDasEstrelas, cinturaoLivre, lugarDoCinturao, sortearCometa, type AvisoDePequeno, type Cinturao, type Cometa,
} from '../nucleo/pequenos';
import { criarSorteio } from '../nucleo/sorteio';
import { copiaDoComeco, envelhecidos, escolhasIniciais, mudarEscolhas, novaSemente, trocarEstrela, ultimoMomento, type Escolhas } from './planeta';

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
  readonly cinturoes: readonly Cinturao[];
  readonly cometas: readonly Cometa[];
}

export const sistemaInicial = (dados: Partial<Sistema> = {}): Sistema =>
  ({ id: crypto.randomUUID(), nome: '', lugar: LUGAR_DO_SOL, estrela: SOL, estrelaCriada: false, momento: 0, planetas: [], cinturoes: [], cometas: [], ...dados });
export const criados = (s: Sistema): Escolhas[] => s.planetas.filter((p) => p.corpoCriado);
export const acharPlaneta = (s: Sistema, id: string | null): Escolhas | undefined => s.planetas.find((p) => p.id === id);
/** Até onde alguma história já vai. */
export const alcance = (s: Sistema): number => Math.max(s.momento, ...s.planetas.map(ultimoMomento));
/** O sistema já avançou, e a história deste planeta ainda não chegou lá. */
export const atrasado = (s: Sistema, e: Escolhas): boolean => ultimoMomento(e) < s.momento;

/** O que um satélite precisa saber do planeta dele. */
export const centroDe = (p: Pick<Escolhas, 'id' | 'corpo'>): Centro =>
  ({ id: p.id, massa: p.corpo.massa, distancia: p.corpo.distancia, excentricidade: p.corpo.excentricidade, ...(p.corpo.em && { em: p.corpo.em }) });
/** Satélites de um planeta, na ordem de criação. */
export const satelitesDe = (s: Sistema, id: string): Escolhas[] => s.planetas.filter((p) => p.centro?.id === id);
export const planetaDe = (s: Sistema, e: Escolhas): Escolhas | undefined => (e.centro ? acharPlaneta(s, e.centro.id) : undefined);

/**
 * Leva a cada satélite os dados atuais do planeta dele. Se o planeta mudou de tamanho ou de órbita, a história do satélite
 * recomeça, como quando a estrela muda. Satélites de um planeta que sumiu somem com ele.
 */
export function acertarSatelites(s: Sistema): Sistema {
  let mudou = false;
  const planetas = s.planetas.flatMap((e): Escolhas[] => {
    if (!e.centro) return [e];
    const p = acharPlaneta(s, e.centro.id);
    if (!p) { mudou = true; return []; }
    const centro = centroDe(p);
    if (JSON.stringify(centro) === JSON.stringify(e.centro)) return [e];
    mudou = true;
    return [e.fechado ? { ...e, centro } : mudarEscolhas(e, { centro }).novas];
  });
  return mudou ? { ...s, planetas } : s;
}

/** Quem muda de momento leva o sistema junto. */
export function trocarPlaneta(s: Sistema, novo: Escolhas): Sistema {
  const antes = acharPlaneta(s, novo.id);
  return acertarSatelites({
    ...s, planetas: antes ? s.planetas.map((p) => (p === antes ? novo : p)) : [...s.planetas, novo],
    momento: antes && antes.momento !== novo.momento ? novo.momento : s.momento,
  });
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
/** Em volta de quem um planeta gira; num satélite, o do planeta dele. */
export const hospedeiroDoPlaneta = (s: Sistema, e: Pick<Escolhas, 'corpo' | 'centro'>): Hospedeiro =>
  hospedeiroValido(s.estrela, e.centro ? e.centro.em : e.corpo.em);
/** Massa das estrelas de um hospedeiro, em massas do Sol. */
export const massaEm = (s: Sistema, em: Hospedeiro): number => medidasDoHospedeiro(s.estrela, em)[0];

/** Um planeta no momento do sistema, pela foto mais próxima que ele tiver. */
export function planetaNoMomento(s: Sistema, e: Escolhas): ReturnType<typeof envelhecidos> {
  const momento = momentoMaisPerto(e, s.momento);
  return { ...envelhecidos({ ...e, momento }), estrela: estrelaDoMomento(s) };
}
export const momentoMaisPerto = (e: Escolhas, momento: number): number =>
  [0, ...e.fotos.map((f) => f.momentoMa)].reduce((a, b) => (Math.abs(b - momento) < Math.abs(a - momento) ? b : a));

type Troca = Pick<Escolhas, 'id' | 'corpo' | 'orbita'>;

/** Planetas vistos pela gravidade, sem os satélites. `trocar` mostra um deles com outros valores, ainda não confirmados. */
export function astrosDe(s: Sistema, trocar?: Troca): Astro[] {
  const estrela = estrelaDoMomento(s), dados = calcularEstrela(estrela);
  return s.planetas.filter((p) => !p.centro && (p.corpoCriado || p.id === trocar?.id)).map((p) => {
    const { id, corpo, orbita } = p.id === trocar?.id ? trocar : p;
    return astroDe(id, corpo, orbita, estrela, dados);
  });
}

/** Os satélites de um planeta vistos pela gravidade, com distâncias a partir dele. */
export function astrosDosSatelites(s: Sistema, id: string, trocar?: Troca): Astro[] {
  const estrela = estrelaDoMomento(s), dados = calcularEstrela(estrela);
  return satelitesDe(s, id).filter((p) => p.corpoCriado || p.id === trocar?.id).map((p) => {
    const { id: qual, corpo, orbita } = p.id === trocar?.id ? trocar : p;
    return astroDe(qual, corpo, orbita, estrela, dados);
  });
}

/** O planeta como os satélites o veem. */
export function planetarioDe(s: Sistema, id: string, trocar?: Troca): Planetario | null {
  const p = acharPlaneta(s, id);
  if (!p) return null;
  const corpo = trocar?.id === id ? trocar.corpo : p.corpo, estrela = estrelaDoMomento(s), m = calcularMundo(corpo, estrela, calcularEstrela(estrela));
  return { id, massa: corpo.massa, raio: m.raio, densidade: m.densidade, distancia: corpo.distancia, excentricidade: corpo.excentricidade, aneis: p.aneis };
}

export function problemasDosSatelites(s: Sistema, id: string, trocar?: Troca, folgado?: boolean): Problema[] {
  const p = planetarioDe(s, id, trocar);
  return p ? avaliarSatelites(astrosDosSatelites(s, id, trocar), p, massaEm(s, hospedeiroDoPlaneta(s, acharPlaneta(s, id)!)), folgado) : [];
}

/** Problemas de todas as órbitas: entre planetas e entre os satélites de cada um. */
export function todosOsProblemas(s: Sistema): Problema[] {
  const planetas = s.planetas.filter((p) => !p.centro && p.corpoCriado && s.planetas.some((q) => q.centro?.id === p.id));
  return [...problemasDe(s, astrosDe(s)), ...planetas.flatMap((p) => problemasDosSatelites(s, p.id))];
}

/** Faixa de distâncias de um satélite, em UA a partir do planeta: perto do chão até o raio de Hill. */
export function faixaDoSatelite(s: Sistema, id: string): [number, number] {
  const p = planetarioDe(s, id)!, chao = p.raio * ORBITA.raioDaTerra;
  return [1.5 * chao, Math.max(3 * chao, raioDeHill(p.massa, p.distancia, 0, massaEm(s, hospedeiroDoPlaneta(s, acharPlaneta(s, id)!))))];
}

export function distanciaCorrigidaDoSatelite(s: Sistema, astros: readonly Astro[], id: string, centro: string): number | null {
  const p = planetarioDe(s, centro);
  if (!p) return null;
  const massa = massaEm(s, hospedeiroDoPlaneta(s, acharPlaneta(s, centro)!));
  return distanciaSemProblema(astros, id, (a, folgado) => avaliarSatelites(a, p, massa, folgado), faixaDoSatelite(s, centro));
}
/** Problemas entre planetas: cada grupo em volta do seu hospedeiro, mais a faixa estável dele. */
export const problemasDe = (s: Sistema, astros: readonly Astro[], folgado?: boolean): Problema[] => avaliarComEstrelas(astros, estrelaDoMomento(s), folgado);
export const distanciaCorrigida = (
  s: Sistema, astros: readonly Astro[], id: string, faixa: readonly [number, number] = [PLANETA.distanciaMinima, PLANETA.distanciaMaxima],
): number | null => distanciaSemProblema(astros, id, (a, folgado) => problemasDe(s, a, folgado), faixa);

/** Um satélite novo, ainda não confirmado: pequeno como a Lua, no primeiro lugar livre a partir de 30 raios do planeta. */
export function comSateliteNovo(s: Sistema, centro: string, nome: string): { sistema: Sistema; id: string } {
  const p = acharPlaneta(s, centro)!, planetario = planetarioDe(s, centro)!, base = escolhasIniciais(s.estrela, nome);
  const corpo = { ...base.corpo, tipo: 'anao' as const, gelo: 0, massa: 0.0123, ferro: 0, excentricidade: 0, pressao: PLANETA.pressaoMinima, oxigenio: 0, inclinacao: 0,
    distancia: Number((30 * planetario.raio * ORBITA.raioDaTerra).toPrecision(4)) };
  const novo: Escolhas = { ...base, corpo, centro: centroDe(p), orbita: { ...base.orbita, posicao: (satelitesDe(s, centro).length * 137) % 360 } };
  const sistema = { ...s, planetas: [...s.planetas, novo] };
  const distancia = distanciaCorrigidaDoSatelite(sistema, astrosDosSatelites(sistema, centro, novo), novo.id, centro) ?? corpo.distancia;
  return { sistema: trocarPlaneta(sistema, { ...novo, corpo: { ...corpo, distancia } }), id: novo.id };
}

/** Um planeta novo, ainda não confirmado, em um lugar livre. */
/**
 * Hospedeiro de um planeta novo: a primeira estrela, se a zona habitável dela couber na faixa estável; senão, o
 * primeiro em que couber.
 */
export function hospedeiroNovo(e: Estrela): Hospedeiro {
  for (const em of ['A', 'B', 'AB', 'C', 'ABC'] as const) {
    if (hospedeiroValido(e, em) !== em) continue;
    const zona = dadosDoHospedeiro(e, em).zona, [menor, maior] = faixaDoHospedeiro(e, em);
    if (zona.interna > 0 && zona.interna > menor * 1.1 && zona.externa < maior) return em;
  }
  return 'A';
}

export function comPlanetaNovo(s: Sistema, nome: string): { sistema: Sistema; id: string } {
  const em = hospedeiroNovo(s.estrela), base = escolhasIniciais(s.estrela, nome, em);
  const novo = base, sistema = { ...s, planetas: [...s.planetas, novo] };
  const distancia = distanciaCorrigida(sistema, astrosDe(sistema, novo), novo.id) ?? novo.corpo.distancia;
  // Longe do lugar que o próximo ocuparia, para os planetas não ficarem em fila.
  const orbita = { ...novo.orbita, posicao: (s.planetas.length * 137) % 360 };
  return { sistema: trocarPlaneta(sistema, { ...novo, orbita, corpo: { ...novo.corpo, distancia } }), id: novo.id };
}

/**
 * Cópia de um planeta ou satélite, no começo da história, numa órbita sem problemas. Os satélites de um planeta
 * não vão junto.
 */
export function comCopia(s: Sistema, original: Escolhas, nome: string): { sistema: Sistema; id: string } {
  const base = copiaDoComeco(original, nome), orbita = { ...base.orbita, posicao: (base.orbita.posicao + 180) % 360 };
  const novo: Escolhas = { ...base, orbita }, sistema = { ...s, planetas: [...s.planetas, novo] };
  const distancia = novo.centro
    ? distanciaCorrigidaDoSatelite(sistema, astrosDosSatelites(sistema, novo.centro.id, novo), novo.id, novo.centro.id)
    : distanciaCorrigida(sistema, astrosDe(sistema, novo), novo.id);
  return { sistema: trocarPlaneta(sistema, distancia === null ? novo : { ...novo, corpo: { ...novo.corpo, distancia } }), id: novo.id };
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
  // Só os que estavam na simulação: os planetas, ou os satélites de um deles.
  const participa = (e: Escolhas) => e.corpoCriado && (d.centro ? e.centro?.id === d.centro : !e.centro && hospedeiroDoPlaneta(s, e) === (d.em ?? 'A'));
  // Os satélites do menor se espalham na colisão.
  const perdidos = d.tipo === 'colisao' && !d.centro ? new Set(satelitesDe(s, menor!.id).map((e) => e.id)) : new Set<string>();
  const planetas = s.planetas.flatMap((e): Escolhas[] => {
    if (perdidos.has(e.id)) return [];
    if (!participa(e)) return [e];
    const fica = d.restantes.find((r) => r.id === e.id);
    if (!fica) return [];
    const { distancia, excentricidade, orbita } = arredondar(fica.trajeto);
    if (d.tipo === 'colisao' && e === maior) {
      const a = maior.corpo, b = menor!.corpo, massa = a.massa + b.massa;
      const gelo = a.gelo === undefined ? {} : { gelo: (a.gelo * a.massa + (b.gelo ?? 0) * b.massa) / massa };
      return [{
        ...escolhasIniciais(s.estrela, e.nome), id: e.id, corpoCriado: true, orbita, semente: novaSemente(), centro: e.centro, aneis: e.aneis,
        crostaUnica: e.crostaUnica, quantidadeDePlacas: e.quantidadeDePlacas, ilhas: e.ilhas,
        agua: Math.min(AGUA.maxima, e.agua + menor!.agua),
        corpo: { ...a, massa: Number(massa.toPrecision(4)), ferro: (a.ferro * a.massa + b.ferro * b.massa) / massa, distancia, excentricidade, ...gelo },
      }];
    }
    const outra = Math.abs(distancia / e.corpo.distancia - 1) > ORBITA.mudancaNotavel || Math.abs(excentricidade - e.corpo.excentricidade) > ORBITA.mudancaNotavel;
    if (!outra) return [{ ...e, orbita }];
    mudaram.push(e.id);
    return [{ ...mudarEscolhas(e, { corpo: { ...e.corpo, distancia, excentricidade } }).novas, orbita }];
  });
  return { sistema: acertarSatelites({ ...s, planetas }), mudaram };
}

/** Avisos de cinturões e cometas. Não impedem nada: eles não entram na gravidade. */
/** Planetas do mesmo hospedeiro, e a massa e a borda dele. */
function vizinhos(s: Sistema, em: Hospedeiro): { planetas: Astro[]; massa: number; raio: number } {
  const estrela = estrelaDoMomento(s), [massa, raio] = medidasDoHospedeiro(estrela, em);
  return { planetas: astrosDe(s).filter((a) => hospedeiroValido(estrela, a.em) === em), massa, raio };
}

/** Avisos de cinturões e cometas. Não impedem nada: eles não entram na gravidade. */
export function avisosDosPequenos(s: Sistema): AvisoDePequeno[] {
  return [
    ...s.cinturoes.flatMap((c) => {
      const em = hospedeiroValido(s.estrela, c.em), v = vizinhos(s, em);
      return [...avaliarCinturao(c, v.planetas, v.massa), ...avisoDasEstrelas(c.id, [c.interno, c.externo], faixaDoHospedeiro(s.estrela, em))];
    }),
    ...s.cometas.flatMap((c) => {
      const em = hospedeiroValido(s.estrela, c.em), v = vizinhos(s, em);
      return [...avaliarCometa(c, v.planetas, v.massa, v.raio), ...avisoDasEstrelas(c.id, [c.periastro, c.afastamento], faixaDoHospedeiro(s.estrela, em))];
    }),
  ];
}

/** O maior pedaço do cinturão longe dos planetas e dentro da faixa estável, ou nulo. */
export const cinturaoCorrigido = (s: Sistema, c: Cinturao): [number, number] | null => {
  const em = hospedeiroValido(s.estrela, c.em), v = vizinhos(s, em);
  return cinturaoLivre(c, v.planetas, v.massa, faixaDoHospedeiro(s.estrela, em));
};

export function comCinturaoNovo(s: Sistema, nome: string): { sistema: Sistema; id: string } {
  const em = hospedeiroNovo(s.estrela), v = vizinhos(s, em), L = dadosDoHospedeiro(estrelaDoMomento(s), em).luminosidade;
  const [interno, externo] = lugarDoCinturao(v.planetas, v.massa, L, faixaDoHospedeiro(s.estrela, em));
  const c: Cinturao = {
    id: crypto.randomUUID(), nome, interno, externo, massa: CINTURAO.massaPrincipal, gelo: interno > 3 * Math.sqrt(L) ? 0.6 : 0.1,
    espessura: CINTURAO.espessuraInicial, ...(em !== 'A' && { em }),
  };
  return { sistema: { ...s, cinturoes: [...s.cinturoes, c] }, id: c.id };
}

/** O primeiro cometa é como o Halley; os seguintes são sorteados. */
export function comCometaNovo(s: Sistema, nome: string): { sistema: Sistema; id: string } {
  const id = crypto.randomUUID(), em = hospedeiroNovo(s.estrela), L = dadosDoHospedeiro(estrelaDoMomento(s), em).luminosidade, f = Math.sqrt(L), h = COMETA.halley;
  const dados = s.cometas.length ? sortearCometa(criarSorteio(id, 'cometa'), L) : {
    periastro: Number((h.periastro * f).toPrecision(3)), afastamento: Number((h.afastamento * f).toPrecision(3)), raio: h.raio,
    // Começa chegando perto da estrela, para a cauda aparecer logo.
    orbita: { periastro: 112, posicao: 358, plano: h.plano, no: 59 },
  };
  return { sistema: { ...s, cometas: [...s.cometas, { id, nome, ...dados, ...(em !== 'A' && { em }) }] }, id };
}

/**
 * Sem uma companheira. Quem girava em volta dela some, com os satélites; quem girava em volta de um par que deixou de
 * existir passa a girar em volta de quem sobrou.
 */
export function semCompanheira(s: Sistema, qual: 1 | 2): Sistema {
  const companheiras = (s.estrela.companheiras ?? []).filter((_, i) => i !== qual - 1);
  const { companheiras: _, ...sozinha } = s.estrela, estrela: Estrela = companheiras.length ? { ...s.estrela, companheiras } : sozinha;
  const novo = <T extends { readonly em?: Hospedeiro }>(q: T): T | null => {
    const em = hospedeiroSemCompanheira(hospedeiroDe(q), qual);
    if (!em) return null;
    const { em: __, ...resto } = q;
    return (em === 'A' ? resto : { ...resto, em }) as T;
  };
  const planetas = s.planetas.flatMap((p): Escolhas[] => {
    if (p.centro) return [p];
    const corpo = novo(p.corpo);
    if (!corpo) return [];
    return [corpo.em === p.corpo.em ? p : p.fechado ? { ...p, corpo } : mudarEscolhas(p, { corpo }).novas];
  });
  const pequenos = <T extends { readonly em?: Hospedeiro }>(l: readonly T[]) => l.flatMap((q) => { const n = novo(q); return n ? [n] : []; });
  return mudarEstrela(acertarSatelites({ ...s, planetas, cinturoes: pequenos(s.cinturoes), cometas: pequenos(s.cometas) }), estrela);
}
