/** Números gerais do relevo pronto, para mostrar ao usuário. */
import { AGUA } from './constantes';
import { areasDaFace } from './grade';
import type { ResultadoDosRios } from './rios';

export interface ResumoDoRelevo {
  /** Parte da superfície coberta pelo mar, de 0 a 1. */
  mar: number;
  /** Parte da terra coberta por lagos. */
  lagos: number;
  /** Água que o mar e os lagos guardam, em oceanos da Terra. */
  oceanos: number;
  maisAlto: number;
  maisFundo: number;
  alturaMedia: number;
  profundidadeMedia: number;
}

export function resumir({ altura, lago }: Pick<ResultadoDosRios, 'altura' | 'lago'>, n: number, raio = 1): ResumoDoRelevo {
  const areas = areasDaFace(n), porFace = n * n;
  let mar = 0, terra = 0, lagos = 0, agua = 0, alturas = 0, maisAlto = -Infinity, maisFundo = Infinity;
  for (let k = 0; k < altura.length; k++) {
    const h = altura[k]!, a = areas[k % porFace]!;
    if (h > maisAlto) maisAlto = h;
    if (h < maisFundo) maisFundo = h;
    if (h <= 0) { mar += a; agua -= h * a; continue; }
    terra += a;
    alturas += h * a;
    if (lago[k]! > 0) { lagos += a; agua += lago[k]! * a; }
  }
  const profundo = altura.reduce((s, h, k) => (h < 0 ? s - h * areas[k % porFace]! : s), 0);
  return {
    mar: mar / (mar + terra), lagos: terra ? lagos / terra : 0,
    oceanos: (agua * raio ** 2) / (4 * Math.PI) / (AGUA.camadaDaTerraKm * 1000),
    maisAlto, maisFundo: Math.min(0, maisFundo),
    alturaMedia: terra ? alturas / terra : 0, profundidadeMedia: mar ? profundo / mar : 0,
  };
}
