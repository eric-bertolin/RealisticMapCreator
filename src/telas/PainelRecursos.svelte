<script module lang="ts">
  import type { Gema, Mineral } from '../nucleo/recursos';
  type Tela = 'minerais' | 'rochas' | 'gemas' | 'fertilidade';
  type MapaDoSolo = 'fertilidade' | 'produtividade' | 'solo';
  /** A escolha continua ao voltar para a aba. Não é salva. */
  const ultima: { tela: Tela; mineral: Mineral; gema: Gema; mapa: MapaDoSolo } = { tela: 'minerais', mineral: 'ouro', gema: 'diamante', mapa: 'fertilidade' };
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import type { Sessao } from '../estado/sessao.svelte';
  import { celulaDaDirecao, type Vetor } from '../nucleo/grade';
  import { PRODUTIVIDADE_NA_TELA as PRODUTIVIDADE_MAXIMA } from '../nucleo/mapaDeRecursos';
  import { GEMAS, MINERAIS, ROCHAS, SOLOS } from '../nucleo/recursos';
  import { textos } from '../textos';
  import type { Globo } from '../visual/globo';
  import { CHANCE, COR_DA_ROCHA, COR_DO_SOLO, FERTILIDADE_NA_TELA, LINHA, PRODUTIVIDADE_NA_TELA, degrade } from '../visual/paletas';

  let { sessao, globo }: { sessao: Sessao; globo: Globo } = $props();
  const t = textos.recursos;
  const TELAS: readonly Tela[] = ['minerais', 'rochas', 'gemas', 'fertilidade'];
  const MAPAS: readonly MapaDoSolo[] = ['fertilidade', 'produtividade', 'solo'];
  const GRUPOS = ['metais', 'preciosos', 'energia', 'industriais'] as const;
  /** Abaixo disso, o lugar clicado não mostra o item. */
  const CHANCE_MINIMA = 0.05;

  let tela = $state<Tela>(ultima.tela);
  let mineral = $state<Mineral>(ultima.mineral);
  let gema = $state<Gema>(ultima.gema);
  let mapa = $state<MapaDoSolo>(ultima.mapa);
  let lugar = $state.raw<Vetor | null>(null);
  $effect(() => { Object.assign(ultima, { tela, mineral, gema, mapa }); });

  const r = $derived(sessao.recursosAtuais);
  const pronto = $derived(sessao.climaAtual !== null);
  const semVida = $derived(sessao.vida.nivel === 'grave');

  $effect(() => {
    if (pronto && !sessao.recursosAtuais && sessao.calculandoRecursos === null) void sessao.calcularRecursos();
  });
  // O mapa escolhido vai para o globo.
  $effect(() => {
    if (!r) { globo.camada = 'natural'; return; }
    const m = 6 * (r.mn + 2) ** 2;
    if (tela === 'minerais') { const i = MINERAIS.indexOf(mineral); globo.mostrarRecurso(r.minerais.subarray(i * m, (i + 1) * m), r.mn, LINHA.chance, false, true); }
    else if (tela === 'gemas') { const i = GEMAS.indexOf(gema); globo.mostrarRecurso(r.gemas.subarray(i * m, (i + 1) * m), r.mn, LINHA.chance, false, true); }
    else if (tela === 'rochas') globo.mostrarRecurso(r.rocha, r.mn, LINHA.rocha, true, true);
    else if (mapa === 'solo') globo.mostrarRecurso(r.solo, r.n, LINHA.solo, true, false);
    else globo.mostrarRecurso(mapa === 'fertilidade' ? r.fertilidade : r.produtividade, r.n, LINHA[mapa], false, false);
    globo.camada = 'recurso';
  });
  $effect(() => { globo.marca = ponto ? lugar : null; });
  onMount(() => {
    globo.aoConsultar = (d) => { lugar = d; };
    return () => { globo.aoConsultar = undefined; globo.marca = null; globo.camada = 'natural'; };
  });

  /** Lista ordenada pela parte boa da superfície, do mais comum ao mais raro. */
  const porParte = <T extends string>(nomes: readonly T[], resumo: { parte: number; maior: number }[]) =>
    nomes.map((nome, i) => ({ nome, ...resumo[i]! })).sort((a, b) => b.parte - a.parte || b.maior - a.maior);
  const rochas = $derived(r ? ROCHAS.map((nome, i) => ({ nome, i, parte: r.resumo.rochas[i]! })).filter((x) => x.parte > 0).sort((a, b) => b.parte - a.parte) : []);
  const solos = $derived(r ? SOLOS.map((nome, i) => ({ nome, i, parte: r.resumo.solos[i]! })).filter((x) => x.nome && x.parte > 0).sort((a, b) => b.parte - a.parte) : []);

  /** Recursos do lugar clicado. */
  const ponto = $derived.by(() => {
    if (!lugar || !r) return null;
    const [x, y, z] = lugar;
    const naGrade = (n: number) => {
      const k = celulaDaDirecao(n, x, y, z), face = Math.floor(k / (n * n)), resto = k - face * n * n, j = Math.floor(resto / n), i = resto - j * n, m = n + 2;
      return face * m * m + (j + 1) * m + i + 1;
    };
    const km = naGrade(r.mn), kf = naGrade(r.n), m = 6 * (r.mn + 2) ** 2;
    const melhores = <T extends string>(pilha: Uint8Array, nomes: readonly T[]) => nomes.map((nome, i) => ({ nome, chance: pilha[i * m + km]! / 255 }))
      .filter((c) => c.chance >= CHANCE_MINIMA).sort((a, b) => b.chance - a.chance).slice(0, 6);
    const solo = SOLOS[r.solo[kf]!] ?? '';
    return {
      latitude: (Math.asin(Math.max(-1, Math.min(1, y))) * 180) / Math.PI, longitude: (Math.atan2(-z, x) * 180) / Math.PI,
      rocha: ROCHAS[r.rocha[km]!]!, solo, fertilidade: Math.round(r.fertilidade[kf]! / 2.55), produtividade: (r.produtividade[kf]! / 255) * PRODUTIVIDADE_MAXIMA,
      minerais: melhores(r.minerais, MINERAIS), gemas: melhores(r.gemas, GEMAS),
    };
  });
