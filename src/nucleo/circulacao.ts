/**
 * Ventos e correntes do mar.
 *
 * Ventos: as faixas de pressão (baixa onde o ar sobe, alta onde desce) mais o
 * efeito da terra, quente no verão e fria no inverno. O vento sai do equilíbrio
 * entre a pressão, o giro do planeta e o atrito, o que dá alísios, ventos de
 * oeste e monções com a mesma conta.
 * Correntes: giros empurrados pelo vento e fechados pelos continentes, mais
 * fortes no lado oeste (Stommel, 1948).
 */
import { CLIMA, RAIO_DA_TERRA_KM, VENTO, type CondicoesDoPlaneta } from './constantes';
import { limitar } from './esfera';
import { inclinacao, suavizar, type Malha } from './fluxo';
import { celulaDaDirecao } from './grade';

const GIRO_DA_TERRA = 7.292e-5, FAIXAS = 36;

/** Largura de cada faixa de vento, em graus. Giro rápido dá faixas estreitas (Held e Hou, 1980). */
export function larguraDasFaixas(rotacao: number): number {
  const hadley = VENTO.hadley / Math.max(1e-3, rotacao);
  // O polo precisa terminar em ar que desce, então a quantidade é ímpar.
  let quantas = Math.round(90 / Math.max(hadley, 5));
  if (quantas % 2 === 0) quantas += 1;
  return 90 / Math.max(1, quantas);
}

/** Média por faixa de latitude, e a leitura contínua dela. Com `eixo` 0, as faixas são em volta do ponto com a estrela a pino. */
function porLatitude(m: Malha, campo: Float32Array, inicio: number, eixo: 0 | 1 = 1) {
  const soma = new Float64Array(FAIXAS), area = new Float64Array(FAIXAS);
  for (let k = 0; k < m.total; k++) {
    const x = limitar((Math.asin(limitar(m.d[3 * k + eixo]!, -1, 1)) / Math.PI + 0.5) * FAIXAS, 0, FAIXAS - 1e-6);
    const f = Math.floor(x);
    soma[f]! += campo[inicio + k]! * m.area[k]!; area[f]! += m.area[k]!;
  }
  const media = Array.from(soma, (s, f) => (area[f]! ? s / area[f]! : NaN));
  for (let f = 1; f < FAIXAS; f++) if (Number.isNaN(media[f]!)) media[f] = media[f - 1]!;
  return {
    media,
    em(latitude: number): number {
      const x = limitar((latitude / 180 + 0.5) * FAIXAS - 0.5, 0, FAIXAS - 1), f = Math.min(FAIXAS - 2, Math.floor(x));
      return media[f]! + (media[f + 1]! - media[f]!) * (x - f);
    },
  };
}

/**
 * De −1 (lado oeste dos oceanos e leste dos continentes) a 1 (lado leste dos
 * oceanos). É no lado leste que o ar desce com mais força nas latitudes
 * subtropicais (Rodwell e Hoskins, 2001).
 */
function ladoDaBacia(m: Malha, terra: Float32Array): Float32Array {
  const LINHAS = 72, COLUNAS = 144, saida = new Float32Array(LINHAS * COLUNAS);
  const mapa = new Uint8Array(LINHAS * COLUNAS), linha = new Uint8Array(COLUNAS);
  for (let j = 0; j < LINHAS; j++)
    for (let i = 0; i < COLUNAS; i++) {
      const a = ((j + 0.5) / LINHAS - 0.5) * Math.PI, b = ((i + 0.5) / COLUNAS) * 2 * Math.PI;
      mapa[j * COLUNAS + i] = terra[celulaDaDirecao(m.n, Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b))]! >= 0.5 ? 1 : 0;
    }
  for (let j = 0; j < LINHAS; j++) {
    const base = j * COLUNAS;
    linha.set(mapa.subarray(base, base + COLUNAS));
    // Ilhas estreitas não dividem um oceano: cada trecho precisa de pelo menos 5°.
    for (const tipo of [1, 0]) for (const [inicio, quantos] of trechos(linha))
      if (linha[inicio] === tipo && quantos <= 2) for (let q = 0; q < quantos; q++) linha[(inicio + q) % COLUNAS] = 1 - tipo;
    for (const [inicio, quantos] of trechos(linha)) {
      if (quantos === COLUNAS) continue;
      const largo = Math.min(1, quantos / 24);
      for (let q = 0; q < quantos; q++) {
        const x = (q + 0.5) / quantos;
        saida[base + ((inicio + q) % COLUNAS)] = linha[inicio]
          ? 0.7 - 1.7 * x : Math.min(1, -1 + 2.2 * x) * largo;
      }
    }
  }
  const campo = new Float32Array(m.total);
  for (let k = 0; k < m.total; k++) {
    const y = limitar((Math.asin(limitar(m.d[3 * k + 1]!, -1, 1)) / Math.PI + 0.5) * LINHAS, 0, LINHAS - 1e-6);
    const x = ((Math.atan2(-m.d[3 * k + 2]!, m.d[3 * k]!) / (2 * Math.PI) + 1) % 1) * COLUNAS;
    campo[k] = saida[Math.floor(y) * COLUNAS + (Math.floor(x) % COLUNAS)]!;
  }
  return suavizar(m, campo, 4);
}

