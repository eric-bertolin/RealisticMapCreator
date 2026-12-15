/**
 * Edições do God Mode: uma camada por cima do relevo e dos biomas calculados.
 * Ficam na grade média e são aplicadas sempre que o planeta é gerado, como o
 * desenho dos continentes. Altura somada, rios desenhados e biomas forçados.
 */
import { RETOQUE } from './constantes';
import { limitar } from './esfera';
import { celulaDaDirecao, celulaNaGradeMenor, comMoldura, criarAmostra, direcaoDaCelula, GRADE_MEDIA, ler, localizar, tabelas, type Vetor } from './grade';

/** Edições de um momento da linha do tempo. Cada mudança cria outro objeto; os mapas nunca são alterados no lugar. */
export interface Retoques {
  readonly momentoMa: number;
  /** Metros somados à altura calculada, na grade média. */
  readonly altura: Int16Array<ArrayBuffer> | null;
  /** Bioma forçado em cada célula da grade média: 0 é o calculado; b + 1 é `LISTA_DE_BIOMAS[b]` (`climas.ts`). */
  readonly bioma: Uint8Array<ArrayBuffer> | null;
  /** Rios desenhados: direções (x, y, z) em sequência, da nascente à foz. */
  readonly rios: readonly Float32Array<ArrayBuffer>[];
}

export const vazio = (r: Pick<Retoques, 'altura' | 'bioma' | 'rios'> | null | undefined): boolean =>
  !r || (!r.altura && !r.bioma && !r.rios.length);

/** O que a geração precisa, sem o momento. */
export type RetoquesParaGerar = Pick<Retoques, 'altura' | 'bioma' | 'rios'>;

/**
 * Marca em `marcas`, de 0 a 1, a faixa arredondada entre dois pontos, mais forte no meio. Fica o maior valor já
 * marcado, para a força não depender da velocidade do mouse. `raio` em radianos.
 */
export function pincelar(marcas: Float32Array, n: number, de: Vetor, ate: Vetor, raio: number): void {
  const d = tabelas.direcoes(n);
  const [ax, ay, az] = de, bx = ate[0] - ax, by = ate[1] - ay, bz = ate[2] - az;
  const comprimento = bx * bx + by * by + bz * bz;
  const limite = (2 * Math.sin(raio / 2)) ** 2;
  // Só as células perto do traço precisam da conta completa.
  const cx = ax + bx / 2, cy = ay + by / 2, cz = az + bz / 2, alcance = (Math.sqrt(comprimento) / 2 + 2 * Math.sin(raio / 2)) ** 2;
  for (let k = 0, q = 0; k < marcas.length; k++, q += 3) {
    const x = d[q]! - ax, y = d[q + 1]! - ay, z = d[q + 2]! - az;
    if ((d[q]! - cx) ** 2 + (d[q + 1]! - cy) ** 2 + (d[q + 2]! - cz) ** 2 > alcance) continue;
    const t = comprimento > 0 ? limitar((x * bx + y * by + z * bz) / comprimento, 0, 1) : 0;
    // O ponto mais perto na corda volta para a esfera: assim o traço segue o arco, mesmo entre pontos distantes.
    const qx = ax + t * bx, qy = ay + t * by, qz = az + t * bz, r = Math.hypot(qx, qy, qz);
    const e = (d[q]! - qx / r) ** 2 + (d[q + 1]! - qy / r) ** 2 + (d[q + 2]! - qz / r) ** 2;
    if (e >= limite) continue;
    const peso = (1 - e / limite) ** 2;
    if (peso > marcas[k]!) marcas[k] = peso;
  }
}

export type FerramentaDeAltura = 'subir' | 'descer' | 'nivelar' | 'apagar';

/**
 * Altura nova depois de uma pincelada. `antes` é a camada de antes da pincelada; `atual`, a altura do planeta na
 * grade média, usada para nivelar em `alvo` metros.
 */
export function mudarAltura(antes: Int16Array | null, marcas: Float32Array, ferramenta: FerramentaDeAltura, forca: number, atual: ArrayLike<number> | null, alvo: number): Int16Array<ArrayBuffer> | null {
  const saida = new Int16Array(marcas.length);
  let algum = false;
  for (let k = 0; k < marcas.length; k++) {
    const velho = antes?.[k] ?? 0, peso = marcas[k]!;
    let novo = velho;
    if (peso > 0) {
      if (ferramenta === 'subir') novo = velho + forca * peso;
      else if (ferramenta === 'descer') novo = velho - forca * peso;
      else if (ferramenta === 'nivelar') novo = velho + (alvo - (atual?.[k] ?? 0)) * peso;
      else novo = velho * (1 - peso);
    }
    saida[k] = Math.round(limitar(novo, -RETOQUE.alturaMaxima, RETOQUE.alturaMaxima));
    if (saida[k]) algum = true;
  }
  return algum ? saida : null;
}

/** Bioma `bioma` (posição em LISTA_DE_BIOMAS, ou −1 para voltar ao calculado) onde a pincelada passou. */
export function mudarBioma(antes: Uint8Array | null, marcas: Float32Array, bioma: number): Uint8Array<ArrayBuffer> | null {
  const saida = antes ? Uint8Array.from(antes) : new Uint8Array(marcas.length);
  for (let k = 0; k < marcas.length; k++) if (marcas[k]! > 0.2) saida[k] = bioma + 1;
  return saida.some((v) => v > 0) ? saida : null;
}

/** Tira os rios desenhados que passam pela pincelada. */
export function apagarRios(rios: readonly Float32Array<ArrayBuffer>[], marcas: Float32Array, n: number): Float32Array<ArrayBuffer>[] {
  return rios.filter((rio) => {
    for (let p = 0; p < rio.length; p += 3) if (marcas[celulaDaDirecao(n, rio[p]!, rio[p + 1]!, rio[p + 2]!)]! > 0) return false;
    return true;
  });
}

