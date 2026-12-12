/** Placas tectônicas: sorteio, desenho e movimento. Usa sempre a grade média. */
import { KM_POR_MA, PLACAS, RAIO_DA_TERRA_KM } from './constantes';
import { arco, avancar, lesteNorte, ponto, soma, tamanho, unitario, vetorial, vezes } from './esfera';
import { areasDaFace, celulaDaDirecao, tabelas, totalDeCelulas, type Vetor } from './grade';
import { criarRuido, fractal } from './ruido';
import { criarSorteio, type Sorteio } from './sorteio';

/** Número da placa de cada célula, de 0 em diante, sem falhas. */
export type Placas = Uint8Array<ArrayBuffer>;
/**
 * Movimento de uma placa: ela gira inteira em torno de um eixo. O tamanho do
 * vetor é a velocidade, em cm/ano, a 90° do eixo.
 */
export type Giro = Vetor;

const direcao = (d: Float32Array, k: number): Vetor => [d[3 * k]!, d[3 * k + 1]!, d[3 * k + 2]!];

export function quantasPlacas(placas: Placas): number {
  let maior = -1;
  for (const p of placas) if (p > maior) maior = p;
  return maior + 1;
}

/** Velocidade da placa em um ponto, em cm/ano. É sempre paralela à superfície. */
export const velocidadeEm = (giro: Giro, p: Vetor): Vetor => vetorial(giro, p);

/** Giro em radianos por milhão de anos, para mover pontos da placa. */
export const radianosPorMa = (giro: Giro): number => (tamanho(giro) * KM_POR_MA) / RAIO_DA_TERRA_KM;

/** Centro de cada placa e parte da superfície que ela ocupa (0 a 1). */
export function medirPlacas(placas: Placas, n: number): { centro: Vetor; parte: number }[] {
  const d = tabelas.direcoes(n), areas = areasDaFace(n), porFace = n * n;
  const somas = Array.from({ length: quantasPlacas(placas) }, () => ({ x: 0, y: 0, z: 0, area: 0 }));
  placas.forEach((p, k) => {
    const s = somas[p]!, a = areas[k % porFace]!;
    s.x += a * d[3 * k]!; s.y += a * d[3 * k + 1]!; s.z += a * d[3 * k + 2]!; s.area += a;
  });
  return somas.map(({ x, y, z, area }) => ({ centro: unitario([x, y, z]), parte: area / (4 * Math.PI) }));
}

/** Direção (graus a partir do norte, sentido horário) e velocidade (cm/ano) no centro da placa. */
export function lerMovimento(giro: Giro, centro: Vetor): { direcao: number; velocidade: number } {
  const v = velocidadeEm(giro, centro), { leste, norte } = lesteNorte(centro);
  const graus = (Math.atan2(ponto(v, leste), ponto(v, norte)) * 180) / Math.PI;
  return { direcao: (graus + 360) % 360, velocidade: tamanho(v) };
}

/** Muda direção e velocidade no centro, mantendo o quanto a placa gira sobre si mesma. */
export function mudarMovimento(giro: Giro, centro: Vetor, graus: number, velocidade: number): Giro {
  const { leste, norte } = lesteNorte(centro), a = (graus * Math.PI) / 180;
  const v = soma(vezes(norte, Math.cos(a) * velocidade), leste, Math.sin(a) * velocidade);
  return soma(vetorial(centro, v), centro, ponto(giro, centro));
}

function sortearGiro(sorteio: Sorteio, centro: Vetor): Giro {
  // Distribuição em sino no logaritmo: a maioria perto da mediana, poucas muito rápidas.
  const sino = (sorteio.proximo() + sorteio.proximo() + sorteio.proximo() - 1.5) * 1.15;
  const velocidade = Math.min(PLACAS.maximaContinental, Math.max(0.5, PLACAS.velocidadeMediana * Math.exp(sino)));
  const proprio = vezes(centro, velocidade * sorteio.entre(-0.4, 0.4));
  return mudarMovimento(proprio, centro, sorteio.entre(0, 360), velocidade);
}

export function sortearGiros(semente: string, placas: Placas, n: number): Giro[] {
  return medirPlacas(placas, n).map(({ centro }, i) =>
    sortearGiro(criarSorteio(semente, `placas/movimento/${i}`), centro));
}

