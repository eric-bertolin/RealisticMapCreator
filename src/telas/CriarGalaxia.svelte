<script lang="ts">
  import { onMount } from 'svelte';
  import { novaSemente } from '../estado/planeta';
  import { GALAXIA } from '../nucleo/constantes';
  import {
    avaliarGalaxia, FORMAS_DO_TIPO, GALAXIAS, limitesDaForma, sortearGalaxia, TIPOS_DE_GALAXIA, type Forma, type Galaxia, type TipoDeGalaxia,
  } from '../nucleo/galaxia';
  import { textos } from '../textos';
  import { retratar, VistaDaGalaxia } from '../visual/galaxia';
  import Dado from './Dado.svelte';
  import Deslizador from './Deslizador.svelte';

  interface Props { nomeSugerido: string; margem: number; sair: () => void; criar: (nome: string, g: Galaxia) => void; aoSemVideo: () => void }
  let { nomeSugerido, margem, sair, criar, aoSemVideo }: Props = $props();
  const t = textos.galaxia;

  let tela = $state<HTMLCanvasElement>();
  let popup = $state<HTMLDialogElement>();
  /** Nula até o usuário escolher o tipo. */
  let g = $state.raw<Galaxia | null>(null);
  /** Nulo até o usuário mudar o nome sugerido. */
  let nome = $state<string | null>(null);
  let vista = $state.raw<VistaDaGalaxia>();
  const imagens = $state<Record<string, string>>({});
  const parecer = $derived(g && avaliarGalaxia(g));

  onMount(() => {
    const controle = new AbortController();
    void retratar(TIPOS_DE_GALAXIA.map((tipo) => GALAXIAS[tipo]), (i, imagem) => { imagens[TIPOS_DE_GALAXIA[i]!] = imagem; }, controle.signal).catch(() => aoSemVideo());
    return () => controle.abort();
  });
  $effect(() => {
    if (!tela) return;
    let nova: VistaDaGalaxia;
    try { nova = new VistaDaGalaxia(tela); } catch { aoSemVideo(); return; }
    vista = nova;
    return () => { vista = undefined; nova.destruir(); };
  });
  $effect(() => { if (vista) vista.margem = margem; });
  $effect(() => { if (vista && g) vista.mostrar(g); });

  const escolher = (tipo: TipoDeGalaxia) => { g = { ...GALAXIAS[tipo], semente: novaSemente() }; };
  const mudar = (m: Partial<Galaxia>) => { if (g) g = { ...g, ...m }; };
  const mudarForma = (f: Forma, v: number) => mudar({ [f]: f === 'bracos' ? Math.round(v) : v });
  function confirmar() { if (g) criar((nome ?? nomeSugerido).trim() || nomeSugerido, g); }
</script>

