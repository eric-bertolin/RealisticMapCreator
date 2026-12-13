/** Monta um planeta inteiro em um só processo. Usado só pelos testes. */
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { calcularCampos, type Desenho } from './campos';
import { GRADE_DO_CLIMA, calcularAr, calcularBase, chuvaDoMes, resumirClima, resumirTerreno, umMes, type MesesDoAr } from './clima';
import { TERRA, type CondicoesDoPlaneta } from './constantes';
import { faixaDeMar, sortearContinentes } from './continentes';
import { sortearGiros, sortearPlacas } from './placas';
import { lerTabela, type TabelasDeRadiacao } from './radiacao';
import { calcularFace } from './relevo';
import { calcularRios } from './rios';
import { calcularSuperficie } from './superficie';
import { concluir } from './tarefa';

export function sortearDesenho(semente: string, mudancas: Partial<Desenho> = {}): Desenho {
  const n = mudancas.n ?? 128;
  const placas = sortearPlacas(semente, 12, n);
  return {
    semente, n, placas, giros: sortearGiros(semente, placas, n), crostaUnica: false, ilhas: true,
    continentes: sortearContinentes(semente, faixaDeMar(1).esperada, placas, n), ...mudancas,
  };
}

export function montarMundo(desenho: Parameters<typeof calcularCampos>[0], n: number) {
  const campos = concluir(calcularCampos(desenho));
  const bruta = new Float32Array(6 * n * n);
  for (let face = 0; face < 6; face++)
    bruta.set(concluir(calcularFace({ ...desenho, ...campos, n, face })), face * n * n);
  return { ...campos, bruta, ...concluir(calcularRios(bruta, n, undefined, desenho.raio)) };
}

/** Os mesmos passos de `gerarPlaneta`, sem dividir o trabalho. `altura` é a da superfície, na grade `n`. */
export function montarClima(altura: Float32Array, n: number, condicoes: CondicoesDoPlaneta = TERRA) {
  const terreno = resumirTerreno(altura, n, GRADE_DO_CLIMA), total = terreno.terra.length;
  const { coluna, corrente } = concluir(calcularBase({ altura, n, condicoes, tabelas: lerTabelas() }));
  const chover = (ar: MesesDoAr) => {
    const chuva = new Float32Array(12 * total);
    for (let m = 0; m < 12; m++) chuva.set(chuvaDoMes(umMes(ar, m), terreno, condicoes), m * total);
    return chuva;
  };
  const ar = calcularAr(coluna, altura, n, chover(calcularAr(coluna, altura, n, null, condicoes)), condicoes);
  const chuva = chover(ar), clima = new Uint8Array(altura.length), porFace = n * n;
  for (let face = 0; face < 6; face++)
    clima.set(concluir(calcularSuperficie({
      n, face, altura: altura.subarray(face * porFace, (face + 1) * porFace), temperatura: ar.temperatura, chuva, condicoes,
    })).clima, face * porFace);
  return { terreno, corrente, ar, chuva, clima, resumo: resumirClima(ar.temperatura, chuva, terreno, clima, n, condicoes) };
}

const abrir = (caminho: string) => new Uint8Array(inflateSync(readFileSync(new URL(`../../${caminho}`, import.meta.url))));
let tabelas: TabelasDeRadiacao | undefined;
export const lerTabelas = (): TabelasDeRadiacao => (tabelas ??= {
  calor: lerTabela(abrir('src/dados/calor.bin'), 'calor'), sol: lerTabela(abrir('src/dados/luz-Sol.bin'), 'luz'),
  fria: lerTabela(abrir('src/dados/luz-3000K.bin'), 'luz'),
});

/** Altura e climas reais da Terra na grade média. Detalhes em `testes/dados/LEIAME.md`. */
export function lerTerra(): { altura: Float32Array; clima: Uint8Array } {
  const bytes = abrir('testes/dados/terra.bin'), total = bytes.length / 3;
  return { altura: Float32Array.from(new Int16Array(bytes.buffer, 0, total)), clima: bytes.subarray(2 * total) };
}
