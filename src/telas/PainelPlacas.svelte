<script lang="ts">
  import { onMount } from 'svelte';
  import { novaSemente } from '../estado/planeta';
  import type { Sessao } from '../estado/sessao.svelte';
  import { PLACAS } from '../nucleo/constantes';
  import { arco, lesteNorte, ponto, soma } from '../nucleo/esfera';
  import { GRADE_MEDIA, celulaDaDirecao, type Vetor } from '../nucleo/grade';
  import {
    desenharPlaca, lerMovimento, medirPlacas, mudarMovimento, quantasPlacas, saoVizinhas, sortearGiros, unirPlacas,
  } from '../nucleo/placas';
  import { textos } from '../textos';
  import type { Globo, Toque } from '../visual/globo';
  import Dado from './Dado.svelte';
  import Opcoes from './Opcoes.svelte';

  let { sessao, globo }: { sessao: Sessao; globo: Globo } = $props();
  const t = textos.placas, n = GRADE_MEDIA;
  type Ferramenta = keyof typeof t.ajuda;
  const ferramentas = [['lapis', t.lapis], ['mover', t.mover], ['unir', t.unir], ['girar', t.girar]] as const;

  let ferramenta = $state<Ferramenta>('lapis');
  let escolhida = $state<number | null>(null);
  let aviso = $state('');
  let quantidade = $state<number>();
  /** Valores dos sliders enquanto são arrastados; só viram uma ação ao soltar. */
  let rascunho = $state.raw<{ direcao: number; velocidade: number } | null>(null);
  let traco: Vetor[] = [];

  const e = $derived(sessao.escolhas);
  const medidas = $derived(e.placas ? medirPlacas(e.placas, n) : []);
  /** Parte de cada placa coberta por continentes. */
  const terra = $derived.by(() => {
    const total = medidas.map(() => 0), seca = medidas.map(() => 0);
    e.placas?.forEach((p, k) => { total[p]!++; if (e.continentes?.[k]) seca[p]!++; });
    return total.map((q, i) => (q ? seca[i]! / q : 0));
  });
  const limiteDe = (placa: number) => (terra[placa]! > 0.25 ? PLACAS.maximaContinental : PLACAS.maximaOceanica);
  const movimento = $derived(escolhida === null || !medidas[escolhida] ? null
    : lerMovimento(e.giros[escolhida]!, medidas[escolhida]!.centro));
  const mostrado = $derived(rascunho ?? movimento);
  const rapidas = $derived(medidas.flatMap(({ centro }, i) =>
    lerMovimento(e.giros[i]!, centro).velocidade > limiteDe(i) + 0.05 ? [t.escolhida(i)] : []));

  // Desfazer pode deixar a placa escolhida sem existir.
  $effect(() => { if (escolhida !== null && escolhida >= medidas.length) escolhida = null; });
  $effect(() => { globo.placaEscolhida = ferramenta === 'mover' ? escolhida : null; });
  $effect(() => { globo.comPlacas = globo.comSetas = !e.crostaUnica && e.placas !== null; });
  $effect(() => { globo.aoTocar = ferramenta === 'girar' || e.crostaUnica ? undefined : tocar; });

  onMount(() => () => {
    globo.comPlacas = globo.comSetas = false;
    globo.placaEscolhida = null;
    globo.aoTocar = undefined;
    globo.mostrarTraco([]);
  });

  const placaEm = (p: Vetor) => e.placas![celulaDaDirecao(n, ...p)]!;

  const tocar: Toque = (fase, p) => {
    if (fase === 'inicio') { traco = []; aviso = ''; }
    const ultimo = traco.at(-1);
    if (p && (!ultimo || arco(ultimo, p) > 0.004)) traco.push(p);
    if (fase === 'inicio' || fase === 'meio') { globo.mostrarTraco(traco); return; }
    globo.mostrarTraco([]);
    if (fase === 'cancelado' || !traco.length) return;
    if (ferramenta === 'lapis') desenhar();
    else if (!e.placas) aviso = t.nenhuma;
    else if (ferramenta === 'mover') mover();
    else unir();
  };

  function desenhar() {
    if (e.placas && quantasPlacas(e.placas) >= PLACAS.limite) { aviso = t.limite(PLACAS.limite); return; }
    const placas = desenharPlaca(e.placas, traco, n);
    if (!placas) { aviso = t.naoFechou; return; }
    // As placas que já existiam mantêm o movimento; só as novas são sorteadas.
    const novos = sortearGiros(novaSemente(), placas, n);
    sessao.aplicar(textos.acoes.desenharPlaca, { placas, giros: novos.map((g, i) => e.giros[i] ?? g) });
  }

  function mover() {
    const inicio = traco[0]!, fim = traco.at(-1)!;
    escolhida = placaEm(inicio);
    if (arco(inicio, fim) < 0.06) return; // só um clique
    const { leste, norte } = lesteNorte(inicio), rumo = soma(fim, inicio, -1);
    const graus = (Math.atan2(ponto(rumo, leste), ponto(rumo, norte)) * 180) / Math.PI;
    mudar({ direcao: graus, velocidade: movimento!.velocidade });
  }

  function unir() {
    const a = placaEm(traco[0]!), b = placaEm(traco.at(-1)!);
    if (a === b) return;
    if (!saoVizinhas(e.placas!, n, a, b)) { aviso = t.naoVizinhas; return; }
    const { placas, antigas } = unirPlacas(e.placas!, a, b);
    escolhida = null;
    sessao.aplicar(textos.acoes.unirPlacas, { placas, giros: antigas.map((i) => e.giros[i]!) });
  }

  function mudar({ direcao, velocidade }: { direcao: number; velocidade: number }) {
    rascunho = null;
    if (escolhida === null) return;
    const giro = mudarMovimento(e.giros[escolhida]!, medidas[escolhida]!.centro, direcao, velocidade);
    sessao.aplicar(textos.acoes.movimento, { giros: e.giros.map((g, i) => (i === escolhida ? giro : g)) });
  }
