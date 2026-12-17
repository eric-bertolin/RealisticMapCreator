<script lang="ts">
  import { onMount } from 'svelte';
  import type { Sessao } from '../estado/sessao.svelte';
  import { AGUA, RAIO_DA_TERRA_KM } from '../nucleo/constantes';
  import { aguaParaMar, faixaDeMar, parteDeMar, pintar, type Continentes } from '../nucleo/continentes';
  import { GRADE_MEDIA, totalDeCelulas, type Vetor } from '../nucleo/grade';
  import { textos } from '../textos';
  import type { Globo, Toque } from '../visual/globo';
  import Dado from './Dado.svelte';
  import Opcoes from './Opcoes.svelte';

  let { sessao, globo }: { sessao: Sessao; globo: Globo } = $props();
  const t = textos.continentes, n = GRADE_MEDIA;
  type Ferramenta = 'terra' | 'mar' | 'girar';

  let ferramenta = $state<Ferramenta>('terra');
  let tamanho = $state(1200);
  /** Valor do slider da água enquanto ele é arrastado. */
  let aguaNova = $state<number | null>(null);
  let ignorado = $state.raw<Continentes | null>(null);
  let pintado: Continentes | null = null;
  let anterior: Vetor | null = null;

  const e = $derived(sessao.escolhas);
  const agua = $derived(aguaNova ?? e.agua);
  const faixa = $derived(faixaDeMar(agua, sessao.mundo));
  const mar = $derived(e.continentes ? parteDeMar(e.continentes, n) : 1);
  const falta = $derived(mar > faixa.maxima + 0.005);
  const fora = $derived(e.continentes !== null && (falta || mar < faixa.minima - 0.005));
  const raio = $derived(tamanho / 2 / (RAIO_DA_TERRA_KM * sessao.mundo.raio));

  $effect(() => { globo.raioDoPincel = ferramenta === 'girar' ? 0 : raio; });
  $effect(() => { globo.aoTocar = ferramenta === 'girar' ? undefined : tocar; });
  $effect(() => { globo.comPlacas = !e.crostaUnica && e.placas !== null; });

  onMount(() => () => {
    globo.aoTocar = undefined;
    globo.raioDoPincel = 0;
    globo.comPlacas = false;
  });

  const mostrar = (continentes: Continentes | null) =>
    globo.mostrarDesenho({ n, placas: e.crostaUnica ? null : e.placas, giros: e.giros, continentes });

  const tocar: Toque = (fase, p) => {
    if (fase === 'inicio') {
      pintado = e.continentes?.slice() ?? new Uint8Array(totalDeCelulas(n));
      anterior = p;
    }
    if (!pintado) return;
    if (fase === 'cancelado') { pintado = null; mostrar(e.continentes); return; }
    const terra = ferramenta === 'terra';
    if (p) { pintar(pintado, n, anterior ?? p, p, raio, terra); mostrar(pintado); }
    anterior = p;
    if (fase !== 'fim') return;
    const continentes = pintado;
    pintado = null;
    sessao.aplicar(terra ? textos.acoes.terra : textos.acoes.mar, { continentes });
  };

  function mudarAgua(valor: number) {
    aguaNova = null;
    sessao.aplicar(textos.acoes.agua, { agua: Math.min(AGUA.maxima, Math.max(AGUA.minima, valor)) });
  }
  // O slider anda em potências de 10, para dar precisão aos valores pequenos.
  const daPosicao = (ev: { currentTarget: HTMLInputElement }) => 10 ** ev.currentTarget.valueAsNumber;
</script>

{#if !e.crostaUnica && !e.placas}<p class="aviso">{t.faltamPlacas}</p>{/if}

<Opcoes nome={t.ferramentas} opcoes={[['terra', t.terra], ['mar', t.mar], ['girar', t.girar]] as const}
  valor={ferramenta} aoMudar={(v) => (ferramenta = v)} />

<label for="tamanho">{t.tamanho} <output>{t.km(tamanho)}</output></label>
<input id="tamanho" type="range" min="300" max="4000" step="100" bind:value={tamanho} />

<div class="linha">
  <button type="button" class="principal" disabled={sessao.sorteando} onclick={() => sessao.sortearContinentes()}>
    <Dado />{t.sortear}
  </button>
  <button type="button" disabled={!e.continentes || e.momento > 0}
    onclick={() => sessao.aplicar(textos.acoes.limparContinentes, { continentes: null })}>{t.limpar}</button>
</div>
<button type="button" class="larga" disabled={!e.continentes || sessao.sorteando}
  onclick={() => sessao.ajeitarCostas()}>{t.costas}</button>
<p class="ajuda">{t.costasAjuda}</p>

<label for="agua">{t.agua} <output>{t.oceanos(agua)}</output></label>
<input id="agua" type="range" min={Math.log10(AGUA.minima)} max={Math.log10(AGUA.maxima)} step="0.01"
  value={Math.log10(e.agua)}
  oninput={(ev) => (aguaNova = daPosicao(ev))} onchange={(ev) => mudarAgua(daPosicao(ev))} />
<p class="ajuda">{t.faixa(faixa.minima, faixa.maxima)}</p>
{#if agua > 9}<p class="aviso">{t.aguaAlta}</p>{/if}

<dl><dt>{t.marDesenhado}</dt><dd data-mar={mar.toFixed(3)}>{t.porcento(mar)}</dd></dl>

{#if fora && ignorado !== e.continentes}
  <div class="aviso" role="status" data-aviso="agua">
    <p>{t.foraDaFaixa(falta)}</p>
    <div class="linha">
      <button type="button" onclick={() => mudarAgua(aguaParaMar(mar, sessao.mundo))}>{t.ajustar}</button>
      <button type="button" onclick={() => (ignorado = e.continentes)}>{t.ignorar}</button>
    </div>
  </div>
{/if}
