/**
 * Chuva de um mês. O vento carrega o vapor que evapora do mar, e chove mais
 * quanto mais perto da saturação o ar está. Ao subir montanhas, o ar esfria,
 * guarda menos vapor e perde a chuva; do outro lado, chega seco. Onde os ventos
 * se encontram, o vapor se acumula e chove; onde se afastam, formam-se desertos.
 *
 * A relação entre saturação e chuva segue a forma de Bretherton et al. (2004).
 */
import { CHUVA, RAIO_DA_TERRA_KM, type CondicoesDoPlaneta } from './constantes';
import { limitar } from './esfera';
import { inclinacao, suavizar, type Malha } from './fluxo';

export interface EntradaDaChuva {
  malha: Malha;
  /** Temperatura do mês ao nível do mar, em °C. */
  temperatura: Float32Array;
  /** Vento do mês, 3 números por célula, em m/s. */
  vento: Float32Array;
  /** Quanto o ar do mês desce, como em `Ventos`. */
  descida: Float32Array;
  terra: Float32Array;
  /** Altura da superfície em metros, zero no mar. */
  altura: Float32Array;
  condicoes: CondicoesDoPlaneta;
}

const DIA_S = 86400;

/** Vapor, em mm de água, que cabe na coluna de ar acima da superfície. */
export const vaporMaximo = (nivelDoMar: number, altura: number): number =>
  CHUVA.vaporA0 * Math.exp(CHUVA.vaporPorGrau * limitar(nivelDoMar, -80, 60) - altura / CHUVA.alturaDoVapor);

/** Evaporação possível com água à vontade, em mm por dia. */
export const evaporacaoPossivel = (graus: number): number =>
  graus < -12 ? 0 : CHUVA.evaporacaoA0 * Math.exp(0.058 * Math.min(graus, 50));

/** Chuva média em mm por dia. */
export function calcularChuva(o: EntradaDaChuva): Float32Array<ArrayBuffer> {
  const { malha: m, temperatura: t, vento, descida, terra, altura, condicoes: c } = o;
  const { total, viz, area, borda, distancia, saida } = m;
  const raioM = RAIO_DA_TERRA_KM * 1000 * c.raio, queda = (6.5 * c.gravidade) / 1000;
  const cabe = new Float64Array(total), evapora = new Float64Array(total);
  const inclina = inclinacao(m, suavizar(m, t, 1));
  const tempestade = new Float32Array(total), comeca = new Float32Array(total);
  for (let k = 0; k < total; k++) {
    cabe[k] = vaporMaximo(t[k]!, altura[k]!);
    const u = Math.hypot(vento[3 * k]!, vento[3 * k + 1]!, vento[3 * k + 2]!);
    // Onde a temperatura muda muito com a distância, ciclones misturam o ar.
    const porMil = (Math.hypot(inclina[3 * k]!, inclina[3 * k + 1]!, inclina[3 * k + 2]!) / raioM) * 1e6;
    tempestade[k] = limitar(porMil / CHUVA.contrasteDosCiclones, 0, 1.6);
    comeca[k] = CHUVA.inicio - CHUVA.alivioDosCiclones * tempestade[k]! + CHUVA.adiaNaAlta * limitar(descida[k]!, -2, 2);
    evapora[k] = evaporacaoPossivel(t[k]! - queda * altura[k]!) * (0.45 + 0.55 * Math.min(2, (u + 2) / 8));
  }
  // Quanto passa para cada vizinha, por dia.
  const sai = new Float64Array(4 * total), perde = new Float64Array(total);
  for (let k = 0; k < total; k++)
    for (let v = 0; v < 4; v++) {
      const q = 4 * k + v, w = viz[q]!;
      const u = 0.5 * CHUVA.transporte * ((vento[3 * k]! + vento[3 * w]!) * saida[3 * q]!
        + (vento[3 * k + 1]! + vento[3 * w + 1]!) * saida[3 * q + 1]! + (vento[3 * k + 2]! + vento[3 * w + 2]!) * saida[3 * q + 2]!);
      const mistura = CHUVA.misturaCalma + CHUVA.misturaDosCiclones * 0.5 * (tempestade[k]! + tempestade[w]!);
      sai[q] = ((Math.max(0, u) + mistura / (distancia[q]! * raioM)) * borda[q]! * DIA_S) / raioM;
      perde[k]! += sai[q]! / area[k]!;
    }
  // A vizinha `w` guarda `k` em outra posição: acha qual, para saber o que entra.
  const volta = voltasDe(m);
  const vapor = Float64Array.from(cabe, (x) => 0.5 * x), chuva = new Float32Array(total);
  for (let passada = 0; passada < CHUVA.passadas; passada++) {
    let mudou = 0, soma = 0;
    for (let i = 0; i < total; i++) {
      const k = passada & 1 ? total - 1 - i : i, q = 4 * k, f = terra[k]!;
      let entra = 0;
      for (let v = 0; v < 4; v++) {
        const w = viz[q + v]!;
        entra += sai[4 * w + volta[q + v]!]! * vapor[w]!;
      }
      entra = entra / area[k]! + (1 - f) * evapora[k]!;
      // Na terra, parte da chuva evapora de novo.
      const limite = f * evapora[k]!, r0 = limitar(vapor[k]! / cabe[k]!, 0, 1.05);
      const b = comeca[k]!;
      let w = vapor[k]!;
      for (let n = 0; n < 2; n++) {
        const r = n ? limitar(w / cabe[k]!, 0, 1.05) : r0;
        const p = CHUVA.forca * Math.sqrt(cabe[k]! / 60) * Math.exp(CHUVA.subida * (r - b));
        const volta_ = Math.min(limite, CHUVA.reciclagem * f * p);
        const liquida = p - volta_, porMm = (liquida * CHUVA.subida) / cabe[k]!;
        w = Math.max(1e-3, (entra - liquida + porMm * w) / (perde[k]! + porMm));
        w = Math.min(w, 1.05 * cabe[k]!);
        chuva[k] = p;
      }
      mudou += Math.abs(w - vapor[k]!); soma += w;
      vapor[k] = w;
    }
    if (mudou < 2e-3 * soma) break;
  }
  for (let k = 0; k < total; k++) {
    const r = limitar(vapor[k]! / cabe[k]!, 0, 1.05);
    chuva[k] = CHUVA.forca * Math.sqrt(cabe[k]! / 60) * Math.exp(CHUVA.subida * (r - comeca[k]!));
  }
  return chuva;
}

const prontas = new Map<number, Uint8Array>();
function voltasDe({ n, total, viz }: Malha): Uint8Array {
  let s = prontas.get(n);
  if (s) return s;
  s = new Uint8Array(4 * total);
  for (let k = 0; k < total; k++)
    for (let v = 0; v < 4; v++) {
      const w = viz[4 * k + v]!;
      for (let u = 0; u < 4; u++) if (viz[4 * w + u] === k) { s[4 * k + v] = u; break; }
    }
  prontas.set(n, s);
  return s;
}
