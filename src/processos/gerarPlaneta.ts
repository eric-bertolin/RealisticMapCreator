/**
 * Gera o planeta dividindo o trabalho. A ordem importa: o clima usa o relevo
 * da prévia; a chuva dele cava os vales do relevo fino; e os climas finais são
 * lidos sobre o relevo fino.
 */
import type { Desenho, ResultadoDosCampos } from '../nucleo/campos';
import { resumirTerreno, umMes, GRADE_DO_CLIMA, type MesesDoAr, type Terreno } from '../nucleo/clima';
import type { CondicoesDoPlaneta } from '../nucleo/constantes';
import { GRADE_FINA, GRADE_MEDIA } from '../nucleo/grade';
import { alturaParaLer, type RetoquesParaGerar } from '../nucleo/retoques';
import { Processador } from './processador';
import { buscarTabelas } from './radiacao';
import type { ClimaParaTela, MomentoSalvo, RelevoParaTela } from './tarefas';

export class Equipe {
  #membros: Processador[];
  #vez = 0;

  constructor(quantos = Math.min(8, Math.max(2, (navigator.hardwareConcurrency || 4) - 2))) {
    this.#membros = Array.from({ length: quantos }, () => new Processador());
    void this.principal.executar('preparar', { grades: [GRADE_MEDIA, GRADE_FINA] }).catch(() => {});
  }

