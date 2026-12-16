<script lang="ts">
  import { onMount } from 'svelte';
  import type { Sessao } from '../estado/sessao.svelte';
  import { BIOMA_DO_CLIMA, CLIMAS, type Bioma, type SiglaDoClima } from '../nucleo/climas';
  import { prepararConsulta } from '../nucleo/consulta';
  import type { Vetor } from '../nucleo/grade';
  import { textos } from '../textos';
  import { MEDIA_DO_ANO, type Globo } from '../visual/globo';
  import { CAMADAS_DO_CLIMA, CHUVA_MENSAL, COR_DO_BIOMA, COR_DO_CLIMA, TEMPERATURA, degrade, type CamadaDoClima as Camada } from '../visual/paletas';
  import GraficoDoAno from './GraficoDoAno.svelte';

  let { sessao, globo }: { sessao: Sessao; globo: Globo } = $props();
  const t = textos.clima;
  const PAUSA_ENTRE_MESES_MS = 900;
  /** Camadas que não mudam com o mês. */
  const FIXAS: readonly Camada[] = ['altitude', 'correntes', 'climas', 'biomas'];

  let camada = $state<Camada>('natural');
  let mes = $state(MEDIA_DO_ANO);
  let passando = $state(false);
  let vida = $state(true);
  let lugar = $state.raw<Vetor | null>(null);

  const clima = $derived(sessao.relevoAtual ? sessao.clima : null);
  const consultar = $derived(clima && sessao.relevo ? prepararConsulta({ ...clima, nivel: sessao.relevo.nivel }, sessao.condicoes) : null);
  const ponto = $derived(lugar && consultar ? consultar(lugar) : null);
  const sigla = $derived((ponto && CLIMAS[ponto.clima]) || null);
  const media = (v: number[]) => v.reduce((a, b) => a + b, 0) / 12;

  /** Linhas da legenda de climas ou biomas, da maior área para a menor. */
  const legenda = $derived.by(() => {
    if (!clima) return [];
    const partes = CLIMAS.map((s, i) => [s, clima.resumo.climas[i]!] as const)
      .filter((p): p is [SiglaDoClima, number] => p[0] !== '' && p[1] > 0);
    if (camada === 'climas') return ordenar(partes.map(([s, v]) => ({ cor: COR_DO_CLIMA[s], nome: `${s} · ${t.nomes[s]}`, parte: v })));
    const soma = new Map<Bioma, number>();
    for (const [s, v] of partes) soma.set(BIOMA_DO_CLIMA[s], (soma.get(BIOMA_DO_CLIMA[s]) ?? 0) + v);
    return ordenar([...soma].map(([b, v]) => ({ cor: COR_DO_BIOMA[b], nome: t.biomas[b], parte: v })));
  });
  const ordenar = (l: { cor: string; nome: string; parte: number }[]) => l.sort((a, b) => b.parte - a.parte);

  $effect(() => { globo.camada = camada; });
  $effect(() => { globo.mes = FIXAS.includes(camada) || sessao.mundo.travada ? MEDIA_DO_ANO : mes; });
  $effect(() => { globo.comVida = vida; });
  $effect(() => { globo.marca = ponto ? lugar : null; });
  $effect(() => {
    if (!passando || FIXAS.includes(camada)) return;
    const relogio = setInterval(() => { mes = mes >= 11 ? 0 : mes + 1; }, PAUSA_ENTRE_MESES_MS);
    return () => clearInterval(relogio);
  });
  onMount(() => {
    globo.aoConsultar = (d) => { lugar = d; };
    return () => { globo.aoConsultar = undefined; globo.marca = null; };
  });
</script>

