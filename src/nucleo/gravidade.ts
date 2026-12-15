/**
 * Gravidade passo a passo, até um planeta colidir, cair na estrela ou fugir.
 *
 * Método misto de Chambers (1999), em coordenadas heliocêntricas democráticas (Duncan et al., 1998): cada planeta segue
 * a própria elipse exata, e os empurrões entre eles entram a cada passo. Quando dois se aproximam, a parte deles passa
 * para um cálculo com passo variável. Distâncias em UA, tempo em anos, massas em relação ao Sol.
 */
import { ORBITA as O } from './constantes';
import type { Estrela } from './estrela';
import { centroDoHospedeiro, estrelasDoHospedeiro, lobulo, lugaresDasEstrelas, membrosDe, type Hospedeiro } from './estrelas';
import { anoDe, GM_DO_SOL, limiteDaEstrela, movimentoEm, trajetoDe, type Astro, type Movimento, type Trajeto } from './orbitas';
import type { Tarefa } from './tarefa';

export interface PedidoDeGravidade {
  massaDaEstrela: number;
  /** Em relação ao Sol. */
  raioDaEstrela: number;
  astros: readonly Astro[];
  /** Momento das órbitas de onde a simulação parte. */
  anos: number;
  /**
   * Entre satélites, o planeta faz o papel da estrela, e passar desta distância, em UA, já é fuga: a estrela leva o satélite.
   * Sem ela, foge quem se solta e passa de `ORBITA.fuga` vezes o tamanho do sistema.
   */
  fugaEm?: number;
  /**
   * Num sistema com mais de uma estrela, todas puxam, cada uma na própria órbita, que não muda. As posições contam a partir
   * do centro do hospedeiro. Escolha: os planetas não puxam as estrelas.
   */
  estrelas?: { estrela: Estrela; em: Hospedeiro };
}

/** Distância em que um planeta sai do lado do hospedeiro: o lóbulo de Roche dele no ponto mais próximo das estrelas de fora. */
export function saidaDoHospedeiro(e: Estrela, em: Hospedeiro): number | undefined {
  const [b, c] = e.companheiras ?? [], m = [e.massa, ...(e.companheiras ?? []).map((q) => q.massa)], quem = estrelasDoHospedeiro(em);
  let saida: number | undefined;
  const nivel = (o: typeof b, dentro: number[], fora: number[]) => {
    const meu = quem.filter((i) => [...dentro, ...fora].includes(i));
    if (!o || !meu.length || meu.length === dentro.length + fora.length) return;
    const lado = dentro.includes(meu[0]!) ? dentro : fora, outro = lado === dentro ? fora : dentro, soma = (l: number[]) => l.reduce((s, i) => s + m[i]!, 0);
    const r = lobulo(soma(lado), soma(outro)) * o.distancia * (1 - o.excentricidade);
    saida = Math.min(saida ?? Infinity, r);
  };
  nivel(b, [0], [1]);
  nivel(c, [0, 1], [2]);
  return saida;
}

/** Estrelas que puxam: gravidade, se fazem parte do hospedeiro e a distância de queda de cada planeta. */
interface Puxadas { estrela: Estrela; em: Hospedeiro; gm: number[]; dentro: boolean[]; queda: number[][]; inicio: number; lugares: Float64Array }

/** Números por astro em cada quadro: posição e velocidade em volta da estrela. */
export const NUMEROS_POR_ASTRO = 6;
/** Quadros de um trecho da simulação, para mostrar na tela. Cada um tem todos os astros, na ordem de `ids`. */
export interface Trecho { anos: Float64Array<ArrayBuffer>; estados: Float64Array<ArrayBuffer> }

export interface Desfecho {
  tipo: 'colisao' | 'queda' | 'fuga' | 'estavel';
  /** Tempo simulado até o fim. */
  anos: number;
  /** Quem colidiu (o maior primeiro), caiu ou fugiu. */
  envolvidos: string[];
  /** Órbita de cada planeta que sobrou. O que resulta de uma colisão fica com o nome do maior. */
  restantes: { id: string; trajeto: Trajeto }[];
  ids: string[];
  /** Entre satélites, o planeta em volta do qual eles giram. */
  centro?: string;
  /** Entre planetas, o hospedeiro deles. */
  em?: Hospedeiro;
  /** A história inteira em poucos quadros, e os últimos momentos em detalhe. */
  resumo: Trecho;
  final: Trecho;
}

