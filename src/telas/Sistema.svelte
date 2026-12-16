<script module lang="ts">
  /** Como a tela estava na última visita. Não é salvo. */
  interface Visita { anos: number; pedida: number | null; parado: boolean | null; real: boolean }
  const visitas = new Map<string, Visita>();
</script>

<script lang="ts">
  import { mudarPreferencia, preferencias, VEZES_DA_VELOCIDADE } from '../estado/preferencias.svelte';
  import { calcularEstrela, classeDaEstrela, estrelasDe, vidaMaisCurta } from '../nucleo/estrela';
  import { onMount, untrack } from 'svelte';
  import type { Sessao } from '../estado/sessao.svelte';
  import type { Desfecho } from '../nucleo/gravidade';
  import { textos } from '../textos';
  import { VistaDoSistema, type Etiqueta } from '../visual/sistema';
  import { astrosNaTela, Vestidor } from './astros';
  import Dado from './Dado.svelte';
  import Deslizador from './Deslizador.svelte';
  import Opcoes from './Opcoes.svelte';
  import { explicarProblema } from './problemas';
  import { CINTURAO, COMETA } from '../nucleo/constantes';
  import { anoDe } from '../nucleo/orbitas';
  import { inicioDaCauda, trajetoDoCometa, type AvisoDePequeno } from '../nucleo/pequenos';
  import { dadosDoHospedeiro, hospedeiros, hospedeiroValido, medidasDoHospedeiro, type Hospedeiro } from '../nucleo/estrelas';
  import { estrelaDoMomento } from '../estado/sistema';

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

  /** Cada sistema tem a sua. Esta tela é refeita ao trocar de sistema. */
  const id = untrack(() => sessao.sistema.id), ultima: Visita = visitas.get(id) ?? { anos: 0, pedida: null, parado: null, real: false };

  let tela: HTMLCanvasElement;
  let exclusao: HTMLDialogElement;
  let vista = $state.raw<VistaDoSistema>();
  let escolhido = $state<string | null>(null);
  let real = $state(ultima.real);
  let parado = $state(ultima.parado ?? (preferencias.velocidade === 'parada' || matchMedia('(prefers-reduced-motion: reduce)').matches));
  let pedida = $state<number | null>(ultima.pedida);
  let passou = $state(ultima.anos);
  let rapido = $state(false);
  let salto = $state(100);
  /** Tempo mostrado no filme da simulação, ou nulo fora dele. */
  let filme = $state<number | null>(null);
  const rotulos = new Map<string, HTMLElement>();
  const vestidor = new Vestidor();

  const s = $derived(sessao.sistema);
  const todos = $derived(sessao.criados);
  const planetas = $derived(todos.filter((p) => !p.centro).sort((a, b) => a.corpo.distancia - b.corpo.distancia));
  const luasDe = (id: string) => todos.filter((p) => p.centro?.id === id).sort((a, b) => a.corpo.distancia - b.corpo.distancia);
  const rascunho = $derived(s.planetas.some((p) => !p.corpoCriado && !p.centro));
  const ocupado = $derived(filme !== null || sessao.simulacao !== null);
  const calculando = $derived(sessao.progresso !== null || sessao.avanco !== null);
  const velocidade = $derived(pedida ?? Math.min(VELOCIDADES[1], (planetas.length ? Math.sqrt(planetas[0]!.corpo.distancia ** 3 / s.estrela.massa) : 1) * 365.25 / VOLTA_INICIAL_S * VEZES_DA_VELOCIDADE[preferencias.velocidade]));
  const grave = $derived(sessao.problemas.some((p) => p.nivel === 'grave'));
  const ficha = $derived(escolhido ? sessao.fichas.get(escolhido) : undefined);
  const atual = $derived(todos.find((p) => p.id === escolhido));
  const centroDoAtual = $derived(atual?.centro ? s.planetas.find((p) => p.id === atual.centro!.id) : undefined);
  const luasDoAtual = $derived(atual ? s.planetas.filter((p) => p.centro?.id === atual.id).length : 0);
  const nome = (id: string) => s.planetas.find((p) => p.id === id)?.nome ?? '';
  const cinturao = $derived(s.cinturoes.find((c) => c.id === escolhido));
  const cometa = $derived(s.cometas.find((c) => c.id === escolhido));
  const avisosDe = (id: string) => sessao.avisosDosPequenos.filter((a) => a.id === id);
  const nomeDoPequeno = (id: string) => [...s.cinturoes, ...s.cometas].find((c) => c.id === id)?.nome ?? '';
  function explicarPequeno(a: AvisoDePequeno): string {
    const quem = a.planetas.map(nome).join(', '), tp = t.avisosPequenos;
    return a.tipo === 'despedaca' || a.tipo === 'estrelas' ? tp[a.tipo](nomeDoPequeno(a.id)) : tp[a.tipo](nomeDoPequeno(a.id), quem);
  }
  const t1 = (v: number) => Number(v.toPrecision(3));
  /** O que a janela de exclusão vai excluir. */
  let excluindo = $state<{ nome: string; excluir: () => void; satelites: number } | null>(null);
  function perguntar(nome: string, excluir: () => void, satelites = 0) { excluindo = { nome, excluir, satelites }; exclusao.showModal(); }
  let copiando = $state<{ id: string; nome: string; satelites: number } | null>(null);
  let copia: HTMLDialogElement;
  async function duplicar() {
    const c = copiando;
    copia.close();
    copiando = null;
    if (c) { const novo = await sessao.duplicarPlaneta(c.id); if (novo) escolhido = novo; }
  }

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
      visitas.set(id, { anos: nova.anos, pedida, parado, real });
      sessao.pararDeSimular(); vista = undefined; nova.destruir();
    };
  });

  $effect(() => { void sessao.sistema; void sessao.fichar(); });
  $effect(() => {
    if (!vista) return;
    vista.mostrar({
      estrela: sessao.estrelaDeHoje,
      astros: astrosNaTela(sessao), cinturoes: s.cinturoes, cometas: s.cometas,
    });
    vestidor.vestir(sessao, vista);
  });
  $effect(() => { if (vista) vista.escolhido = escolhido; });
  $effect(() => { if (vista) vista.real = real; });
  $effect(() => { if (vista) vista.comZona = preferencias.zonaHabitavel; });
  $effect(() => { if (vista) vista.margemDireita = margem; });
  $effect(() => { if (vista) vista.velocidade = velocidade; });
  $effect(() => { if (vista) vista.andando = !parado && !calculando && sessao.simulacao === null; });
  $effect(() => { if (escolhido && !todos.some((p) => p.id === escolhido) && !cinturao && !cometa) escolhido = null; });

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
    // Entre satélites não há filme: as órbitas são pequenas demais para a vista do sistema.
    if (d.tipo !== 'estavel' && !d.centro) {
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

<canvas bind:this={tela} aria-label={s.nome}></canvas>
<div class="rotulos">
  {#each todos as p (p.id)}
    <button type="button" class="rotulo" class:escolhido={p.id === escolhido} class:lua={!!p.centro} use:rotulo={p.id} disabled={ocupado}
      onclick={() => (escolhido = p.id)} ondblclick={() => abrir(p.id)}>{p.nome}</button>
  {/each}
  {#each s.cometas as c (c.id)}
    <button type="button" class="rotulo lua escolhido" use:rotulo={c.id} disabled={ocupado}>{c.nome}</button>
  {/each}
</div>

<aside class="painel">
  <h1>{s.nome}</h1>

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
        <p>{t.noticias[n.tipo](n.envolvidos, n.anos, n.centro)}</p>
        {#if n.revezam.length}<p>{t.revezam(n.revezam)}</p>{/if}
        {#if n.mudaram.length}<p>{t.mudaram(n.mudaram.join(', '))}</p>{/if}
        {#if n.tipo !== 'estavel'}<button type="button" onclick={() => sessao.desfazer()}>{textos.planeta.desfazer}</button>{/if}
        <button type="button" onclick={() => (sessao.noticia = null)}>{t.fechar}</button>
      </div>
    {/if}
    {#each sessao.problemas as p (p.tipo + p.ids.join())}
      <div class="aviso" class:grave={p.nivel === 'grave'} data-problema={p.tipo}>
        <p>{explicarProblema(p, nome)}</p>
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
        {#each luasDe(p.id) as l (l.id)}
          {@const fl = sessao.fichas.get(l.id)}
          <button type="button" class="item lua" class:escolhido={l.id === escolhido} aria-pressed={l.id === escolhido} disabled={ocupado} data-lua={l.nome}
            onclick={() => (escolhido = l.id === escolhido ? null : l.id)} ondblclick={() => abrir(l.id)}>
            <span class="vida {fl?.vida ?? ''}" role="img" aria-label={fl ? textos.mundo.niveisDaVida[fl.vida] : textos.mundo.calculando}></span>
            <span class="nome">{l.nome}</span>
          </button>
        {/each}
      </li>
    {/each}
  </ul>

  {#if atual && !ocupado}
    <section data-escolhido={atual.nome}>
      {#if centroDoAtual}<p class="ajuda">{textos.mundo.sateliteDe(centroDoAtual.nome)}</p>{/if}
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
      <button type="button" class="principal larga" onclick={() => abrir(atual.id)}>{t.abrir}</button>
      <div class="dupla">
        {#if atual.corpoCriado}<button type="button" onclick={() => { copiando = { id: atual.id, nome: atual.nome, satelites: luasDoAtual }; copia.showModal(); }}>{t.duplicar}</button>{/if}
        <button type="button" onclick={() => perguntar(atual.nome, () => void sessao.excluirPlaneta(atual.id), luasDoAtual)}>{t.excluir}</button>
      </div>
    </section>
  {/if}

  <h2>{t.pequenos}</h2>
  {#if !s.cinturoes.length && !s.cometas.length}<p class="ajuda">{t.semPequenos}</p>{/if}
  <ul data-cinturoes={s.cinturoes.length} data-cometas={s.cometas.length}>
    {#each [...s.cinturoes, ...s.cometas] as c (c.id)}
      <li>
        <button type="button" class="item" class:escolhido={c.id === escolhido} aria-pressed={c.id === escolhido} disabled={ocupado} data-pequeno={c.nome}
          onclick={() => (escolhido = c.id === escolhido ? null : c.id)}>
          <span class="vida {avisosDe(c.id).length ? 'aviso' : ''}" role="img" aria-label={avisosDe(c.id).length ? t.pequenosAjuda : ''}></span>
          <span class="nome">{c.nome}</span>
          <span class="longe">{'interno' in c ? `${textos.mundo.ua(c.interno)} – ${textos.mundo.ua(c.externo)}` : textos.mundo.ua(c.periastro)}</span>
        </button>
      </li>
    {/each}
  </ul>
  <div class="dupla">
    <button type="button" disabled={ocupado} onclick={() => (escolhido = sessao.adicionarCinturao())}>{t.adicionarCinturao}</button>
    <button type="button" disabled={ocupado} onclick={() => (escolhido = sessao.adicionarCometa())}>{t.adicionarCometa}</button>
  </div>
  <p class="ajuda">{t.pequenosAjuda}</p>

  {#if cinturao && !ocupado}
    {@const c = cinturao}
    {@const tc = t.cinturao}
    {@const faixa = [CINTURAO.distanciaMinima, CINTURAO.distanciaMaxima] as const}
    <section data-escolhido={c.nome}>
      <label for="nome-pequeno">{t.nomeDoPlaneta}</label>
      <input id="nome-pequeno" type="text" maxlength="30" autocomplete="off" spellcheck="false" value={c.nome}
        onchange={(ev) => { const novo = ev.currentTarget.value.trim(); if (novo) sessao.mudarCinturao(c.id, { nome: novo }, textos.acoes.renomear); else ev.currentTarget.value = c.nome; }} />
      {#if hospedeiros(s.estrela).length > 1}
        <Opcoes nome={textos.mundo.emVolta} opcoes={hospedeiros(s.estrela).map((h) => [h, textos.mundo.hospedeiros[h]] as const)}
          valor={hospedeiroValido(s.estrela, c.em)} aoMudar={(v: Hospedeiro) => sessao.mudarCinturao(c.id, { em: v === 'A' ? undefined : v }, textos.acoes.hospedeiro)} />
      {/if}
      <Deslizador id="cinturao-interno" nome={tc.interno} texto={textos.mundo.ua(c.interno)} valor={c.interno} {faixa} log aoMover={() => {}}
        aoSoltar={(v) => sessao.mudarCinturao(c.id, { interno: t1(Math.min(v, c.externo / 1.02)) })} />
      <Deslizador id="cinturao-externo" nome={tc.externo} texto={textos.mundo.ua(c.externo)} valor={c.externo} {faixa} log aoMover={() => {}}
        aoSoltar={(v) => sessao.mudarCinturao(c.id, { externo: t1(Math.max(v, c.interno * 1.02)) })} />
      <Deslizador id="cinturao-massa" nome={tc.massa} texto={tc.daLua(c.massa)} valor={c.massa} faixa={[CINTURAO.massaMinima, CINTURAO.massaMaxima]} log aoMover={() => {}}
        aoSoltar={(v) => sessao.mudarCinturao(c.id, { massa: v })} />
      <Deslizador id="cinturao-gelo" nome={tc.gelo} texto={textos.mundo.parteDeGelo(c.gelo)} valor={c.gelo} faixa={[0, 1]} aoMover={() => {}}
        aoSoltar={(v) => sessao.mudarCinturao(c.id, { gelo: Number(v.toFixed(2)) })} />
      <Deslizador id="cinturao-espessura" nome={tc.espessura} texto={tc.graus(c.espessura)} valor={c.espessura} faixa={[0, CINTURAO.espessuraMaxima]} aoMover={() => {}}
        aoSoltar={(v) => sessao.mudarCinturao(c.id, { espessura: Math.round(v) })} />
      {#each avisosDe(c.id) as a (a.tipo)}
        <div class="aviso" data-aviso-pequeno={a.tipo}>
          <p>{explicarPequeno(a)}</p>
          {#if sessao.cinturaoLivre(c.id)}<button type="button" onclick={() => sessao.corrigirCinturao(c.id)}>{tc.corrigir}</button>{/if}
        </div>
      {/each}
      <p class="ajuda">{tc.ajuda}</p>
      <button type="button" onclick={() => perguntar(c.nome, () => sessao.excluirCinturao(c.id))}>{t.excluirPequeno}</button>
    </section>
  {/if}

  {#if cometa && !ocupado}
    {@const c = cometa}
    {@const tc = t.cometa}
    {@const trajeto = trajetoDoCometa(cometa)}
    {@const cauda = inicioDaCauda(dadosDoHospedeiro(estrelaDoMomento(s), hospedeiroValido(s.estrela, c.em)).luminosidade)}
    <section data-escolhido={c.nome}>
      <label for="nome-pequeno">{t.nomeDoPlaneta}</label>
      <input id="nome-pequeno" type="text" maxlength="30" autocomplete="off" spellcheck="false" value={c.nome}
        onchange={(ev) => { const novo = ev.currentTarget.value.trim(); if (novo) sessao.mudarCometa(c.id, { nome: novo }, textos.acoes.renomear); else ev.currentTarget.value = c.nome; }} />
      {#if hospedeiros(s.estrela).length > 1}
        <Opcoes nome={textos.mundo.emVolta} opcoes={hospedeiros(s.estrela).map((h) => [h, textos.mundo.hospedeiros[h]] as const)}
          valor={hospedeiroValido(s.estrela, c.em)} aoMudar={(v: Hospedeiro) => sessao.mudarCometa(c.id, { em: v === 'A' ? undefined : v }, textos.acoes.hospedeiro)} />
      {/if}
      <button type="button" class="larga" onclick={() => sessao.sortearCometa(c.id)}><Dado />{tc.sortear}</button>
      <Deslizador id="cometa-periastro" nome={tc.periastro} texto={textos.mundo.ua(c.periastro)} valor={c.periastro} faixa={[0.005, 100]} log aoMover={() => {}}
        aoSoltar={(v) => sessao.mudarCometa(c.id, { periastro: t1(v), afastamento: Math.max(c.afastamento, t1(v)) })} />
      <Deslizador id="cometa-afastamento" nome={tc.afastamento} texto={textos.mundo.ua(c.afastamento)} valor={c.afastamento} faixa={[0.005, COMETA.afastamentoMaximo]} log aoMover={() => {}}
        aoSoltar={(v) => sessao.mudarCometa(c.id, { afastamento: t1(Math.max(v, c.periastro)) })} />
      <Deslizador id="cometa-raio" nome={tc.raio} texto={tc.km(c.raio)} valor={c.raio} faixa={[COMETA.raioMinimo, COMETA.raioMaximo]} log aoMover={() => {}}
        aoSoltar={(v) => sessao.mudarCometa(c.id, { raio: t1(v) })} />
      <Deslizador id="cometa-plano" nome={tc.plano} texto={tc.graus(c.orbita.plano)} valor={c.orbita.plano} faixa={[0, 180]} aoMover={() => {}}
        aoSoltar={(v) => sessao.mudarCometa(c.id, { orbita: { ...c.orbita, plano: Math.round(v) } })} />
      <p class="ajuda">{tc.planoAjuda}</p>
      <dl>
        <dt>{tc.volta}</dt><dd>{t.periodo(anoDe(trajeto.distancia, medidasDoHospedeiro(s.estrela, hospedeiroValido(s.estrela, c.em))[0]))}</dd>
        <dt>{tc.cauda}</dt><dd data-cauda={c.periastro < cauda ? 'sim' : 'nao'}>{c.periastro < cauda ? tc.caudaDesde(cauda) : tc.semCauda}</dd>
      </dl>
      {#each avisosDe(c.id) as a (a.tipo)}
        <div class="aviso" data-aviso-pequeno={a.tipo}><p>{explicarPequeno(a)}</p></div>
      {/each}
      <p class="ajuda">{tc.ajuda}</p>
      <button type="button" onclick={() => perguntar(c.nome, () => sessao.excluirCometa(c.id))}>{t.excluirPequeno}</button>
    </section>
  {/if}

  <h2>{t.estrela}</h2>
  <dl>
    {#if s.estrela.companheiras?.length}
      <dt>{t.estrelas}</dt><dd data-estrelas>{estrelasDe(s.estrela).map((q) => textos.estrela.tipos[classeDaEstrela(calcularEstrela(q))]).join(' + ')}</dd>
    {/if}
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
  <label class="marca"><input type="checkbox" checked={preferencias.zonaHabitavel}
    onchange={(ev) => mudarPreferencia('zonaHabitavel', ev.currentTarget.checked)} />{t.zona}</label>

  <h2>{t.tempo}</h2>
  <label for="momento-do-sistema">{textos.tempo.momento} <output data-momento-do-sistema={s.momento}>{textos.tempo.idade(s.momento)}</output></label>
  <input id="momento-do-sistema" type="range" min="0" max={Math.max(10, sessao.alcance)} step="10" value={s.momento} disabled={!sessao.alcance || ocupado || calculando}
    aria-valuetext={textos.tempo.idade(s.momento)} onchange={(ev) => sessao.irNoSistema(ev.currentTarget.valueAsNumber)} />
  <!-- A mesma disposição da aba Tempo do planeta. -->
  <label for="salto-do-sistema" class="salto">{textos.tempo.salto}
    <select id="salto-do-sistema" bind:value={salto}>{#each SALTOS as v (v)}<option value={v}>{textos.tempo.duracao(v)}</option>{/each}</select>
  </label>
  <button type="button" class="larga" disabled={ocupado || calculando} onclick={() => sessao.irNoSistema(s.momento + salto)}>{textos.tempo.avancar}</button>
  <p class="ajuda">{t.tempoAjuda}</p>
  {#if s.estrela.idade + s.momento / 1000 > vidaMaisCurta(s.estrela)}<p class="aviso" data-aviso="estrela">{textos.tempo.estrelaAcabou}</p>{/if}

  {#if sessao.erro}<p class="erro" role="alert">{sessao.erro}</p>{/if}
  <p class="ajuda rodape">{t.ajuda}</p>
</aside>

<dialog bind:this={exclusao} aria-labelledby="excluir-titulo">
  <h2 id="excluir-titulo">{t.excluirPergunta(excluindo?.nome ?? '')}</h2>
  <p>{t.excluirAviso}{#if excluindo?.satelites} {t.excluirComSatelites(excluindo.satelites)}{/if}</p>
  <div class="linha">
    <button type="button" onclick={() => exclusao.close()}>{t.cancelar}</button>
    <button type="button" class="principal" onclick={() => { exclusao.close(); excluindo?.excluir(); excluindo = null; }}>{t.excluir}</button>
  </div>
</dialog>

<dialog bind:this={copia} aria-labelledby="duplicar-titulo">
  <h2 id="duplicar-titulo">{t.duplicarPergunta(copiando?.nome ?? '')}</h2>
  <p>{t.duplicarAviso}{#if copiando?.satelites} {t.duplicarSemSatelites}{/if}</p>
  <div class="linha">
    <button type="button" onclick={() => { copia.close(); copiando = null; }}>{t.cancelar}</button>
    <button type="button" class="principal" onclick={duplicar}>{t.duplicar}</button>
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
  .item.lua { width: calc(100% - 22px); margin-left: 22px; min-height: 30px; font-size: 13px; }
  .rotulo.lua { min-height: 20px; font-size: 11.5px; padding: 0 6px; }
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
  .salto { align-items: center; }
</style>