{#if !clima}
  <p class="ajuda">{sessao.progresso !== null ? t.calculando : sessao.clima ? t.antigo : t.falta}</p>
  {#if sessao.progresso !== null}<progress max="1" value={sessao.progresso} aria-label={textos.relevo.calculando}></progress>{/if}
{:else}
  <fieldset>
    <legend>{t.camada}</legend>
    {#each CAMADAS_DO_CLIMA as nome (nome)}
      <label class:ativa={camada === nome}><input type="radio" name="camada" value={nome} bind:group={camada} />{t.camadas[nome]}</label>
    {/each}
  </fieldset>
  <p class="ajuda">{t.explicacao[camada]}</p>
  {#if clima.resumo.agua !== 'liquida'}<p class="aviso" data-aviso={clima.resumo.agua}>{t[clima.resumo.agua]}</p>{/if}
  {#if sessao.incertezas.length}<p class="aviso"><strong>{t.incerto}.</strong> {textos.mundo.incertoAjuda} {sessao.incertezas.map((x) => textos.mundo.incertezas[x]).join(', ')}.</p>{/if}
  {#if sessao.mundo.travada}<p class="ajuda">{t.travada}</p>{/if}
  {#if camada === 'natural'}
    <label class="marca"><input type="checkbox" bind:checked={vida} />{t.vida}</label>
  {/if}

  {#if !FIXAS.includes(camada) && !sessao.mundo.travada}
    <label for="mes">{t.mes} <output data-mes={mes}>{mes === MEDIA_DO_ANO ? t.media : t.meses[mes]}</output></label>
    <input id="mes" type="range" min="0" max="11" value={mes === MEDIA_DO_ANO ? 0 : mes}
      oninput={(e) => { passando = false; mes = Number(e.currentTarget.value); }} />
    <div class="linha">
      <button type="button" onclick={() => { passando = !passando; if (passando && mes === MEDIA_DO_ANO) mes = 0; }}>{passando ? t.parar : t.passar}</button>
      <button type="button" aria-pressed={mes === MEDIA_DO_ANO} onclick={() => { passando = false; mes = MEDIA_DO_ANO; }}>{t.media}</button>
    </div>
    {#if sessao.mundo.ano !== 1}<p class="ajuda">{t.mesDoAno(textos.mundo.duracao((sessao.mundo.ano * 8766) / 12))}</p>{/if}
  {/if}

  {#if camada === 'temperatura' || camada === 'chuva'}
    {@const escala = camada === 'temperatura' ? TEMPERATURA : CHUVA_MENSAL}
    <div class="escala" style:background={degrade(escala.cores)}></div>
    <div class="marcas">
      {#if camada === 'temperatura'}
        {#each [-50, -25, 0, 25, 50] as v (v)}<span>{t.graus(v)}</span>{/each}
      {:else}
        {#each [0, 0.25, 0.5, 0.75, 1] as v (v)}<span>{t.mm(v * v * CHUVA_MENSAL.maximo)}</span>{/each}
      {/if}
    </div>
  {:else if camada === 'correntes'}
    <ul class="legenda">
      <li><i style:background="#f98150"></i>{t.quente}</li>
      <li><i style:background="#59bbff"></i>{t.fria}</li>
    </ul>
  {:else if camada === 'climas' || camada === 'biomas'}
    <h2>{t.legenda}</h2>
    <ul class="legenda" data-legenda>
      {#each legenda as l (l.nome)}<li><i style:background={l.cor}></i><span>{l.nome}</span><b>{t.porcento(l.parte)}</b></li>
      {:else}<li>{t.semTerra}</li>{/each}
    </ul>
  {/if}

  <h2>{t.ponto}</h2>
  {#if ponto}
    <div data-ponto>
      <p class="lugar"><strong>{sigla ? `${sigla} · ${t.nomes[sigla]}` : t.mar}</strong>
        <button type="button" class="fechar" aria-label={t.fechar} title={t.fechar} onclick={() => (lugar = null)}>×</button></p>
      <p class="ajuda">{#if sigla}{t.biomas[BIOMA_DO_CLIMA[sigla]]} · {/if}{t.coordenadas(ponto.latitude, ponto.longitude)}</p>
      <dl>
        <dt>{sigla ? t.altitude : t.profundidade}</dt><dd>{textos.relevo.metros(Math.abs(ponto.altura))}</dd>
        <dt>{t.mediaDoLugar}</dt><dd>{t.graus(media(ponto.temperatura))}</dd>
        <dt>{t.chuvaDoLugar}</dt><dd>{t.mm(12 * media(ponto.chuva))}</dd>
      </dl>
      <GraficoDoAno temperatura={ponto.temperatura} chuva={ponto.chuva} />
    </div>
  {:else}<p class="ajuda">{t.clique}</p>{/if}

  <h2>{t.resumo}</h2>
  <dl data-resumo-clima>
    <dt>{t.temperatura}</dt><dd>{t.graus(clima.resumo.temperatura)}</dd>
    <dt>{t.chuva}</dt><dd>{t.mm(clima.resumo.chuva)}</dd>
    <dt>{t.maxima}</dt><dd>{t.graus(clima.resumo.maxima)}</dd>
    <dt>{t.minima}</dt><dd>{t.graus(clima.resumo.minima)}</dd>
  </dl>
{/if}

<style>
  fieldset { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin: 0 0 8px; padding: 0; border: 0; }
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
  button[aria-pressed='true'] { border-color: var(--destaque); }
  .escala { height: 12px; margin-top: 12px; border-radius: 3px; }
  .marcas { display: flex; justify-content: space-between; margin-top: 4px; color: var(--texto-fraco); font-size: 12px; }
  .legenda { margin: 8px 0; padding: 0; list-style: none; font-size: 13px; }
  .legenda li { display: flex; align-items: center; gap: 8px; padding: 2px 0; }
  .legenda i { flex: none; width: 14px; height: 14px; border-radius: 3px; }
  .legenda b { flex: none; margin-left: auto; font-weight: 400; color: var(--texto-fraco); white-space: nowrap; }
  .lugar { display: flex; justify-content: space-between; align-items: center; margin: 0; }
  .lugar + .ajuda { margin-bottom: 4px; }
  .fechar { min-height: 28px; padding: 0 9px; }
</style>
