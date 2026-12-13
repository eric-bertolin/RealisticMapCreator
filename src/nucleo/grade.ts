/**
 * Grade do planeta: um cubo projetado na esfera (projeção equiangular).
 *
 * São 6 faces com n × n células. A célula (face, i, j) fica no índice
 * face·n² + j·n + i. O eixo dos polos é Y, com o norte em +Y.
 */

export const GRADE_GROSSA = 32;
export const GRADE_MEDIA = 128;
export const GRADE_FINA = 512;

export type Vetor = readonly [number, number, number];

/** Eixos de cada face: normal, direção de i e direção de j. U × V = N, voltado para fora. */
export const FACES: readonly { n: Vetor; u: Vetor; v: Vetor }[] = [
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0] },
];

const QUARTO_DE_PI = Math.PI / 4;

export const totalDeCelulas = (n: number): number => 6 * n * n;

/** Coordenada no plano da face (−1 a 1) para uma posição medida em células (0 a n). */
const noPlano = (posicao: number, n: number): number =>
  Math.tan(((2 * posicao) / n - 1) * QUARTO_DE_PI);

/**
 * Direção (vetor unitário) do centro de uma célula, escrita em `saida`.
 * Aceita i ou j fora da face, o que leva à célula equivalente da face vizinha.
 */
export function direcaoDaCelula(
  n: number, face: number, i: number, j: number,
  saida: { [k: number]: number }, inicio = 0,
): void {
  const a = noPlano(i + 0.5, n);
  const b = noPlano(j + 0.5, n);
  const f = FACES[face]!;
  const escala = 1 / Math.sqrt(1 + a * a + b * b);
  for (let k = 0; k < 3; k++) {
    saida[inicio + k] = (f.n[k]! + a * f.u[k]! + b * f.v[k]!) * escala;
  }
}

/** Índice da célula que contém a direção dada. O vetor não precisa ser unitário. */
export function celulaDaDirecao(n: number, x: number, y: number, z: number): number {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  let face: number, a: number, b: number;
  if (ax >= ay && ax >= az) {
    if (x > 0) { face = 0; a = y / ax; b = z / ax; } else { face = 1; a = z / ax; b = y / ax; }
  } else if (ay >= az) {
    if (y > 0) { face = 2; a = z / ay; b = x / ay; } else { face = 3; a = x / ay; b = z / ay; }
  } else if (z > 0) { face = 4; a = x / az; b = y / az; } else { face = 5; a = y / az; b = x / az; }
  const r = reguaDe(n);
  return face * n * n + paraCelula(b, r, n) * n + paraCelula(a, r, n);
}

/** Bordas das células no plano da face, e um palpite de célula para cada pedaço do plano. Evita um arco tangente por consulta. */
export interface Regua { bordas: Float64Array; palpite: Uint16Array }
const reguas = new Map<number, Regua>();
let ultimaRegua: Regua | null = null, ultimoN = 0;
export function reguaDe(n: number): Regua {
  if (n === ultimoN) return ultimaRegua!;
  let r = reguas.get(n);
  if (!r) {
    const bordas = Float64Array.from({ length: n + 1 }, (_, i) => noPlano(i, n)), palpite = new Uint16Array(4 * n + 1);
    for (let i = 0, c = 0; i <= 4 * n; i++) {
      while (c < n - 1 && bordas[c + 1]! <= i / (2 * n) - 1) c++;
      palpite[i] = c;
    }
    reguas.set(n, (r = { bordas, palpite }));
  }
  ultimoN = n;
  return (ultimaRegua = r);
}
function paraCelula(plano: number, { bordas, palpite }: Regua, n: number): number {
  let c = palpite[Math.max(0, Math.min(4 * n, Math.floor((plano + 1) * 2 * n)))]!;
  while (c < n - 1 && plano >= bordas[c + 1]!) c++;
  while (c > 0 && plano < bordas[c]!) c--;
  if (plano - bordas[c]! > 1e-9 && bordas[c + 1]! - plano > 1e-9) return c;
  // Em cima da borda, o arredondamento decide: vale sempre a mesma conta.
  c = Math.floor(((Math.atan(plano) / QUARTO_DE_PI + 1) / 2) * n);
  return c < 0 ? 0 : c >= n ? n - 1 : c;
}

/** Direções dos centros de todas as células, em sequência x, y, z. */
export function direcoes(n: number): Float32Array {
  const saida = new Float32Array(totalDeCelulas(n) * 3);
  let k = 0;
  for (let face = 0; face < 6; face++)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++, k += 3) direcaoDaCelula(n, face, i, j, saida, k);
  return saida;
}