/** Trechos seguidos de terra ou de mar em uma volta completa: início e quantidade. */
function trechos(linha: Uint8Array): [inicio: number, quantos: number][] {
  const n = linha.length, achados: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (linha[i] === linha[(i + n - 1) % n]) continue;
    let quantos = 1;
    while (linha[(i + quantos) % n] === linha[i]) quantos++;
    achados.push([i, quantos]);
  }
  return achados.length ? achados : [[0, n]];
}

export interface Ventos {
  /** 12 meses de vento perto da superfície, em m/s, 3 números por célula. */
  vento: Float32Array<ArrayBuffer>;
  /** Quanto o ar desce (positivo) ou sobe em relação à média, 12 meses. 1 equivale a 10 hPa de pressão. */
  descida: Float32Array<ArrayBuffer>;
  /** Diferença de vento entre a superfície e o alto, em m/s, 12 meses. */
  cisalhamento: Float32Array<ArrayBuffer>;
}

/** `temperatura`: 12 meses, ao nível do mar. `atrito`: parte de terra. */
export function calcularVentos(m: Malha, temperatura: Float32Array, terra: Float32Array, c: CondicoesDoPlaneta): Ventos {
  const { total, d } = m, raioM = RAIO_DA_TERRA_KM * 1000 * c.raio;
  const vento = new Float32Array(36 * total), cisalhamento = new Float32Array(12 * total), descida = new Float32Array(12 * total);
  const lado = c.travada ? new Float32Array(total) : ladoDaBacia(m, terra);
  const largura = larguraDasFaixas(c.rotacao), pressao = new Float32Array(total), bacia = new Float32Array(total);
  for (let mes = 0; mes < 12; mes++) {
    const t = temperatura.subarray(mes * total, (mes + 1) * total);
    const faixa = porLatitude(m, temperatura, mes * total, c.travada ? 0 : 1);
    // O ar sobe perto da latitude mais quente, que acompanha as estações.
    const topo = Math.max(...faixa.media);
    let peso = 0, centro = 0;
    faixa.media.forEach((v, f) => {
      const latitude = ((f + 0.5) / FAIXAS - 0.5) * 180, p = Math.max(0, v - topo + 6) ** 2 * Math.cos((latitude * Math.PI) / 180);
      peso += p; centro += p * latitude;
    });
    const subida = (centro / peso) * VENTO.acompanhaEstacao;
    for (let k = 0; k < total; k++) {
      if (c.travada) {
        // Uma circulação só: o ar sobe onde a estrela está a pino e desce no lado da noite.
        const perto = (Math.asin(limitar(d[3 * k]!, -1, 1)) * 180) / Math.PI;
        pressao[k] = -VENTO.pressaoDasFaixas * d[3 * k]! - VENTO.pressaoPorGrau * limitar(t[k]! - faixa.em(perto), -25, 25);
        continue;
      }
      const latitude = (Math.asin(limitar(d[3 * k + 1]!, -1, 1)) * 180) / Math.PI;
      const relativa = latitude - subida * (1 - Math.abs(latitude) / 90);
      const onda = -Math.cos((Math.PI * relativa) / largura);
      const anomalia = limitar(t[k]! - faixa.em(latitude), -25, 25);
      // A alta subtropical se prende ao lado leste dos oceanos.
      const subtropico = Math.abs(relativa) < 2 * largura ? Math.sin((Math.PI * relativa) / (2 * largura)) ** 2 : 0;
      pressao[k] = VENTO.pressaoDasFaixas * onda + VENTO.pressaoDaBacia * (bacia[k] = subtropico * lado[k]!) - VENTO.pressaoPorGrau * anomalia;
    }
    const suave = suavizar(m, pressao, 2);
    // Nas monções o ar sobe a leste dos continentes e desce a oeste, mais do que a pressão na superfície mostra.
    for (let k = 0; k < total; k++) descida[mes * total + k] = suave[k]! / 10 + VENTO.descidaDaBacia * bacia[k]!;
    const g = inclinacao(m, suave), gt = inclinacao(m, suavizar(m, t, 2));
    for (let k = 0; k < total; k++) {
      const q = 3 * k, x = d[q]!, y = d[q + 1]!, z = d[q + 2]!;
      const f = 2 * GIRO_DA_TERRA * c.rotacao * y;
      // Nas nuvens altas do equador, o ar que sobe freia o vento.
      const atrito = VENTO.atritoNoMar + (VENTO.atritoNaTerra - VENTO.atritoNoMar) * terra[k]!
        + VENTO.atritoNoEquador * Math.exp(-((y / 0.2) ** 2));
      // Pressão em hPa, raio em m, densidade do ar proporcional à pressão do planeta.
      const escala = 100 / (1.22 * raioM) / (atrito * atrito + f * f);
      const a = g[q]!, b = g[q + 1]!, e = g[q + 2]!;
      const o = 3 * (mes * total + k);
      vento[o] = escala * (-atrito * a + f * (y * e - z * b));
      vento[o + 1] = escala * (-atrito * b + f * (z * a - x * e));
      vento[o + 2] = escala * (-atrito * e + f * (x * b - y * a));
      // Vento térmico: g·H/(f·T)·dT/dy, com H = 10 km de ar.
      const porMetro = Math.hypot(gt[q]!, gt[q + 1]!, gt[q + 2]!) / raioM;
      cisalhamento[mes * total + k] = (9.8 * c.gravidade * 1e4 * porMetro) / (Math.max(Math.abs(f), 1.2e-5) * (t[k]! + 273));
    }
  }
  return { vento, descida, cisalhamento };
}