{#if !g}
  <main>
    <div class="alto">
      <h1>{t.escolhaTipo}</h1>
      <button type="button" onclick={sair}>{textos.inicio.voltar}</button>
    </div>
    <div class="tipos">
      {#each TIPOS_DE_GALAXIA as tipo (tipo)}
        <button type="button" data-tipo={tipo} onclick={() => escolher(tipo)}>
          <span class="imagem">{#if imagens[tipo]}<img src={imagens[tipo]} alt="" />{/if}</span>
          <strong>{t.tipos[tipo]}</strong>
          <span class="sobre">{t.sobre[tipo]}</span>
          {#if avaliarGalaxia(GALAXIAS[tipo]) !== 'boa'}
            <span class="pouco"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2 15 14H1Z" /><path d="M8 6.5v3.6M8 12v.3" /></svg>{t.avisoDoTipo}</span>
          {/if}
        </button>
      {/each}
    </div>
  </main>
{:else}
  <canvas bind:this={tela} aria-label={t.aparencia}></canvas>
  <div class="voltar"><button type="button" onclick={() => (g = null)}>{textos.inicio.voltar}</button></div>
  <aside class="painel" data-galaxia={g.tipo} data-parecer-da-galaxia={parecer}>
    <h1>{t.aparencia}: {t.tipos[g.tipo].toLowerCase()}</h1>
    <label for="nome-da-galaxia">{t.nome}</label>
    <div class="linha">
      <input id="nome-da-galaxia" type="text" maxlength="40" autocomplete="off" spellcheck="false" value={nome ?? nomeSugerido} oninput={(ev) => (nome = ev.currentTarget.value)} />
    </div>
    <div class="linha">
      <button type="button" onclick={() => (g = sortearGalaxia(g!.tipo, novaSemente()))}><Dado />{t.sortear}</button>
      <button type="button" onclick={() => (g = { ...GALAXIAS[g!.tipo], semente: g!.semente })}>{t.voltarAoPadrao}</button>
    </div>

    <h2>{t.cores}</h2>
    <label class="cor">{t.corDoCentro}<input id="cor-do-centro" type="color" value={g.corDoCentro} oninput={(ev) => mudar({ corDoCentro: ev.currentTarget.value })} /></label>
    <label class="cor">{t.corDoDisco[g.tipo]}<input id="cor-do-disco" type="color" value={g.corDoDisco} oninput={(ev) => mudar({ corDoDisco: ev.currentTarget.value })} /></label>

    <h2>{t.forma}</h2>
    {#each FORMAS_DO_TIPO[g.tipo] as f (f)}
      <Deslizador id="forma-{f}" nome={t.formas[f]} texto={f === 'bracos' ? t.quantidade(g[f]) : t.parte(g[f])} valor={g[f]} faixa={limitesDaForma(f)}
        aoMover={(v) => mudarForma(f, v)} aoSoltar={(v) => mudarForma(f, v)} />
    {/each}

    <h2>{t.vida}</h2>
    <Deslizador id="diametro" nome={t.tamanho} texto={t.diametro(g.raio)} valor={g.raio} faixa={GALAXIA.raio} log
      aoMover={(raio) => mudar({ raio })} aoSoltar={(raio) => mudar({ raio })} />
    <p class="ajuda">{t.tamanhoAjuda}</p>
    <Deslizador id="metais-da-galaxia" nome={t.metais} texto={t.vezesOSol(g.metais)} valor={g.metais} faixa={GALAXIA.faixaDeMetais}
      aoMover={(metais) => mudar({ metais })} aoSoltar={(metais) => mudar({ metais })} />
    <p class="ajuda">{t.metaisAjuda}</p>
    {#if parecer && parecer !== 'boa'}<p class="aviso" data-aviso={parecer}>{t.avisos[parecer]}</p>{/if}
    <button type="button" class="principal larga criar" onclick={() => (parecer === 'impossivel' ? popup?.showModal() : confirmar())}>{t.criar}</button>
  </aside>
  <dialog bind:this={popup} aria-labelledby="impossivel-titulo">
    <h2 id="impossivel-titulo">{t.impossivelTitulo}</h2>
    <p>{t.impossivelTexto}</p>
    <div class="linha">
      <button type="button" class="claro" onclick={() => popup?.close()}>{t.voltar}</button>
      <button type="button" class="perigo" onclick={() => { popup?.close(); confirmar(); }}>{t.prosseguir}</button>
    </div>
  </dialog>
{/if}

<style>
  main { position: fixed; inset: 0; overflow-y: auto; padding: clamp(20px, 5vh, 60px) clamp(20px, 6vw, 110px); }
  .alto { display: flex; align-items: center; gap: 12px; max-width: 1180px; margin: 0 auto 22px; }
  .alto h1 { flex: 1; font-size: 28px; }
  .tipos { display: grid; grid-template-columns: repeat(2, 1fr); gap: 18px; max-width: 1180px; margin: 0 auto; }
  .tipos button {
    display: flex; flex-direction: column; align-items: stretch; justify-content: flex-start; gap: 4px; padding: 0 0 16px; overflow: hidden;
    text-align: left; background: var(--painel); border-radius: 10px;
  }
  .imagem { display: block; height: clamp(150px, 27vh, 300px); margin-bottom: 10px; background: #04060b; }
  .imagem img { display: block; width: 100%; height: 100%; object-fit: cover; }
  .tipos strong, .sobre, .pouco { padding: 0 18px; }
  .tipos strong { font-size: 18px; font-weight: 600; }
  .sobre { color: var(--texto-fraco); font-size: 14px; }
  .pouco { display: flex; align-items: center; gap: 6px; margin-top: 4px; color: var(--aviso); font-size: 13.5px; }
  .pouco svg { width: 16px; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linejoin: round; }
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; cursor: grab; touch-action: none; }
  canvas:active { cursor: grabbing; }
  .voltar { position: fixed; top: 16px; left: 16px; }
  .cor { align-items: center; margin-top: 8px; }
  .cor input { width: 76px; height: 32px; padding: 2px; background: var(--campo); border: 1px solid var(--borda); border-radius: 6px; cursor: pointer; }
  .criar { margin-top: 16px; }
  @media (max-width: 720px) { .tipos { grid-template-columns: 1fr; } }
</style>
