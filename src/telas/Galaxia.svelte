<script lang="ts">
  import { onMount } from 'svelte';
  import type { Biblioteca } from '../estado/biblioteca.svelte';
  import type { Sessao } from '../estado/sessao.svelte';
  import { calcularEstrela, classeDaEstrela, estrelasDe } from '../nucleo/estrela';
  import { avaliarLugar, longeDoCentro, type Lugar } from '../nucleo/galaxia';
  import { textos } from '../textos';
  import { VistaDaGalaxia, type Apontado } from '../visual/galaxia';
  import type { Etiqueta } from '../visual/sistema';
  import { entregar } from './arquivo';
  import MiniSistema from './MiniSistema.svelte';

  interface Props { sessao: Sessao; biblioteca: Biblioteca; margem: number; abrir: () => void; criar: (lugar: Lugar) => void; aoSemVideo: () => void }
  let { sessao, biblioteca, margem, abrir, criar, aoSemVideo }: Props = $props();
  const t = textos.galaxia, NOVO = 'novo';

  let tela: HTMLCanvasElement;
  let exclusao: HTMLDialogElement, copia: HTMLDialogElement;
  let vista = $state.raw<VistaDaGalaxia>();
  let escolhendo = $state(false);
  let ponto = $state.raw<Lugar | null>(null);
  let apontado = $state.raw<Apontado | null>(null);
  let fora = $state(false);
  const rotulos = new Map<string, HTMLElement>();

  const save = $derived(sessao.galaxia!);
  const g = $derived(save.galaxia);
  /** O resumo mostra o sistema aberto: escolher um no mapa já o abre, sem ler os planetas. */
  const escolhido = $derived(sessao.comSistema ? save.sistemas.find((s) => s.id === sessao.sistema.id) : undefined);
  const avaliar = (lugar: Lugar) => ({ ...avaliarLugar(g, longeDoCentro(lugar)), distancia: longeDoCentro(lugar) * g.raio });

  onMount(() => {
    let nova: VistaDaGalaxia;
    try { nova = new VistaDaGalaxia(tela); } catch { aoSemVideo(); return; }
    nova.aoPosicionar = posicionar;
    nova.aoApontar = (onde) => { apontado = escolhendo ? onde : null; };
    nova.aoEscolher = (lugar) => {
      if (!escolhendo) { sessao.fecharSistema(); return; }
      fora = !lugar;
      if (lugar) ponto = lugar;
    };
    vista = nova;
    return () => { vista = undefined; nova.destruir(); };
  });
  $effect(() => { vista?.mostrar(g); });
  $effect(() => { if (vista) vista.margem = margem; });
  $effect(() => { if (vista) vista.comRegiao = escolhendo; });
  $effect(() => {
    if (vista) vista.marcadores = [...save.sistemas.map(({ id, lugar }) => ({ id, lugar })), ...(ponto ? [{ id: NOVO, lugar: ponto }] : [])];
  });

  function posicionar(etiquetas: readonly Etiqueta[]) {
    for (const { id, x, y, visivel } of etiquetas) {
      const r = rotulos.get(id);
      if (!r) continue;
      r.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      r.style.visibility = visivel ? 'visible' : 'hidden';
    }
  }
  const rotulo = (no: HTMLElement, id: string) => { rotulos.set(id, no); return { destroy: () => { rotulos.delete(id); } }; };

  function comecar() { sessao.fecharSistema(); escolhendo = true; ponto = null; fora = false; }
  function desistir() { escolhendo = false; ponto = apontado = null; }
  function abrirEste(id: string) { sessao.abrirSistema(id); abrir(); }
  async function baixar() {
    await sessao.salvo();
    const pronto = await biblioteca.baixar(save.id);
    if (pronto) entregar(pronto);
  }
</script>

<svelte:window onkeydown={(ev) => { if (ev.key === 'Escape' && escolhendo) desistir(); }} />