export interface Correntes {
  /** Velocidade da água na superfície, em m/s, 3 números por célula. Zero na terra. */
  corrente: Float32Array<ArrayBuffer>;
  /** Quanto a água fica mais quente ou fria que o normal do lugar, em °C. */
  desvio: Float32Array<ArrayBuffer>;
}

/** Usa a média do ano do vento e da temperatura. */
export function calcularCorrentes(m: Malha, vento: Float32Array, temperatura: Float32Array, terra: Float32Array, c: CondicoesDoPlaneta): Correntes {
  const { total, d, viz, area, borda, distancia, saida } = m;
  const raioM = RAIO_DA_TERRA_KM * 1000 * c.raio;
  const mar = Uint8Array.from(terra, (f) => (f < 0.5 ? 1 : 0));
  const media = new Float32Array(total), tensao = new Float32Array(3 * total);
  for (let mes = 0; mes < 12; mes++)
    for (let k = 0; k < total; k++) {
      media[k]! += temperatura[mes * total + k]! / 12;
      const o = 3 * (mes * total + k), u = Math.hypot(vento[o]!, vento[o + 1]!, vento[o + 2]!);
      // Força do vento sobre a água: ρ·C·|u|·u, com as rajadas que a média do mês esconde.
      for (let e = 0; e < 3; e++) tensao[3 * k + e]! += (1.22 * 1.3e-3 * (u + VENTO.rajadas) * vento[o + e]!) / 12;
    }
  // Rotacional da força, pela volta completa em cada célula.
  const giro = new Float64Array(total);
  for (let k = 0; k < total; k++) {
    const x = d[3 * k]!, y = d[3 * k + 1]!, z = d[3 * k + 2]!;
    let s = 0;
    for (let v = 0; v < 4; v++) {
      const q = 3 * (4 * k + v), o = 3 * viz[4 * k + v]!;
      const a = saida[q]!, b = saida[q + 1]!, e = saida[q + 2]!;
      // Rumo da borda, com a célula à esquerda: cima × saída.
      const rx = y * e - z * b, ry = z * a - x * e, rz = x * b - y * a;
      s += 0.5 * borda[4 * k + v]! * ((tensao[3 * k]! + tensao[o]!) * rx + (tensao[3 * k + 1]! + tensao[o + 1]!) * ry
        + (tensao[3 * k + 2]! + tensao[o + 2]!) * rz);
    }
    giro[k] = s / area[k]!;
  }
  // r·∇²ψ + β·∂ψ/∂leste = rotacional. β·∂ψ/∂leste vira um fluxo, para a conta não oscilar.
  const atrito = VENTO.atritoDoFundo, psi = new Float64Array(total);
  const peso = new Float64Array(4 * total), soma = new Float64Array(total);
  const beta = (2 * GIRO_DA_TERRA * c.rotacao) / atrito; // por radiano, já dividido por r
  for (let k = 0; k < total; k++)
    for (let v = 0; v < 4; v++) {
      const q = 4 * k + v, o = viz[q]!;
      // β·cos(lat)·leste = β·(z, 0, −x) na esfera de raio 1.
      const leste = beta * (((d[3 * k + 2]! + d[3 * o + 2]!) / 2) * saida[3 * q]! - ((d[3 * k]! + d[3 * o]!) / 2) * saida[3 * q + 2]!);
      peso[q] = borda[q]! * (1 / distancia[q]! + Math.max(0, leste));
      soma[k]! += peso[q]!;
    }
  for (let volta = 0; volta < 400; volta++) {
    let mudou = 0, maior = 1e-9;
    for (let i = 0; i < total; i++) {
      const k = volta & 1 ? total - 1 - i : i;
      if (!mar[k]) continue;
      const q = 4 * k;
      const novo = (peso[q]! * psi[viz[q]!]! + peso[q + 1]! * psi[viz[q + 1]!]! + peso[q + 2]! * psi[viz[q + 2]!]!
        + peso[q + 3]! * psi[viz[q + 3]!]! - giro[k]! * area[k]!) / soma[k]!;
      mudou = Math.max(mudou, Math.abs(novo - psi[k]!)); maior = Math.max(maior, Math.abs(novo));
      psi[k] = novo;
    }
    if (mudou < 2e-3 * maior) break;
  }
  // ψ/(ρ·r·H) em m²/s por radiano; a velocidade é cima × ∇ψ.
  const escala = raioM / (1025 * atrito * VENTO.fundoDaCorrente * raioM);
  const g = inclinacao(m, psi), corrente = new Float32Array(3 * total);
  for (let k = 0; k < total; k++) {
    if (!mar[k]) continue;
    const q = 3 * k, x = d[q]!, y = d[q + 1]!, z = d[q + 2]!;
    const a = y * g[q + 2]! - z * g[q + 1]!, b = z * g[q]! - x * g[q + 2]!, e = x * g[q + 1]! - y * g[q]!;
    const v = escala * Math.hypot(a, b, e), freio = v > 0 ? (escala * 1.5 * Math.tanh(v / 1.5)) / v : 0;
    corrente[q] = a * freio; corrente[q + 1] = b * freio; corrente[q + 2] = e * freio;
  }
  // Na costa, o vento que afasta a água da terra traz água fria do fundo.
  const subida = new Float32Array(total);
  for (let k = 0; k < total; k++) {
    if (!mar[k]) continue;
    const x = d[3 * k]!, y = d[3 * k + 1]!, z = d[3 * k + 2]!;
    const f = 2 * GIRO_DA_TERRA * c.rotacao * y, lento = f / (f * f + 1.5e-5 ** 2) / 1025;
    const [a, b, e] = [tensao[3 * k]!, tensao[3 * k + 1]!, tensao[3 * k + 2]!];
    // A água anda à direita do vento no norte e à esquerda no sul (Ekman, 1905).
    const ex = lento * (b * z - e * y), ey = lento * (e * x - a * z), ez = lento * (a * y - b * x);
    for (let v = 0; v < 4; v++) {
      const q = 4 * k + v;
      if (mar[viz[q]!]) continue;
      const foge = -(ex * saida[3 * q]! + ey * saida[3 * q + 1]! + ez * saida[3 * q + 2]!);
      subida[k]! += (Math.max(0, foge) * borda[q]!) / (area[k]! * raioM);
    }
  }
  return { corrente, desvio: levarCalor(m, corrente, media, mar, subida, raioM) };
}

