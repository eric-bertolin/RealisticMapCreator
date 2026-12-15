/** Aparência de gasosos, anões e anéis, tirada dos dados. A mesma na tela do sistema e em volta do globo. */
import * as THREE from 'three';
import { classeDoGasoso, redondo, ventosDoGasoso, type Aneis, type ClasseDoGasoso, type TipoDeCorpo } from '../nucleo/astros';
import { RAIO_DA_TERRA_KM } from '../nucleo/constantes';

type Cor = readonly [number, number, number];

/** Faixa clara, faixa escura e tempestade. Escolha, pelas fotos dos planetas e pelas descrições de Sudarsky et al. (2000). */
const CORES: Record<ClasseDoGasoso, readonly [Cor, Cor, Cor]> = {
  gelo: [[0.55, 0.78, 0.88], [0.36, 0.6, 0.82], [0.2, 0.3, 0.62]],
  amonia: [[0.86, 0.79, 0.66], [0.6, 0.44, 0.31], [0.74, 0.34, 0.22]],
  agua: [[0.93, 0.93, 0.92], [0.76, 0.79, 0.83], [0.99, 0.99, 1]],
  limpo: [[0.3, 0.46, 0.76], [0.21, 0.33, 0.62], [0.42, 0.56, 0.86]],
  escuro: [[0.13, 0.11, 0.1], [0.07, 0.06, 0.06], [0.4, 0.13, 0.06]],
  silicato: [[0.76, 0.69, 0.6], [0.55, 0.48, 0.44], [0.92, 0.62, 0.4]],
};
const ROCHA: Cor = [0.3, 0.28, 0.26], GELO: Cor = [0.62, 0.6, 0.57], MAR: Cor = [0.08, 0.22, 0.42], TERRA: Cor = [0.32, 0.4, 0.24];

export interface Aparencia {
  tipo: TipoDeCorpo;
  cores: readonly [Cor, Cor, Cor];
  faixas: number;
  tempestades: number;
  gelo: number;
  semente: number;
  /** Deformação dos irregulares, de 0 (redondo) a cerca de 0,6. */
  forma: number;
  /** Brilho próprio dos gasosos muito quentes, de 0 a 1. */
  brilho: number;
}

/** Número de 0 a 100 tirado do texto da semente. */
export function numeroDaSemente(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 100;
}

export interface DadosDaAparencia {
  tipo: TipoDeCorpo; massa: number; gelo: number; semente: string;
  /** Raio em relação à Terra, giro em horas e temperatura de equilíbrio em K. */
  raio: number; giro: number; equilibrio: number;
}

export function aparenciaDe(d: DadosDaAparencia): Aparencia {
  const semente = numeroDaSemente(d.semente), base = { tipo: d.tipo, gelo: d.gelo, semente, faixas: 0, tempestades: 0, forma: 0, brilho: 0 };
  if (d.tipo === 'gasoso') {
    const { faixas } = ventosDoGasoso(d.raio, d.giro, d.equilibrio);
    return {
      ...base, cores: CORES[classeDoGasoso(d.equilibrio, d.massa)], faixas: Math.max(2, faixas),
      tempestades: 1 + Math.floor((semente % 1) * 3.99), brilho: THREE.MathUtils.clamp((d.equilibrio - 1000) / 1500, 0, 1),
    };
  }
  if (d.tipo === 'anao') {
    const km = d.raio * RAIO_DA_TERRA_KM;
    return { ...base, cores: [ROCHA, GELO, ROCHA], forma: redondo(km, d.gelo) ? 0 : THREE.MathUtils.clamp(0.25 + 0.35 * (1 - km / 300), 0.25, 0.6) };
  }
  // Rochoso visto de longe, quando não há mapa: mar e terra misturados.
  return { ...base, tipo: 'anao', cores: [MAR, TERRA, MAR], gelo: 0.3 };
}

const TIPOS: Record<TipoDeCorpo, number> = { rochoso: 0, gasoso: 1, anao: 2 };

/** Uniformes da aparência para `fragmentoDoAstro`. */
export const uniformesDaAparencia = () => ({
  tipo: { value: 0 }, corA: { value: new THREE.Vector3() }, corB: { value: new THREE.Vector3() }, corC: { value: new THREE.Vector3() },
  faixas: { value: 0 }, tempestades: { value: 0 }, gelo: { value: 0 }, semente: { value: 0 }, brilho: { value: 0 }, forma: { value: 0 },
});

export function vestir(u: ReturnType<typeof uniformesDaAparencia>, a: Aparencia | null): void {
  u.tipo.value = a ? TIPOS[a.tipo] : 0;
  if (!a) { u.forma.value = 0; return; }
  u.corA.value.set(...a.cores[0]); u.corB.value.set(...a.cores[1]); u.corC.value.set(...a.cores[2]);
  u.faixas.value = a.faixas; u.tempestades.value = a.tempestades; u.gelo.value = a.gelo; u.semente.value = a.semente;
  u.brilho.value = a.brilho; u.forma.value = a.forma;
}

/** Uniformes de `fragmentoDoAnel`. */
export const uniformesDoAnel = () => ({
  interno: { value: 1 }, externo: { value: 2 }, gelo: { value: 1 }, densidade: { value: 0.7 }, semente: { value: 0 }, raioDoPlaneta: { value: 1 },
  estrela: { value: new THREE.Vector3() }, centro: { value: new THREE.Vector3() }, cor: { value: new THREE.Vector3(1, 1, 1) },
});

export function medirAnel(u: ReturnType<typeof uniformesDoAnel>, a: Aneis, semente: number): void {
  u.interno.value = a.interno; u.externo.value = a.externo; u.gelo.value = a.gelo; u.densidade.value = a.densidade; u.semente.value = semente;
}
