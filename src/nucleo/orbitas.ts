/**
 * Órbitas em volta da estrela: onde cada planeta está, quais podem colidir e
 * para onde mover um deles. Distâncias em UA, tempo em anos, ângulos em graus.
 * O plano de referência é x, y, com z para cima.
 */
import { limiteDosSatelites, type Aneis } from './astros';
import { ORBITA as O } from './constantes';
import { limitar } from './esfera';
import type { DadosDaEstrela, Estrela } from './estrela';
import type { Hospedeiro } from './estrelas';
import { calcularMundo, type Corpo } from './mundo';

/** O lugar da órbita no espaço. Não muda o clima, então não faz parte de `Corpo`. */
export interface Orbita {
  /** Direção do ponto mais próximo da estrela, contada a partir do nó. */
  readonly periastro: number;
  /** Onde o planeta começa: parte da volta desde o periastro, em graus. */
  readonly posicao: number;
  /** Inclinação da órbita. */
  readonly plano: number;
  /** Nó: direção em que a órbita inclinada sobe. */
  readonly no: number;
}
export const ORBITA_PLANA: Orbita = { periastro: 0, posicao: 0, plano: 0, no: 0 };

export interface Trajeto extends Orbita { readonly distancia: number; readonly excentricidade: number }

/** Um planeta visto só pela gravidade. Massa e raio em relação à Terra. */
export interface Astro extends Trajeto {
  readonly id: string; readonly massa: number; readonly raio: number; readonly densidade: number;
  /** Num sistema com mais de uma estrela, em volta de quem gira. */
  readonly em?: Hospedeiro;
}

export type Ponto = [x: number, y: number, z: number];
export interface Movimento { p: Ponto; v: Ponto }

const GRAU = Math.PI / 180;
/** Gravidade do Sol, em UA³ por ano². */
export const GM_DO_SOL = 4 * Math.PI ** 2;

export const astroDe = (id: string, c: Corpo, orbita: Orbita, estrela: Estrela, dados: DadosDaEstrela): Astro => {
  const { raio, densidade } = calcularMundo(c, estrela, dados);
  return { id, massa: c.massa, raio, densidade, distancia: c.distancia, excentricidade: c.excentricidade, ...orbita, ...(c.em && { em: c.em }) };
};

export const anoDe = (distancia: number, massaDaEstrela: number): number => Math.sqrt(distancia ** 3 / massaDaEstrela);
const periastroDe = (a: Trajeto) => a.distancia * (1 - a.excentricidade);
const afastamento = (a: Trajeto) => a.distancia * (1 + a.excentricidade);

/** Equação de Kepler, M = E − e·sen E, resolvida por Newton. Ângulos em radianos. */
export function anomalia(media: number, e: number): number {
  const m = media - 2 * Math.PI * Math.round(media / (2 * Math.PI));
  let E = e < 0.8 ? m : Math.PI * Math.sign(m || 1);
  for (let i = 0; i < 30; i++) {
    const d = (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-13) break;
  }
  return E;
}

/** Leva um ponto do plano da órbita, com o periastro em x, para o espaço. */
export function girar(t: Orbita, x: number, y: number): Ponto {
  const w = t.periastro * GRAU, n = t.no * GRAU, i = t.plano * GRAU;
  const a = x * Math.cos(w) - y * Math.sin(w), b = x * Math.sin(w) + y * Math.cos(w), c = b * Math.cos(i);
  return [a * Math.cos(n) - c * Math.sin(n), a * Math.sin(n) + c * Math.cos(n), b * Math.sin(i)];
}

/** Ponto da órbita em uma anomalia excêntrica, em radianos. */
export function pontoDaOrbita(t: Trajeto, E: number): Ponto {
  return girar(t, t.distancia * (Math.cos(E) - t.excentricidade), t.distancia * Math.sqrt(1 - t.excentricidade ** 2) * Math.sin(E));
}

/** Anomalia excêntrica depois de um tempo. */
export const anomaliaEm = (t: Trajeto, massaDaEstrela: number, anos: number): number =>
  anomalia(t.posicao * GRAU + 2 * Math.PI * ((anos / anoDe(t.distancia, massaDaEstrela)) % 1), t.excentricidade);

export const posicaoEm = (t: Trajeto, massaDaEstrela: number, anos: number): Ponto => pontoDaOrbita(t, anomaliaEm(t, massaDaEstrela, anos));

