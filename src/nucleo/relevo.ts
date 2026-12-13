/**
 * Segunda parte do relevo: a altura de cada ponto de uma face, a partir dos
 * campos da grade média e de irregularidades sorteadas. Cada face é calculada
 * sozinha, então as seis podem rodar ao mesmo tempo.
 */
import { NUMEROS_POR_MARCO, type Campos, type Marcos } from './campos';
import { MAR, MONTANHAS, RAIO_DA_TERRA_KM } from './constantes';
import { degrau, limitar, mistura } from './esfera';
import { aplicar } from './giros';
import { criarAmostra, direcaoDaCelula, ler, localizar } from './grade';
import { criarRuido, cristas, fractal } from './ruido';
import { criarSorteio } from './sorteio';
import type { Tarefa } from './tarefa';

export interface PedidoDeFace {
  semente: string;
  campos: Campos;
  marcos: Marcos;
  ilhas: boolean;
  /** Células por lado do relevo pedido. */
  n: number;
  face: number;
  /** Em relação à Terra. Montanhas ficam mais altas em gravidade baixa. */
  gravidade?: number;
  raio?: number;
}

const LADO_DO_BLOCO = 16;
/** Menor altura da terra e menor profundidade do mar: o desenho da costa sempre vale. */
const TERRA_MINIMA = 4, MAR_MINIMO = -4;

