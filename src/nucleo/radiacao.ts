/**
 * Luz refletida e calor emitido por um ar de nitrogênio e CO₂, lidos das
 * tabelas do HEXTOR (Haqq-Misra e Hayworth, 2022). As tabelas consideram céu
 * sem nuvens; o efeito delas é somado em `temperatura.ts`.
 */
import { limitar } from './esfera';

interface Eixos { pressao: number[]; co2: number[]; temperatura: number[] }
export interface TabelaDeCalor extends Eixos { valores: Float32Array }
/** Parte da luz devolvida ao espaço, de 0 a 65535. */
export interface TabelaDeLuz extends Eixos { zenite: number[]; superficie: number[]; valores: Uint16Array }
export interface TabelasDeRadiacao { calor: TabelaDeCalor; luz: TabelaDeLuz }

/** Lê um arquivo de `src/dados`, já descomprimido. */
export function lerTabela(bytes: Uint8Array, tipo: 'calor'): TabelaDeCalor;
export function lerTabela(bytes: Uint8Array, tipo: 'luz'): TabelaDeLuz;
export function lerTabela(bytes: Uint8Array, tipo: 'calor' | 'luz'): TabelaDeCalor | TabelaDeLuz {
  const b = bytes.slice().buffer, tamanho = new DataView(b).getUint32(0, true);
  const eixos = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, tamanho)));
  return { ...eixos, valores: tipo === 'calor' ? new Float32Array(b, 4 + tamanho) : new Uint16Array(b, 4 + tamanho) };
}

/** Posição de `x` no eixo. Fora dele usa a borda, ou segue a mesma reta se `alem`. */
function situar(eixo: readonly number[], x: number, alem = false): { i: number; t: number } {
  if (eixo.length === 1) return { i: 0, t: 0 };
  let i = 0;
  while (i < eixo.length - 2 && x > eixo[i + 1]!) i++;
  const t = (x - eixo[i]!) / (eixo[i + 1]! - eixo[i]!);
  return { i, t: alem ? t : limitar(t, 0, 1) };
}
const situarLog = (eixo: readonly number[], x: number) => situar(eixo.map(Math.log), Math.log(x));

const PASSO_DO_ZENITE = 2, PASSOS_DA_SUPERFICIE = 20;

/**
 * Deixa prontas as duas leituras para a pressão (bar) e o CO₂ (fração do ar)
 * do planeta. O resto vira uma tabela pequena, rápida de ler.
 */
export function prepararRadiacao({ calor, luz }: TabelasDeRadiacao, pressao: number, co2: number) {
  const misturar = (eixos: Eixos, ler: (p: number, c: number) => number): number => {
    const p = situarLog(eixos.pressao, pressao), c = situarLog(eixos.co2, co2);
    let soma = 0;
    for (const [dp, pesoP] of [[0, 1 - p.t], [1, p.t]] as const)
      for (const [dc, pesoC] of [[0, 1 - c.t], [1, c.t]] as const)
        if (pesoP * pesoC) soma += pesoP * pesoC * ler(p.i + dp, c.i + dc);
    return soma;
  };

  const nt = calor.temperatura.length;
  const emitido = calor.temperatura.map((_, t) =>
    misturar(calor, (p, c) => calor.valores[(p * calor.co2.length + c) * nt + t]!));

  const { temperatura, zenite, superficie } = luz;
  const nz = 90 / PASSO_DO_ZENITE + 1, ns = PASSOS_DA_SUPERFICIE + 1;
  const porPonto = zenite.length * superficie.length;
  const refletido = new Float32Array(temperatura.length * nz * ns);
  for (let t = 0; t < temperatura.length; t++) {
    const bloco = Array.from({ length: porPonto }, (_, q) =>
      misturar(luz, (p, c) => luz.valores[((p * luz.co2.length + c) * temperatura.length + t) * porPonto + q]!) / 65535);
    for (let z = 0; z < nz; z++) {
      const a = situar(zenite, z * PASSO_DO_ZENITE);
      for (let s = 0; s < ns; s++) {
        // A tabela do Sol começa em 0,2; abaixo disso, segue a mesma reta.
        const b = situar(superficie, s / PASSOS_DA_SUPERFICIE, true);
        const em = (i: number) => {
          const q = Math.min(i, zenite.length - 1) * superficie.length + b.i;
          return bloco[q]! * (1 - b.t) + bloco[q + 1]! * b.t;
        };
        refletido[(t * nz + z) * ns + s] = limitar(em(a.i) * (1 - a.t) + em(a.i + 1) * a.t, 0, 1);
      }
    }
  }
  const t0 = calor.temperatura[0]!, passoC = calor.temperatura[1]! - t0;
  const l0 = temperatura[0]!, passoL = temperatura[1]! - l0;

  return {
    /** Calor emitido para o espaço, em W/m², e quanto ele muda por grau. `kelvin` é a temperatura da superfície. */
    emitir(kelvin: number): readonly [valor: number, porGrau: number] {
      const x = (kelvin - t0) / passoC, i = limitar(Math.floor(x), 0, nt - 2);
      const porGrau = (emitido[i + 1]! - emitido[i]!) / passoC;
      return [emitido[i]! + porGrau * (kelvin - t0 - i * passoC), porGrau];
    },
    /** Parte da luz refletida. `angulo` é a distância da estrela até o alto do céu, em graus. */
    refletir(kelvin: number, angulo: number, superficieRefletida: number): number {
      const t = Math.round(limitar((kelvin - l0) / passoL, 0, temperatura.length - 1));
      const z = limitar(angulo / PASSO_DO_ZENITE, 0, nz - 1.001), s = limitar(superficieRefletida, 0, 0.9999) * PASSOS_DA_SUPERFICIE;
      const zi = Math.floor(z), si = Math.floor(s), zf = z - zi, sf = s - si, q = (t * nz + zi) * ns + si;
      return (refletido[q]! * (1 - sf) + refletido[q + 1]! * sf) * (1 - zf)
        + (refletido[q + ns]! * (1 - sf) + refletido[q + ns + 1]! * sf) * zf;
    },
  };
}
export type Radiacao = ReturnType<typeof prepararRadiacao>;
