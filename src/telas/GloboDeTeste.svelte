<script lang="ts">
  import { onMount } from 'svelte';
  import { GRADE_FINA, GRADE_MEDIA } from '../nucleo/grade';
  import { Processador, foiCancelado } from '../processos/processador';
  import { textos } from '../textos';
  import { Globo } from '../visual/globo';

  const t = textos.teste;

  let tela: HTMLCanvasElement;
  let larguraDaJanela = $state(0);
  let globo: Globo | undefined;
  let processador: Processador | undefined;
  let controle: AbortController | undefined;

  let semente = $state('terra');
  let agua = $state(70);
  let exagero = $state(12);
  let girando = $state(true);
  let progresso = $state<number | null>(null);
  let gerado = $state(false);
  let erro = $state('');
  let previa = $state<number | null>(null);
  let completo = $state<number | null>(null);
  let quadros = $state<number | null>(null);
  let video = $state('');

  onMount(() => {
    try {
      globo = new Globo(tela);
    } catch {
      erro = textos.semVideo;
      return;
    }
    globo.aoMedir = (q) => (quadros = Math.round(q));
    video = globo.placaDeVideo;
    processador = new Processador();
    return () => { processador?.encerrar(); globo?.destruir(); };
  });

  $effect(() => { const e = exagero; if (globo) globo.exagero = e; });
  $effect(() => { const g = girando; if (globo) globo.girando = g; });

  $effect(() => { const l = larguraDaJanela; if (globo) globo.margemEsquerda = l > 640 ? 312 : 0; });

  function sortear() {
    semente = crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36);
  }

  async function gerar() {
    if (!processador || !globo) return;
    controle?.abort();
    const meu = (controle = new AbortController());
    const opcoes = { semente: semente.trim(), agua: agua / 100 };
    erro = '';
    progresso = 0;
    previa = completo = null;
    const inicio = performance.now();
    const passou = () => (performance.now() - inicio) / 1000;
    try {
      const rapido = await processador.executar(
        'relevoDeTeste', { ...opcoes, n: GRADE_MEDIA }, { sinal: meu.signal });
      globo.mostrarRelevo(rapido.n, rapido.alturaComMoldura);
      gerado = true;
      previa = passou();
      const fino = await processador.executar(
        'relevoDeTeste', { ...opcoes, n: GRADE_FINA },
        { sinal: meu.signal, aoProgredir: (v) => { if (controle === meu) progresso = v; } });
      globo.mostrarRelevo(fino.n, fino.alturaComMoldura);
      completo = passou();
    } catch (e) {
      if (!foiCancelado(e)) erro = t.erro;
    } finally {
      if (controle === meu) progresso = null;
    }
  }
</script>

<svelte:window bind:innerWidth={larguraDaJanela} />

<canvas bind:this={tela} aria-label={t.nome}></canvas>

{#if !gerado && progresso === null && !erro}
  <p class="vazio">{t.vazio}</p>
{/if}

<aside class="painel">
  <h1>{t.nome}</h1>
  <p class="ajuda">{t.explicacao}</p>

  <form onsubmit={(e) => { e.preventDefault(); void gerar(); }}>
    <label for="semente">{t.semente}</label>
    <div class="linha">
      <input id="semente" type="text" maxlength="40" required autocomplete="off" spellcheck="false" bind:value={semente} />
      <button type="button" class="icone" onclick={sortear} aria-label={t.sortear} title={t.sortear}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" stroke-width="1.6" />
          <g fill="currentColor"><circle cx="8.5" cy="8.5" r="1.5" /><circle cx="15.5" cy="8.5" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="8.5" cy="15.5" r="1.5" /><circle cx="15.5" cy="15.5" r="1.5" /></g>
        </svg>
      </button>
    </div>
    <p class="ajuda">{t.sementeAjuda}</p>

    <label for="agua">{t.agua} <output>{agua}%</output></label>
    <input id="agua" type="range" min="0" max="100" bind:value={agua} />

    <div class="linha">
      {#if progresso === null}
        <button type="submit" class="principal">{t.gerar}</button>
      {:else}
        <button type="button" class="principal" onclick={() => controle?.abort()}>{t.cancelar}</button>
      {/if}
      <button type="button" onclick={() => (girando = !girando)}>{girando ? t.pausar : t.girar}</button>
    </div>
  </form>

  {#if progresso !== null}
    <progress max="1" value={progresso} aria-label={t.calculando}></progress>
  {/if}
  {#if erro}<p class="erro" role="alert">{erro}</p>{/if}

  <label for="exagero">{t.exagero} <output>{t.vezes(exagero)}</output></label>
  <input id="exagero" type="range" min="1" max="40" bind:value={exagero} />

  <h2>{textos.medidas.nome}</h2>
  <dl>
    <dt>{textos.medidas.previa}</dt>
    <dd data-medida="previa">{previa === null ? '–' : textos.medidas.segundos(previa)}</dd>
    <dt>{textos.medidas.completo}</dt>
    <dd data-medida="completo">{completo === null ? '–' : textos.medidas.segundos(completo)}</dd>
    <dt>{textos.medidas.quadros}</dt>
    <dd data-medida="quadros">{quadros ?? '–'}</dd>
    <dt>{textos.medidas.video}</dt>
    <dd class="longo">{video || '–'}</dd>
  </dl>
</aside>

<style>
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; cursor: grab; touch-action: none; }
  canvas:active { cursor: grabbing; }
  .vazio {
    position: fixed; inset: 0; display: grid; place-items: center;
    margin: 0; padding: 0 20px 0 320px; color: var(--texto-fraco); pointer-events: none;
  }
  .painel {
    position: fixed; top: 16px; left: 16px; width: 280px; max-height: calc(100vh - 32px);
    overflow-y: auto; padding: 18px;
    background: var(--painel); border: 1px solid var(--borda); border-radius: 10px;
  }
  .linha { display: flex; gap: 8px; margin: 6px 0; }
  .linha input { flex: 1; min-width: 0; }
  .linha > .principal { flex: 1; }
  .icone { padding: 0 8px; }
  .icone svg { display: block; width: 20px; }
  .ajuda { margin: 4px 0 14px; color: var(--texto-fraco); font-size: 13px; }
  .erro { color: var(--erro); }
  label { display: flex; justify-content: space-between; margin-top: 10px; }
  progress { width: 100%; height: 6px; margin: 4px 0; accent-color: var(--destaque); }
  dl { display: grid; grid-template-columns: 1fr auto; gap: 6px 12px; margin: 0; font-size: 13px; }
  dt { color: var(--texto-fraco); }
  dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
  .longo { grid-column: 1 / -1; text-align: left; overflow-wrap: anywhere; }
  @media (max-width: 640px) {
    .painel { top: auto; bottom: 8px; left: 8px; right: 8px; width: auto; max-height: 45vh; }
    .vazio { padding: 0 20px 45vh; }
  }
</style>
