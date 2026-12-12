/** Monta um planeta inteiro em um só processo. Usado só pelos testes. */
import { calcularCampos, type Desenho } from './campos';
import { faixaDeMar, sortearContinentes } from './continentes';
import { sortearGiros, sortearPlacas } from './placas';
import { calcularFace } from './relevo';
import { calcularRios } from './rios';
import { concluir } from './tarefa';

export function sortearDesenho(semente: string, mudancas: Partial<Desenho> = {}): Desenho {
  const n = mudancas.n ?? 128;
  const placas = sortearPlacas(semente, 12, n);
  return {
    semente, n, placas, giros: sortearGiros(semente, placas, n), crostaUnica: false, ilhas: true,
    continentes: sortearContinentes(semente, faixaDeMar(1).esperada, placas, n), ...mudancas,
  };
}

export function montarMundo(desenho: Desenho, n: number) {
  const campos = concluir(calcularCampos(desenho));
  const bruta = new Float32Array(6 * n * n);
  for (let face = 0; face < 6; face++)
    bruta.set(concluir(calcularFace({ ...desenho, ...campos, n, face })), face * n * n);
  return { ...campos, bruta, ...concluir(calcularRios(bruta, n)) };
}