/** Pontos de um traço, a cada `RETOQUE.passoDoRio` células da grade média. Nulo se for curto demais para um rio. */
export function tracarRio(pontos: readonly Vetor[]): Float32Array<ArrayBuffer> | null {
  const passo = (RETOQUE.passoDoRio * Math.PI) / 2 / GRADE_MEDIA, saida: number[] = [];
  let ultimo: Vetor | null = null;
  for (const p of pontos) {
    if (ultimo) {
      const [x, y, z] = ultimo, distancia = Math.acos(limitar(x * p[0] + y * p[1] + z * p[2], -1, 1));
      if (distancia < passo) continue;
      // Entre dois pontos distantes, os do meio seguem a reta e voltam à esfera.
      const partes = Math.ceil(distancia / passo);
      for (let i = 1; i < partes; i++) {
        const t = i / partes, a = x + (p[0] - x) * t, b = y + (p[1] - y) * t, c = z + (p[2] - z) * t, r = Math.hypot(a, b, c);
        saida.push(a / r, b / r, c / r);
      }
    }
    saida.push(...p);
    ultimo = p;
  }
  return saida.length >= 3 * 4 ? Float32Array.from(saida) : null;
}

/** Na grade média, com moldura, para a leitura suave em qualquer grade. */
export const alturaParaLer = (altura: Int16Array): Float32Array => comMoldura(Float32Array.from(altura), GRADE_MEDIA);

/** Soma a camada de altura (de `alturaParaLer`) às alturas de uma face da grade `n`. */
export function somarAltura(altura: Float32Array, n: number, face: number, camada: Float32Array): void {
  const d: [number, number, number] = [0, 0, 0], a = criarAmostra();
  for (let j = 0, k = 0; j < n; j++)
    for (let i = 0; i < n; i++, k++) {
      direcaoDaCelula(n, face, i, j, d);
      localizar(GRADE_MEDIA, d[0], d[1], d[2], a);
      altura[k]! += ler(camada, a);
    }
}

/** Bioma forçado de cada célula de uma face da grade `n`, como na camada: 0 é o calculado. */
export function biomasDaFace(bioma: Uint8Array, n: number, face: number): Uint8Array {
  const saida = new Uint8Array(n * n), base = face * n * n;
  for (let k = 0; k < saida.length; k++) saida[k] = bioma[celulaNaGradeMenor(base + k, n, GRADE_MEDIA)]!;
  return saida;
}

export interface Nascente { celula: number; area: number }

/**
 * Cava o leito dos rios desenhados em `altura` (grade `n`, alterada no lugar) e devolve a nascente de cada um.
 * O leito desce sempre e fica abaixo das células vizinhas, então a água segue o traço até o mar, ou até um lago
 * onde o traço termina em terra. A nascente põe água no começo, para o rio aparecer.
 */
export function cavarRios(altura: Float32Array, n: number, rios: readonly Float32Array[]): Nascente[] {
  const viz = tabelas.vizinhas8(n), nascentes: Nascente[] = [];
  for (const rio of rios) {
    const caminho: number[] = [];
    for (let p = 0; p < rio.length; p += 3) {
      const c = celulaDaDirecao(n, rio[p]!, rio[p + 1]!, rio[p + 2]!), ultima = caminho.at(-1);
      if (c === ultima) continue;
      // Pontos distantes numa grade fina: as células do meio entram também, para o leito não ter falhas.
      if (ultima !== undefined && !vizinha(viz, ultima, c)) {
        const anterior = 3 * (p / 3 - 1);
        for (let t = 1; t < 8; t++) {
          const f = t / 8, meio = celulaDaDirecao(n,
            rio[anterior]! + (rio[p]! - rio[anterior]!) * f, rio[anterior + 1]! + (rio[p + 1]! - rio[anterior + 1]!) * f, rio[anterior + 2]! + (rio[p + 2]! - rio[anterior + 2]!) * f);
          if (meio !== caminho.at(-1) && meio !== c) caminho.push(meio);
        }
      }
      caminho.push(c);
    }
    // O rio nasce no primeiro ponto do traço em terra longe do mar, e acaba no primeiro em que encosta no mar.
    const encosta = (c: number) => { for (let v = 0; v < 8; v++) if (altura[viz[8 * c + v]!]! <= 0) return true; return false; };
    const inicio = caminho.findIndex((c) => altura[c]! > 0 && !encosta(c));
    if (inicio < 0) continue;
    let fim = caminho.length;
    for (let q = inicio; q < caminho.length; q++) {
      const c = caminho[q]!;
      if (altura[c]! <= 0) { fim = q; break; }
      if (encosta(c)) { fim = q + 1; break; }
    }
    const leito = caminho.slice(inicio, fim);
    if (!leito.length) continue;
    const noLeito = new Set(leito);
    let anterior = Infinity;
    for (const c of leito) {
      let baixa = Infinity;
      for (let v = 0; v < 8; v++) {
        const o = viz[8 * c + v]!;
        if (!noLeito.has(o) && altura[o]! > 0) baixa = Math.min(baixa, altura[o]!);
      }
      const h = Math.max(0.5, Math.min(altura[c]!, baixa - RETOQUE.profundidade, anterior - RETOQUE.descida));
      altura[c] = h;
      anterior = h;
    }
    nascentes.push({ celula: leito[0]!, area: RETOQUE.nascente });
  }
  return nascentes;
}

function vizinha(viz: Int32Array, a: number, b: number): boolean {
  for (let v = 0; v < 8; v++) if (viz[8 * a + v] === b) return true;
  return false;
}