/** A água leva a temperatura de onde veio e a perde aos poucos para o ar. */
function levarCalor(m: Malha, corrente: Float32Array, media: Float32Array, mar: Uint8Array, subida: Float32Array, raioM: number) {
  const { total, viz, area, borda, saida } = m;
  const trocaPorSegundo = VENTO.calorPorGrau / CLIMA.calorDoMar;
  const entra = new Float32Array(4 * total), desvio = new Float32Array(total);
  for (let k = 0; k < total; k++)
    for (let v = 0; v < 4; v++) {
      const q = 4 * k + v, o = viz[q]!;
      if (!mar[k] || !mar[o]) continue;
      const u = 0.5 * ((corrente[3 * k]! + corrente[3 * o]!) * saida[3 * q]! + (corrente[3 * k + 1]! + corrente[3 * o + 1]!) * saida[3 * q + 1]!
        + (corrente[3 * k + 2]! + corrente[3 * o + 2]!) * saida[3 * q + 2]!);
      entra[q] = (Math.max(0, -u) * borda[q]!) / (area[k]! * raioM);
    }
  for (let volta = 0; volta < 60; volta++)
    for (let i = 0; i < total; i++) {
      const k = volta & 1 ? total - 1 - i : i;
      if (!mar[k]) continue;
      const frio = subida[k]! / VENTO.camadaMisturada;
      let s = -frio * VENTO.fundoMaisFrio * limitar(media[k]! / 15, 0, 1), pesos = trocaPorSegundo;
      for (let v = 0; v < 4; v++) {
        const q = 4 * k + v, o = viz[q]!, e = entra[q]!;
        s += e * (media[o]! + desvio[o]! - media[k]!); pesos += e;
      }
      desvio[k] = s / pesos;
    }
  return desvio;
}
