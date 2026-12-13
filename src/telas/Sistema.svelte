<script module lang="ts">
  /** Como a tela estava na última visita. Não é salvo. */
  const ultima = { anos: 0, pedida: null as number | null, parado: null as boolean | null, real: false, zona: true };
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import type { Escolhas } from '../estado/planeta';
  import type { Sessao } from '../estado/sessao.svelte';
  import type { Desfecho } from '../nucleo/gravidade';
  import { textos } from '../textos';
  import { VistaDoSistema, type Etiqueta } from '../visual/sistema';
  import Dado from './Dado.svelte';
  import Deslizador from './Deslizador.svelte';
  import Opcoes from './Opcoes.svelte';

  interface Props {
    sessao: Sessao; margem: number;
    /** O usuário criou um planeta instável sabendo disso: a gravidade começa sozinha. */
    simularJa: boolean;
    abrir: (id: string) => void; criar: () => void; verEstrela: () => void; aoSemVideo: () => void;
  }
  let { sessao, margem, simularJa, abrir, criar, verEstrela, aoSemVideo }: Props = $props();
  const t = textos.sistema;
  /** Dias por segundo: de alguns minutos a um milhão de anos. */
  const VELOCIDADES = [0.01, 365.25e6] as const, VOLTA_INICIAL_S = 14, SALTOS = [10, 50, 100, 500, 1000];

  let tela: HTMLCanvasElement;
  let exclusao: HTMLDialogElement;
  let vista = $state.raw<VistaDoSistema>();
  let escolhido = $state<string | null>(null);
  let real = $state(ultima.real);
  let zona = $state(ultima.zona);
  let parado = $state(ultima.parado ?? matchMedia('(prefers-reduced-motion: reduce)').matches);
  let pedida = $state<number | null>(ultima.pedida);
  let passou = $state(ultima.anos);
  let rapido = $state(false);
  let salto = $state(100);
  /** Tempo mostrado no filme da simulação, ou nulo fora dele. */
  let filme = $state<number | null>(null);
  const rotulos = new Map<string, HTMLElement>();
  /** Continentes já pedidos, para não ler o mesmo mapa de novo. */
  const mapas = new Map<string, unknown>();

  const s = $derived(sessao.sistema);
  const planetas = $derived([...sessao.criados].sort((a, b) => a.corpo.distancia - b.corpo.distancia));
  const rascunho = $derived(s.planetas.some((p) => !p.corpoCriado));
  const ocupado = $derived(filme !== null || sessao.simulacao !== null);
  const calculando = $derived(sessao.progresso !== null || sessao.avanco !== null);
  const velocidade = $derived(pedida ?? Math.min(VELOCIDADES[1], (planetas.length ? Math.sqrt(planetas[0]!.corpo.distancia ** 3 / s.estrela.massa) : 1) * 365.25 / VOLTA_INICIAL_S));
  const grave = $derived(sessao.problemas.some((p) => p.nivel === 'grave'));
  const ficha = $derived(escolhido ? sessao.fichas.get(escolhido) : undefined);
  const atual = $derived(planetas.find((p) => p.id === escolhido));
  const nome = (id: string) => s.planetas.find((p) => p.id === id)?.nome ?? '';

  onMount(() => {
    let nova: VistaDoSistema;
    try { nova = new VistaDoSistema(tela); } catch { aoSemVideo(); return; }
    nova.aoEscolher = (id) => { escolhido = id; };
    nova.aoPosicionar = posicionar;
    nova.aoPassarFilme = (anos) => { filme = anos; };
    nova.anos = ultima.anos;
    vista = nova;
    const relogio = setInterval(() => { passou = nova.anos; rapido = nova.rapidoDemais; }, 200);
    if (simularJa) void acontecer();
    return () => {
      clearInterval(relogio);
      Object.assign(ultima, { anos: nova.anos, pedida, parado, real, zona });
      sessao.pararDeSimular(); vista = undefined; nova.destruir();
    };
  });

  $effect(() => { void sessao.sistema; void sessao.fichar(); });
  $effect(() => {
    if (!vista) return;
    vista.mostrar({
      estrela: sessao.dadosDaEstrela, massaDaEstrela: s.estrela.massa,
      astros: sessao.criados.map((p) => {
        const f = sessao.fichas.get(p.id), m = f?.mundo;
        return {
          id: p.id, ...p.corpo, ...p.orbita, raio: m?.raio ?? p.corpo.massa ** 0.27, densidade: m?.densidade ?? 1,
          agua: f?.agua ?? 'liquida', media: f?.media ?? 15, giro: m?.giro ?? p.corpo.dia, eixo: p.corpo.inclinacao, travado: m?.travada ?? false,
        };
      }),
    });
    for (const p of sessao.criados) void vestir(vista, p);
  });
  $effect(() => { if (vista) vista.escolhido = escolhido; });
  $effect(() => { if (vista) vista.real = real; });
  $effect(() => { if (vista) vista.comZona = zona; });
  $effect(() => { if (vista) vista.margemDireita = margem; });
  $effect(() => { if (vista) vista.velocidade = velocidade; });
  $effect(() => { if (vista) vista.andando = !parado && !calculando && sessao.simulacao === null; });
  $effect(() => { if (escolhido && !planetas.some((p) => p.id === escolhido)) escolhido = null; });

  async function vestir(v: VistaDoSistema, p: Escolhas) {
    const chave = `${s.momento}`, antes = mapas.get(p.id) as { p: Escolhas; chave: string } | undefined;
    if (antes?.p === p && antes.chave === chave) return;
    const pedido = { p, chave };
    mapas.set(p.id, pedido);
    try {
      const continentes = await sessao.continentesDe(p);
      if (mapas.get(p.id) === pedido && vista === v) v.mostrarContinentes(p.id, continentes);
    } catch { mapas.delete(p.id); }
  }

  function posicionar(etiquetas: readonly Etiqueta[]) {
    for (const { id, x, y, visivel } of etiquetas) {
      const r = rotulos.get(id);
      if (!r) continue;
      r.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateX(-50%)`;
      r.style.visibility = visivel ? 'visible' : 'hidden';
    }
  }
  const rotulo = (no: HTMLElement, id: string) => { rotulos.set(id, no); return { destroy: () => { rotulos.delete(id); } }; };

  async function acontecer() {
    if (!vista) return;
    const d: Desfecho | null = await sessao.simular(vista.anos);
    if (!d || !vista) return;
    if (d.tipo !== 'estavel') {
      escolhido = null;
      real = false;
      filme = 0;
      const antes = s;
      await vista.passar(d);
      filme = null;
      if (!vista || antes !== sessao.sistema) return;
      vista.anos = 0; // as órbitas novas são contadas a partir do fim da simulação
    }
    sessao.aplicarDesfecho(d);
  }
</script>

<canvas bind:this={tela} aria-label={t.nome}></canvas>
<div class="rotulos">
  {#each planetas as p (p.id)}
    <button type="button" class="rotulo" class:escolhido={p.id === escolhido} use:rotulo={p.id} disabled={ocupado}
      onclick={() => (escolhido = p.id)} ondblclick={() => abrir(p.id)}>{p.nome}</button>
  {/each}
</div>

<aside class="painel">
  <h1>{t.nome}</h1>

  {#if ocupado}
    <div class="aviso" data-simulacao={filme === null ? 'calculando' : 'filme'}>
      {#if filme === null}
        <p>{t.simulando}</p>
        <progress max="1" value={sessao.simulacao} aria-label={t.simulando}></progress>
        <button type="button" onclick={() => sessao.pararDeSimular()}>{t.cancelar}</button>
      {:else}
        <p>{t.assistindo}<br /><strong>{t.depois(filme)}</strong></p>
        <button type="button" onclick={() => vista?.pular()}>{t.pular}</button>
      {/if}
    </div>
  {:else}
    {#if sessao.noticia}
      {@const n = sessao.noticia}
      <div class="noticia" data-noticia={n.tipo} role="status">
        <p>{t.noticias[n.tipo](n.envolvidos, n.anos)}</p>
        {#if n.revezam.length}<p>{t.revezam(n.revezam)}</p>{/if}
        {#if n.mudaram.length}<p>{t.mudaram(n.mudaram.join(', '))}</p>{/if}
        {#if n.tipo !== 'estavel'}<button type="button" onclick={() => sessao.desfazer()}>{textos.planeta.desfazer}</button>{/if}
        <button type="button" onclick={() => (sessao.noticia = null)}>{t.fechar}</button>
      </div>
    {/if}
    {#each sessao.problemas as p (p.tipo + p.ids.join())}
      <div class="aviso" class:grave={p.nivel === 'grave'} data-problema={p.tipo}>
        <p>{p.tipo === 'estrela' ? t.problemas.estrela(nome(p.ids[0])) : t.problemas[p.tipo](nome(p.ids[0]), nome(p.ids[1]))}</p>
        <p>{t.corrigir}</p>
        {#each p.ids as id (id)}
          {@const lugar = sessao.lugarEstavel(id)}
          {#if lugar !== null}<button type="button" onclick={() => sessao.corrigir(id)}>{t.mover(nome(id), lugar)}</button>{/if}
        {/each}
      </div>
    {/each}
    {#if grave}<button type="button" class="larga" disabled={calculando} onclick={acontecer}>{t.deixar}</button>{/if}
  {/if}

  <button type="button" class="principal larga" disabled={ocupado} onclick={criar}><Dado />{rascunho ? t.continuar : t.criar}</button>

  <h2>{t.planetas}</h2>
  {#if !planetas.length}<p class="ajuda">{t.vazio}</p>{/if}
  <ul data-planetas={planetas.length}>
    {#each planetas as p (p.id)}
      {@const f = sessao.fichas.get(p.id)}
      <li>
        <button type="button" class="item" class:escolhido={p.id === escolhido} aria-pressed={p.id === escolhido} disabled={ocupado}
          onclick={() => (escolhido = p.id === escolhido ? null : p.id)} ondblclick={() => abrir(p.id)}>
          <span class="vida {f?.vida ?? ''}" role="img" aria-label={f ? textos.mundo.niveisDaVida[f.vida] : textos.mundo.calculando}></span>
          <span class="nome">{p.nome}</span><span class="longe">{textos.mundo.ua(p.corpo.distancia)}</span>
        </button>
      </li>
    {/each}
  </ul>

  {#if atual && !ocupado}
    <section data-escolhido={atual.nome}>
      <label for="nome">{t.nomeDoPlaneta}</label>
      <div class="linha">
        <input id="nome" type="text" maxlength="30" autocomplete="off" spellcheck="false" value={atual.nome}
          onchange={(ev) => { const novo = ev.currentTarget.value.trim(); if (novo) sessao.renomearPlaneta(atual.id, novo); else ev.currentTarget.value = atual.nome; }} />
      </div>
      <dl>
        <dt>{textos.mundo.massa}</dt><dd>{textos.mundo.massas(atual.corpo.massa)}</dd>
        {#if ficha}
          <dt>{t.ano}</dt><dd>{textos.mundo.duracao(ficha.mundo.ano * 8766)}</dd>
          <dt>{t.temperatura}</dt><dd>{textos.mundo.graus(ficha.media)}</dd>
          <dt>{t.vida}</dt><dd>{textos.mundo.niveisDaVida[ficha.vida]}</dd>
          <dt>{textos.mundo.humanos}</dt><dd>{textos.mundo.niveisHumanos[ficha.humanos]}</dd>
        {/if}
      </dl>
      <div class="linha">
        <button type="button" class="principal" onclick={() => abrir(atual.id)}>{t.abrir}</button>
        <button type="button" onclick={() => exclusao.showModal()}>{t.excluir}</button>
      </div>
    </section>
  {/if}

  <h2>{t.estrela}</h2>
  <dl>
    <dt>{textos.estrela.massa}</dt><dd>{textos.estrela.massas(s.estrela.massa)}</dd>
    <dt>{textos.estrela.idade}</dt><dd data-idade-da-estrela>{textos.estrela.tempo(s.estrela.idade + s.momento / 1000)}</dd>
    <dt>{textos.estrela.zona}</dt><dd>{textos.estrela.entre(sessao.dadosDaEstrela.zona.interna, sessao.dadosDaEstrela.zona.externa)}</dd>
  </dl>
  <button type="button" class="larga" disabled={ocupado} onclick={verEstrela}>{t.verEstrela}</button>

  <h2>{t.orbitas}</h2>
  <div class="linha">
    <button type="button" disabled={ocupado || calculando} onclick={() => (parado = !parado)}>{parado ? t.andar : t.pausar}</button>
  </div>
  <Deslizador id="velocidade-das-orbitas" nome={t.velocidade} texto={t.porSegundo(velocidade)} valor={velocidade} faixa={VELOCIDADES} log
    aoMover={(v) => (pedida = v)} aoSoltar={(v) => (pedida = v)} />
  <dl><dt>{t.passou}</dt><dd data-passou={passou}>{t.periodo(passou)}</dd></dl>
  {#if calculando}<p class="ajuda">{t.parada}</p>{:else if rapido}<p class="ajuda">{t.rapido}</p>{/if}
  <Opcoes nome={t.escala} opcoes={[['ajustada', t.escalas.ajustada], ['real', t.escalas.real]] as const} valor={real ? 'real' : 'ajustada'}
    aoMudar={(v) => { if (!ocupado) real = v === 'real'; }} />
  <p class="ajuda">{real ? t.escalaAjuda.real : t.escalaAjuda.ajustada}</p>
  <label class="marca"><input type="checkbox" bind:checked={zona} />{t.zona}</label>

  <h2>{t.tempo}</h2>
  <label for="momento-do-sistema">{textos.tempo.momento} <output data-momento-do-sistema={s.momento}>{textos.tempo.idade(s.momento)}</output></label>
  <input id="momento-do-sistema" type="range" min="0" max={Math.max(10, sessao.alcance)} step="10" value={s.momento} disabled={!sessao.alcance || ocupado || calculando}
    aria-valuetext={textos.tempo.idade(s.momento)} onchange={(ev) => sessao.irNoSistema(ev.currentTarget.valueAsNumber)} />
  <div class="linha">
    <select id="salto-do-sistema" aria-label={textos.tempo.salto} bind:value={salto}>{#each SALTOS as v (v)}<option value={v}>{textos.tempo.duracao(v)}</option>{/each}</select>
    <button type="button" class="avancar" disabled={ocupado || calculando} onclick={() => sessao.irNoSistema(s.momento + salto)}>{textos.tempo.avancar}</button>
  </div>
  <p class="ajuda">{t.tempoAjuda}</p>
  {#if s.estrela.idade + s.momento / 1000 > sessao.dadosDaEstrela.vida}<p class="aviso" data-aviso="estrela">{textos.tempo.estrelaAcabou}</p>{/if}

  {#if sessao.erro}<p class="erro" role="alert">{sessao.erro}</p>{/if}
  <p class="ajuda rodape">{t.ajuda}</p>
</aside>

<dialog bind:this={exclusao} aria-labelledby="excluir-titulo">
  <h2 id="excluir-titulo">{t.excluirPergunta(atual?.nome ?? '')}</h2>
  <p>{t.excluirAviso}</p>
  <div class="linha">
    <button type="button" onclick={() => exclusao.close()}>{t.cancelar}</button>
    <button type="button" class="principal" onclick={() => { exclusao.close(); if (atual) void sessao.excluirPlaneta(atual.id); }}>{t.excluir}</button>
  </div>
</dialog>

<style>
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; cursor: grab; touch-action: none; }
  canvas:active { cursor: grabbing; }
  .rotulos { position: fixed; inset: 0; overflow: hidden; pointer-events: none; }
  .rotulo {
    position: absolute; top: 0; left: 0; min-height: 24px; padding: 0 8px; font-size: 13px; white-space: nowrap; visibility: hidden;
    pointer-events: auto; color: var(--texto); background: rgb(4 6 11 / 60%); border-color: transparent; border-radius: 12px;
  }
  .rotulo.escolhido { color: var(--destaque); border-color: var(--destaque); }
  .rotulo:disabled { opacity: 0.8; }
  h1 { margin-bottom: 12px; }
  ul { margin: 0; padding: 0; list-style: none; }
  .item { display: flex; align-items: center; gap: 10px; width: 100%; margin: 4px 0; padding: 0 12px; text-align: left; }
  .item.escolhido { border-color: var(--destaque); }
  .nome { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .longe { color: var(--texto-fraco); font-size: 13px; font-variant-numeric: tabular-nums; }
  .vida { flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--borda); }
  .vida.bom { background: #6fd08c; }
  .vida.aviso { margin: 0; padding: 0; border: 0; border-radius: 50%; background: var(--aviso); }
  .vida.grave { background: var(--erro); }
  section { margin: 8px 0 0; padding: 2px 12px 8px; border: 1px solid var(--borda); border-radius: 8px; }
  .aviso button { height: auto; margin: 2px 0; padding: 6px 10px; text-align: left; }
  .aviso.grave { background: #2c1512; border-color: var(--erro); }
  .noticia { margin: 8px 0; padding: 10px 12px; font-size: 13px; background: var(--campo); border-left: 3px solid var(--destaque); border-radius: 4px; }
  .noticia p { margin: 0 0 8px; }
  .noticia button { min-height: 32px; padding: 0 10px; font-size: 13px; }
  progress { width: 100%; height: 6px; margin: 4px 0; accent-color: var(--destaque); }
  .linha > .avancar { flex: 1; }
</style>