/** Posição e velocidade, em UA por ano. `gm` é a soma das gravidades da estrela e do planeta. */
export function movimentoEm(t: Trajeto, massaDaEstrela: number, anos: number, gm = GM_DO_SOL * massaDaEstrela): Movimento {
  const E = anomaliaEm(t, massaDaEstrela, anos), { distancia: a, excentricidade: e } = t;
  const n = Math.sqrt(gm / a) / (1 - e * Math.cos(E));
  return { p: pontoDaOrbita(t, E), v: girar(t, -n * Math.sin(E), n * Math.sqrt(1 - e * e) * Math.cos(E)) };
}

/** A órbita que um astro segue a partir de uma posição e velocidade. `distancia` é negativa se ele está solto. */
export function trajetoDe({ p, v }: Movimento, gm: number): Trajeto {
  const [x, y, z] = p, [a, b, c] = v, r = Math.hypot(x, y, z), v2 = a * a + b * b + c * c, rv = x * a + y * b + z * c;
  const distancia = 1 / (2 / r - v2 / gm);
  const h: Ponto = [y * c - z * b, z * a - x * c, x * b - y * a], hh = Math.hypot(...h) || 1e-300;
  const ex = p.map((q, k) => ((v2 - gm / r) * q - rv * v[k]!) / gm) as Ponto, excentricidade = Math.hypot(...ex);
  const plano = Math.acos(limitar(h[2] / hh, -1, 1)), deitada = Math.hypot(h[0], h[1]) < 1e-10 * hh;
  const no = deitada ? 0 : Math.atan2(h[0], -h[1]);
  // Eixos do plano da órbita: um aponta para o nó, o outro fica 90° à frente.
  const u: Ponto = [Math.cos(no), Math.sin(no), 0], w: Ponto = [(h[1] * u[2] - h[2] * u[1]) / hh, (h[2] * u[0] - h[0] * u[2]) / hh, (h[0] * u[1] - h[1] * u[0]) / hh];
  const em = (q: Ponto) => Math.atan2(q[0] * w[0] + q[1] * w[1] + q[2] * w[2], q[0] * u[0] + q[1] * u[1] + q[2] * u[2]);
  const periastro = excentricidade < 1e-9 ? 0 : em(ex);
  let media = 0;
  if (distancia > 0) {
    const f = em(p) - periastro, E = 2 * Math.atan2(Math.sqrt(1 - excentricidade) * Math.sin(f / 2), Math.sqrt(1 + excentricidade) * Math.cos(f / 2));
    media = E - excentricidade * Math.sin(E);
  }
  const graus = (q: number) => ((q / GRAU) % 360 + 360) % 360;
  return { distancia, excentricidade, plano: plano / GRAU, no: graus(no), periastro: graus(periastro), posicao: graus(media) };
}

/** Distância, em UA, em que o planeta cai na estrela ou é despedaçado por ela. */
export function limiteDaEstrela(massaDaEstrela: number, raioDaEstrela: number, densidade: number): number {
  const razao = (O.densidadeDoSol * massaDaEstrela) / raioDaEstrela ** 3 / densidade;
  return O.raioDoSol * raioDaEstrela * Math.max(1, O.roche * Math.cbrt(razao));
}

/** Raio de Hill de dois planetas juntos, em UA. */
export const hillMutuo = (a: Astro, b: Astro, massaDaEstrela: number): number =>
  Math.cbrt(((a.massa + b.massa) * O.massaDaTerra) / (3 * massaDaEstrela)) * ((a.distancia + b.distancia) / 2);

/**
 * Espaço entre duas órbitas no ponto em que mais se aproximam, em raios de Hill. Escolha: os critérios publicados usam a
 * distância média e órbitas quase redondas; contar o alongamento é mais cauteloso. Também ignora a inclinação.
 */
export function folgaEntre(a: Astro, b: Astro, massaDaEstrela: number): number {
  const [dentro, fora] = a.distancia <= b.distancia ? [a, b] : [b, a];
  return (periastroDe(fora) - afastamento(dentro)) / hillMutuo(a, b, massaDaEstrela);
}

/**
 * `cruzam` e `perto` terminam em colisão ou fuga. `apertado` é só um risco a longo prazo. Entre satélites, `centro` é o
 * planeta: `estrela` quer dizer que o satélite seria despedaçado por ele, `longe`, que escaparia, e `anel`, que passa pelos anéis.
 */
export type Problema = (
  | { tipo: 'estrela' | 'longe'; nivel: 'grave'; ids: [string] }
  /** Fora da faixa estável do hospedeiro: perto demais do par, ou longe demais da estrela, que a outra puxa. */
  | { tipo: 'estrelas'; nivel: 'grave'; ids: [string]; lado: 'dentro' | 'fora' }
  | { tipo: 'anel'; nivel: 'aviso'; ids: [string] }
  | { tipo: 'cruzam' | 'perto'; nivel: 'grave'; ids: [string, string]; folga: number }
  | { tipo: 'apertado'; nivel: 'aviso'; ids: [string, string]; folga: number }
) & { centro?: string };

