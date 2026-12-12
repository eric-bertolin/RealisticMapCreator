/** Gera o relevo dividindo o trabalho: as seis faces são calculadas ao mesmo tempo. */
import type { Desenho, ResultadoDosCampos } from '../nucleo/campos';
import { GRADE_FINA, GRADE_MEDIA } from '../nucleo/grade';
import { Processador } from './processador';
import type { RelevoParaTela } from './tarefas';

export class Equipe {
  #membros: Processador[];
  #vez = 0;

  constructor(quantos = Math.min(6, Math.max(2, (navigator.hardwareConcurrency || 4) - 2))) {
    this.#membros = Array.from({ length: quantos }, () => new Processador());
    void this.principal.executar('preparar', { grades: [GRADE_MEDIA, GRADE_FINA] }).catch(() => {});
  }

  /** O primeiro fica com as etapas únicas; as faces são distribuídas entre todos. */
  get principal(): Processador { return this.#membros[0]!; }
  proximo(): Processador { return this.#membros[this.#vez++ % this.#membros.length]!; }
  encerrar(): void { for (const m of this.#membros) m.encerrar(); }
}

export interface AcompanharRelevo {
  sinal: AbortSignal;
  aoProgredir(valor: number): void;
  /** Chamado com o relevo de 72 km entre pontos, bem antes do completo. */
  aoTerPrevia(previa: RelevoParaTela): void;
}

export async function gerarRelevo(
  equipe: Equipe, desenho: Desenho, { sinal, aoProgredir, aoTerPrevia }: AcompanharRelevo,
): Promise<{ campos: ResultadoDosCampos; relevo: RelevoParaTela }> {
  const campos = await equipe.principal.executar('campos', desenho, { sinal });

  const fazer = async (n: number, aviso: (valor: number) => void): Promise<RelevoParaTela> => {
    const avancos = new Float64Array(6);
    const altura = new Float32Array(6 * n * n);
    await Promise.all([0, 1, 2, 3, 4, 5].map(async (face) => {
      const { semente, ilhas } = desenho;
      const pedido = { semente, ilhas, campos: campos.campos, marcos: campos.marcos, n, face };
      altura.set(await equipe.proximo().executar('face', pedido, {
        sinal,
        aoProgredir: (v) => { avancos[face] = v; aviso((0.4 * avancos.reduce((a, b) => a + b, 0)) / 6); },
      }), face * n * n);
    }));
    // Na primeira vez, só o principal tem as tabelas da grade fina prontas.
    const membro = n === GRADE_FINA ? equipe.principal : equipe.proximo();
    return membro.executar('rios', { semente: desenho.semente, altura, n },
      { sinal, aoProgredir: (v) => aviso(0.4 + 0.6 * v) });
  };

  // O relevo fino começa junto, para não deixar processos parados durante a prévia.
  const [, relevo] = await Promise.all([
    fazer(GRADE_MEDIA, () => {}).then(aoTerPrevia), fazer(GRADE_FINA, aoProgredir),
  ]);
  return { campos, relevo };
}