/** As 4 vizinhas de cada célula: i−1, i+1, j−1, j+1. Atravessa as bordas das faces. */
export function vizinhas(n: number): Int32Array {
  const saida = new Int32Array(totalDeCelulas(n) * 4);
  const d: [number, number, number] = [0, 0, 0];
  const achar = (face: number, i: number, j: number): number => {
    if (i >= 0 && i < n && j >= 0 && j < n) return face * n * n + j * n + i;
    direcaoDaCelula(n, face, i, j, d);
    return celulaDaDirecao(n, d[0], d[1], d[2]);
  };
  let k = 0;
  for (let face = 0; face < 6; face++)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        saida[k++] = achar(face, i - 1, j);
        saida[k++] = achar(face, i + 1, j);
        saida[k++] = achar(face, i, j - 1);
        saida[k++] = achar(face, i, j + 1);
      }
  return saida;
}

/**
 * Área de cada célula em uma esfera de raio 1 (a soma das 6 faces é 4π).
 * É igual nas 6 faces, por isso devolve só n × n valores.
 */
export function areasDaFace(n: number): Float64Array {
  const canto = (a: number, b: number) => Math.atan2(a * b, Math.sqrt(1 + a * a + b * b));
  const borda = Array.from({ length: n + 1 }, (_, i) => noPlano(i, n));
  const saida = new Float64Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a0 = borda[i]!, a1 = borda[i + 1]!, b0 = borda[j]!, b1 = borda[j + 1]!;
      saida[j * n + i] = canto(a1, b1) - canto(a0, b1) - canto(a1, b0) + canto(a0, b0);
    }
  return saida;
}

/** Índice, na grade `menor`, da célula que contém a célula `indice` da grade `maior`. */
export function celulaNaGradeMenor(indice: number, maior: number, menor: number): number {
  const razao = maior / menor;
  const face = Math.floor(indice / (maior * maior));
  const resto = indice - face * maior * maior;
  const j = Math.floor(resto / maior);
  const i = resto - j * maior;
  return face * menor * menor + Math.floor(j / razao) * menor + Math.floor(i / razao);
}

/**
 * Copia o campo acrescentando uma moldura de 1 célula em cada face, com os
 * valores das faces vizinhas. Com isso, a interpolação não deixa emendas.
 * Cada face passa a ter (n + 2) × (n + 2) valores.
 */
export function comMoldura(campo: Float32Array, n: number): Float32Array {
  const m = n + 2;
  const saida = new Float32Array(6 * m * m);
  const d: [number, number, number] = [0, 0, 0];
  for (let face = 0; face < 6; face++) {
    const base = face * m * m;
    const em = (i: number, j: number) => base + (j + 1) * m + (i + 1);
    for (let j = 0; j < n; j++) {
      const origem = face * n * n + j * n;
      saida.set(campo.subarray(origem, origem + n), em(0, j));
    }
    const buscar = (i: number, j: number) => {
      direcaoDaCelula(n, face, i, j, d);
      saida[em(i, j)] = campo[celulaDaDirecao(n, d[0], d[1], d[2])]!;
    };
    for (let k = 0; k < n; k++) { buscar(k, -1); buscar(k, n); buscar(-1, k); buscar(n, k); }
    // No canto do cubo só três faces se encontram: o quarto valor é a média delas.
    for (const [i, di] of [[-1, 1], [n, -1]] as const)
      for (const [j, dj] of [[-1, 1], [n, -1]] as const)
        saida[em(i, j)] =
          (saida[em(i + di, j)]! + saida[em(i, j + dj)]! + saida[em(i + di, j + dj)]!) / 3;
  }
  return saida;
}

/**
 * Para cada posição das faces com moldura, o índice da célula de origem.
 * Serve para valores que não podem ser misturados, como o número da placa.
 */
export function origemComMoldura(n: number): Int32Array {
  const m = n + 2;
  const saida = new Int32Array(6 * m * m);
  const d: [number, number, number] = [0, 0, 0];
  let k = 0;
  for (let face = 0; face < 6; face++)
    for (let j = -1; j <= n; j++)
      for (let i = -1; i <= n; i++, k++) {
        if (i >= 0 && i < n && j >= 0 && j < n) { saida[k] = face * n * n + j * n + i; continue; }
        saida[k] = vizinhaDeFora(n, face, i, j, d);
      }
  return saida;
}

/** Célula logo fora da face. No canto do cubo não há quarta célula: usa a vizinha de lado. */
function vizinhaDeFora(n: number, face: number, i: number, j: number, d: [number, number, number]): number {
  const canto = (i < 0 || i >= n) && (j < 0 || j >= n);
  direcaoDaCelula(n, face, canto ? Math.min(n - 1, Math.max(0, i)) : i, j, d);
  return celulaDaDirecao(n, d[0], d[1], d[2]);
}