/** Alturas da face em metros, sem a erosão dos rios. */
export function* calcularFace(o: PedidoDeFace): Tarefa<Float32Array<ArrayBuffer>> {
  const { campos: c, n, face } = o;
  const ruido = (nome: string) => criarRuido(criarSorteio(o.semente, `relevo/${nome}`));
  const torcao = ruido('torcao'), forma = ruido('costa'), serra = ruido('serra'), chao = ruido('chao');
  const porGravidade = 1 / (o.gravidade ?? 1), raioKm = RAIO_DA_TERRA_KM * (o.raio ?? 1);
  const teto = MONTANHAS.maxima * porGravidade;
  const saida = new Float32Array(n * n);
  const d: [number, number, number] = [0, 0, 0], amostra = criarAmostra(), lisa = criarAmostra();
  const h0 = c.historia, aqui = { costa: 0, h: 0 }, quais = new Int32Array(9), pesos = new Float64Array(9);

  for (let bj = 0; bj < n; bj += LADO_DO_BLOCO) {
    for (let bi = 0; bi < n; bi += LADO_DO_BLOCO) {
      const perto = marcosDoBloco(o.marcos, n, face, bi, bj, raioKm);
      for (let j = bj; j < Math.min(n, bj + LADO_DO_BLOCO); j++)
        for (let i = bi; i < Math.min(n, bi + LADO_DO_BLOCO); i++) {
          direcaoDaCelula(n, face, i, j, d);
          const [x, y, z] = d;
          if (h0) misturarBlocos(h0.bloco, h0.berco);
          else formar(x, y, z, null, 0);
          const { costa } = aqui;
          let { h } = aqui;
          for (const m of perto) h = somarMarco(h, o.marcos, m, x, y, z, costa > 0, porGravidade, raioKm);

          if (costa > 0) h = limitar(h, TERRA_MINIMA, teto);
          else h = limitar(h, -11_000 * porGravidade, o.ilhas && costa < -40 ? teto : MAR_MINIMO);
          saida[j * n + i] = h;
        }
    }
    yield Math.min(1, (bj + LADO_DO_BLOCO) / n);
  }
  return saida;

  /**
   * Cada pedaço de crosta leva os próprios detalhes quando anda: o ruído é lido
   * onde ele estava no começo. Na emenda de dois pedaços, as alturas se misturam.
   */
  function misturarBlocos(bloco: Uint8Array, berco: Float64Array): void {
    localizar(c.n, ...d, lisa);
    let quantos = 0;
    for (let q = 0; q < 9; q++) {
      const b = bloco[lisa.indice[q]!]!;
      let i = 0;
      while (i < quantos && quais[i] !== b) i++;
      if (i === quantos) { quais[quantos++] = b; pesos[i] = 0; }
      pesos[i]! += lisa.peso[q]!;
    }
    let costa = 0, h = 0, soma = 0;
    for (let i = 0; i < quantos; i++) {
      const peso = pesos[i]!, inicio = 9 * quais[i]!;
      if (peso < 0.03) continue;
      formar(...aplicar(berco, inicio, d), berco, inicio);
      costa += peso * aqui.costa; h += peso * aqui.h; soma += peso;
    }
    aqui.costa = costa / soma; aqui.h = h / soma;
  }

  /** Altura de um lugar, sem os marcos, em `aqui`. Com `giro`, x, y e z são o lugar da crosta no começo. */
  function formar(x: number, y: number, z: number, giro: Float64Array | null, i: number): void {
    // Entorta um pouco a leitura, para os limites não mostrarem os quadrados da grade média.
    const forca = 0.011;
    const a = x + forca * fractal(torcao, x * 11 + 3, y * 11, z * 11, 3);
    const b = y + forca * fractal(torcao, x * 11, y * 11 + 17, z * 11, 3);
    const e = z + forca * fractal(torcao, x * 11, y * 11, z * 11 + 29, 3);
    // A transposta da matriz desfaz o giro.
    if (giro) localizar(c.n, giro[i]! * a + giro[i + 3]! * b + giro[i + 6]! * e,
      giro[i + 1]! * a + giro[i + 4]! * b + giro[i + 7]! * e, giro[i + 2]! * a + giro[i + 5]! * b + giro[i + 8]! * e, amostra);
    else localizar(c.n, a, b, e, amostra);

    let costa = ler(c.costa, amostra);
    if (Math.abs(costa) < 120) costa += 42 * fractal(forma, x * 18, y * 18, z * 18, 6);
    const limite = ler(c.limite, amostra);
    const abre = ler(c.abre, amostra), sobe = ler(c.sobe, amostra), desce = ler(c.desce, amostra);

    let h: number;
    if (costa > 0) {
      h = alturaDaTerra(x, y, z, costa, limite, abre, sobe);
    } else {
      h = -profundidade(x, y, z, -costa, limite, abre, sobe, desce);
      // Arco de ilhas: vulcões em fila sobre a placa que fica por cima.
      const arcoDeIlhas = sobe * faixa(limite, 170, 75);
      if (arcoDeIlhas > 0.02) {
        const pico = cristas(serra, x * 26 + 9, y * 26, z * 26, 4);
        h += arcoDeIlhas * (1800 + 5200 * pico * pico);
      }
    }
    aqui.costa = costa; aqui.h = h;
  }

  function alturaDaTerra(
    x: number, y: number, z: number, costa: number, limite: number, abre: number, sobe: number,
  ): number {
    const largo = fractal(chao, x * 2.6, y * 2.6, z * 2.6, 4);
    const interior = degrau(0, 900, costa);
    const crista = cristas(serra, x * 9, y * 9, z * 9, 7);
    const colina = fractal(chao, x * 30, y * 30, z * 30, 5);
    const praia = degrau(0, 90, costa);

    // Planícies perto do mar e planaltos no interior.
    const planalto = degrau(0.05, 0.4, largo);
    let h = 8 + 130 * degrau(0, 260, costa) + interior * (330 + 700 * largo + 750 * planalto)
      + praia * colina * (170 + 420 * planalto);

    // Cordilheiras antigas, em faixas sorteadas.
    const antiga = 1 - Math.abs(fractal(serra, x * 1.5 + 40, y * 1.5, z * 1.5, 3)) / 0.09;
    if (antiga > 0) {
      const onde = degrau(0, 1, antiga) * degrau(-0.05, 0.25, fractal(chao, x * 2 - 20, y * 2, z * 2, 2));
      h += onde * praia * MONTANHAS.antigas * porGravidade * (0.15 + crista);
    }

    // Montanhas já erguidas. As antigas perdem os picos antes de perder a altura.
    if (h0) {
      h += degrau(0, 70, costa) * porGravidade * ler(h0.serra, amostra)
        * (0.42 + 1.05 * crista * (1 - 0.5 * ler(h0.gasto, amostra)) + 0.15 * colina);
    }
    // Sem história, as dos limites. A largura da faixa varia ao longo dela.
    const colide = h0 ? 0 : ler(c.colide, amostra), lado = h0 ? 0 : ler(c.largo, amostra);
    if (!h0 && (colide > 0.01 || sobe > 0.01)) {
      const l = limite / (1 + 0.45 * fractal(torcao, x * 5 + 60, y * 5, z * 5, 3));
      const alcance = mistura(260, 950, lado);
      const choque = colide * degrau(-160, 70, l) * (1 - degrau(alcance * 0.45, alcance, l));
      const vulcoes = sobe * degrau(20, 170, l) * (1 - degrau(270, 620, l));
      h += degrau(0, 70, costa) * porGravidade * (0.42 + 1.05 * crista + 0.15 * colina)
        * (choque * MONTANHAS.mediaColisao + vulcoes * MONTANHAS.mediaSubduccao);
    }

    // Vale de abertura, com as bordas erguidas, como no leste da África.
    if (abre > 0.02 && limite < 500)
      h += abre * praia * (900 * faixa(limite, 125, 80) * (0.6 + crista) - 750 * faixa(limite, 0, 45));
    return h;
  }

  function profundidade(
    x: number, y: number, z: number, mar: number, limite: number, abre: number, sobe: number, desce: number,
  ): number {
    const rugoso = fractal(chao, x * 34, y * 34, z * 34, 5);
    const variacao = fractal(forma, x * 4 + 12, y * 4, z * 4, 3);
    // Margens ativas têm plataforma estreita e talude íngreme; as tranquilas, plataforma larga.
    const ativa = limitar((desce + sobe) * 1.6, 0, 1) * (1 - degrau(150, 700, limite));
    const plataforma = MAR.plataformaKm * limitar(1.15 + 2.2 * variacao, 0.25, 3) * (1 - 0.75 * ativa);
    const raso = 4 + MAR.plataformaM * Math.min(1, mar / plataforma) * (1 + 0.5 * rugoso);
    const talude = degrau(0, MAR.taludeKm * (1 - 0.5 * ativa), mar - plataforma);

    const dorsal = abre * faixa(limite, 0, 260);
    let fundo = ler(c.fundo, amostra) + rugoso * (260 + 900 * dorsal);
    // Montes submarinos isolados quebram a planície abissal.
    fundo -= 2200 * degrau(0.28, 0.62, fractal(serra, x * 24 - 7, y * 24, z * 24, 4));
    const fossa = desce * faixa(limite, 45, 62);
    fundo = mistura(fundo, Math.max(fundo, MAR.fossaM), limitar(fossa * 0.9, 0, 1));
    // Com mais gravidade, a crosta aguenta menos desnível (Cowan e Abbot, 2014).
    return mistura(raso, fundo * porGravidade, talude);
  }
}

