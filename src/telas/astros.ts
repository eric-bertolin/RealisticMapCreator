/** O sistema aberto, no formato que a vista 3D recebe. Serve à tela do sistema e à imagem do resumo. */
import type { Escolhas } from '../estado/planeta';
import type { Sessao } from '../estado/sessao.svelte';
import type { AstroNaTela, VistaDoSistema } from '../visual/sistema';

export const astrosNaTela = (sessao: Sessao): AstroNaTela[] => sessao.criados.map((p) => {
  const f = sessao.fichas.get(p.id), m = f?.mundo;
  return {
    id: p.id, ...p.corpo, ...p.orbita, raio: m?.raio ?? p.corpo.massa ** 0.27, densidade: m?.densidade ?? 1,
    agua: f?.agua ?? 'liquida', media: f?.media ?? 15, giro: m?.giro ?? p.corpo.dia, eixo: p.corpo.inclinacao, travado: m?.travada ?? false,
  };
});

/** Põe os continentes nos planetas de uma vista, sem ler o mesmo mapa de novo. */
export class Vestidor {
  #pedidos = new Map<string, { p: Escolhas; momento: number }>();
  vestir(sessao: Sessao, vista: VistaDoSistema): void {
    for (const p of sessao.criados) void this.#um(sessao, vista, p, sessao.sistema.momento);
  }
  async #um(sessao: Sessao, vista: VistaDoSistema, p: Escolhas, momento: number): Promise<void> {
    const antes = this.#pedidos.get(p.id), pedido = { p, momento };
    if (antes?.p === p && antes.momento === momento) return;
    this.#pedidos.set(p.id, pedido);
    try {
      const continentes = await sessao.continentesDe(p);
      if (this.#pedidos.get(p.id) === pedido) vista.mostrarContinentes(p.id, continentes);
    } catch { this.#pedidos.delete(p.id); }
  }
}