/** Confere as regras de estabilidade. Os mais graves vêm antes. `folgado` pede também a dois planetas a folga de três. */
export function avaliarOrbitas(astros: readonly Astro[], massaDaEstrela: number, raioDaEstrela: number, folgado = astros.length > 2): Problema[] {
  const saida: Problema[] = [], ordem = [...astros].sort((a, b) => a.distancia - b.distancia);
  for (const a of ordem)
    if (periastroDe(a) < limiteDaEstrela(massaDaEstrela, raioDaEstrela, a.densidade)) saida.push({ tipo: 'estrela', nivel: 'grave', ids: [a.id] });
  for (let i = 0; i < ordem.length; i++) for (let j = i + 1; j < ordem.length; j++) {
    const a = ordem[i]!, b = ordem[j]!, folga = folgaEntre(a, b, massaDaEstrela), ids: [string, string] = [a.id, b.id];
    if (folga < O.folgaMinima) saida.push({ tipo: folga <= 0 ? 'cruzam' : 'perto', nivel: 'grave', ids, folga });
    else if (folgado && j === i + 1 && folga < O.folgaComTres) saida.push({ tipo: 'apertado', nivel: 'aviso', ids, folga });
  }
  return saida.sort((a, b) => Number(b.nivel === 'grave') - Number(a.nivel === 'grave'));
}

/** Planeta visto pelos satélites dele. Massa, raio e densidade em relação à Terra; distância até a estrela em UA. */
export interface Planetario { id: string; massa: number; raio: number; densidade: number; distancia: number; excentricidade: number; aneis: Aneis | null }

/** As mesmas regras entre os satélites de um planeta, mais o limite em que ele os segura e os anéis. Distâncias em UA, a partir dele. */
export function avaliarSatelites(luas: readonly Astro[], p: Planetario, massaDaEstrela: number, folgado = luas.length > 2): Problema[] {
  const saida: Problema[] = avaliarOrbitas(luas, p.massa * O.massaDaTerra, (p.raio * O.raioDaTerra) / O.raioDoSol, folgado);
  for (const a of luas) {
    if (a.distancia * (1 + a.excentricidade) > limiteDosSatelites(p, massaDaEstrela, a.excentricidade)) saida.push({ tipo: 'longe', nivel: 'grave', ids: [a.id] });
    else if (p.aneis && periastroDe(a) < p.aneis.externo * p.raio * O.raioDaTerra && afastamento(a) > p.aneis.interno * p.raio * O.raioDaTerra)
      saida.push({ tipo: 'anel', nivel: 'aviso', ids: [a.id] });
  }
  return saida.map((q) => ({ ...q, centro: p.id })).sort((a, b) => Number(b.nivel === 'grave') - Number(a.nivel === 'grave'));
}

export type Avaliacao = (astros: readonly Astro[], folgado?: boolean) => Problema[];

/**
 * Distância mais próxima da atual em que este planeta não tem nenhum aviso, ou nulo se não houver. Prefere um lugar
 * em que outro planeta, criado depois, não traga aviso.
 */
export function distanciaEstavel(
  astros: readonly Astro[], id: string, massaDaEstrela: number, raioDaEstrela: number, faixa: readonly [number, number],
): number | null {
  return distanciaSemProblema(astros, id, (a, folgado) => avaliarOrbitas(a, massaDaEstrela, raioDaEstrela, folgado), faixa);
}

export function distanciaSemProblema(astros: readonly Astro[], id: string, avaliar: Avaliacao, [menor, maior]: readonly [number, number]): number | null {
  const este = astros.find((a) => a.id === id)!, PASSO = 1.005;
  const serve = (distancia: number, folgado?: boolean) => distancia >= menor && distancia <= maior
    && !avaliar(astros.map((a) => (a === este ? { ...a, distancia } : a)), folgado).some((p) => (p.ids as string[]).includes(id));
  for (const folgado of [true, undefined]) {
    if (serve(este.distancia, folgado)) return este.distancia;
    for (let k = 1, longe = PASSO; longe < maior / menor; k++, longe = PASSO ** k)
      for (const d of [este.distancia * longe, este.distancia / longe]) {
        const redonda = Number(d.toPrecision(4));
        if (serve(redonda, folgado)) return redonda;
      }
  }
  return null;
}