  /** O primeiro fica com as etapas únicas; as faces e os meses são distribuídos entre todos. */
  get principal(): Processador { return this.#membros[0]!; }
  proximo(): Processador { return this.#membros[this.#vez++ % this.#membros.length]!; }
  encerrar(): void { for (const m of this.#membros) m.encerrar(); }
}

export interface Acompanhar {
  sinal: AbortSignal;
  aoProgredir(valor: number): void;
  /** Chamado com o relevo de 72 km entre pontos, bem antes do completo. */
  aoTerPrevia(previa: RelevoParaTela): void;
  /** Chamado com o relevo completo, antes dos climas e das cores. */
  aoTerRelevo(relevo: RelevoParaTela): void;
}

const FACES = [0, 1, 2, 3, 4, 5], MESES = Array.from({ length: 12 }, (_, m) => m);

/** `retoques`: as edições do God Mode no momento gerado. A altura entra antes dos rios e do clima. */
export async function gerarPlaneta(
  equipe: Equipe, desenho: Desenho & { momento: MomentoSalvo | null; restante: number; retoques?: RetoquesParaGerar | null },
  condicoes: CondicoesDoPlaneta, { sinal, aoProgredir, aoTerPrevia, aoTerRelevo }: Acompanhar,
): Promise<{ campos: ResultadoDosCampos; relevo: RelevoParaTela; clima: ClimaParaTela; bruto: ClimaBruto }> {
  // Parte de cada etapa no tempo total, medida no notebook de referência.
  const pesos = { formas: 0.2, base: 0.25, chuva: 0.2, rios: 0.2, superficie: 0.15 };
  const feito = new Map<string, number>();
  const avisar = (etapa: keyof typeof pesos, quanto: number) => {
    feito.set(etapa, quanto * pesos[etapa]);
    aoProgredir([...feito.values()].reduce((a, b) => a + b, 0));
  };
  const tabelas = buscarTabelas();
  tabelas.catch(() => {}); // o erro aparece onde o resultado é esperado
  const { semente, ilhas, restante, retoques, ...resto } = desenho, { raio, gravidade } = condicoes;
  const campos = await equipe.principal.executar('campos', { semente, ilhas, ...resto, raio, gravidade }, { sinal });
  const retoque = retoques?.altura ? alturaParaLer(retoques.altura) : null, cursos = retoques?.rios.length ? retoques.rios : undefined;

  const formas = async (n: number, aviso?: (valor: number) => void): Promise<Float32Array<ArrayBuffer>> => {
    const avancos = new Float64Array(6), altura = new Float32Array(6 * n * n);
    await Promise.all(FACES.map(async (face) => {
      altura.set(await equipe.proximo().executar('face', { semente, ilhas, ...campos, n, face, raio, gravidade, retoque }, {
        sinal, aoProgredir: (v) => { avancos[face] = v; aviso?.(avancos.reduce((a, b) => a + b, 0) / 6); },
      }), face * n * n);
    }));
    aviso?.(1);
    return altura;
  };

  const fazerClima = async (previa: RelevoParaTela) => {
    const altura = previa.nivel, n = previa.n, terreno = resumirTerreno(altura, n, GRADE_DO_CLIMA);
    const { coluna, corrente } = await equipe.principal.executar('base',
      { altura, n, condicoes, tabelas: await tabelas }, { sinal, aoProgredir: (v) => avisar('base', v) });
    avisar('base', 1);
    let prontos = 0;
    const chover = async (ar: MesesDoAr): Promise<Float32Array<ArrayBuffer>> => {
      const chuva = new Float32Array(12 * terreno.terra.length);
      await Promise.all(MESES.map(async (mes) => {
        chuva.set(await equipe.proximo().executar('chuva', { mes: umMes(ar, mes), terreno, condicoes }, { sinal }), mes * terreno.terra.length);
        avisar('chuva', ++prontos / 24);
      }));
      return chuva;
    };
    const fazerAr = (chuva: Float32Array | null) => equipe.principal.executar('ar', { coluna, altura, n, chuva, condicoes }, { sinal });
    const ar = await fazerAr(await chover(await fazerAr(null)));
    // Sem água líquida por causa do calor, não há chuva, rios nem lagos.
    const seco = await equipe.principal.executar('agua', { temperatura: ar.temperatura, terreno, condicoes }, { sinal }) === 'vapor';
    return { ar, corrente, terreno, chuva: seco ? new Float32Array(12 * terreno.terra.length) : await chover(ar) };
  };

  const previa = formas(GRADE_MEDIA).then(async (altura) => {
    const r = await equipe.proximo().executar('rios', { semente, restante, altura, n: GRADE_MEDIA, raio, cursos }, { sinal });
    aoTerPrevia(r);
    return r;
  });
  // O relevo fino espera só a prévia aparecer, e ocupa os processos que o clima deixa livres.
  const [c, altura] = await Promise.all([
    previa.then(fazerClima), previa.then(() => formas(GRADE_FINA, (v) => avisar('formas', v))),
  ]);
  const n = GRADE_FINA, { temperatura } = c.ar;
  const relevo = await equipe.principal.executar('rios',
    { semente, restante, altura, n, raio, clima: { temperatura, chuva: c.chuva, terreno: c.terreno, condicoes }, cursos },
    { sinal, aoProgredir: (v) => avisar('rios', v) });
  avisar('rios', 1);
  aoTerRelevo(relevo);

  const clima = await fazerSuperficie(equipe, relevo, c, condicoes, retoques?.bioma ?? null, sinal, (v) => avisar('superficie', v));
  return { campos, relevo, clima, bruto: c };
}

/** O clima na grade do clima, antes dos climas de cada ponto e das cores. Guardado para refazer só a superfície. */
export interface ClimaBruto { ar: MesesDoAr; corrente: Float32Array<ArrayBuffer>; terreno: Terreno; chuva: Float32Array<ArrayBuffer> }

/** Climas de cada ponto, cores e texturas, sobre um relevo e um clima prontos. */
async function fazerSuperficie(
  equipe: Equipe, relevo: RelevoParaTela, c: ClimaBruto, condicoes: CondicoesDoPlaneta, bioma: Uint8Array | null, sinal: AbortSignal, aviso: (v: number) => void,
): Promise<ClimaParaTela> {
  const { n } = relevo, { temperatura } = c.ar;
  let faces = 0;
  const partes = await Promise.all(FACES.map(async (face) => {
    const r = await equipe.proximo().executar('superficie', {
      n, face, altura: relevo.nivel.slice(face * n * n, (face + 1) * n * n), temperatura, chuva: c.chuva, condicoes, bioma,
    }, { sinal });
    aviso(++faces / 8);
    return r;
  }));
  const clima = await equipe.principal.executar('texturas', { n, faces: partes, ...c, nivel: relevo.nivel, condicoes }, { sinal });
  aviso(1);
  return clima;
}

/** Só os biomas forçados mudaram: o relevo e o clima continuam, e só a superfície é refeita. */
export function refazerBiomas(
  equipe: Equipe, relevo: RelevoParaTela, c: ClimaBruto, condicoes: CondicoesDoPlaneta, bioma: Uint8Array | null,
  { sinal, aoProgredir }: Pick<Acompanhar, 'sinal' | 'aoProgredir'>,
): Promise<ClimaParaTela> {
  return fazerSuperficie(equipe, relevo, c, condicoes, bioma, sinal, aoProgredir);
}