/** Sino com centro e largura em km: 1 no centro, perto de 0 a duas larguras dele. */
const faixa = (x: number, centro: number, largura: number): number => Math.exp(-(((x - centro) / largura) ** 2));

/** Marcos que alcançam um bloco de células. Evita testar todos em cada ponto. */
function marcosDoBloco(marcos: Marcos, n: number, face: number, i: number, j: number, raioKm: number): number[] {
  const meio: [number, number, number] = [0, 0, 0];
  direcaoDaCelula(n, face, i + LADO_DO_BLOCO / 2 - 0.5, j + LADO_DO_BLOCO / 2 - 0.5, meio);
  const raioDoBloco = (LADO_DO_BLOCO * Math.PI) / 2 / n;
  const achados: number[] = [];
  for (let m = 0; m < marcos.length; m += NUMEROS_POR_MARCO) {
    const alcance = (marcos[m + 3]! * 1.6) / raioKm + raioDoBloco;
    const e = Math.hypot(marcos[m]! - meio[0], marcos[m + 1]! - meio[1], marcos[m + 2]! - meio[2]);
    if (e < alcance) achados.push(m);
  }
  return achados;
}

function somarMarco(
  h: number, marcos: Marcos, m: number, x: number, y: number, z: number, terra: boolean, porGravidade: number, raioKm: number,
): number {
  const raio = marcos[m + 3]!, altura = marcos[m + 4]!;
  const r = (Math.hypot(x - marcos[m]!, y - marcos[m + 1]!, z - marcos[m + 2]!) * raioKm) / raio;
  if (r > 1.6) return h;
  if (altura > 0) {
    // Vulcão em escudo: encosta suave e topo com caldeira.
    const perfil = Math.max(0, 1 - r) ** 1.5 - 0.1 * Math.exp(-((r / 0.09) ** 2));
    return h + perfil * altura * porGravidade;
  }
  if (!terra) return h;
  // Cratera: fundo raso, borda erguida e restos em volta.
  const fundo = r < 1 ? altura * 0.45 * (1 - r * r) : 0;
  return h + fundo - altura * 0.28 * Math.exp(-(((r - 1) / 0.18) ** 2));
}
