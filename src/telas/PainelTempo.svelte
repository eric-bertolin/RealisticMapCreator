<script lang="ts">
  import { vidaMaisCurta } from '../nucleo/estrela';
  import { onMount } from 'svelte';
  import type { Sessao } from '../estado/sessao.svelte';
  import { textos } from '../textos';
  import type { Globo } from '../visual/globo';

  let { sessao, globo }: { sessao: Sessao; globo: Globo } = $props();
  const t = textos.tempo;
  /** Saltos em milhões de anos, e o momento a partir do qual o movimento é só uma possibilidade. */
  const SALTOS = [10, 50, 100, 500, 1000], LIMITE_DA_PREVISAO = 500, PAUSA_MS = 220, MAXIMO_DE_EVENTOS = 8;

  let salto = $state(100);
  let passando = $state(false);
  /** Muda a cada gesto do usuário: uma passagem antiga percebe que não vale mais. */
  let vez = 0;

  const e = $derived(sessao.escolhas), resumo = $derived(sessao.instante?.resumo);
  const momento = $derived(sessao.visto?.momento ?? e.momento);
  const acabou = $derived(sessao.hoje.estrela.idade > vidaMaisCurta(sessao.estrela));
  const eventos = $derived(e.fotos.filter((f) => f.momentoMa <= momento).flatMap((f) => f.resumo.eventos)
    .filter((v) => v.tipo !== 'sumiu').reverse());

  $effect(() => { globo.comPlacas = !e.crostaUnica && e.placas !== null && (sessao.visto !== null || !sessao.relevoAtual); });
  $effect(() => { globo.camada = 'natural'; });
  onMount(() => () => {
    globo.comPlacas = false;
    parar();
    sessao.visto = null;
  });

  function parar() { vez++; passando = false; }

  async function passar() {
    if (passando) { parar(); if (sessao.visto) await sessao.irPara(sessao.visto.momento); return; }
    const minha = ++vez;
    passando = true;
    let i = momento >= sessao.ultimo ? -1 : e.fotos.findIndex((f) => f.momentoMa > momento) - 1;
    const momentos = e.fotos.map((f) => f.momentoMa);
    for (; minha === vez && i < momentos.length; i++) {
      await sessao.espiar(i < 0 ? 0 : momentos[i]!);
      await new Promise((r) => setTimeout(r, PAUSA_MS));
    }
    if (minha !== vez) return;
    parar();
    await sessao.irPara(momentos.at(-1)!);
  }
</script>

<label for="momento">{t.momento} <output data-momento={momento}>{t.idade(momento)}</output></label>
<input id="momento" type="range" min="0" max={Math.max(10, sessao.ultimo)} step="10" value={momento} disabled={!sessao.ultimo || sessao.avanco !== null}
  aria-valuetext={t.idade(momento)}
  oninput={(ev) => { parar(); void sessao.espiar(ev.currentTarget.valueAsNumber); }}
  onchange={(ev) => void sessao.irPara(ev.currentTarget.valueAsNumber)} />
<div class="linha">
  <button type="button" disabled={!momento || sessao.avanco !== null} onclick={() => { parar(); void sessao.irPara(0); }}>{t.comeco}</button>
  <button type="button" disabled={!sessao.ultimo || sessao.avanco !== null} onclick={passar}>{passando ? t.parar : t.passar}</button>
</div>

