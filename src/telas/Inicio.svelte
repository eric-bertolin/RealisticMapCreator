<script lang="ts">
  import { onMount } from 'svelte';
  import type { Biblioteca } from '../estado/biblioteca.svelte';
  import { VIA_LACTEA } from '../nucleo/galaxia';
  import { textos } from '../textos';
  import { VistaDaGalaxia } from '../visual/galaxia';
  import Ajustes from './Ajustes.svelte';
  import Galaxias from './Galaxias.svelte';

  interface Props { biblioteca: Biblioteca; erro: string; novo: () => void; abrir: (id: string) => void; aoSemVideo: () => void }
  let { biblioteca, erro, novo, abrir, aoSemVideo }: Props = $props();
  const t = textos.inicio, b = textos.biblioteca;

  let tela: HTMLCanvasElement;
  let arquivo: HTMLInputElement;
  let conflito: HTMLDialogElement;
  let naLista = $state(false);
  const temSaves = $derived(!!biblioteca.itens?.length);

  onMount(() => {
    void biblioteca.listar();
    let vista: VistaDaGalaxia;
    try { vista = new VistaDaGalaxia(tela, true); } catch { aoSemVideo(); return; }
    vista.mostrar({ ...VIA_LACTEA, semente: 'inicio' });
    vista.girando = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    return () => vista.destruir();
  });
  $effect(() => { if (biblioteca.conflito) conflito.showModal(); else conflito.close(); });

  async function carregar(ev: Event & { currentTarget: HTMLInputElement }) {
    const escolhido = ev.currentTarget.files?.[0];
    ev.currentTarget.value = ''; // permite escolher o mesmo arquivo de novo
    const id = escolhido && await biblioteca.carregar(escolhido);
    if (id) abrir(id);
  }
  async function resolver(copia: boolean) {
    const id = await biblioteca.resolver(copia ? b.copia : null);
    if (id) abrir(id);
  }
</script>

<canvas bind:this={tela} aria-hidden="true"></canvas>
<input bind:this={arquivo} type="file" accept=".galaxia,.zip" hidden onchange={carregar} data-arquivo />

<main class:lista={naLista}>
  {#if naLista}
    <Galaxias {biblioteca} {abrir} voltar={() => (naLista = false)} escolherArquivo={() => arquivo.click()} />
  {:else}
    <h1>{textos.titulo}</h1>
    <p>{t.subtitulo}</p>
    <div class="menu">
      <button type="button" class="principal" onclick={novo}>{t.novo}</button>
      <button type="button" disabled={!temSaves} title={temSaves ? undefined : biblioteca.itens ? t.semSaves : t.lendo} onclick={() => (naLista = true)}>{t.carregar}</button>
      <button type="button" disabled={biblioteca.ocupada} onclick={() => arquivo.click()}>{t.arquivo}</button>
      <Ajustes />
    </div>
  {/if}
  {#if erro || biblioteca.erro}<p class="erro" role="alert">{biblioteca.erro ? b.erros[biblioteca.erro] : erro}</p>{/if}
  {#if biblioteca.ocupada}<p role="status">{b.ocupada}</p>{/if}
</main>

<dialog bind:this={conflito} aria-labelledby="conflito-titulo" oncancel={(ev) => { ev.preventDefault(); biblioteca.conflito = null; }}>
  {#if biblioteca.conflito}
    {@const { save, existente } = biblioteca.conflito}
    <h2 id="conflito-titulo">{b.existe(existente.nome)}</h2>
    <p>{b.existeTexto(b.data(existente.alteradoEm), b.data(save.alteradoEm))}</p>
    <div class="linha">
      <button type="button" onclick={() => (biblioteca.conflito = null)}>{b.cancelar}</button>
      <button type="button" class="perigo" onclick={() => resolver(false)}>{b.substituir}</button>
      <button type="button" class="principal" onclick={() => resolver(true)}>{b.ambas}</button>
    </div>
  {/if}
</dialog>

<style>
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; }
  main {
    position: fixed; inset: 0; display: flex; flex-direction: column; justify-content: center; padding: 24px clamp(24px, 8vw, 150px);
    background: linear-gradient(90deg, rgb(4 6 11 / 85%), rgb(4 6 11 / 25%) 55%, transparent);
  }
  main.lista { justify-content: flex-start; background: rgb(4 6 11 / 78%); overflow-y: auto; }
  h1 { font-size: clamp(34px, 5vw, 64px); line-height: 1.1; letter-spacing: -0.01em; text-shadow: 0 0 28px rgb(76 195 230 / 25%); }
  main > p { margin: 10px 0 0; color: var(--texto-fraco); font-size: 16px; }
  main > p.erro { color: var(--erro); }
  /* Linha fina de destaque entre o título e o menu. */
  main:not(.lista) > p:first-of-type::after {
    content: ''; display: block; width: 64px; height: 2px; margin-top: 22px;
    background: linear-gradient(90deg, var(--destaque), transparent); border-radius: 1px;
  }
  .menu { display: grid; gap: 10px; width: 260px; margin-top: 26px; }
  .menu :global(> button) {
    min-height: 46px; padding: 0 18px; font-size: 16px; text-align: left;
    background-color: rgb(14 22 34 / 78%); backdrop-filter: blur(4px); border-left-width: 3px;
  }
  .menu :global(> button:hover:not(:disabled)) { border-color: var(--destaque); background-color: rgb(23 38 56 / 88%); box-shadow: 0 0 16px var(--brilho); }
  .menu :global(> button.principal) { background-color: var(--destaque); border-color: #8fdcf2; }
  .menu :global(> button.principal:hover) { background-color: #74d4f0; }
  dialog { max-width: 460px; }
</style>
