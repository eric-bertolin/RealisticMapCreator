<script lang="ts">
  import { onMount } from 'svelte';
  import { Banco } from '../armazenamento/banco';
  import { Sessao } from '../estado/sessao.svelte';
  import { GRADE_MEDIA } from '../nucleo/grade';
  import { textos } from '../textos';
  import { Globo } from '../visual/globo';
  import PainelContinentes from './PainelContinentes.svelte';
  import PainelPlacas from './PainelPlacas.svelte';
  import PainelRelevo from './PainelRelevo.svelte';

  type Etapa = keyof typeof textos.planeta.etapas;
  const t = textos.planeta;
  const etapas = Object.entries(t.etapas) as [Etapa, string][];

  let tela: HTMLCanvasElement;
  let confirmacao: HTMLDialogElement;
  let larguraDaJanela = $state(0);
  let globo = $state.raw<Globo>();
  let semVideo = $state(false);
  let etapa = $state<Etapa>('placas');
  let girando = $state(false);
  let quadros = $state<number | null>(null);
  const sessao = new Sessao(new Banco());

  const feitas = $derived<Record<Etapa, boolean>>({
    placas: sessao.escolhas.crostaUnica || sessao.escolhas.placas !== null,
    continentes: sessao.escolhas.continentes !== null,
    relevo: sessao.relevoAtual,
  });
  /** O relevo só substitui o desenho na própria etapa, e quando é deste desenho. */
  const desenhando = $derived(etapa !== 'relevo' || !sessao.relevo || !sessao.relevoAtual);

  onMount(() => {
    try {
      globo = new Globo(tela);
      globo.aoMedir = (q) => (quadros = Math.round(q));
    } catch {
      semVideo = true;
    }
    void sessao.abrir().then((tinhaRelevo) => { if (tinhaRelevo) etapa = 'relevo'; });
    return () => { sessao.encerrar(); globo?.destruir(); };
  });

  $effect(() => {
    const { placas, giros, continentes, crostaUnica } = sessao.escolhas;
    globo?.mostrarDesenho({ n: GRADE_MEDIA, placas: crostaUnica ? null : placas, giros, continentes });
  });
  $effect(() => { if (globo && sessao.relevo) globo.mostrarRelevo(sessao.relevo); });
  $effect(() => { if (globo) globo.desenhando = desenhando; });
  $effect(() => { if (globo) globo.girando = girando; });
  $effect(() => { if (globo) globo.margemDireita = larguraDaJanela > 720 ? 356 : 0; });

  function escolherEtapa(nova: Etapa) {
    etapa = nova;
    if (nova !== 'relevo') girando = false; // desenhar em um globo girando seria impossível
  }

  function teclado(e: KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
    const tecla = e.key.toLowerCase();
    if (tecla === 'y' || (tecla === 'z' && e.shiftKey)) sessao.refazer();
    else if (tecla === 'z') sessao.desfazer();
    else return;
    e.preventDefault();
  }
</script>

<svelte:window bind:innerWidth={larguraDaJanela} onkeydown={teclado} />

<canvas bind:this={tela} aria-label={t.nome} class:desenho={etapa !== 'relevo'}></canvas>