</script>

<Opcoes nome={t.crosta} opcoes={[['moveis', t.moveis], ['unica', t.unica]] as const}
  valor={e.crostaUnica ? 'unica' : 'moveis'}
  aoMudar={(v) => sessao.aplicar(textos.acoes.crosta, { crostaUnica: v === 'unica' })} />

{#if e.crostaUnica}
  <p class="ajuda">{t.unicaExplicacao}</p>
{:else}
  <Opcoes nome={t.ferramentas} opcoes={ferramentas} valor={ferramenta}
    aoMudar={(v) => { ferramenta = v; aviso = ''; }} />
  <p class="ajuda">{t.ajuda[ferramenta]}</p>
  {#if aviso}<p class="aviso" role="alert">{aviso}</p>{/if}

  {#if ferramenta === 'mover' && escolhida !== null && mostrado && medidas[escolhida]}
    <h2>{t.escolhida(escolhida)}</h2>
    <p class="ajuda">{t.parte(medidas[escolhida]!.parte)}</p>
    <label for="direcao">{t.direcao} <output>{t.graus(mostrado.direcao)}</output></label>
    <input id="direcao" type="range" min="0" max="359" value={Math.round(mostrado.direcao)}
      oninput={(ev) => (rascunho = { ...mostrado, direcao: ev.currentTarget.valueAsNumber })}
      onchange={() => mudar(mostrado)} />
    <label for="velocidade">{t.velocidade} <output>{t.cmAno(mostrado.velocidade)}</output></label>
    <input id="velocidade" type="range" min="0" max={limiteDe(escolhida)} step="0.1" value={mostrado.velocidade}
      oninput={(ev) => (rascunho = { ...mostrado, velocidade: ev.currentTarget.valueAsNumber })}
      onchange={() => mudar(mostrado)} />
  {/if}

  <label for="quantidade">{t.quantidade} <output>{quantidade ?? e.quantidadeDePlacas}</output></label>
  <input id="quantidade" type="range" min={PLACAS.minimo} max={PLACAS.maximo} value={e.quantidadeDePlacas}
    oninput={(ev) => (quantidade = ev.currentTarget.valueAsNumber)}
    onchange={(ev) => {
      quantidade = undefined;
      sessao.aplicar(textos.acoes.quantidade, { quantidadeDePlacas: ev.currentTarget.valueAsNumber });
    }} />
  <div class="linha">
    <button type="button" class="principal" disabled={sessao.sorteando}
      onclick={() => { escolhida = null; aviso = ''; void sessao.sortearPlacas(); }}><Dado />{t.sortear}</button>
    <button type="button" disabled={!e.placas || e.momento > 0}
      onclick={() => {
        escolhida = null;
        sessao.aplicar(textos.acoes.limparPlacas, { placas: null, giros: [] });
      }}>{t.limpar}</button>
  </div>
  {#if e.placas}
    <button type="button" class="larga"
      onclick={() => sessao.aplicar(textos.acoes.sortearMovimentos, { giros: sortearGiros(novaSemente(), e.placas!, n) })}>
      <Dado />{t.sortearMovimentos}
    </button>
  {/if}

  <p data-placas={medidas.length}>{medidas.length ? t.total(medidas.length) : t.nenhuma}</p>
  {#if rapidas.length}<p class="aviso">{t.rapidas(rapidas.join(', '))}</p>{/if}
{/if}
