<script lang="ts">
  import { preferencias } from '../estado/preferencias.svelte';
  import { usarQualidade } from '../visual/qualidade';
  import { onMount, tick } from 'svelte';
  import { Banco, protegerDados } from '../armazenamento/banco';
  import { Biblioteca } from '../estado/biblioteca.svelte';
  import { Sessao } from '../estado/sessao.svelte';
  import { nomeLivre } from '../estado/sistema';
  import type { Galaxia as DadosDaGalaxia, Lugar as LugarNaGalaxia } from '../nucleo/galaxia';
  import { GRADE_MEDIA } from '../nucleo/grade';
  import { textos } from '../textos';
  import { raioDoCorpo, tipoDe } from '../nucleo/mundo';
  import { aparenciaDe, numeroDaSemente } from '../visual/corpos';
  import { Globo } from '../visual/globo';
  import { COR_DA_ROCHA, COR_DO_SOLO, type Camada } from '../visual/paletas';
  import { entregar } from './arquivo';
  import Ajustes from './Ajustes.svelte';
  import BarraDeEscala from './BarraDeEscala.svelte';
  import { RAIO_DA_TERRA_KM } from '../nucleo/constantes';
  import CriarGalaxia from './CriarGalaxia.svelte';
  import Galaxia from './Galaxia.svelte';
  import Inicio from './Inicio.svelte';

  // A qualidade escolhida nos ajustes vale para as vistas que abrirem depois; a nitidez, na hora.
  $effect.pre(() => usarQualidade(preferencias.qualidade));
  import PainelClima from './PainelClima.svelte';
  import PainelRecursos from './PainelRecursos.svelte';
  import PainelContinentes from './PainelContinentes.svelte';
  import PainelEditar from './PainelEditar.svelte';
  import PainelEstrela from './PainelEstrela.svelte';
  import PainelPlacas from './PainelPlacas.svelte';
  import PainelPlaneta from './PainelPlaneta.svelte';
  import PainelRelevo from './PainelRelevo.svelte';
  import PainelTempo from './PainelTempo.svelte';
  import Sistema from './Sistema.svelte';

  type Etapa = keyof typeof textos.planeta.etapas;
  type Lugar = 'inicio' | 'nova' | 'galaxia' | 'estrela' | 'sistema' | 'planeta';
  const t = textos.planeta;
  const etapas = Object.entries(t.etapas) as [Etapa, string][];

  let tela: HTMLCanvasElement;
  let passado: HTMLDialogElement, retocado: HTMLDialogElement;
  let larguraDaJanela = $state(0);
  let globo = $state.raw<Globo>();
  let semVideo = $state(false);
  let lugar = $state<Lugar>('inicio');
  let etapa = $state<Etapa>('planeta');
  let simularJa = $state(false);
  let girando = $state(false);
  let emMapa = $state(false);
  let quadros = $state<number | null>(null);
  let escala = $state<{ radianosPorPixel: number; latitude: number | null } | null>(null);
  const banco = new Banco(), sessao = new Sessao(banco), biblioteca = new Biblioteca(banco);
  const margem = $derived(larguraDaJanela > 720 ? 356 : 0);
  const noSistema = $derived(lugar === 'estrela' || lugar === 'sistema' || lugar === 'planeta');

  const feitas = $derived<Record<Etapa, boolean>>({
    planeta: sessao.escolhas.corpoCriado,
    placas: sessao.escolhas.crostaUnica || sessao.escolhas.placas !== null,
    continentes: sessao.escolhas.continentes !== null,
    relevo: sessao.relevoAtual,
    clima: sessao.relevoAtual && sessao.clima !== null,
    recursos: sessao.recursosAtuais !== null,
    tempo: sessao.ultimo > 0,
    editar: sessao.retoques !== null,
  });
  /** Gasosos e anões só têm a primeira etapa. */
  const rochoso = $derived(sessao.tipo === 'rochoso');
  /** A edição do planeta gerado só existe no God Mode. */
  const etapasDoTipo = $derived(rochoso ? etapas.filter(([nome]) => nome !== 'editar' || sessao.godMode) : etapas.filter(([nome]) => nome === 'planeta'));
  $effect(() => { if (!etapasDoTipo.some(([nome]) => nome === etapa)) etapa = rochoso ? 'relevo' : 'planeta'; });
  const emDesenho = $derived(etapa === 'placas' || etapa === 'continentes');
  /** O relevo só substitui o desenho na própria etapa, e quando é deste desenho. */
  const desenhando = $derived(emDesenho || sessao.visto !== null || !sessao.relevo || (!sessao.relevoAtual && !sessao.retocando));
  /** O mapa plano vale para o relevo e para o desenho, mas não para a prévia da etapa Planeta. */
  const mapaNaTela = $derived(emMapa && rochoso && etapa !== 'planeta');

  onMount(() => {
    try {
      globo = new Globo(tela);
      globo.aoMedir = (q) => (quadros = Math.round(q));
      globo.aoMudarEscala = (radianosPorPixel, latitude) => (escala = { radianosPorPixel, latitude });
    } catch {
      semVideo = true;
    }
    return () => { sessao.encerrar(); globo?.destruir(); };
  });

  $effect(() => {
    const { crostaUnica } = sessao.escolhas, { placas, giros, continentes } = sessao.visto ?? sessao.escolhas;
    globo?.mostrarDesenho({ n: GRADE_MEDIA, placas: crostaUnica ? null : placas, giros, continentes });
  });
  $effect(() => { if (globo && sessao.relevo) globo.mostrarRelevo(sessao.relevo); });
  $effect(() => { globo?.mostrarClima(sessao.clima); });
  $effect(() => { sessao.estimar(); });
  $effect(() => { if (globo) globo.cena = lugar !== 'planeta' ? 'estrela' : !rochoso ? 'corpo' : !desenhando ? 'relevo' : etapa === 'planeta' ? 'previa' : 'desenho'; });
  $effect(() => { globo?.mostrarEstrela(sessao.dadosDaEstrela); });
  $effect(() => {
    const { escolhas: e, mundo: m, corpo: c, tipo } = sessao;
    globo?.mostrarCorpo(tipo === 'rochoso' ? null
      : aparenciaDe({ tipo, massa: c.massa, gelo: c.gelo ?? 0, semente: e.semente, raio: m.raio, giro: m.giro, equilibrio: m.equilibrio }));
  });
  $effect(() => {
    const { escolhas: e, mundo: m } = sessao;
    globo?.mostrarArredores({
      raio: m.raio, semente: numeroDaSemente(e.semente), aneis: e.aneis,
      luas: sessao.satelites.filter((l) => l.corpoCriado).map((l) => {
        const raio = raioDoCorpo(l.corpo);
        return {
          id: l.id, raio, distancia: l.corpo.distancia, excentricidade: l.corpo.excentricidade, posicao: l.orbita.posicao,
          aparencia: aparenciaDe({ tipo: tipoDe(l.corpo), massa: l.corpo.massa, gelo: l.corpo.gelo ?? 0, semente: l.semente, raio, giro: 24, equilibrio: 200 }),
        };
      }),
    });
  });
  $effect(() => {
    const { condicoes, mundo, agua, estimativa } = sessao;
    globo?.mostrarMundo({ ...condicoes, campo: mundo.campo, seco: agua === 'vapor', faixas: estimativa?.faixas ?? null });
  });
  $effect(() => { if (sessao.pergunta) passado.showModal(); else passado.close(); });
  $effect(() => { if (sessao.perguntaDosRetoques) retocado.showModal(); else retocado.close(); });
  $effect(() => { if (globo) globo.emMapa = emMapa && rochoso; });
  $effect(() => { if (globo) globo.girando = girando && lugar === 'planeta'; });
  $effect(() => { if (globo) globo.margemDireita = margem; });

  // O planeta aberto pode sumir do sistema ao desfazer.
  $effect(() => { if (lugar === 'planeta' && !sessao.aberto) lugar = 'sistema'; });
  // Desfazer pode chegar a antes da estrela.
  $effect(() => { if (lugar === 'sistema' && !sessao.sistema.estrelaCriada) lugar = 'estrela'; });

  function irPara(novo: Lugar) {
    sessao.desbloqueada = false;
    simularJa = false;
    lugar = novo;
  }
  async function irParaOInicio() {
    const salvo = sessao.salvo(); // começa antes de fechar, e a lista espera terminar
    sessao.fecharGalaxia();
    await salvo;
    irPara('inicio');
  }
  function criarGalaxia(nome: string, g: DadosDaGalaxia) {
    sessao.criarGalaxia(nome, g);
    void protegerDados();
    irPara('galaxia');
  }
  async function abrirGalaxia(id: string) { if (await sessao.abrirGalaxia(id)) irPara('galaxia'); }
  function criarSistema(onde: LugarNaGalaxia) {
    sessao.novoSistema(onde);
    irPara('estrela');
  }
  function verGalaxia() {
    // Sem estrela, o sistema não chegou a existir.
    if (!sessao.sistema.estrelaCriada) sessao.fecharSistema();
    void sessao.salvo();
    irPara('galaxia');
  }
  async function abrirPlaneta(id: string) {
    const outro = id !== sessao.aberto;
    const pronto = sessao.abrirPlaneta(id);
    irPara('planeta');
    if (outro) etapa = 'planeta';
    const gerado = await pronto;
    if (!outro || sessao.aberto !== id || etapa !== 'planeta' || sessao.tipo !== 'rochoso') return;
    escolherEtapa(gerado ? 'relevo' : etapas.find(([nome]) => !feitas[nome])?.[0] ?? 'planeta');
  }
  async function criarPlaneta() {
    await sessao.novoPlaneta();
    etapa = 'planeta';
    irPara('planeta');
  }
  async function criarSatelite() {
    if (await sessao.novoSatelite(sessao.escolhas.id)) etapa = 'planeta';
  }
  async function criarInstavel() {
    await tick();
    irPara('sistema');
    simularJa = true;
  }
  /** Se a ação era de outro planeta, mostra esse planeta. */
  /** As imagens com as cores do globo saem da placa de vídeo; o resto é montado fora da tela principal. */
  async function exportarPlaneta(largura: number) {
    if (!globo) return;
    const altura = largura / 2, imagens = [];
    const pedidas: [string, Camada, boolean][] = [['natural', 'natural', true], ['esteril', 'natural', false], ['altitude', 'altitude', true], ['climas', 'climas', true], ['biomas', 'biomas', true]];
    for (const [nome, camada, comVida] of pedidas) imagens.push({ nome, largura, altura, rgba: await globo.fotografarMapa(largura, altura, camada, comVida) });
    const pronto = await sessao.exportar(largura, imagens, { solo: COR_DO_SOLO, rocha: COR_DA_ROCHA });
    if (pronto) entregar(pronto, 'zip');
  }

  function voltar(outro: string | null) { if (outro && lugar === 'planeta') void abrirPlaneta(outro); }

  function escolherEtapa(nova: Etapa) {
    etapa = nova;
    if (nova === 'placas' || nova === 'continentes' || nova === 'editar') girando = false; // desenhar em um globo girando seria impossível
  }

  function teclado(e: KeyboardEvent) {
    if (!noSistema || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
    if (document.querySelector('dialog[open]') || document.querySelector('[data-simulacao]')) return;
    const tecla = e.key.toLowerCase();
    if (tecla === 'y' || (tecla === 'z' && e.shiftKey)) voltar(sessao.refazer());
    else if (tecla === 'z') voltar(sessao.desfazer());
    else return;
    e.preventDefault();
  }
</script>

<svelte:window bind:innerWidth={larguraDaJanela} onkeydown={teclado} />

<canvas bind:this={tela} aria-label={t.nome} class:desenho={emDesenho && lugar === 'planeta'} class:escondida={lugar !== 'planeta' && lugar !== 'estrela'}></canvas>
{#if lugar === 'planeta' && escala}
  <BarraDeEscala kmPorRadiano={sessao.mundo.raio * RAIO_DA_TERRA_KM} {...escala} />
{/if}
{#if semVideo}<!-- O aviso fica no painel, abaixo. -->
{:else if lugar === 'inicio'}
  <Inicio {biblioteca} erro={sessao.erro} novo={() => irPara('nova')} abrir={abrirGalaxia} aoSemVideo={() => (semVideo = true)} />
{:else if lugar === 'nova'}
  <CriarGalaxia {margem} nomeSugerido={nomeLivre(biblioteca.itens ?? [], textos.nomes.galaxia)} sair={() => irPara('inicio')} criar={criarGalaxia} aoSemVideo={() => (semVideo = true)} />
{:else if lugar === 'galaxia' && sessao.galaxia}
  <Galaxia {sessao} {biblioteca} {margem} abrir={() => irPara('sistema')} criar={criarSistema} aoSemVideo={() => (semVideo = true)} />
{:else if lugar === 'sistema' && globo && sessao.comSistema}
  <Sistema {sessao} {simularJa} {margem} abrir={abrirPlaneta} criar={criarPlaneta} verEstrela={() => irPara('estrela')} aoSemVideo={() => (semVideo = true)} />
{/if}

{#if lugar !== 'inicio' && lugar !== 'nova'}
<header>
  <!-- Sempre na mesma ordem: para onde ir, desfazer e refazer, como ver, ajustes. -->
  <div class="botoes">
    {#if lugar === 'galaxia'}
      <button type="button" onclick={irParaOInicio}>{textos.inicio.telaInicial}</button>
    {:else}
      <!-- Ver galáxia só na vista do sistema; na estrela ainda não criada, é a única saída. -->
      {#if lugar === 'sistema' || (lugar === 'estrela' && !sessao.sistema.estrelaCriada)}
        <button type="button" onclick={verGalaxia}>{t.verGalaxia}</button>
      {/if}
      {#if lugar === 'planeta' || (lugar === 'estrela' && sessao.sistema.estrelaCriada)}
        <button type="button" onclick={() => irPara('sistema')}>{t.verSistema}</button>
      {/if}
      <span class="grupo">
        <button type="button" disabled={!sessao.paraDesfazer} title={t.desfazerAcao(sessao.paraDesfazer)}
          onclick={() => voltar(sessao.desfazer())}>{t.desfazer}</button>
        <button type="button" disabled={!sessao.paraRefazer} title={t.refazerAcao(sessao.paraRefazer)}
          onclick={() => voltar(sessao.refazer())}>{t.refazer}</button>
      </span>
    {/if}
    {#if lugar === 'planeta'}
      <span class="grupo">
        {#if !mapaNaTela}
          <button type="button" onclick={() => (girando = !girando)}>{girando ? t.pausarGlobo : t.girarGlobo}</button>
        {/if}
        {#if rochoso && etapa !== 'planeta'}
          <button type="button" onclick={() => (emMapa = !emMapa)}>{emMapa ? t.verGlobo : t.verMapa}</button>
        {/if}
      </span>
    {/if}
    <Ajustes exportar={lugar === 'planeta' ? exportarPlaneta : undefined} podeExportar={sessao.podeExportar && !desenhando} exportando={sessao.exportando} />
  </div>
  {#if lugar === 'planeta' && sessao.escolhas.momento && !sessao.visto}
    <button type="button" class="momento" onclick={() => escolherEtapa('tempo')}>{textos.tempo.noAlto(sessao.escolhas.momento)}</button>
  {/if}
  <p role="status" data-salvamento={sessao.salvamento} class:erro={sessao.salvamento === 'falhou'}>
    {#if sessao.salvamento === 'falhou'}{t.naoSalvo}
    {:else if sessao.salvamento}{sessao.salvamento === 'salvo' ? t.salvo : t.salvando}{/if}
  </p>
</header>
{/if}

{#if semVideo}
  <aside class="painel"><p class="erro" role="alert">{textos.semVideo}</p></aside>
{:else if globo && lugar === 'estrela'}
  <aside class="painel">
    <h1>{textos.sistema.estrela}</h1>
    {#if sessao.sistema.momento}<p class="aviso">{textos.tempo.valeNoComeco(sessao.sistema.momento)}</p>{/if}
    <PainelEstrela {sessao} seguir={() => irPara('sistema')} />
    {#if sessao.erro}<p class="erro" role="alert">{sessao.erro}</p>{/if}
  </aside>
{:else if globo && lugar === 'planeta'}
<aside class="painel">
  <h1>{sessao.escolhas.nome}</h1>
  <nav>
    {#each etapasDoTipo as [nome, rotulo], i (nome)}
      <button type="button" class:ativa={etapa === nome} aria-current={etapa === nome ? 'step' : undefined}
        disabled={nome !== 'planeta' && !sessao.escolhas.corpoCriado}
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

  {#if !sessao.escolhas.corpoCriado}<p class="ajuda">{t.crieAntes}</p>{/if}
  {#if sessao.escolhas.fechado}
    <p class="ajuda">{t.lendo}</p>
  {:else}
    {#if sessao.escolhas.momento && etapa === 'planeta'}<p class="aviso">{textos.tempo.valeNoComeco(sessao.escolhas.momento)}</p>
    {:else if sessao.escolhas.momento && emDesenho}<p class="aviso">{textos.tempo.editando(sessao.escolhas.momento)}</p>{/if}
    {#if etapa === 'planeta'}<PainelPlaneta {sessao} {criarInstavel} {criarSatelite} abrir={(id) => void abrirPlaneta(id)} seguir={() => escolherEtapa('placas')} />
    {:else if etapa === 'placas'}<PainelPlacas {sessao} {globo} />
    {:else if etapa === 'continentes'}<PainelContinentes {sessao} {globo} />
    {:else if etapa === 'relevo'}<PainelRelevo {sessao} {globo} {quadros} verClima={() => escolherEtapa('clima')} />
    {:else if etapa === 'clima'}<PainelClima {sessao} {globo} />
    {:else if etapa === 'recursos'}<PainelRecursos {sessao} {globo} />
    {:else if etapa === 'editar'}<PainelEditar {sessao} {globo} />
    {:else}<PainelTempo {sessao} {globo} />{/if}
    {#if sessao.erro}<p class="erro" role="alert">{sessao.erro}</p>{/if}
    <p class="ajuda rodape">{emDesenho ? (mapaNaTela ? t.comoMover : t.comoGirar) : t.comoVer}</p>
  {/if}
</aside>
{/if}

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

<dialog bind:this={retocado} aria-labelledby="retocado-titulo" oncancel={(ev) => { ev.preventDefault(); sessao.recusar(); }}>
  {#if sessao.perguntaDosRetoques}
    {@const p = sessao.perguntaDosRetoques}
    <h2 id="retocado-titulo">{textos.editar.pergunta}</h2>
    <p>{textos.editar.perguntaTexto}</p>
    <p>{textos.tempo.daParaDesfazer}</p>
    <div class="linha">
      <button type="button" onclick={() => p.apagar()}>{textos.editar.apagar}</button>
      <button type="button" class="principal" onclick={() => p.manter()}>{textos.editar.manter}</button>
    </div>
  {/if}
</dialog>

<style>
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; cursor: grab; touch-action: none; }
  canvas:active { cursor: grabbing; }
  canvas.escondida { visibility: hidden; }
  canvas.desenho, canvas.desenho:active { cursor: crosshair; }
  header {
    position: fixed; top: 16px; left: 16px; right: 380px; pointer-events: none;
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px;
  }
  header > * { pointer-events: auto; }
  header p { margin: 0; color: var(--texto-fraco); font-size: 13px; }
  .momento { border-color: var(--destaque); box-shadow: 0 0 12px var(--brilho); }
  .botoes { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
  .botoes > :global(button), .grupo > button, .momento { background-color: rgb(19 29 43 / 85%); backdrop-filter: blur(4px); box-shadow: 0 4px 14px rgb(0 0 0 / 35%); }
  .botoes > :global(button:hover:not(:disabled)), .grupo > button:hover:not(:disabled) { background-color: #172435; }
  /* Desfazer e Refazer, e Girar e Ver mapa, ficam colados como um só controle. */
  .grupo { display: inline-flex; }
  .grupo > button:not(:last-child) { border-top-right-radius: 0; border-bottom-right-radius: 0; }
  .grupo > button + button { margin-left: -1px; border-top-left-radius: 0; border-bottom-left-radius: 0; }
  .grupo > button:hover { position: relative; z-index: 1; }
  /* Etapas em duas linhas de quatro: o número em cima e o nome embaixo. */
  nav { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px 2px; margin: 12px -18px 14px; padding: 0 12px 10px; border-bottom: 1px solid var(--borda); }
  nav button {
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-height: 0; padding: 5px 2px 4px; font-size: 12.5px;
    background: none; border: 0; border-bottom: 2px solid transparent; border-radius: 4px 4px 0 0; color: var(--texto-fraco);
  }
  nav button:hover:not(:disabled) { color: var(--texto); background: rgb(255 255 255 / 3%); }
  nav .ativa { color: var(--texto); border-bottom-color: var(--destaque); background: rgb(76 195 230 / 7%); }
  .numero {
    display: grid; place-items: center; width: 19px; height: 19px; font-size: 12px;
    border: 1px solid var(--borda); border-radius: 50%;
  }
  .numero.feita { background: var(--destaque); border-color: var(--destaque); }
  .ativa .numero:not(.feita) { border-color: var(--destaque); color: var(--destaque); }
  .numero svg { width: 11px; fill: none; stroke: #04202a; stroke-width: 2; }
  @media (max-width: 720px) {
    header { right: 16px; }
  }
</style>