{#if !sessao.podeGerar}
  <p class="aviso">{t.faltaDesenho}</p>
{:else if sessao.avanco !== null}
  <button type="button" class="larga" onclick={() => sessao.pararDeAvancar()}>{t.cancelar}</button>
  <progress max="1" value={sessao.avanco} aria-label={t.calculando}></progress>
  <p class="ajuda">{t.cancelarAjuda}</p>
{:else}
  {#if sessao.atrasado}
    <div class="aviso" data-aviso="atrasado">
      <p>{t.atrasado(sessao.ultimo, sessao.sistema.momento)}</p>
      <button type="button" onclick={() => sessao.avancar(sessao.sistema.momento - e.momento)}>{t.trazer(sessao.sistema.momento)}</button>
    </div>
  {:else if e.refazerAte && e.refazerAte > e.momento}
    <div class="aviso" data-aviso="refazer">
      <p>{t.mudou}</p>
      <button type="button" onclick={() => sessao.avancar(e.refazerAte! - e.momento)}>{t.refazer(e.refazerAte)}</button>
    </div>
  {/if}
  <label for="salto">{t.salto}
    <select id="salto" bind:value={salto}>{#each SALTOS as s (s)}<option value={s}>{t.duracao(s)}</option>{/each}</select>
  </label>
  <button type="button" class="principal larga" disabled={passando} onclick={() => sessao.avancar(salto)}>{t.avancar}</button>
  <p class="ajuda">{e.crostaUnica ? t.ajudaCrostaUnica : t.ajuda}</p>
{/if}

{#if sessao.progresso !== null}
  <progress max="1" value={sessao.progresso} aria-label={textos.relevo.calculando}></progress>
{:else if sessao.podeGerar && !sessao.relevo}<p class="ajuda">{t.semPlaneta}</p>{/if}

{#if acabou}<p class="aviso" data-aviso="estrela">{t.estrelaAcabou}</p>{/if}
{#if sessao.agua === 'vapor'}<p class="aviso" data-aviso="vapor">{textos.clima.vapor}</p>{/if}
{#if e.momento > LIMITE_DA_PREVISAO && !e.crostaUnica}<p class="aviso" data-aviso="longe">{t.longe}</p>{/if}

<h2>{t.dados}</h2>
<dl data-dados-do-tempo>
  <dt>{t.estrela}</dt><dd>{textos.estrela.tempo(sessao.hoje.estrela.idade)}</dd>
  <dt>{t.luz}</dt><dd>{textos.mundo.massas(sessao.mundo.luz)}</dd>
  <dt>{textos.mundo.co2}</dt><dd>{textos.mundo.parteDoAr(sessao.hoje.corpo.co2)}</dd>
  <dt>{sessao.climaAtual ? textos.mundo.media : textos.mundo.estimada}</dt>
  <dd>{sessao.termometro ? textos.mundo.graus(sessao.termometro.media) : textos.mundo.calculando}</dd>
  <dt>{t.agua}</dt><dd>{t.resta(sessao.hoje.restante)}</dd>
  {#if resumo && !e.crostaUnica}<dt>{t.placas}</dt><dd>{resumo.placas}</dd>{/if}
  <dt>{textos.mundo.campo}</dt><dd>{textos.mundo.campos[sessao.mundo.campo]}</dd>
</dl>

{#if eventos.length}
  <h2>{t.eventos}</h2>
  <ul data-eventos>{#each eventos.slice(0, MAXIMO_DE_EVENTOS) as v, i (i)}<li><span>{t.curto(v.momentoMa)}</span>{t.tipos[v.tipo]}</li>{/each}</ul>
{/if}
{#if sessao.tempoDoAvanco !== null}<p class="ajuda">{t.levou} <span data-medida="avanco">{textos.medidas.segundos(sessao.tempoDoAvanco)}</span></p>{/if}

<style>
  .linha button { flex: 1; padding: 0 8px; white-space: nowrap; }
  progress { width: 100%; height: 6px; margin: 4px 0; accent-color: var(--destaque); }
  label[for='salto'] { align-items: center; }
  select { min-height: 34px; padding: 0 8px; font: inherit; color: inherit; background: var(--campo); border: 1px solid var(--borda); border-radius: 6px; }
  ul { margin: 0; padding: 0; list-style: none; font-size: 13px; }
  li { display: flex; gap: 12px; padding: 3px 0; }
  li span { flex: none; width: 68px; color: var(--texto-fraco); font-variant-numeric: tabular-nums; }
</style>