/** As 8 vizinhas: as 4 de lado (i−1, i+1, j−1, j+1) e depois as 4 de canto. */
export function vizinhas8(n: number): Int32Array {
  const lados = vizinhas(n);
  const saida = new Int32Array(totalDeCelulas(n) * 8);
  const d: [number, number, number] = [0, 0, 0];
  let k = 0;
  for (let face = 0; face < 6; face++)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++, k++) {
        const dentro = i > 0 && i < n - 1 && j > 0 && j < n - 1;
        for (let v = 0; v < 4; v++) {
          saida[8 * k + v] = lados[4 * k + v]!;
          const di = v & 1 ? 1 : -1, dj = v & 2 ? 1 : -1;
          saida[8 * k + 4 + v] = dentro ? k + dj * n + di : vizinhaDeFora(n, face, i + di, j + dj, d);
        }
      }
  return saida;
}

/** Lugar de uma direção nas faces com moldura: 9 posições e 9 pesos. */
export interface Amostra { indice: Int32Array; peso: Float64Array }
export const criarAmostra = (): Amostra => ({ indice: new Int32Array(9), peso: new Float64Array(9) });

/**
 * Prepara a leitura suave de campos com moldura em uma direção qualquer
 * (spline quadrática). A inclinação também é contínua, então a grade média
 * não deixa marcas no relevo fino.
 */
export function localizar(n: number, x: number, y: number, z: number, saida: Amostra): void {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  let face: number, a: number, b: number;
  if (ax >= ay && ax >= az) {
    if (x > 0) { face = 0; a = y / ax; b = z / ax; } else { face = 1; a = z / ax; b = y / ax; }
  } else if (ay >= az) {
    if (y > 0) { face = 2; a = z / ay; b = x / ay; } else { face = 3; a = x / ay; b = z / ay; }
  } else if (z > 0) { face = 4; a = x / az; b = y / az; } else { face = 5; a = y / az; b = x / az; }
  const px = ((Math.atan(a) / QUARTO_DE_PI + 1) / 2) * n, py = ((Math.atan(b) / QUARTO_DE_PI + 1) / 2) * n;
  const i = Math.min(n - 1, Math.max(0, Math.floor(px))), j = Math.min(n - 1, Math.max(0, Math.floor(py)));
  const tx = px - i - 0.5, ty = py - j - 0.5;
  const x0 = 0.5 * (0.5 - tx) ** 2, x1 = 0.75 - tx * tx, x2 = 0.5 * (0.5 + tx) ** 2;
  const y0 = 0.5 * (0.5 - ty) ** 2, y1 = 0.75 - ty * ty, y2 = 0.5 * (0.5 + ty) ** 2;
  const m = n + 2, base = face * m * m + j * m + i;
  const { indice: q, peso: p } = saida;
  q[0] = base; q[1] = base + 1; q[2] = base + 2;
  q[3] = base + m; q[4] = base + m + 1; q[5] = base + m + 2;
  q[6] = base + 2 * m; q[7] = base + 2 * m + 1; q[8] = base + 2 * m + 2;
  p[0] = x0 * y0; p[1] = x1 * y0; p[2] = x2 * y0;
  p[3] = x0 * y1; p[4] = x1 * y1; p[5] = x2 * y1;
  p[6] = x0 * y2; p[7] = x1 * y2; p[8] = x2 * y2;
}

export function ler(campo: Float32Array, { indice: q, peso: p }: Amostra): number {
  return campo[q[0]!]! * p[0]! + campo[q[1]!]! * p[1]! + campo[q[2]!]! * p[2]!
    + campo[q[3]!]! * p[3]! + campo[q[4]!]! * p[4]! + campo[q[5]!]! * p[5]!
    + campo[q[6]!]! * p[6]! + campo[q[7]!]! * p[7]! + campo[q[8]!]! * p[8]!;
}

function guardada<T>(criar: (n: number) => T): (n: number) => T {
  const prontas = new Map<number, T>();
  return (n) => {
    let valor = prontas.get(n);
    if (valor === undefined) prontas.set(n, (valor = criar(n)));
    return valor;
  };
}

/** Tabelas fixas da grade, criadas uma vez por processo. Não devem ser alteradas. */
export const tabelas = {
  direcoes: guardada(direcoes),
  vizinhas: guardada(vizinhas),
  vizinhas8: guardada(vizinhas8),
  origemComMoldura: guardada(origemComMoldura),
};
