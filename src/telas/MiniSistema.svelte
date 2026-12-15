<script lang="ts">
  import { onMount } from 'svelte';
  import type { Sessao } from '../estado/sessao.svelte';
  import { VistaDoSistema } from '../visual/sistema';
  import { astrosNaTela, Vestidor } from './astros';

  /** Imagem do sistema aberto, com os planetas andando. */
  let { sessao, nome, andando }: { sessao: Sessao; nome: string; andando: boolean } = $props();
  const VOLTA_S = 20;
  let tela: HTMLCanvasElement;
  let vista = $state.raw<VistaDoSistema>();
  const vestidor = new Vestidor();

  onMount(() => {
    let nova: VistaDoSistema;
    // Sem a imagem, o resto do resumo continua valendo.
    try { nova = new VistaDoSistema(tela, true); } catch { return; }
    vista = nova;
    return () => { vista = undefined; nova.destruir(); };
  });
  $effect(() => { void sessao.sistema; void sessao.fichar(); });
  $effect(() => {
    if (!vista) return;
    const { massa } = sessao.sistema.estrela, perto = Math.min(...sessao.criados.map((p) => p.corpo.distancia));
    vista.mostrar({ estrela: sessao.estrelaDeHoje, astros: astrosNaTela(sessao), cinturoes: sessao.sistema.cinturoes, cometas: sessao.sistema.cometas });
    vista.velocidade = Number.isFinite(perto) ? (Math.sqrt(perto ** 3 / massa) * 365.25) / VOLTA_S : 0;
    vestidor.vestir(sessao, vista);
  });
  $effect(() => { if (vista) vista.andando = andando && sessao.criados.length > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches; });
</script>

<canvas bind:this={tela} aria-label={nome}></canvas>

<style>canvas { display: block; width: 100%; height: 170px; margin: 10px 0; background: #04060b; border-radius: 8px; }</style>
