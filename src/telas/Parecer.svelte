<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Nivel } from '../nucleo/mundo';

  /** Avaliações do que está nos controles. Fica fora do painel, para os controles não mudarem de lugar. */
  interface Parte { id: string; titulo?: string; nivel: Nivel; resposta: string; motivos: { texto: string; nivel: Nivel }[] }
  let { partes, children }: { partes: Parte[]; children?: Snippet } = $props();
</script>

<section>
  {#each partes as p (p.id)}
    <div class="parte" data-parecer={p.id} data-nivel={p.nivel}>
      {#if p.titulo}<h2>{p.titulo}</h2>{/if}
      <p class="resposta {p.nivel}" role="status">
        <svg viewBox="0 0 12 12" aria-hidden="true">
          {#if p.nivel === 'bom'}<path d="M2 6.5 5 9l5-6" />{:else if p.nivel === 'aviso'}<path d="M6 2v5M6 9.2v.6" />{:else}<path d="m3 3 6 6M9 3l-6 6" />{/if}
        </svg>{p.resposta}
      </p>
      {#if p.motivos.length}
        <ul>{#each p.motivos as m (m.texto)}<li class={m.nivel}>{m.texto}</li>{/each}</ul>
      {/if}
    </div>
  {/each}
  {@render children?.()}
</section>

<style>
  section {
    position: fixed; left: 16px; bottom: 16px; width: 330px; max-height: calc(100vh - 100px); overflow-y: auto; padding: 14px 16px;
    background: var(--painel); border: 1px solid var(--borda); border-radius: 10px;
  }
  .parte + .parte { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--borda); }
  h2 { margin: 0 0 4px; color: var(--texto-fraco); font-size: 13px; font-weight: 400; }
  .resposta { display: flex; align-items: center; gap: 8px; margin: 0; font-weight: 600; }
  svg { flex: none; width: 18px; height: 18px; padding: 3px; border-radius: 50%; background: var(--cor); fill: none; stroke: #04120c; stroke-width: 2; }
  .resposta.bom { --cor: #6fd08c; }
  .resposta.aviso { --cor: var(--aviso); padding: 0; background: none; border: 0; font-size: inherit; }
  .resposta.grave { --cor: var(--erro); }
  ul { margin: 8px 0 0; padding: 0; list-style: none; font-size: 13px; }
  li, li.aviso { margin: 5px 0 0; padding: 0 0 0 10px; background: none; border-left: 2px solid var(--aviso); border-radius: 0; }
  li.grave { border-color: var(--erro); }
  @media (max-width: 1080px) {
    section { position: static; width: auto; max-height: none; margin: 12px 0; }
  }
</style>
