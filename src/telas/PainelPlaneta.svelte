<script lang="ts">
  import type { Sessao } from '../estado/sessao.svelte';
  import { aneisIniciais, classeDoGasoso, limiteDosAneis, periodoDoSatelite, redondo, ventosDoGasoso, type Aneis, type TipoDeCorpo } from '../nucleo/astros';
  import { ANEL, ORBITA, PLANETA, RAIO_DA_TERRA_KM } from '../nucleo/constantes';
  import { hospedeiros } from '../nucleo/estrelas';
  import type { Orbita } from '../nucleo/orbitas';
  import { GASES, limitesDoCorpo, mudarGas, nitrogenio, raioDoCorpo, TERRA_DE_HOJE, type Corpo, type Gas } from '../nucleo/mundo';
  import { textos } from '../textos';
  import Dado from './Dado.svelte';
  import Deslizador from './Deslizador.svelte';
  import Opcoes from './Opcoes.svelte';
  import Parecer from './Parecer.svelte';
  import { explicarProblema } from './problemas';

  /** `criarInstavel`: o planeta foi criado assim mesmo, e a gravidade decide o resto. `abrir` mostra outro planeta ou satélite. */
  let { sessao, seguir, criarInstavel, abrir, criarSatelite }: {
    sessao: Sessao; seguir: () => void; criarInstavel: () => void; abrir: (id: string) => void; criarSatelite: () => void;
  } = $props();
  let instavel: HTMLDialogElement;
  type Medida = Exclude<keyof Corpo, 'giro' | 'tipo' | 'em'>;
  const t = textos.mundo, ts = textos.sistema;

  const c = $derived(sessao.corpo), m = $derived(sessao.mundo), temperatura = $derived(sessao.termometro);
  const tipo = $derived(sessao.tipo), rochoso = $derived(tipo === 'rochoso'), centro = $derived(sessao.centro);
  const limites = $derived(limitesDoCorpo(c, sessao.dadosDoInicio, sessao.soEarthlike, sessao.faixaDoSatelite, sessao.godMode));
  const tipos = $derived<TipoDeCorpo[]>(centro ? ['rochoso', 'anao'] : ['rochoso', 'gasoso', 'anao']);
  const nomesDosTipos = $derived(centro ? t.tiposDeSatelite : t.tipos);
  /** Raio do planeta, em UA, para mostrar a distância de um satélite. */
  const raioDoCentro = $derived(centro ? raioDoCorpo(centro.corpo) * ORBITA.raioDaTerra : 1);
  const modelo = $derived<Corpo>(tipo === 'gasoso' ? { ...TERRA_DE_HOJE, tipo, massa: 317.8, dia: 9.93, inclinacao: 3.1, oxigenio: 0, argonio: 0 }
    : tipo === 'anao' && centro ? { ...TERRA_DE_HOJE, tipo, massa: 0.0123, gelo: 0, ferro: 0, inclinacao: 0, pressao: PLANETA.pressaoMinima, oxigenio: 0, argonio: 0 }
    : tipo === 'anao' ? { ...TERRA_DE_HOJE, tipo, massa: 0.0022, gelo: 0.6, ferro: 0, dia: 153, inclinacao: 20, pressao: PLANETA.pressaoMinima, oxigenio: 0, argonio: 0 }
    : TERRA_DE_HOJE);
  const nomeDoModelo = $derived(tipo === 'anao' && centro ? t.modelos.lua : t.modelos[tipo]);
  /** Um satélite fica onde está: o modelo só traz o tamanho e o giro. */
  const usarModelo = () => sessao.mudarCorpo(textos.acoes.terraDeHoje, centro ? { ...modelo, distancia: c.distancia, excentricidade: modelo.excentricidade } : modelo, false);

  const mudar = (nome: Medida, valor: number): Corpo =>
    (GASES as readonly string[]).includes(nome) ? mudarGas(c, nome as Gas, valor) : { ...c, [nome]: valor };
  const mover = (nome: Medida) => (v: number) => { sessao.rascunhoDoCorpo = mudar(nome, v); };
  // Quem mexe no próprio CO₂ quer aquele valor, então a busca não o muda.
  const soltar = (nome: Medida) => (v: number) => {
    void sessao.mudarCorpo(textos.acoes.corpo, mudar(nome, v), sessao.soEarthlike && nome !== 'co2');
  };

  function limitar(sim: boolean) {
    sessao.soEarthlike = sim;
    if (sim) void sessao.mudarCorpo(textos.acoes.corpo, sessao.escolhas.corpo);
  }
  function criar() {
    if (!sessao.escolhas.corpoCriado) {
      if (sessao.problemasDoPlaneta.some((p) => p.nivel === 'grave')) { instavel.showModal(); return; }
      confirmar();
    }
    seguir();
  }
  const confirmar = () => sessao.aplicar(textos.acoes.criarPlaneta, { corpoCriado: true });

  const aneis = $derived(sessao.escolhas.aneis), limiteDeRoche = $derived(aneis ? limiteDosAneis(m.densidade, aneis.gelo) : 0);
  const mudarAnel = (nome: keyof Aneis) => (v: number) => {
    if (!aneis) return;
    const novo = { ...aneis, [nome]: Number(v.toFixed(nome === 'interno' || nome === 'externo' ? 2 : 3)) };
    if (novo.interno > novo.externo - 0.05) { if (nome === 'interno') novo.interno = novo.externo - 0.05; else novo.externo = novo.interno + 0.05; }
    sessao.mudarAneis(novo);
  };
  const gasoso = $derived(tipo === 'gasoso' ? { classe: classeDoGasoso(m.equilibrio, c.massa), ...ventosDoGasoso(m.raio, m.giro, m.equilibrio) } : null);

  const orbita = $derived(sessao.orbita), lugar = $derived(sessao.problemasDoPlaneta.length ? sessao.lugarEstavel(sessao.escolhas.id, true) : null);
  const nomeDe = (id: string) => sessao.sistema.planetas.find((p) => p.id === id)?.nome ?? '';
  const explicar = (p: (typeof sessao.problemasDoPlaneta)[number]) => explicarProblema(p, nomeDe);