const QUADROS_DO_RESUMO = 200, QUADROS_DO_FINAL = 480, PASSOS_POR_AVISO = 256;
/** Erro aceito em cada passo do encontro, em parte da distância e da velocidade. */
const TOLERANCIA = 1e-10;

/** Funções de Stumpff c0 a c3. */
const C = new Float64Array(4);
function stumpff(z: number): void {
  if (Math.abs(z) < 0.05) {
    C[3] = (1 - (z / 20) * (1 - (z / 42) * (1 - (z / 72) * (1 - z / 110)))) / 6;
    C[2] = (1 - (z / 12) * (1 - (z / 30) * (1 - (z / 56) * (1 - z / 90)))) / 2;
    C[1] = 1 - z * C[3]!;
    C[0] = 1 - z * C[2]!;
  } else {
    const r = Math.sqrt(Math.abs(z));
    C[0] = z > 0 ? Math.cos(r) : Math.cosh(r);
    C[1] = (z > 0 ? Math.sin(r) : Math.sinh(r)) / r;
    C[2] = (1 - C[0]!) / z;
    C[3] = (1 - C[1]!) / z;
  }
}

/** Anda um astro na própria órbita, aberta ou fechada (variáveis universais). */
export function andar(x: Float64Array, v: Float64Array, k: number, gm: number, dt: number, fundo = 0): void {
  const x0 = x[k]!, y0 = x[k + 1]!, z0 = x[k + 2]!, a0 = v[k]!, b0 = v[k + 1]!, c0 = v[k + 2]!;
  const r0 = Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0), eta = x0 * a0 + y0 * b0 + z0 * c0;
  const beta = (2 * gm) / r0 - (a0 * a0 + b0 * b0 + c0 * c0);
  let s = dt / r0, r = r0, g1 = 0, g2 = 0, g3 = 0, certo = false;
  for (let i = 0; i < 25; i++) {
    stumpff(beta * s * s);
    g1 = s * C[1]!; g2 = s * s * C[2]!; g3 = s * s * s * C[3]!;
    r = r0 * C[0]! + eta * g1 + gm * g2;
    const d = (r0 * g1 + eta * g2 + gm * g3 - dt) / r;
    s -= d;
    if (Math.abs(d) <= 1e-14 * Math.abs(s)) { certo = true; break; }
  }
  if (!certo && fundo < 12) { andar(x, v, k, gm, dt / 2, fundo + 1); andar(x, v, k, gm, dt / 2, fundo + 1); return; }
  const f = 1 - (gm * g2) / r0, g = dt - gm * g3, fv = (-gm * g1) / (r * r0), gv = 1 - (gm * g2) / r;
  x[k] = f * x0 + g * a0; x[k + 1] = f * y0 + g * b0; x[k + 2] = f * z0 + g * c0;
  v[k] = fv * x0 + gv * a0; v[k + 1] = fv * y0 + gv * b0; v[k + 2] = fv * z0 + gv * c0;
}

/** Menor distância ao quadrado entre dois astros durante um passo, por uma curva de grau 3. */
function menorDistancia(d0: number, d1: number, v0: number, v1: number, dt: number): number {
  let menor = Math.min(d0, d1);
  const a = v0 * dt, b = v1 * dt, p = 2 * d0 - 2 * d1 + a + b, q = -3 * d0 + 3 * d1 - 2 * a - b;
  const delta = q * q - 3 * p * a, testar = (t: number) => { if (t > 0 && t < 1) menor = Math.min(menor, ((p * t + q) * t + a) * t + d0); };
  if (Math.abs(p) < 1e-300) { if (q) testar(-a / (2 * q)); }
  else if (delta >= 0) { testar((-q + Math.sqrt(delta)) / (3 * p)); testar((-q - Math.sqrt(delta)) / (3 * p)); }
  return Math.max(0, menor);
}

