<script lang="ts">
  import { onMount } from 'svelte';
  import { Banco } from '../armazenamento/banco';
  import { Sessao } from '../estado/sessao.svelte';
  import { GRADE_MEDIA } from '../nucleo/grade';
  import { textos } from '../textos';
  import { Globo } from '../visual/globo';
  import PainelClima from './PainelClima.svelte';
  import PainelContinentes from './PainelContinentes.svelte';
  import PainelEstrela from './PainelEstrela.svelte';
  import PainelPlacas from './PainelPlacas.svelte';
  import PainelPlaneta from './PainelPlaneta.svelte';
  import PainelRelevo from './PainelRelevo.svelte';
  import PainelTempo from './PainelTempo.svelte';

  type Etapa = keyof typeof textos.planeta.etapas;
  const t = textos.planeta;
  const etapas = Object.entries(t.etapas) as [Etapa, string][];

  let tela: HTMLCanvasElement;
  let confirmacao: HTMLDialogElement;
  let passado: HTMLDialogElement;
  let larguraDaJanela = $state(0);
  let globo = $state.raw<Globo>();
  let semVideo = $state(false);
  let etapa = $state<Etapa>('estrela');
  let girando = $state(false);
  let emMapa = $state(false);
  let quadros = $state<number | null>(null);
  const sessao = new Sessao(new Banco());

  const feitas = $derived<Record<Etapa, boolean>>({
    estrela: sessao.escolhas.estrelaCriada,
    planeta: sessao.escolhas.corpoCriado,
    placas: sessao.escolhas.crostaUnica || sessao.escolhas.placas !== null,
    continentes: sessao.escolhas.continentes !== null,
    relevo: sessao.relevoAtual,
    clima: sessao.relevoAtual && sessao.clima !== null,
    tempo: sessao.ultimo > 0,
  });
  const emDesenho = $derived(etapa === 'placas' || etapa === 'continentes');
  /** O relevo só substitui o desenho na própria etapa, e quando é deste desenho. */
  const desenhando = $derived(emDesenho || sessao.visto !== null || !sessao.relevo || !sessao.relevoAtual);

  onMount(() => {
    try {
      globo = new Globo(tela);
      globo.aoMedir = (q) => (quadros = Math.round(q));
    } catch {
      semVideo = true;
    }
    void sessao.abrir().then((tinhaRelevo) => {
      if (tinhaRelevo) etapa = 'relevo';
      else if (etapa === 'estrela') etapa = etapas.find(([nome]) => !feitas[nome])?.[0] ?? 'estrela';
    });
    return () => { sessao.encerrar(); globo?.destruir(); };
  });

  $effect(() => {
    const { crostaUnica } = sessao.escolhas, { placas, giros, continentes } = sessao.visto ?? sessao.escolhas;
    globo?.mostrarDesenho({ n: GRADE_MEDIA, placas: crostaUnica ? null : placas, giros, continentes });
  });
  $effect(() => { if (globo && sessao.relevo) globo.mostrarRelevo(sessao.relevo); });
  $effect(() => { globo?.mostrarClima(sessao.clima); });
  $effect(() => { sessao.estimar(); });
  $effect(() => { if (globo) globo.cena = etapa === 'estrela' ? 'estrela' : !desenhando ? 'relevo' : etapa === 'planeta' ? 'previa' : 'desenho'; });
  $effect(() => { globo?.mostrarEstrela(sessao.dados); });
  $effect(() => {
    const { condicoes, mundo, agua, estimativa } = sessao;
    globo?.mostrarMundo({ ...condicoes, campo: mundo.campo, seco: agua === 'vapor', faixas: estimativa?.faixas ?? null });
  });
  $effect(() => { if (sessao.pergunta) passado.showModal(); else passado.close(); });
  $effect(() => { if (globo) globo.emMapa = emMapa; });
  $effect(() => { if (globo) globo.girando = girando; });
  $effect(() => { if (globo) globo.margemDireita = larguraDaJanela > 720 ? 356 : 0; });

  function escolherEtapa(nova: Etapa) {
    etapa = nova;
    if (nova === 'placas' || nova === 'continentes') girando = false; // desenhar em um globo girando seria impossível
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

<canvas bind:this={tela} aria-label={t.nome} class:desenho={emDesenho}></canvas>

<header>
  <div class="botoes">
    <button type="button" disabled={!sessao.paraDesfazer} title={t.desfazerAcao(sessao.paraDesfazer)}
      onclick={() => sessao.desfazer()}>{t.desfazer}</button>
    <button type="button" disabled={!sessao.paraRefazer} title={t.refazerAcao(sessao.paraRefazer)}
      onclick={() => sessao.refazer()}>{t.refazer}</button>
    <button type="button" onclick={() => confirmacao.showModal()}>{t.novo}</button>
    {#if etapa !== 'estrela' && (desenhando || !emMapa)}
      <button type="button" onclick={() => (girando = !girando)}>{girando ? t.pausarGlobo : t.girarGlobo}</button>
    {/if}
    {#if etapa !== 'estrela' && !desenhando}
      <button type="button" onclick={() => (emMapa = !emMapa)}>{emMapa ? t.verGlobo : t.verMapa}</button>
    {/if}
  </div>
  {#if sessao.escolhas.momento && !sessao.visto}
    <button type="button" class="momento" onclick={() => escolherEtapa('tempo')}>{textos.tempo.noAlto(sessao.escolhas.momento)}</button>
  {/if}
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
    {#if sessao.escolhas.momento && (etapa === 'estrela' || etapa === 'planeta')}<p class="aviso">{textos.tempo.valeNoComeco(sessao.escolhas.momento)}</p>
    {:else if sessao.escolhas.momento && emDesenho}<p class="aviso">{textos.tempo.editando(sessao.escolhas.momento)}</p>{/if}
    {#if etapa === 'estrela'}<PainelEstrela {sessao} seguir={() => escolherEtapa('planeta')} />
    {:else if etapa === 'planeta'}<PainelPlaneta {sessao} seguir={() => escolherEtapa('placas')} />
    {:else if etapa === 'placas'}<PainelPlacas {sessao} {globo} />
    {:else if etapa === 'continentes'}<PainelContinentes {sessao} {globo} />
    {:else if etapa === 'relevo'}<PainelRelevo {sessao} {globo} {quadros} {emMapa} verClima={() => escolherEtapa('clima')} />
    {:else if etapa === 'clima'}<PainelClima {sessao} {globo} />
    {:else}<PainelTempo {sessao} {globo} />{/if}
    {#if sessao.erro}<p class="erro" role="alert">{sessao.erro}</p>{/if}
    <p class="ajuda rodape">{emDesenho ? t.comoGirar : t.comoVer}</p>
  {/if}
</aside>

<dialog bind:this={confirmacao} aria-labelledby="novo-titulo">
  <h2 id="novo-titulo">{t.novoPergunta}</h2>
  <p>{t.novoAviso}</p>
  <div class="linha">
    <button type="button" onclick={() => confirmacao.close()}>{t.voltar}</button>
    <button type="button" class="principal"
      onclick={() => { confirmacao.close(); sessao.novo(); escolherEtapa(sessao.escolhas.estrelaCriada ? 'planeta' : 'estrela'); }}>{t.novoConfirmar}</button>
  </div>
</dialog>

<dialog bind:this={passado} aria-labelledby="passado-titulo" oncancel={(ev) => { ev.preventDefault(); sessao.recusar(); }}>
  {#if sessao.pergunta}
    {@const p = sessao.pergunta}
    <h2 id="passado-titulo">{textos.tempo.pergunta}</h2>
    <p>{textos.tempo.perde[p.perde](p.momento, p.ate)}</p>
    <p>{textos.tempo.daParaDesfazer}</p>
    <div class="linha">
      <button type="button" onclick={() => sessao.recusar()}>{textos.tempo.manter}</button>
      <button type="button" class="principal" onclick={() => p.aceitar()}>{textos.tempo.mudar}</button>
    </div>
  {/if}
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
  .momento { border-color: var(--destaque); }
  .botoes { display: flex; flex-wrap: wrap; gap: 8px; }
  .painel {
    position: fixed; top: 16px; right: 16px; width: 340px; max-height: calc(100vh - 32px);
    overflow-y: auto; padding: 18px;
    background: var(--painel); border: 1px solid var(--borda); border-radius: 10px;
  }
  nav { display: grid; grid-template-columns: repeat(3, 1fr); row-gap: 6px; margin: 12px -18px 14px; padding: 0 12px; border-bottom: 1px solid var(--borda); }
  nav button {
    display: flex; align-items: center; justify-content: center; gap: 4px; padding: 0 2px 8px; font-size: 13.5px;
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