</script>

{#snippet controle(nome: Medida, rotulo: string, texto: string, log = false)}
  <Deslizador id={nome} nome={rotulo} {texto} valor={c[nome] ?? 0} faixa={limites[nome]} {log} aoMover={mover(nome)} aoSoltar={soltar(nome)} />
{/snippet}
{#snippet anel(nome: keyof Aneis, rotulo: string, texto: string, faixa: readonly [number, number])}
  <Deslizador id={`anel-${nome}`} nome={rotulo} {texto} valor={aneis![nome]} {faixa} aoMover={() => {}} aoSoltar={mudarAnel(nome)} />
{/snippet}
{#snippet angulo(nome: keyof Orbita, rotulo: string, maior: number)}
  <Deslizador id={nome} nome={rotulo} texto={t.angulo(orbita[nome])} valor={orbita[nome]} faixa={[0, maior]}
    aoMover={(v) => { sessao.rascunhoDaOrbita = { ...orbita, [nome]: v }; }}
    aoSoltar={(v) => { sessao.rascunhoDaOrbita = null; sessao.aplicar(textos.acoes.orbita, { orbita: { ...sessao.escolhas.orbita, [nome]: v } }); }} />
{/snippet}

{#if centro}
  <p class="ajuda" data-satelite-de={centro.nome}>{t.sateliteDe(centro.nome)}.
    <button type="button" class="link" onclick={() => abrir(centro.id)}>{t.verPlaneta(centro.nome)}</button></p>
{/if}
{#if !sessao.escolhas.corpoCriado}
  <Opcoes nome={t.tipo} opcoes={tipos.map((x) => [x, nomesDosTipos[x]] as const)} valor={tipo} aoMudar={(x) => sessao.mudarTipo(x)} />
  <p class="ajuda" data-tipo={tipo}>{(centro ? t.tipoAjudaDeSatelite : t.tipoAjuda)[tipo]}</p>
{:else}
  <p class="ajuda" data-tipo={tipo}>{t.tipoFixo(nomesDosTipos[tipo])}</p>
{/if}
{#if rochoso}
  <label class="marca"><input type="checkbox" checked={sessao.soEarthlike} onchange={(ev) => limitar(ev.currentTarget.checked)} />{t.soEarthlike}</label>
  <p class="ajuda">{t.soEarthlikeAjuda}</p>
{/if}
<div class="linha">
  <button type="button" disabled={sessao.ajustandoCo2} onclick={() => sessao.sortearCorpo()}><Dado />{t.sortear}</button>
  <button type="button" onclick={usarModelo}>{nomeDoModelo}</button>
</div>

<h2>{t.tamanho}</h2>
{@render controle('massa', t.massa, t.massas(c.massa), true)}
{#if rochoso}{@render controle('ferro', t.ferro, t.parte(c.ferro))}
{:else if tipo === 'anao'}{@render controle('gelo', t.gelo, t.parteDeGelo(c.gelo ?? 0))}{/if}

<h2>{t.orbita}</h2>
{#if !centro && hospedeiros(sessao.estrela).length > 1}
  <Opcoes nome={t.emVolta} opcoes={hospedeiros(sessao.estrela).map((h) => [h, t.hospedeiros[h]] as const)} valor={sessao.emDoAberto}
    aoMudar={(v) => sessao.mudarHospedeiro(v)} />
  <p class="ajuda">{t.emVoltaAjuda}</p>
{/if}
{#if centro}
  {@render controle('distancia', t.distanciaDoPlaneta, t.kmERaios((c.distancia / ORBITA.raioDaTerra) * RAIO_DA_TERRA_KM, c.distancia / raioDoCentro), true)}
{:else}
  {@render controle('distancia', t.distancia, t.ua(c.distancia), true)}
{/if}
{@render controle('excentricidade', t.excentricidade, t.alongada(c.excentricidade))}
{#if sessao.problemasDoPlaneta.length}
  <div class="aviso" class:grave={sessao.problemasDoPlaneta[0]!.nivel === 'grave'} data-aviso="orbita">
    {#each sessao.problemasDoPlaneta as p (p.tipo + p.ids.join())}<p>{explicar(p)}</p>{/each}
    {#if lugar === null}<p>{ts.semLugar}</p>
    {:else}<button type="button" onclick={() => sessao.corrigir(sessao.escolhas.id, true)}>{ts.corrigir} {ts.mover(sessao.escolhas.nome, lugar)}</button>{/if}
  </div>
{/if}
<details>
  <summary>{t.lugar}</summary>
  <p class="ajuda">{t.lugarAjuda}</p>
  {@render angulo('posicao', t.posicao, 360)}
  {@render angulo('periastro', t.periastro, 360)}
  {@render angulo('plano', t.plano, 45)}
  {@render angulo('no', t.no, 360)}
</details>
<Opcoes nome={t.giro} opcoes={[['auto', t.giros.auto], ['livre', t.giros.livre], ['travado', t.giros.travado]] as const}
  valor={c.giro} aoMudar={(giro) => void sessao.mudarCorpo(textos.acoes.corpo, { ...c, giro })} />
<p class="ajuda" data-giro={m.travada ? 'travada' : 'livre'}>{t.giroAjuda[c.giro](m.travada, !!centro)}</p>
{#if !m.travada}
  {@render controle('dia', t.dia, t.duracao(c.dia), true)}
{/if}
{#if !m.faceParaEstrela}
  {@render controle('inclinacao', t.inclinacao, t.grausDoEixo(c.inclinacao))}
{/if}

{#if rochoso}
  <h2>{t.ar}</h2>
  {@render controle('pressao', t.pressao, t.bar(c.pressao), true)}
  {@render controle('oxigenio', t.oxigenio, t.parteDoAr(c.oxigenio))}
  {@render controle('argonio', t.argonio, t.parteDoAr(c.argonio))}
  {@render controle('co2', t.co2, t.parteDoAr(c.co2), true)}
  {@render controle('metano', t.metano, t.parteDoAr(c.metano), true)}
  <p class="ajuda">{t.nitrogenio(nitrogenio(c))}</p>
  <button type="button" class="larga" disabled={sessao.ajustandoCo2}
    onclick={() => sessao.mudarCorpo(textos.acoes.acharCo2, c, true)}>{sessao.ajustandoCo2 ? t.ajustando : t.acharCo2}</button>
{/if}

{#if !sessao.escolhas.corpoCriado || rochoso}
  <button type="button" class="principal larga" disabled={sessao.ajustandoCo2} onclick={criar}>
    {sessao.escolhas.corpoCriado ? t.seguir : centro ? t.criarSatelite : t.criar}</button>
{/if}
{#if rochoso && !sessao.relevoAtual}<p class="ajuda">{t.previa}</p>{/if}

<h2>{t.dados}</h2>
<dl data-dados-do-planeta>
  {#if rochoso}
    <dt>{sessao.climaAtual ? t.media : t.estimada}</dt><dd data-media={temperatura?.media.toFixed(1)}>{temperatura ? t.graus(temperatura.media) : t.calculando}</dd>
    <dt>{t.frioECalor}</dt><dd>{temperatura ? t.dois(temperatura.minima, temperatura.maxima) : t.calculando}</dd>
    <dt>{t.agua}</dt><dd>{temperatura ? t.estados[sessao.agua] : t.calculando}</dd>
  {:else}
    <dt>{t.equilibrio}</dt><dd data-equilibrio={m.equilibrio.toFixed(0)}>{t.kelvin(m.equilibrio)}</dd>
  {/if}
  {#if gasoso}
    <dt>{t.aparencia}</dt><dd data-classe={gasoso.classe}>{t.classes[gasoso.classe]}</dd>
    <dt>{t.faixas}</dt><dd data-faixas={gasoso.faixas.toFixed(1)}>{t.quantasFaixas(gasoso.faixas)}</dd>
    <dt>{t.vento}</dt><dd>{t.ms(gasoso.vento)}</dd>
  {/if}
  <dt>{t.raio}</dt><dd>{t.km(m.raio * RAIO_DA_TERRA_KM)}</dd>
  {#if tipo === 'anao'}<dt>{t.forma}</dt><dd data-forma={redondo(m.raio * RAIO_DA_TERRA_KM, c.gelo ?? 0) ? 'redondo' : 'irregular'}>
    {t.formas[redondo(m.raio * RAIO_DA_TERRA_KM, c.gelo ?? 0) ? 'redondo' : 'irregular']}</dd>{/if}
  <dt>{t.gravidade}</dt><dd>{t.g(m.gravidade)}</dd>
  {#if !rochoso}<dt>{t.densidade}</dt><dd>{t.gcm3(m.densidade)}</dd>{/if}
  <dt>{t.luz}</dt><dd>{t.massas(m.luz)}</dd>
  <dt>{t.ano}</dt><dd>{t.duracao(m.ano * 8766)}</dd>
  {#if centro}
    <dt>{t.volta}</dt><dd>{t.duracao(periodoDoSatelite(centro.corpo.massa, c.distancia))}</dd>
    <dt>{t.mare}</dt><dd data-mare={m.mare.toPrecision(3)}>{t.wm2(m.mare)}</dd>
  {/if}
  {#if sessao.mares}<dt>{t.mares}</dt><dd data-mares={sessao.mares.total.toFixed(2)}>{t.metros(sessao.mares.total)}</dd>{/if}
  <dt>{t.travar}</dt><dd>{textos.estrela.tempo(m.tempoParaTravar)}</dd>
  <dt>{t.campo}</dt><dd>{t.campos[m.campo]}</dd>
</dl>
{#if !rochoso}<p class="ajuda">{t.semClima}</p>{/if}
{#if sessao.mares && sessao.mares.total >= 0.01}<p class="ajuda" data-partes-da-mare>{t.partesDaMare(sessao.mares.partes)}. {t.maresAjuda}</p>{/if}

<Parecer partes={[{
  id: 'vida', titulo: t.vida, nivel: sessao.vida.nivel, resposta: sessao.escolhas.vidaForcada ? t.vidaForcada : t.niveisDaVida[sessao.vida.nivel],
  motivos: sessao.vida.motivos.map((x) => ({ texto: t.motivosDaVida[x.motivo], nivel: x.nivel })),
}, {
  id: 'humanos', titulo: t.humanos, nivel: sessao.humanos.nivel, resposta: t.niveisHumanos[sessao.humanos.nivel],
  motivos: sessao.humanos.motivos.map((x) => ({ texto: t.motivosHumanos[x.motivo], nivel: x.nivel })),
}]}>
  {#if sessao.godMode}
    <label class="marca"><input type="checkbox" checked={sessao.escolhas.vidaForcada} onchange={(ev) => sessao.forcarVida(ev.currentTarget.checked)} />{t.forcarVida}</label>
    <p class="ajuda">{t.forcarVidaAjuda}</p>
  {:else if sessao.escolhas.vidaForcada}
    <p class="aviso" data-aviso="vida-forcada">{t.comVidaForcada}</p>
    <button type="button" onclick={() => sessao.forcarVida(false)}>{t.voltarAVidaCalculada}</button>
  {/if}
  {#if sessao.incertezas.length}
    <p class="aviso" data-incerto><strong>{t.incerto}.</strong> {t.incertoAjuda} {sessao.incertezas.map((x) => t.incertezas[x]).join(', ')}.</p>
  {/if}
</Parecer>

{#if !centro}
  <h2>{ts.satelites}</h2>
  {#if !sessao.escolhas.corpoCriado}<p class="ajuda">{ts.sateliteAjuda}</p>
  {:else}
    {#if !sessao.satelites.length}<p class="ajuda">{ts.semSatelites}</p>{/if}
    <ul class="satelites" data-satelites={sessao.satelites.filter((l) => l.corpoCriado).length}>
      {#each sessao.satelites as l (l.id)}
        <li><button type="button" class="item" onclick={() => abrir(l.id)}>{l.corpoCriado ? l.nome : ts.continuarSatelite}</button></li>
      {/each}
    </ul>
    {#if !sessao.satelites.some((l) => !l.corpoCriado)}
      <button type="button" class="larga" onclick={criarSatelite}>{ts.adicionarSatelite}</button>
    {/if}
    {#each sessao.problemasDosSatelites as p (p.tipo + p.ids.join())}
      <div class="aviso" class:grave={p.nivel === 'grave'} data-aviso="satelite">
        <p>{explicarProblema(p, nomeDe)}</p>
      </div>
    {/each}

    <h3>{ts.aneis}</h3>
    {#if !aneis}
      <button type="button" class="larga" onclick={() => sessao.mudarAneis(aneisIniciais(m.densidade))}>{ts.adicionarAneis}</button>
    {:else}
      {@render anel('interno', ts.interno, ts.raios(aneis.interno), [ANEL.internoMinimo, ANEL.externoMaximo])}
      {@render anel('externo', ts.externo, ts.raios(aneis.externo), [ANEL.internoMinimo, ANEL.externoMaximo])}
      {@render anel('gelo', t.gelo, t.parteDeGelo(aneis.gelo), [0, 1])}
      {@render anel('densidade', ts.densidadeDoAnel, ts.parteVisivel(aneis.densidade), [0.05, 1])}
      {#if aneis.externo > limiteDeRoche}<p class="aviso" data-aviso="aneis">{ts.foraDeRoche(limiteDeRoche)}</p>{/if}
      <p class="ajuda">{ts.aneisAjuda}</p>
      <button type="button" class="larga" onclick={() => sessao.mudarAneis(null)}>{ts.tirarAneis}</button>
    {/if}
  {/if}
{/if}

<dialog bind:this={instavel} aria-labelledby="instavel-titulo">
  <h2 id="instavel-titulo">{ts.instavel}</h2>
  {#each sessao.problemasDoPlaneta as p (p.tipo + p.ids.join())}<p>{explicar(p)}</p>{/each}
  <p>{ts.instavelTexto}</p>
  <div class="linha botoes">
    <button type="button" onclick={() => instavel.close()}>{ts.voltar}</button>
    <button type="button" onclick={() => { instavel.close(); confirmar(); criarInstavel(); }}>{ts.criarAssim}</button>
    {#if lugar !== null}
      <button type="button" class="principal" onclick={async () => { instavel.close(); await sessao.corrigir(sessao.escolhas.id, true); }}>{ts.corrigir.replace(':', '')}</button>
    {/if}
  </div>
</dialog>

<style>
  details { margin-top: 12px; }
  summary { cursor: pointer; color: var(--texto-fraco); }
  .aviso.grave { background: #2c1512; border-color: var(--erro); }
  .aviso button { height: auto; padding: 6px 10px; text-align: left; }
  .botoes { flex-wrap: wrap; }
  h3 { margin: 14px 0 4px; font-size: 14px; }
  .satelites { margin: 0 0 6px; padding: 0; list-style: none; }
  .item { width: 100%; margin: 3px 0; text-align: left; }
  .link { height: auto; min-height: 0; padding: 0; border: 0; background: none; color: var(--destaque); text-decoration: underline; }
</style>