/** Divide a esfera em placas de tamanhos desiguais, com bordas irregulares. */
export function sortearPlacas(semente: string, quantidade: number, n: number): Placas {
  const sorteio = criarSorteio(semente, 'placas/lugar');
  const torcao = criarRuido(criarSorteio(semente, 'placas/torcao'));
  const centros: { p: Vetor; peso: number }[] = [];
  for (let i = 0; i < quantidade; i++) {
    // Entre vários lugares sorteados, fica o mais longe dos que já existem.
    let melhor: Vetor = [0, 1, 0], distancia = -1;
    for (let t = 0; t < 6; t++) {
      const y = sorteio.entre(-1, 1), a = sorteio.entre(0, 2 * Math.PI), r = Math.sqrt(1 - y * y);
      const p: Vetor = [r * Math.cos(a), y, r * Math.sin(a)];
      const perto = Math.min(9, ...centros.map((c) => arco(c.p, p)));
      if (perto > distancia) { distancia = perto; melhor = p; }
    }
    // Como na Terra, há placas bem maiores que as outras.
    centros.push({ p: melhor, peso: i < quantidade * 0.45 ? sorteio.entre(0.14, 0.3) : sorteio.entre(0, 0.06) });
  }
  const d = tabelas.direcoes(n), placas = new Uint8Array(totalDeCelulas(n));
  for (let k = 0; k < placas.length; k++) {
    const [x, y, z] = direcao(d, k), f = 2.2, t = 0.32;
    const px = x + t * fractal(torcao, x * f + 7, y * f, z * f, 5);
    const py = y + t * fractal(torcao, x * f, y * f + 31, z * f, 5);
    const pz = z + t * fractal(torcao, x * f, y * f, z * f + 53, 5);
    let menor = Infinity;
    for (let i = 0; i < centros.length; i++) {
      const { p, peso } = centros[i]!;
      const e = (px - p[0]) ** 2 + (py - p[1]) ** 2 + (pz - p[2]) ** 2 - peso;
      if (e < menor) { menor = e; placas[k] = i; }
    }
  }
  return juntarPedacos(placas, n);
}

interface Grupos { grupo: Int32Array; tamanhos: number[]; placa: number[] }

/** Separa as células em pedaços ligados da mesma placa. As de `linha` ficam sem pedaço (−1). */
function separar(placas: Placas, n: number, linha?: Uint8Array): Grupos {
  const viz = tabelas.vizinhas(n), total = totalDeCelulas(n);
  const grupo = new Int32Array(total).fill(-1), fila = new Int32Array(total);
  const tamanhos: number[] = [], placa: number[] = [];
  for (let k = 0; k < total; k++) {
    if (grupo[k] !== -1 || linha?.[k]) continue;
    const g = tamanhos.length;
    let inicio = 0, fim = 1;
    fila[0] = k; grupo[k] = g;
    while (inicio < fim) {
      const c = fila[inicio++]!;
      for (let v = 0; v < 4; v++) {
        const o = viz[4 * c + v]!;
        if (grupo[o] === -1 && placas[o] === placas[c] && !linha?.[o]) { grupo[o] = g; fila[fim++] = o; }
      }
    }
    tamanhos.push(fim); placa.push(placas[k]!);
  }
  return { grupo, tamanhos, placa };
}

/**
 * Cada placa fica com o maior dos seus pedaços. Os demais passam para as
 * placas em volta, e os números são refeitos sem falhas.
 */
function juntarPedacos(placas: Placas, n: number): Placas {
  const { grupo, tamanhos, placa } = separar(placas, n);
  const maior = new Map<number, number>();
  tamanhos.forEach((t, g) => {
    const atual = maior.get(placa[g]!);
    if (atual === undefined || t > tamanhos[atual]!) maior.set(placa[g]!, g);
  });
  const ficam = [...maior.values()].filter((g) => tamanhos[g]! >= PLACAS.menorPedaco);
  const numero = new Map(ficam.map((g, i) => [g, i]));
  return completar(Int16Array.from(grupo, (g) => numero.get(g) ?? -1), n);
}

/** Dá às células vazias (−1) o número da vizinha mais próxima, de preferência dentro da placa antiga. */
function completar(numeros: Int16Array, n: number, antigas?: Placas): Placas {
  const viz = tabelas.vizinhas(n);
  for (const respeitar of antigas ? [true, false] : [false]) {
    const fila: number[] = [];
    numeros.forEach((v, k) => { if (v >= 0) fila.push(k); });
    for (let i = 0; i < fila.length; i++) {
      const c = fila[i]!;
      for (let v = 0; v < 4; v++) {
        const o = viz[4 * c + v]!;
        if (numeros[o] !== -1 || (respeitar && antigas![o] !== antigas![c])) continue;
        numeros[o] = numeros[c]!;
        fila.push(o);
      }
    }
  }
  return Uint8Array.from(numeros);
}