{#snippet parecer(lugar: Lugar)}
  {@const p = avaliar(lugar)}
  <p class="nivel {p.nivel}" data-lugar={p.nivel}>{t.legenda[p.nivel]}</p>
  <dl>
    <dt>{t.distancia}</dt><dd>{t.anosLuz(p.distancia)}</dd>
    <dt>{t.metais}</dt><dd>{t.vezesOSol(p.metais)}</dd>
    <dt>{t.perigo}</dt><dd>{t.vezesATerra(p.perigo)}</dd>
  </dl>
  {#each p.motivos as m (m)}<p class="motivo">{t.motivos[m]}</p>{:else}<p class="motivo">{t.semMotivos}</p>{/each}
{/snippet}

<canvas bind:this={tela} aria-label={save.nome} class:escolhendo></canvas>
<div class="rotulos">
  {#each save.sistemas as s (s.id)}
    <button type="button" class="marcador" class:escolhido={s.id === escolhido?.id} use:rotulo={s.id} disabled={escolhendo} data-marcador={s.nome}
      onclick={() => sessao.abrirSistema(s.id)} ondblclick={() => abrirEste(s.id)}><span class="ponto"></span>{s.nome}</button>
  {/each}
  {#if ponto}<span class="marcador novo" use:rotulo={NOVO}><span class="ponto"></span></span>{/if}
</div>
{#if escolhendo && apontado}
  <div class="dica" style:left="{apontado.x}px" style:top="{apontado.y}px">{@render parecer(apontado.lugar)}</div>
{/if}

<aside class="painel">
  <h1>{save.nome}</h1>
  {#if escolhendo}
    <h2>{t.escolhaLugar}</h2>
    <p class="ajuda">{t.escolhaLugarAjuda}</p>
    <div class="legenda"><span class="faixa"></span><span>{t.legenda.ruim}</span><span>{t.legenda.bom}</span></div>
    <p class="ajuda">{t.discordancia}</p>
    {#if fora}<p class="aviso" role="status">{t.fora}</p>{/if}
    {#if ponto}<section>{@render parecer(ponto)}</section>{/if}
    <button type="button" class="principal larga" disabled={!ponto} onclick={() => ponto && criar(ponto)}>{t.criarAqui}</button>
    <button type="button" class="larga" onclick={desistir}>{t.cancelar}</button>
  {:else}
    <button type="button" class="principal larga criar" onclick={comecar}>{t.criarSistema}</button>
    {#if escolhido}
      {@const lugar = avaliar(escolhido.lugar)}
      <section data-resumo-do-sistema={escolhido.nome}>
        {#key escolhido.id}<MiniSistema {sessao} nome={t.imagem(escolhido.nome)} andando={sessao.progresso === null && sessao.avanco === null} />{/key}
        <label for="nome-do-sistema">{t.nomeDoSistema}</label>
        <div class="linha">
          <input id="nome-do-sistema" type="text" maxlength="30" autocomplete="off" spellcheck="false" value={escolhido.nome}
            onchange={(ev) => { const novo = ev.currentTarget.value.trim(); if (novo) sessao.renomearSistema(escolhido.id, novo); else ev.currentTarget.value = escolhido.nome; }} />
        </div>
        <dl>
          <dt>{t.estrelas}</dt><dd>{estrelasDe(sessao.sistema.estrela).map((e) => textos.estrela.tipos[classeDaEstrela(calcularEstrela(e))]).join(' + ')}</dd>
          <dt>{textos.estrela.massa}</dt><dd>{textos.estrela.massas(sessao.sistema.estrela.massa)}</dd>
          <dt>{t.planetas}</dt><dd data-planetas-do-sistema={sessao.criados.length}>{sessao.criados.length}</dd>
          <dt>{t.distancia}</dt><dd>{t.anosLuz(lugar.distancia)}</dd>
          <dt>{t.chance}</dt><dd>{t.legenda[lugar.nivel]}</dd>
        </dl>
        <button type="button" class="principal larga" onclick={abrir}>{t.abrir}</button>
        <div class="dupla">
          <button type="button" onclick={() => copia.showModal()}>{t.duplicar}</button>
          <button type="button" onclick={() => exclusao.showModal()}>{t.excluir}</button>
        </div>
      </section>
    {/if}
    <h2>{t.sistemas}</h2>
    {#if !save.sistemas.length}<p class="ajuda">{t.vazia}</p>{/if}
    <ul data-sistemas={save.sistemas.length}>
      {#each save.sistemas as s (s.id)}
        <li>
          <button type="button" class="item" class:escolhido={s.id === escolhido?.id} aria-pressed={s.id === escolhido?.id}
            onclick={() => sessao.abrirSistema(s.id)} ondblclick={() => abrirEste(s.id)}>
            <span class="nome">{s.nome}</span>
            <span class="quantos">{estrelasDe(s.estrela).map((e) => classeDaEstrela(calcularEstrela(e))).join(' + ')}, {t.quantosPlanetas(s.planetas.filter((p) => p.corpo.criado).length).toLowerCase()}</span>
          </button>
        </li>
      {/each}
    </ul>
    <button type="button" class="larga" disabled={biblioteca.ocupada} onclick={baixar}>{biblioteca.ocupada ? textos.biblioteca.ocupada : t.baixar}</button>
    <p class="ajuda">{t.baixarAjuda}</p>
  {/if}
  {#if sessao.erro || biblioteca.erro}<p class="erro" role="alert">{biblioteca.erro ? textos.biblioteca.erros[biblioteca.erro] : sessao.erro}</p>{/if}
  {#if !escolhendo}<p class="ajuda rodape">{t.ajuda}</p>{/if}
</aside>

<dialog bind:this={copia} aria-labelledby="duplicar-sistema">
  <h2 id="duplicar-sistema">{t.duplicarPergunta(escolhido?.nome ?? '')}</h2>
  <p>{t.duplicarAviso}</p>
  <div class="linha">
    <button type="button" onclick={() => copia.close()}>{t.cancelar}</button>
    <button type="button" class="principal" onclick={() => { copia.close(); const novo = escolhido && sessao.duplicarSistema(escolhido.id); if (novo) sessao.abrirSistema(novo); }}>{t.duplicar}</button>
  </div>
</dialog>
<dialog bind:this={exclusao} aria-labelledby="excluir-sistema">
  <h2 id="excluir-sistema">{t.excluirPergunta(escolhido?.nome ?? '')}</h2>
  <p>{t.excluirAviso(sessao.criados.length)}</p>
  <div class="linha">
    <button type="button" onclick={() => exclusao.close()}>{t.cancelar}</button>
    <button type="button" class="perigo" onclick={() => { exclusao.close(); if (escolhido) sessao.excluirSistema(escolhido.id); }}>{t.excluir}</button>
  </div>
</dialog>

<style>
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; cursor: grab; touch-action: none; }
  canvas:active { cursor: grabbing; }
  canvas.escolhendo { cursor: crosshair; }
  .rotulos { position: fixed; inset: 0; overflow: hidden; pointer-events: none; }
  .marcador {
    position: absolute; top: -13px; left: -13px; display: flex; align-items: center; gap: 6px; min-height: 26px; padding: 0 10px 0 5px;
    font-size: 13px; white-space: nowrap; visibility: hidden; pointer-events: auto; color: var(--texto);
    background: rgb(4 6 11 / 62%); border: 1px solid transparent; border-radius: 13px;
  }
  .marcador:disabled { opacity: 0.6; pointer-events: none; }
  .marcador.escolhido { color: var(--destaque); border-color: var(--destaque); }
  .ponto { width: 14px; height: 14px; border: 2px solid var(--destaque); border-radius: 50%; background: radial-gradient(#fff 35%, transparent 45%); }
  .novo { padding: 0 5px; pointer-events: none; background: rgb(4 6 11 / 75%); border-color: #fff; }
  .novo .ponto { border-color: #fff; }
  .dica {
    position: fixed; width: 290px; margin: 18px 0 0 18px; padding: 10px 14px; pointer-events: none;
    background: var(--painel); border: 1px solid var(--borda); border-radius: 8px;
  }
  .nivel { display: flex; align-items: center; gap: 8px; margin: 4px 0; font-weight: 600; }
  .nivel::before { content: ''; width: 11px; height: 11px; border-radius: 50%; background: var(--cor); }
  .nivel.bom { --cor: #40d97a; }
  .nivel.medio { --cor: #edb840; }
  .nivel.ruim { --cor: #db4033; }
  .motivo { margin: 4px 0; color: var(--texto-fraco); font-size: 13px; }
  .legenda { display: flex; flex-wrap: wrap; justify-content: space-between; margin: 10px 0 8px; font-size: 13px; }
  .faixa { flex: 0 0 100%; height: 8px; margin-bottom: 4px; border-radius: 4px; background: linear-gradient(90deg, #db4033, #edb840, #40d97a); }
  section { margin: 8px 0; padding: 6px 12px 10px; border: 1px solid var(--borda); border-radius: 8px; }
  .criar { margin-top: 14px; }
  ul { margin: 0 0 14px; padding: 0; list-style: none; }
  .item { display: flex; align-items: center; gap: 10px; width: 100%; margin: 4px 0; padding: 0 12px; text-align: left; }
  .item.escolhido { border-color: var(--destaque); }
  .nome { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .quantos { color: var(--texto-fraco); font-size: 13px; }
</style>
