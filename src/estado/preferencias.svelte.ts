/**
 * Preferências do programa, que valem para todas as galáxias. Ficam no navegador, fora do save.
 */
import { unidades, type SistemaDeUnidades } from '../textos/unidades.svelte';
import type { Qualidade } from '../visual/qualidade';

const CHAVE_DO_GOD_MODE = 'realisticMapCreator.godMode';
const CHAVE = 'realisticMapCreator.preferencias';

export const QUALIDADES: readonly Qualidade[] = ['alta', 'media', 'baixa'];
export const VELOCIDADES_INICIAIS = ['parada', 'lenta', 'normal', 'rapida'] as const;
export type VelocidadeInicial = (typeof VELOCIDADES_INICIAIS)[number];
export const SISTEMAS_DE_UNIDADES: readonly SistemaDeUnidades[] = ['metrico', 'imperial'];
export const IDIOMAS = ['pt'] as const;
export type Idioma = (typeof IDIOMAS)[number];

interface Guardadas { qualidade: Qualidade; velocidade: VelocidadeInicial; unidades: SistemaDeUnidades; idioma: Idioma; zonaHabitavel: boolean }
const PADRAO: Guardadas = { qualidade: 'alta', velocidade: 'normal', unidades: 'metrico', idioma: 'pt', zonaHabitavel: true };

function lerGodMode(): boolean {
  try { return globalThis.localStorage?.getItem(CHAVE_DO_GOD_MODE) === 'sim'; } catch { return false; }
}
/** Um valor estranho no navegador vale como o padrão. */
function lerGuardadas(): Guardadas {
  try {
    const lidas = JSON.parse(globalThis.localStorage?.getItem(CHAVE) ?? '{}') as Partial<Record<keyof Guardadas, unknown>>;
    const de = <T>(lista: readonly T[], v: unknown, padrao: T): T => (lista.includes(v as T) ? (v as T) : padrao);
    return {
      qualidade: de(QUALIDADES, lidas.qualidade, PADRAO.qualidade), velocidade: de(VELOCIDADES_INICIAIS, lidas.velocidade, PADRAO.velocidade),
      unidades: de(SISTEMAS_DE_UNIDADES, lidas.unidades, PADRAO.unidades), idioma: de(IDIOMAS, lidas.idioma, PADRAO.idioma),
      zonaHabitavel: de([true, false], lidas.zonaHabitavel, PADRAO.zonaHabitavel),
    };
  } catch { return { ...PADRAO }; }
}

export const preferencias = $state({
  /** Sem os limites físicos nos controles, e com a edição de montanhas, rios e biomas. */
  godMode: lerGodMode(),
  ...lerGuardadas(),
});
unidades.sistema = preferencias.unidades;

export function mudarGodMode(sim: boolean): void {
  preferencias.godMode = sim;
  try { globalThis.localStorage?.setItem(CHAVE_DO_GOD_MODE, sim ? 'sim' : 'nao'); } catch { /* sem armazenamento, vale só nesta página */ }
}

export function mudarPreferencia<K extends keyof Guardadas>(nome: K, valor: Guardadas[K]): void {
  (preferencias as Guardadas)[nome] = valor;
  if (nome === 'unidades') unidades.sistema = valor as SistemaDeUnidades;
  const { qualidade, velocidade, unidades: u, idioma, zonaHabitavel } = preferencias;
  try { globalThis.localStorage?.setItem(CHAVE, JSON.stringify({ qualidade, velocidade, unidades: u, idioma, zonaHabitavel })); } catch { /* vale só nesta página */ }
}

/** Quanto a velocidade inicial das órbitas multiplica a normal. Parada começa pausada, na normal. */
export const VEZES_DA_VELOCIDADE: Record<VelocidadeInicial, number> = { parada: 1, lenta: 0.25, normal: 1, rapida: 4 };