/** Células por onde passa uma linha, seguindo o menor caminho entre os pontos. */
export function celulasDaLinha(pontos: readonly Vetor[], n: number): Set<number> {
  const celulas = new Set<number>(), passo = Math.PI / 2 / n / 4;
  pontos.forEach((p, i) => {
    const antes = pontos[i - 1] ?? p;
    const partes = Math.max(1, Math.ceil(arco(antes, p) / passo));
    for (let t = 1; t <= partes; t++)
      celulas.add(celulaDaDirecao(n, ...soma(vezes(antes, 1 - t / partes), p, t / partes)));
  });
  return celulas;
}

/** Corta as placas pelas células da linha. Devolve nulo se nada foi separado. */
function cortar(placas: Placas, pontos: readonly Vetor[], n: number): Placas | null {
  const linha = new Uint8Array(placas.length);
  for (const k of celulasDaLinha(pontos, n)) linha[k] = 1;
  const { grupo, tamanhos, placa } = separar(placas, n, linha);
  const antes = quantasPlacas(placas);
  const numero = new Map<number, number>(), usadas = new Set<number>();
  let proximo = antes;
  const ordem = tamanhos.map((_, g) => g).filter((g) => tamanhos[g]! >= PLACAS.menorPedaco)
    .sort((a, b) => tamanhos[b]! - tamanhos[a]!);
  for (const g of ordem) {
    const p = placa[g]!;
    numero.set(g, usadas.has(p) ? proximo++ : p);
    usadas.add(p);
  }
  // Se a linha cobrisse uma placa pequena inteira, ela sumiria: o traço não vale.
  if (usadas.size < antes || proximo === antes || proximo > PLACAS.limite) return null;
  return completar(Int16Array.from(grupo, (g) => numero.get(g) ?? -1), n, placas);
}

/**
 * Aplica um traço do lápis. Se a linha não separa nada, o programa tenta
 * completá-la: primeiro levando as pontas até um limite próximo, depois
 * ligando o fim ao começo. Devolve nulo quando nem assim surge uma placa.
 * A placa cortada mantém o número no pedaço maior; as novas vêm no final.
 */
export function desenharPlaca(atuais: Placas | null, traco: readonly Vetor[], n: number): Placas | null {
  if (traco.length < 2) return null;
  const placas = atuais ?? new Uint8Array(totalDeCelulas(n));
  const inicio = traco[0]!, fim = traco.at(-1)!;
  const esticado = [limitePerto(placas, inicio, n), ...traco, limitePerto(placas, fim, n)].filter((p) => p !== null);
  return cortar(placas, traco, n) ?? cortar(placas, esticado, n) ?? cortar(placas, [...traco, inicio], n);
}

/** Ponto logo depois do limite entre placas mais próximo, até 15° de distância. */
function limitePerto(placas: Placas, p: Vetor, n: number): Vetor | null {
  const d = tabelas.direcoes(n), viz = tabelas.vizinhas(n);
  let melhor = -1, maior = Math.cos((15 * Math.PI) / 180);
  for (let k = 0; k < placas.length; k++) {
    const c = d[3 * k]! * p[0] + d[3 * k + 1]! * p[1] + d[3 * k + 2]! * p[2];
    if (c <= maior) continue;
    for (let v = 0; v < 4; v++) if (placas[viz[4 * k + v]!] !== placas[k]) { maior = c; melhor = k; break; }
  }
  if (melhor < 0) return null;
  const alvo = direcao(d, melhor), rumo = soma(alvo, p, -ponto(alvo, p));
  return tamanho(rumo) < 1e-6 ? alvo : avancar(p, unitario(rumo), arco(p, alvo) + Math.PI / n);
}

/** Junta a placa `b` na placa `a`. Devolve também os números antigos que sobraram, em ordem. */
export function unirPlacas(placas: Placas, a: number, b: number): { placas: Placas; antigas: number[] } {
  const antigas = Array.from({ length: quantasPlacas(placas) }, (_, i) => i).filter((i) => i !== b);
  const novo = new Map(antigas.map((p, i) => [p, i]));
  return { placas: placas.map((p) => novo.get(p === b ? a : p)!), antigas };
}

export function saoVizinhas(placas: Placas, n: number, a: number, b: number): boolean {
  const viz = tabelas.vizinhas(n);
  return placas.some((p, k) => p === a && [0, 1, 2, 3].some((v) => placas[viz[4 * k + v]!] === b));
}