/** Estado da simulação. `x` é a posição a partir da estrela; `v`, a velocidade a partir do centro de massa. */
export class Simulacao {
  readonly n: number;
  readonly x: Float64Array;
  readonly v: Float64Array;
  readonly m: Float64Array;
  /** Raio de cada astro e distância em que ele se perde na estrela. */
  readonly raio: Float64Array;
  readonly queda: Float64Array;
  readonly massa: number;
  anos = 0;
  dt = 0;
  /** Primeiro acontecimento, pelos números dos astros. */
  fim: { tipo: 'colisao' | 'queda' | 'fuga'; quem: number[] } | null = null;
  readonly #gm: number;
  /** Distância em que dois astros passam para o cálculo de encontro. */
  readonly #perto: Float64Array;
  readonly #x0: Float64Array;
  readonly #v0: Float64Array;
  readonly #longe: number;
  readonly #presoAte: boolean;
  readonly #em: boolean[];
  readonly #puxadas: Puxadas | null;

  constructor({ massaDaEstrela, raioDaEstrela, astros, anos, fugaEm, estrelas }: PedidoDeGravidade) {
    const n = (this.n = astros.length);
    this.massa = massaDaEstrela;
    this.#gm = GM_DO_SOL * massaDaEstrela;
    this.x = new Float64Array(3 * n); this.v = new Float64Array(3 * n); this.#x0 = new Float64Array(3 * n); this.#v0 = new Float64Array(3 * n);
    this.m = Float64Array.from(astros, (a) => a.massa * O.massaDaTerra);
    this.raio = Float64Array.from(astros, (a) => a.raio * O.raioDaTerra);
    this.queda = Float64Array.from(astros, (a) => limiteDaEstrela(massaDaEstrela, raioDaEstrela, a.densidade));
    this.#perto = Float64Array.from(astros, (a, i) =>
      a.distancia * Math.max(O.encontroMinimo, O.encontro * Math.cbrt(this.m[i]! / (3 * massaDaEstrela))));
    this.#longe = fugaEm ?? O.fuga * Math.max(...astros.map((a) => a.distancia * (1 + a.excentricidade)));
    this.#presoAte = fugaEm !== undefined;
    this.#em = astros.map(() => false);
    this.#puxadas = null;
    if (estrelas?.estrela.companheiras?.length) {
      const membros = membrosDe(estrelas.estrela), quem = estrelasDoHospedeiro(estrelas.em);
      this.#puxadas = {
        ...estrelas, inicio: anos, lugares: new Float64Array(3 * membros.length),
        gm: membros.map((q) => GM_DO_SOL * q.estrela.massa), dentro: membros.map((_, i) => quem.includes(i)),
        queda: membros.map((q) => astros.map((a) => limiteDaEstrela(q.estrela.massa, q.dados.borda, a.densidade))),
      };
    }
    astros.forEach((a, i) => {
      const { p, v } = movimentoEm(a, massaDaEstrela, anos, this.#gm + GM_DO_SOL * this.m[i]!);
      this.x.set(p, 3 * i); this.v.set(v, 3 * i);
    });
    // Velocidades a partir do centro de massa.
    const total = massaDaEstrela + this.m.reduce((a, b) => a + b, 0);
    for (let e = 0; e < 3; e++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += this.m[i]! * this.v[3 * i + e]!;
      for (let i = 0; i < n; i++) this.v[3 * i + e]! -= s / total;
    }
    this.ajustarPasso();
  }

  /** Posição e velocidade de um astro vistas da estrela. */
  movimento(i: number): Movimento {
    const { x, v, m } = this, s = [0, 1, 2].map((e) => m.reduce((t, q, j) => t + q * v[3 * j + e]!, 0) / this.massa);
    return { p: [x[3 * i]!, x[3 * i + 1]!, x[3 * i + 2]!], v: [v[3 * i]! + s[0]!, v[3 * i + 1]! + s[1]!, v[3 * i + 2]! + s[2]!] };
  }
  trajeto(i: number): Trajeto { return trajetoDe(this.movimento(i), this.#gm + GM_DO_SOL * this.m[i]!); }

  /** Energia total, para conferir a precisão. */
  energia(): number {
    const { n, x, v, m } = this;
    let e = 0;
    const p = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) { e += (m[i]! * v[3 * i + c]! ** 2) / 2; p[c]! += m[i]! * v[3 * i + c]!; }
      e -= (this.#gm * m[i]!) / Math.hypot(x[3 * i]!, x[3 * i + 1]!, x[3 * i + 2]!);
      for (let j = 0; j < i; j++)
        e -= (GM_DO_SOL * m[i]! * m[j]!) / Math.hypot(x[3 * i]! - x[3 * j]!, x[3 * i + 1]! - x[3 * j + 1]!, x[3 * i + 2]! - x[3 * j + 2]!);
    }
    return e + (p[0]! ** 2 + p[1]! ** 2 + p[2]! ** 2) / (2 * this.massa);
  }

  /** O passo segue o ponto mais rápido de todas as órbitas. Só muda quando a diferença é grande, porque cada troca custa precisão. */
  ajustarPasso(): void {
    let ano = Infinity;
    for (let i = 0; i < this.n; i++) {
      const t = this.trajeto(i), perto = Math.max(this.queda[i]!, t.distancia * (1 - t.excentricidade));
      ano = Math.min(ano, anoDe(perto, this.massa));
    }
    const novo = ano / O.passosPorVolta;
    if (novo < 0.8 * this.dt || novo > 1.6 * this.dt) this.dt = novo;
  }

  /** Planeta solto e longe demais para voltar. */
  conferirFuga(): void {
    for (let i = 0; i < this.n && !this.fim; i++) {
      const { p, v } = this.movimento(i), r = Math.hypot(...p);
      if (r > this.#longe && (this.#presoAte || (Math.hypot(...v) ** 2 / 2 > this.#gm / r && p[0] * v[0] + p[1] * v[1] + p[2] * v[2] > 0))) this.fim = { tipo: 'fuga', quem: [i] };
    }
  }

  passo(): void {
    const { n, x, v, dt } = this, x0 = this.#x0, v0 = this.#v0, em = this.#em;
    this.#empurrar(dt / 2);
    this.#puxar(dt / 2, this.anos);
    this.#arrastar(dt / 2);
    x0.set(x); v0.set(v);
    for (let i = 0; i < n; i++) { andar(x, v, 3 * i, this.#gm, dt); em[i] = false; }
    let algum = false;
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
      const perto = Math.max(this.#perto[i]!, this.#perto[j]!);
      if (this.#aproximacao(x0, v0, x, v, i, j, dt) < perto * perto) em[i] = em[j] = algum = true;
    }
    if (algum) this.#encontro();
    if (!this.fim) this.#conferirQueda(x0, v0);
    if (!this.fim) this.#cairNasEstrelas(this.anos + dt);
    if (!this.fim) { this.#arrastar(dt / 2); this.#empurrar(dt / 2); this.#puxar(dt / 2, this.anos + dt); }
    this.anos += dt;
  }

  /** Onde cada estrela está, a partir do centro do hospedeiro. */
  #lugares(anos: number): Float64Array {
    const p = this.#puxadas!, todas = lugaresDasEstrelas(p.estrela, p.inicio + anos), centro = centroDoHospedeiro(p.estrela, p.em, 0, todas);
    todas.forEach((q, i) => { for (let k = 0; k < 3; k++) p.lugares[3 * i + k] = q[k]! - centro[k]!; });
    return p.lugares;
  }

  /**
   * O puxão das estrelas menos o que a elipse de cada planeta já conta: a do hospedeiro, como se ele estivesse no centro.
   * As de fora também puxam o hospedeiro, e isso é tirado (termo indireto).
   */
  #puxar(dt: number, anos: number): void {
    const p = this.#puxadas;
    if (!p) return;
    const { n, x, v } = this, l = this.#lugares(anos), gmCentro = this.#gm;
    for (let i = 0; i < n; i++) {
      const a = x[3 * i]!, b = x[3 * i + 1]!, c = x[3 * i + 2]!, r = Math.sqrt(a * a + b * b + c * c), f = gmCentro / (r * r * r);
      let fa = f * a, fb = f * b, fc = f * c;
      p.gm.forEach((gm, j) => {
        const da = a - l[3 * j]!, db = b - l[3 * j + 1]!, dc = c - l[3 * j + 2]!, d = Math.sqrt(da * da + db * db + dc * dc), g = gm / (d * d * d);
        fa -= g * da; fb -= g * db; fc -= g * dc;
        if (p.dentro[j]) return;
        const R = Math.hypot(l[3 * j]!, l[3 * j + 1]!, l[3 * j + 2]!), h = gm / (R * R * R);
        fa -= h * l[3 * j]!; fb -= h * l[3 * j + 1]!; fc -= h * l[3 * j + 2]!;
      });
      v[3 * i]! += fa * dt; v[3 * i + 1]! += fb * dt; v[3 * i + 2]! += fc * dt;
    }
  }

  /** Planeta perto demais de alguma estrela: engolido ou despedaçado. */
  #cairNasEstrelas(anos: number): void {
    const p = this.#puxadas;
    if (!p) return;
    const { n, x } = this, l = this.#lugares(anos);
    for (let i = 0; i < n; i++) for (let j = 0; j < p.gm.length; j++)
      if (Math.hypot(x[3 * i]! - l[3 * j]!, x[3 * i + 1]! - l[3 * j + 1]!, x[3 * i + 2]! - l[3 * j + 2]!) < p.queda[j]![i]!) { this.fim = { tipo: 'queda', quem: [i] }; return; }
  }

  #aproximacao(xa: Float64Array, va: Float64Array, xb: Float64Array, vb: Float64Array, i: number, j: number, dt: number): number {
    let d0 = 0, d1 = 0, t0 = 0, t1 = 0;
    for (let e = 0; e < 3; e++) {
      const a = xa[3 * i + e]! - xa[3 * j + e]!, b = xb[3 * i + e]! - xb[3 * j + e]!;
      d0 += a * a; d1 += b * b;
      t0 += 2 * a * (va[3 * i + e]! - va[3 * j + e]!); t1 += 2 * b * (vb[3 * i + e]! - vb[3 * j + e]!);
    }
    return menorDistancia(d0, d1, t0, t1, dt);
  }

  /** Parte da força entre dois astros que entra nos empurrões: 1 de longe, 0 de perto. O resto fica no encontro. */
  #parteDeLonge(r: number, perto: number): number {
    const y = (r - 0.1 * perto) / (0.9 * perto);
    if (y >= 1) return 1;
    if (y <= 0) return 0;
    const d = 2 * y * y - 2 * y + 1;
    return (y * y) / d - (r * (2 * y - 2 * y * y)) / (d * d * 0.9 * perto);
  }

  #empurrar(dt: number): void {
    const { n, x, v, m } = this;
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
      const a = x[3 * i]! - x[3 * j]!, b = x[3 * i + 1]! - x[3 * j + 1]!, c = x[3 * i + 2]! - x[3 * j + 2]!;
      const r = Math.sqrt(a * a + b * b + c * c), f = (GM_DO_SOL * dt * this.#parteDeLonge(r, Math.max(this.#perto[i]!, this.#perto[j]!))) / (r * r * r);
      v[3 * i]! -= f * m[j]! * a; v[3 * i + 1]! -= f * m[j]! * b; v[3 * i + 2]! -= f * m[j]! * c;
      v[3 * j]! += f * m[i]! * a; v[3 * j + 1]! += f * m[i]! * b; v[3 * j + 2]! += f * m[i]! * c;
    }
  }

  /** Movimento da estrela em volta do centro de massa. */
  #arrastar(dt: number): void {
    const { n, x, v, m } = this;
    for (let e = 0; e < 3; e++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += m[i]! * v[3 * i + e]!;
      s *= dt / this.massa;
      for (let i = 0; i < n; i++) x[3 * i + e]! += s;
    }
  }

  #conferirQueda(x0: Float64Array, v0: Float64Array): void {
    const { n, x, v } = this;
    for (let i = 0; i < n; i++) {
      const k = 3 * i, r = Math.hypot(x[k]!, x[k + 1]!, x[k + 2]!);
      const antes = x0[k]! * v0[k]! + x0[k + 1]! * v0[k + 1]! + x0[k + 2]! * v0[k + 2]!, depois = x[k]! * v[k]! + x[k + 1]! * v[k + 1]! + x[k + 2]! * v[k + 2]!;
      let menor = r;
      if (antes < 0 && depois > 0) { const t = this.trajeto(i); menor = Math.min(r, Math.abs(t.distancia * (1 - t.excentricidade))); }
      if (menor < this.queda[i]!) { this.fim = { tipo: 'queda', quem: [i] }; return; }
    }
  }

  /** Refaz o passo dos astros próximos com passo variável (Dormand e Prince, ordem 5). */
  #encontro(): void {
    const quem = this.#em.flatMap((sim, i) => (sim ? [i] : [])), k = quem.length, { dt, m } = this, gm = this.#gm;
    const y = new Float64Array(6 * k), novo = new Float64Array(6 * k), meio = new Float64Array(6 * k), F = Array.from({ length: 7 }, () => new Float64Array(6 * k));
    quem.forEach((i, q) => { y.set(this.#x0.subarray(3 * i, 3 * i + 3), 6 * q); y.set(this.#v0.subarray(3 * i, 3 * i + 3), 6 * q + 3); });
    const forca = (s: Float64Array, f: Float64Array) => {
      for (let q = 0; q < 6 * k; q += 6) {
        const a = s[q]!, b = s[q + 1]!, c = s[q + 2]!, g = -gm / (a * a + b * b + c * c) ** 1.5;
        f[q] = s[q + 3]!; f[q + 1] = s[q + 4]!; f[q + 2] = s[q + 5]!;
        f[q + 3] = g * a; f[q + 4] = g * b; f[q + 5] = g * c;
      }
      for (let i = 0; i < k; i++) for (let j = 0; j < i; j++) {
        const p = 6 * i, q = 6 * j, a = s[p]! - s[q]!, b = s[p + 1]! - s[q + 1]!, c = s[p + 2]! - s[q + 2]!, r = Math.sqrt(a * a + b * b + c * c);
        const I = quem[i]!, J = quem[j]!, g = (GM_DO_SOL * (1 - this.#parteDeLonge(r, Math.max(this.#perto[I]!, this.#perto[J]!)))) / (r * r * r);
        if (!g) continue;
        f[p + 3]! -= g * m[J]! * a; f[p + 4]! -= g * m[J]! * b; f[p + 5]! -= g * m[J]! * c;
        f[q + 3]! += g * m[I]! * a; f[q + 4]! += g * m[I]! * b; f[q + 5]! += g * m[I]! * c;
      }
    };
    forca(y, F[0]!);
    let feito = 0, h = dt / 4;
    while (feito < dt && !this.fim) {
      h = Math.min(h, dt - feito);
      for (let e = 1; e < 7; e++) {
        const pesos = DP[e - 1]!;
        for (let q = 0; q < 6 * k; q++) {
          let s = 0;
          for (let w = 0; w < e; w++) s += pesos[w]! * F[w]![q]!;
          meio[q] = y[q]! + h * s;
        }
        if (e === 6) novo.set(meio);
        forca(meio, F[e]!);
      }
      let erro = 0;
      for (let q = 0; q < k; q++) {
        const r = Math.hypot(y[6 * q]!, y[6 * q + 1]!, y[6 * q + 2]!), u = Math.hypot(y[6 * q + 3]!, y[6 * q + 4]!, y[6 * q + 5]!);
        for (let c = 0; c < 6; c++) {
          let s = 0;
          for (let w = 0; w < 7; w++) s += ERRO[w]! * F[w]![6 * q + c]!;
          erro = Math.max(erro, (h * Math.abs(s)) / (c < 3 ? r : u) / TOLERANCIA);
        }
      }
      if (erro <= 1 || h < 1e-9 * dt) {
        for (let i = 0; i < k && !this.fim; i++) for (let j = 0; j < i; j++) {
          let d0 = 0, d1 = 0, t0 = 0, t1 = 0;
          for (let c = 0; c < 3; c++) {
            const p = 6 * i + c, q = 6 * j + c, a = y[p]! - y[q]!, b = novo[p]! - novo[q]!;
            d0 += a * a; d1 += b * b; t0 += 2 * a * (y[p + 3]! - y[q + 3]!); t1 += 2 * b * (novo[p + 3]! - novo[q + 3]!);
          }
          const I = quem[i]!, J = quem[j]!;
          if (menorDistancia(d0, d1, t0, t1, h) > (this.raio[I]! + this.raio[J]!) ** 2) continue;
          this.fim = { tipo: 'colisao', quem: m[I]! > m[J]! ? [I, J] : [J, I] };
          break;
        }
        feito += h;
        y.set(novo);
        F[0]!.set(F[6]!);
      }
      h *= Math.min(4, Math.max(0.2, 0.9 * Math.max(erro, 1e-9) ** -0.2));
    }
    quem.forEach((i, q) => { this.x.set(y.subarray(6 * q, 6 * q + 3), 3 * i); this.v.set(y.subarray(6 * q + 3, 6 * q + 6), 3 * i); });
  }
}

/** Coeficientes de Dormand e Prince (1980). A última linha é a resposta de ordem 5. */
const DP = [
  [1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9], [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
  [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656], [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84],
];
const ERRO = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40];

/** Órbita do planeta que resulta de uma colisão: a massa e o impulso se somam. */
function juntar(s: Simulacao, a: number, b: number): Trajeto {
  const A = s.movimento(a), B = s.movimento(b), ma = s.m[a]!, mb = s.m[b]!, media = (p: number, q: number) => (p * ma + q * mb) / (ma + mb);
  return trajetoDe({ p: A.p.map((v, k) => media(v, B.p[k]!)) as Movimento['p'], v: A.v.map((v, k) => media(v, B.v[k]!)) as Movimento['v'] }, GM_DO_SOL * (s.massa + ma + mb));
}

export function* simularGravidade(pedido: PedidoDeGravidade): Tarefa<Desfecho> {
  const s = new Simulacao(pedido), { astros } = pedido, n = s.n, porQuadro = n * NUMEROS_POR_ASTRO;
  const menorAno = Math.min(...astros.map((a) => anoDe(a.distancia, s.massa))), ate = menorAno * O.voltasMaximas;
  const retratar = () => { const q: number[] = []; for (let i = 0; i < n; i++) { const { p, v } = s.movimento(i); q.push(...p, ...v); } return q; };

  // Quando o resumo enche, fica um quadro sim, outro não, e o intervalo dobra.
  let resumo = [{ anos: 0, estado: retratar() }], cada = 1;
  const anel = { anos: new Float64Array(QUADROS_DO_FINAL), estados: new Float64Array(QUADROS_DO_FINAL * porQuadro), total: 0 };
  const anotar = () => {
    const q = anel.total++ % QUADROS_DO_FINAL, { x, v, m } = s;
    anel.anos[q] = s.anos;
    let a = 0, b = 0, c = 0;
    for (let i = 0; i < n; i++) { a += m[i]! * v[3 * i]!; b += m[i]! * v[3 * i + 1]!; c += m[i]! * v[3 * i + 2]!; }
    for (let i = 0, k = q * porQuadro; i < n; i++, k += 6) {
      const e = anel.estados;
      e[k] = x[3 * i]!; e[k + 1] = x[3 * i + 1]!; e[k + 2] = x[3 * i + 2]!;
      e[k + 3] = v[3 * i]! + a / s.massa; e[k + 4] = v[3 * i + 1]! + b / s.massa; e[k + 5] = v[3 * i + 2]! + c / s.massa;
    }
  };
  anotar();
  for (let passo = 1; passo <= O.passosMaximos && s.anos < ate && !s.fim; passo++) {
    s.passo();
    anotar();
    if (passo % cada === 0) {
      resumo.push({ anos: s.anos, estado: retratar() });
      if (resumo.length > 2 * QUADROS_DO_RESUMO) { resumo = resumo.filter((_, i) => i % 2 === 0); cada *= 2; }
    }
    if (passo % 64 === 0) { s.conferirFuga(); s.ajustarPasso(); }
    if (passo % PASSOS_POR_AVISO === 0) yield Math.max(passo / O.passosMaximos, s.anos / ate);
  }

  const { fim } = s, quem = fim?.quem ?? [], id = (i: number) => astros[i]!.id, quadros = Math.min(anel.total, QUADROS_DO_FINAL), primeiro = anel.total - quadros;
  const final: Trecho = { anos: new Float64Array(quadros), estados: new Float64Array(quadros * porQuadro) };
  for (let q = 0; q < quadros; q++) {
    const de = (primeiro + q) % QUADROS_DO_FINAL;
    final.anos[q] = anel.anos[de]!;
    final.estados.set(anel.estados.subarray(de * porQuadro, (de + 1) * porQuadro), q * porQuadro);
  }
  return {
    tipo: fim?.tipo ?? 'estavel', anos: s.anos, envolvidos: quem.map(id), ids: astros.map((a) => a.id),
    restantes: astros.flatMap((a, i) => (fim && i === quem.at(-1) ? []
      : [{ id: a.id, trajeto: fim?.tipo === 'colisao' && i === quem[0] ? juntar(s, quem[0]!, quem[1]!) : s.trajeto(i) }])),
    resumo: { anos: Float64Array.from(resumo, (q) => q.anos), estados: Float64Array.from(resumo.flatMap((q) => q.estado)) },
    final,
  };
}
