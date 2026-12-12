<script lang="ts">
  import { onMount } from 'svelte';
  import { novaSemente } from '../estado/planeta';
  import type { Sessao } from '../estado/sessao.svelte';
  import { textos } from '../textos';
  import type { Globo } from '../visual/globo';
  import Dado from './Dado.svelte';

  let { sessao, globo, quadros, emMapa, verClima }: { sessao: Sessao; globo: Globo; quadros: number | null; emMapa: boolean; verClima: () => void } = $props();
  const t = textos.relevo, m = textos.medidas;

  let exagero = $state(12);
  let mostrarPlacas = $state(false);
  let setas = $state(false);
  let iluminar = $state(true);

  const e = $derived(sessao.escolhas);
  const comPlacas = $derived(!e.crostaUnica && e.placas !== null);
  const resumo = $derived(sessao.relevoAtual ? sessao.relevo?.resumo : undefined);
  const linhas = $derived(resumo ? [
    [t.mar, textos.continentes.porcento(resumo.mar)],
    [t.oceanos, textos.continentes.oceanos(resumo.oceanos)],
    [t.maisAlto, t.metros(resumo.maisAlto)],
    [t.maisFundo, t.metros(resumo.maisFundo)],
    [t.alturaMedia, t.metros(resumo.alturaMedia)],
    [t.profundidadeMedia, t.metros(resumo.profundidadeMedia)],
    [t.lagos, textos.continentes.porcento(resumo.lagos)],
  ] as const : []);

  $effect(() => { globo.exagero = exagero; });
  $effect(() => { globo.comPlacas = comPlacas && (mostrarPlacas || !sessao.relevoAtual); });
  $effect(() => { globo.comSetas = setas && comPlacas; });
  $effect(() => { globo.iluminarTudo = iluminar; });
  $effect(() => { globo.camada = 'altitude'; });
  onMount(() => () => { globo.comPlacas = globo.comSetas = false; });

  function mudarSemente(valor: string) {
    const semente = valor.trim() || novaSemente();
    if (semente !== e.semente) sessao.aplicar(textos.acoes.semente, { semente });
  }
</script>

<label for="semente">{t.semente}</label>
<div class="linha">
  <input id="semente" type="text" maxlength="40" autocomplete="off" spellcheck="false" value={e.semente}
    onchange={(ev) => mudarSemente(ev.currentTarget.value)} />
  <button type="button" class="icone" onclick={() => mudarSemente(novaSemente())}
    aria-label={textos.planeta.sortear} title={textos.planeta.sortear}><Dado /></button>
</div>
<p class="ajuda">{t.sementeAjuda}</p>

<label class="marca"><input type="checkbox" checked={e.ilhas}
  onchange={(ev) => sessao.aplicar(textos.acoes.ilhas, { ilhas: ev.currentTarget.checked })} />{t.ilhas}</label>
<p class="ajuda">{t.ilhasAjuda}</p>

{#if sessao.progresso === null && sessao.formulasMudaram}
  <div class="aviso" data-aviso="formulas">
    <p>{t.formulas}</p>
    <button type="button" onclick={() => sessao.gerar()}>{t.recalcular}</button>
    <button type="button" onclick={() => (sessao.formulasMudaram = false)}>{t.agoraNao}</button>
  </div>
{:else if sessao.progresso === null}
  <button type="button" class="principal larga" disabled={!sessao.podeGerar} onclick={() => sessao.gerar()}>{t.gerar}</button>
  {#if !sessao.podeGerar}
    <p class="aviso">{comPlacas || e.crostaUnica ? t.faltaContinente : textos.continentes.faltamPlacas}</p>
  {:else if sessao.relevo && !sessao.relevoAtual}<p class="aviso" data-aviso="mudou">{t.mudou}</p>
  {:else if sessao.clima}<button type="button" class="larga" onclick={verClima}>{t.verClima}</button>{/if}
{:else}
  <button type="button" class="larga" onclick={() => sessao.cancelar()}>{t.cancelar}</button>
  <progress max="1" value={sessao.progresso} aria-label={t.calculando}></progress>
{/if}

<h2>{t.ver}</h2>
<label for="exagero">{t.exagero} <output>{t.vezes(exagero)}</output></label>
<input id="exagero" type="range" min="1" max="40" bind:value={exagero} />
<label class="marca"><input type="checkbox" bind:checked={iluminar} />{t.iluminar}</label>
{#if comPlacas}
  <label class="marca"><input type="checkbox" bind:checked={mostrarPlacas} />{t.mostrarPlacas}</label>
  {#if !emMapa}<label class="marca"><input type="checkbox" bind:checked={setas} />{t.setas}</label>{/if}
{/if}

{#if resumo}
  <h2>{t.resumo}</h2>
  <dl data-resumo>{#each linhas as [nome, valor] (nome)}<dt>{nome}</dt><dd>{valor}</dd>{/each}</dl>
{/if}

<details>
  <summary>{m.nome}</summary>
  <dl>
    <dt>{m.previa}</dt><dd data-medida="previa">{sessao.tempos.previa === null ? '–' : m.segundos(sessao.tempos.previa)}</dd>
    <dt>{m.relevo}</dt><dd data-medida="relevo">{sessao.tempos.relevo === null ? '–' : m.segundos(sessao.tempos.relevo)}</dd>
    <dt>{m.completo}</dt><dd data-medida="completo">{sessao.tempos.completo === null ? '–' : m.segundos(sessao.tempos.completo)}</dd>
    <dt>{m.quadros}</dt><dd data-medida="quadros">{quadros ?? '–'}</dd>
    <dt>{m.video}</dt><dd class="longo" data-medida="video">{globo.placaDeVideo}</dd>
  </dl>
</details>

<style>
  progress { width: 100%; height: 6px; margin: 4px 0; accent-color: var(--destaque); }
  details { margin-top: 14px; }
  summary { cursor: pointer; color: var(--texto-fraco); }
  details dl { margin-top: 8px; }
  .longo { grid-column: 1 / -1; text-align: left; overflow-wrap: anywhere; }
</style>
