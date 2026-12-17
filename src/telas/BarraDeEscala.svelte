<script lang="ts">
  import { textos } from '../textos';
  import { MILHAS_POR_KM, unidades } from '../textos/unidades.svelte';
  import { medidaRedonda } from '../visual/escala';

  /** `latitude` só no mapa plano, onde a escala leste-oeste muda com ela. */
  let { kmPorRadiano, radianosPorPixel, latitude }: { kmPorRadiano: number; radianosPorPixel: number; latitude: number | null } = $props();
  const t = textos.planeta;
  const MAXIMO_PX = 120;

  const fator = $derived(unidades.sistema === 'imperial' ? MILHAS_POR_KM : 1);
  const kmPorPixel = $derived(kmPorRadiano * radianosPorPixel * (latitude === null ? 1 : Math.cos(latitude)));
  const medida = $derived(medidaRedonda(kmPorPixel * fator, MAXIMO_PX));
  // Perto do equador, a latitude não muda a medida o bastante para valer o aviso.
  const comLatitude = $derived(latitude !== null && Math.abs(latitude) >= Math.PI / 180);
</script>

{#if medida}
  <div class="escala" data-escala={medida.valor / fator} title={latitude === null ? t.escalaAjuda.globo : t.escalaAjuda.mapa}>
    <span class="barra" style:width="{medida.px}px"></span>
    <span class="rotulo">{t.escala(medida.valor / fator)}{#if comLatitude}<small>{t.escalaNaLatitude((latitude! * 180) / Math.PI)}</small>{/if}</span>
  </div>
{/if}

<style>
  .escala {
    position: fixed; left: 16px; bottom: 16px; display: flex; flex-direction: column; gap: 4px;
    padding: 6px 10px 7px; border-radius: 6px; background: rgb(19 29 43 / 75%); backdrop-filter: blur(4px);
    color: var(--texto); font-size: 12.5px; pointer-events: auto; cursor: default; user-select: none;
  }
  .barra { height: 6px; border: 2px solid currentColor; border-top: 0; box-sizing: border-box; }
  .rotulo { display: flex; flex-direction: column; line-height: 1.25; }
  small { color: var(--texto-fraco); font-size: 11.5px; }
  @media (max-width: 720px) { .escala { display: none; } }
</style>