</script>

{#if !pronto}
  <p class="ajuda">{sessao.progresso !== null ? textos.clima.calculando : t.falta}</p>
{:else if !r}
  <p class="ajuda">{t.calculando}</p>
  <progress max="1" value={sessao.calculandoRecursos ?? 0} aria-label={t.calculando}></progress>
{:else}
  <fieldset>
    <legend>{t.tela}</legend>
    {#each TELAS as nome (nome)}
      <label class:ativa={tela === nome}><input type="radio" name="tela-recursos" value={nome} bind:group={tela} />{t.telas[nome]}</label>
    {/each}
  </fieldset>
  <p class="ajuda">{t.explicacao[tela]}</p>
  {#if semVida && tela !== 'fertilidade'}<p class="aviso">{t.semVida}</p>{/if}

  {#if tela === 'minerais' || tela === 'gemas'}
    <div class="escala" style:background={degrade(CHANCE.cores)}></div>
    <div class="marcas"><span>{t.chanceBaixa}</span><span>{t.chanceAlta}</span></div>
    {#if tela === 'minerais'}
      {@const lista = porParte(MINERAIS, r.resumo.minerais)}
      <p class="ajuda escolhido" data-recurso={mineral}><strong>{t.minerais[mineral].nome}:</strong> {t.minerais[mineral].onde}</p>
      {#each GRUPOS as grupo (grupo)}
        <h2>{t.grupos[grupo]}</h2>
        <ul class="itens">
          {#each lista.filter((x) => t.minerais[x.nome].grupo === grupo) as x (x.nome)}
            <li><button type="button" class="item" aria-pressed={mineral === x.nome} data-mineral={x.nome} onclick={() => (mineral = x.nome)}>
              <span>{t.minerais[x.nome].nome}</span><b title={t.parteBoaAjuda}>{t.parteBoa(x.parte, x.maior)}</b>
            </button></li>
          {/each}
        </ul>
      {/each}
    {:else}
      <p class="ajuda escolhido" data-recurso={gema}><strong>{t.gemas[gema].nome}:</strong> {t.gemas[gema].onde}</p>
      <ul class="itens">
        {#each porParte(GEMAS, r.resumo.gemas) as x (x.nome)}
          <li><button type="button" class="item" aria-pressed={gema === x.nome} data-gema={x.nome} onclick={() => (gema = x.nome)}>
            <span>{t.gemas[x.nome].nome}</span><b title={t.parteBoaAjuda}>{t.parteBoa(x.parte, x.maior)}</b>
          </button></li>
        {/each}
      </ul>
    {/if}
    <p class="ajuda">{t.aviso}</p>
  {:else if tela === 'rochas'}
    <ul class="legenda" data-legenda-rochas>
      {#each rochas as x (x.nome)}
        <li title={t.rochas[x.nome].onde}><i style:background={COR_DA_ROCHA[x.i]}></i><span>{t.rochas[x.nome].nome}<small>{t.rochas[x.nome].onde}</small></span><b>{t.porcento(x.parte)}</b></li>
      {/each}
    </ul>
  {:else}
    <div class="linha">
      {#each MAPAS as nome (nome)}
        <button type="button" aria-pressed={mapa === nome} onclick={() => (mapa = nome)}>{t.mapas[nome]}</button>
      {/each}
    </div>
    <p class="ajuda">{t.ajudaDosMapas[mapa]}</p>
    {#if mapa === 'solo'}
      <ul class="legenda" data-legenda-solos>
        {#each solos as x (x.nome)}<li><i style:background={COR_DO_SOLO[x.i]}></i><span>{t.solos[x.nome]}</span><b>{t.porcento(x.parte)}</b></li>{/each}
      </ul>
    {:else}
      <div class="escala" style:background={degrade(mapa === 'fertilidade' ? FERTILIDADE_NA_TELA.cores : PRODUTIVIDADE_NA_TELA.cores)}></div>
      <div class="marcas">
        {#if mapa === 'fertilidade'}<span>{t.pobre}</span><span>{t.fertil}</span>
        {:else}<span>{t.porAno(0)}</span><span>{t.porAno(PRODUTIVIDADE_MAXIMA)}</span>{/if}
      </div>
      <dl>
        <dt>{t.media}</dt>
        <dd data-media={mapa}>{mapa === 'fertilidade' ? t.mediaFertilidade(r.resumo.fertilidade) : t.porAno(r.resumo.produtividade)}</dd>
      </dl>
    {/if}
  {/if}

  <h2>{t.ponto}</h2>
  {#if ponto}
    <div data-ponto-recursos>
      <p class="lugar"><strong>{t.rochas[ponto.rocha].nome}</strong>
        <button type="button" class="fechar" aria-label={t.fechar} title={t.fechar} onclick={() => (lugar = null)}>×</button></p>
      <p class="ajuda">{textos.clima.coordenadas(ponto.latitude, ponto.longitude)}</p>
      <dl>
        {#if ponto.solo}
          <dt>{t.solo}</dt><dd>{t.solos[ponto.solo]}</dd>
          <dt>{t.fertilidade}</dt><dd>{t.mediaFertilidade(ponto.fertilidade)}</dd>
          <dt>{t.produtividade}</dt><dd>{t.porAno(ponto.produtividade)}</dd>
        {/if}
      </dl>
      <h3>{t.telas.minerais}</h3>
      <ul class="legenda">
        {#each ponto.minerais as x (x.nome)}<li><span>{t.minerais[x.nome].nome}</span><b>{t.chance(x.chance)}</b></li>
        {:else}<li>{t.nenhum}</li>{/each}
      </ul>
      <h3>{t.telas.gemas}</h3>
      <ul class="legenda">
        {#each ponto.gemas as x (x.nome)}<li><span>{t.gemas[x.nome].nome}</span><b>{t.chance(x.chance)}</b></li>
        {:else}<li>{t.nenhum}</li>{/each}
      </ul>
    </div>
  {:else}<p class="ajuda">{t.clique}</p>{/if}
{/if}

<style>
  fieldset { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 0 0 8px; padding: 0; border: 0; }
  legend { padding: 0 0 6px; }
  fieldset label {
    justify-content: center; margin: 0; padding: 6px 2px; font-size: 13px; cursor: pointer;
    background: var(--campo); border: 1px solid var(--borda); border-radius: 6px;
  }
  fieldset label:hover, fieldset .ativa { border-color: var(--destaque); }
  fieldset .ativa { background: #17384a; }
  fieldset label:has(:focus-visible) { outline: 2px solid var(--destaque); outline-offset: 2px; }
  fieldset input { position: absolute; opacity: 0; pointer-events: none; }
  progress { width: 100%; height: 6px; accent-color: var(--destaque); }
  .linha button { flex: 1; padding: 0 8px; }
  button[aria-pressed='true'] { border-color: var(--destaque); background: #17384a; }
  .escala { height: 12px; margin-top: 12px; border-radius: 3px; }
  .marcas { display: flex; justify-content: space-between; margin-top: 4px; color: var(--texto-fraco); font-size: 12px; }
  .escolhido { margin-top: 10px; }
  .itens { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin: 4px 0 8px; padding: 0; list-style: none; }
  .item { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 30px; padding: 0 8px; font-size: 13px; text-align: left; }
  .item b, .legenda b { flex: none; margin-left: auto; font-weight: 400; color: var(--texto-fraco); font-size: 12px; white-space: nowrap; }
  .legenda { margin: 8px 0; padding: 0; list-style: none; font-size: 13px; }
  .legenda li { display: flex; align-items: center; gap: 8px; padding: 2px 0; }
  .legenda i { flex: none; width: 14px; height: 14px; border-radius: 3px; }
  .legenda small { display: block; color: var(--texto-fraco); font-size: 11px; }
  h3 { margin: 10px 0 2px; font-size: 13px; }
  .lugar { display: flex; justify-content: space-between; align-items: center; margin: 0; }
  .lugar + .ajuda { margin-bottom: 4px; }
  .fechar { min-height: 28px; padding: 0 9px; }
</style>
