/** Unidades mostradas na tela. Os cálculos, o save e a exportação continuam no sistema métrico. */
export type SistemaDeUnidades = 'metrico' | 'imperial';

export const unidades = $state({ sistema: 'metrico' as SistemaDeUnidades });

/** Fatores de conversão exatos ou com 6 algarismos. */
export const MILHAS_POR_KM = 0.621371, PES_POR_METRO = 3.28084, MM_POR_POLEGADA = 25.4, MILHAS2_POR_KM2 = 0.386102;
export const fahrenheit = (c: number): number => (c * 9) / 5 + 32;