<header>
  <div class="botoes">
    <button type="button" disabled={!sessao.paraDesfazer} title={t.desfazerAcao(sessao.paraDesfazer)}
      onclick={() => sessao.desfazer()}>{t.desfazer}</button>
    <button type="button" disabled={!sessao.paraRefazer} title={t.refazerAcao(sessao.paraRefazer)}
      onclick={() => sessao.refazer()}>{t.refazer}</button>
    <button type="button" onclick={() => confirmacao.showModal()}>{t.novo}</button>
    <button type="button" onclick={() => (girando = !girando)}>{girando ? t.pausarGlobo : t.girarGlobo}</button>
  </div>
  <p role="status" data-salvamento={sessao.salvamento} class:erro={sessao.salvamento === 'falhou'}>
    {#if sessao.salvamento === 'falhou'}{t.naoSalvo}
    {:else if sessao.salvamento}{sessao.salvamento === 'salvo' ? t.salvo : t.salvando}{/if}
  </p>
</header>

<aside class="painel">
  <h1>{t.nome}</h1>
  <nav>
    {#each etapas as [nome, rotulo], i (nome)}
      <button type="button" class:ativa={etapa === nome} aria-current={etapa === nome ? 'step' : undefined}
        onclick={() => escolherEtapa(nome)}>
        <span class="numero" class:feita={feitas[nome]}>
          {#if feitas[nome]}
            <svg viewBox="0 0 12 12" role="img" aria-label={t.feita}><path d="M2 6.5 5 9l5-6" /></svg>
          {:else}{i + 1}{/if}
        </span>
        {rotulo}
      </button>
    {/each}
  </nav>

  {#if semVideo}
    <p class="erro" role="alert">{textos.semVideo}</p>
  {:else if globo}
    {#if etapa === 'placas'}<PainelPlacas {sessao} {globo} />
    {:else if etapa === 'continentes'}<PainelContinentes {sessao} {globo} />
    {:else}<PainelRelevo {sessao} {globo} {quadros} />{/if}
    {#if sessao.erro}<p class="erro" role="alert">{sessao.erro}</p>{/if}
    <p class="ajuda rodape">{t.comoGirar}</p>
  {/if}
</aside>

<dialog bind:this={confirmacao} aria-labelledby="novo-titulo">
  <h2 id="novo-titulo">{t.novoPergunta}</h2>
  <p>{t.novoAviso}</p>
  <div class="linha">
    <button type="button" onclick={() => confirmacao.close()}>{t.voltar}</button>
    <button type="button" class="principal"
      onclick={() => { confirmacao.close(); sessao.novo(); escolherEtapa('placas'); }}>{t.novoConfirmar}</button>
  </div>
</dialog>

<style>
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; cursor: grab; touch-action: none; }
  canvas:active { cursor: grabbing; }
  canvas.desenho, canvas.desenho:active { cursor: crosshair; }
  header {
    position: fixed; top: 16px; left: 16px; right: 380px; pointer-events: none;
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px;
  }
  header > * { pointer-events: auto; }
  header p { margin: 0; color: var(--texto-fraco); font-size: 13px; }
  .botoes { display: flex; flex-wrap: wrap; gap: 8px; }
  .painel {
    position: fixed; top: 16px; right: 16px; width: 340px; max-height: calc(100vh - 32px);
    overflow-y: auto; padding: 18px;
    background: var(--painel); border: 1px solid var(--borda); border-radius: 10px;
  }
  nav { display: flex; margin: 12px -18px 14px; padding: 0 12px; border-bottom: 1px solid var(--borda); }
  nav button {
    flex: 1 1 auto; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 0 6px 8px;
    background: none; border: 0; border-bottom: 2px solid transparent; border-radius: 0; color: var(--texto-fraco);
  }
  nav button:hover { color: var(--texto); }
  nav .ativa { color: var(--texto); border-bottom-color: var(--destaque); }
  .numero {
    display: grid; place-items: center; width: 19px; height: 19px; font-size: 12px;
    border: 1px solid var(--borda); border-radius: 50%;
  }
  .numero.feita { background: var(--destaque); border-color: var(--destaque); }
  .numero svg { width: 11px; fill: none; stroke: #04202a; stroke-width: 2; }
  .rodape { margin: 16px 0 0; padding-top: 12px; border-top: 1px solid var(--borda); }
  dialog {
    max-width: 400px; padding: 20px; color: var(--texto);
    background: #0b111b; border: 1px solid var(--borda); border-radius: 10px;
  }
  dialog::backdrop { background: rgb(2 4 8 / 70%); }
  dialog h2 { margin: 0; font-size: 17px; }
  dialog .linha { justify-content: flex-end; margin: 16px 0 0; }
  dialog .linha > .principal { flex: none; }
  @media (max-width: 720px) {
    header { right: 16px; }
    .painel { top: auto; bottom: 8px; left: 8px; right: 8px; width: auto; max-height: 48vh; }
  }
</style>
