<script lang="ts">
  import type { Sessao } from '../estado/sessao.svelte';
  import { ESTRELAS } from '../nucleo/constantes';
  import {
    ajustarEstrela, calcularEstrela, classeDaEstrela, estrelasDe, limitesDaEstrela, LIMITES_LIVRES, massasDoTipo, SOL, tipoDaEstrelaDe, type Companheira, type Estrela, type TipoDeEstrela,
  } from '../nucleo/estrela';
  import { LETRAS } from '../nucleo/estrelas';
  import { anoDe } from '../nucleo/orbitas';
  import Opcoes from './Opcoes.svelte';
  import { metaisDaEstrela } from '../nucleo/galaxia';
  import { textos } from '../textos';
  import Dado from './Dado.svelte';
  import Deslizador from './Deslizador.svelte';
  import Parecer from './Parecer.svelte';

  let { sessao, seguir }: { sessao: Sessao; seguir: () => void } = $props();
  const t = textos.estrela;
  let primeiro: HTMLDialogElement, segundo: HTMLDialogElement;

  const e = $derived(sessao.estrela), d = $derived(sessao.dadosDaEstrela), parecer = $derived(sessao.parecerDaEstrela);
  const limites = $derived(limitesDaEstrela(e, sessao.soEarthlike, sessao.godMode));
  const livre = $derived(e.livre ?? { luz: 1, temperatura: 1 });
  const tipo = $derived(classeDaEstrela(d)), tipoDela = $derived(tipoDaEstrelaDe(e));
  const TIPOS = ['estrela', 'anaBranca', 'neutrons', 'buracoNegro'] as const;
  const opcoesDeTipo = TIPOS.map((q) => [q, t.tiposDeEstrela[q]] as const);
  /** Massa típica de cada tipo, ao trocar. */
  const TIPICA: Record<TipoDeEstrela, number> = { estrela: 1, anaBranca: 0.6, neutrons: 1.4, buracoNegro: 10 };
  const RAIO_DO_SOL_KM = 695_700;
  function mudarTipo(novo: TipoDeEstrela) {
    const { tipo: _, ...resto } = e;
    sessao.mudarEstrela(textos.acoes.estrela, { ...resto, massa: TIPICA[novo], ...(novo !== 'estrela' && { tipo: novo }) });
  }
  const companheiras = $derived(e.companheiras ?? []);
  const dadosDela = (c: Companheira) => calcularEstrela({ massa: c.massa, idade: e.idade, metais: e.metais, tipo: c.tipo });
  /** Massa do que fica dentro da órbita da companheira, mais a dela: para a volta. */
  const massaDaVolta = (qual: number) => estrelasDe(e).slice(0, qual + 1).reduce((soma, q) => soma + q.massa, 0);
  const problemasDela = (qual: number) => sessao.problemasDasEstrelas.filter((p) => p.estrela === qual);

  const mover = (m: Partial<Estrela>) => { sessao.rascunhoDaEstrela = ajustarEstrela({ ...e, ...m }, sessao.soEarthlike, sessao.godMode); };
  const soltar = (m: Partial<Estrela>) => sessao.mudarEstrela(textos.acoes.estrela, { ...e, ...m });

  function limitar(sim: boolean) {
    sessao.soEarthlike = sim;
    if (sim) sessao.mudarEstrela(textos.acoes.estrela, sessao.sistema.estrela);
  }
  function criar() {
    sessao.criarEstrela();
    seguir();
  }

  const bloqueada = $derived(sessao.estrelaBloqueada);
  const nomes = (comHistoria: boolean) => sessao.criados.filter((p) => !comHistoria || p.fotos.length > 0).map((p) => p.nome).join(', ');
</script>

{#if bloqueada}
  <div class="aviso" data-aviso="bloqueada">
    <p>{t.bloqueada}</p>
    <button type="button" onclick={() => primeiro.showModal()}>{t.desbloquear}</button>
  </div>
{:else if sessao.criados.length}
  <div class="aviso" data-aviso="liberada">
    <p>{t.liberada}</p>
    <button type="button" onclick={() => (sessao.desbloqueada = false)}>{t.bloquear}</button>
  </div>
{/if}

<label class="marca"><input type="checkbox" checked={sessao.soEarthlike} disabled={bloqueada} onchange={(ev) => limitar(ev.currentTarget.checked)} />{t.soEarthlike}</label>
<p class="ajuda">{t.soEarthlikeAjuda}</p>
<div class="linha">
  <button type="button" disabled={bloqueada} onclick={() => sessao.sortearEstrela()}><Dado />{t.sortear}</button>
  <button type="button" disabled={bloqueada} onclick={() => sessao.mudarEstrela(textos.acoes.sol, SOL)}>{t.sol}</button>
</div>

<Opcoes nome={t.tipo} opcoes={opcoesDeTipo} valor={tipoDela} parado={bloqueada} aoMudar={(v) => { if (!bloqueada) mudarTipo(v); }} />
<p class="ajuda">{t.tiposDeEstrelaAjuda[tipoDela]}</p>

<Deslizador id="massa" nome={t.massa} texto={t.massas(e.massa)} valor={e.massa} faixa={limites.massa} log parado={bloqueada}
  aoMover={(massa) => mover({ massa })} aoSoltar={(massa) => soltar({ massa })} />
<Deslizador id="idade" nome={t.idade} texto={t.tempo(e.idade)} valor={e.idade} faixa={limites.idade} parado={bloqueada}
  aoMover={(idade) => mover({ idade })} aoSoltar={(idade) => soltar({ idade })} />
<Deslizador id="metais" nome={t.metais} texto={t.vezesOSol(e.metais)} valor={e.metais} faixa={limites.metais} parado={bloqueada}
  aoMover={(metais) => mover({ metais })} aoSoltar={(metais) => soltar({ metais })} />
<p class="ajuda">{t.metaisAjuda}</p>
{#if sessao.godMode && tipoDela === 'estrela'}
  <Deslizador id="luz-livre" nome={t.luzLivre} texto={t.livre(livre.luz)} valor={livre.luz} faixa={LIMITES_LIVRES.luz} log parado={bloqueada}
    aoMover={(luz) => mover({ livre: { ...livre, luz } })} aoSoltar={(luz) => soltar({ livre: { ...livre, luz } })} />
  <Deslizador id="temperatura-livre" nome={t.temperaturaLivre} texto={t.livre(livre.temperatura)} valor={livre.temperatura} faixa={LIMITES_LIVRES.temperatura} log parado={bloqueada}
    aoMover={(temperatura) => mover({ livre: { ...livre, temperatura } })} aoSoltar={(temperatura) => soltar({ livre: { ...livre, temperatura } })} />
  <p class="ajuda">{t.livreAjuda}</p>
{/if}
{#if e.livre}
  <div class="aviso" data-aviso="livre">
    <p>{t.comLivre}</p>
    {#if !bloqueada}<button type="button" onclick={() => { const { livre: _, ...resto } = e; sessao.mudarEstrela(textos.acoes.estrela, resto); }}>{t.voltarAoCalculado}</button>{/if}
  </div>
{/if}
{#snippet dadosDoResto(dados: ReturnType<typeof calcularEstrela>)}
  {#if dados.tipo === 'anaBranca'}
    <dt>{t.origem}</dt><dd>{t.massas(dados.origem ?? 0)}</dd>
    <dt>{t.esfria}</dt><dd>{t.tempo(dados.resfriamento ?? 0)}</dd>
  {/if}
  {#if dados.tipo === 'buracoNegro'}<dt>{t.ultimaOrbita}</dt><dd>{t.km(dados.borda * RAIO_DO_SOL_KM)}</dd>{/if}
{/snippet}
{#if sessao.metaisEstranhos && sessao.galaxia}
  {@const esperado = metaisDaEstrela(sessao.galaxia.galaxia, sessao.sistema.lugar)}
  <div class="aviso" data-aviso="metais">
    <p>{t.metaisEstranhos[sessao.metaisEstranhos](t.vezesOSol(esperado))}</p>
    {#if !bloqueada}<button type="button" onclick={() => soltar({ metais: esperado })}>{t.usarEsperado}</button>{/if}
  </div>
{/if}

<h2>{t.outras}</h2>
<p class="ajuda">{t.outrasAjuda}</p>
{#each companheiras as c, i (i)}
  {@const qual = (i + 1) as 1 | 2}
  {@const letra = LETRAS[qual]}
  {@const dela = dadosDela(c)}
  <section class="companheira" data-companheira={letra}>
    <h3>{t.nomeDaEstrela(letra)}</h3>
    <Opcoes nome={t.tipo} opcoes={opcoesDeTipo} valor={c.tipo} parado={bloqueada} aoMudar={(v) => { if (!bloqueada) sessao.mudarCompanheira(qual, { tipo: v, massa: TIPICA[v] }); }} />
    <Deslizador id={`massa-${letra}`} nome={t.massa} texto={t.massas(c.massa)} valor={c.massa} faixa={massasDoTipo(c.tipo, e.idade)} log parado={bloqueada}
      aoMover={(massa) => sessao.mudarCompanheira(qual, { massa }, true)} aoSoltar={(massa) => sessao.mudarCompanheira(qual, { massa })} />
    <Deslizador id={`distancia-${letra}`} nome={t.distanciaDela(qual)} texto={textos.mundo.ua(c.distancia)} valor={c.distancia}
      faixa={[ESTRELAS.distanciaMinima, ESTRELAS.distanciaMaxima]} log parado={bloqueada}
      aoMover={(distancia) => sessao.mudarCompanheira(qual, { distancia }, true)} aoSoltar={(distancia) => sessao.mudarCompanheira(qual, { distancia })} />
    <Deslizador id={`alongamento-${letra}`} nome={t.alongamento} texto={textos.mundo.alongada(c.excentricidade)} valor={c.excentricidade} faixa={[0, ESTRELAS.excentricidadeMaxima]} parado={bloqueada}
      aoMover={(excentricidade) => sessao.mudarCompanheira(qual, { excentricidade }, true)} aoSoltar={(excentricidade) => sessao.mudarCompanheira(qual, { excentricidade })} />
    {#each problemasDela(qual) as p (p.tipo)}
      <div class="aviso" data-aviso-estrelas={p.tipo}>
        <p>{t.problemasDasEstrelas[p.tipo](letra)}</p>
        {#if p.nivel === 'grave' && !bloqueada && sessao.distanciaDaCompanheira(qual) !== null}
          <button type="button" onclick={() => sessao.corrigirCompanheira(qual)}>{t.corrigir}</button>
        {/if}
      </div>
    {/each}
    <dl data-dados-da-companheira={letra}>
      <dt>{t.tipo}</dt><dd>{t.tipos[classeDaEstrela(dela)]}</dd>
      {#if dela.luminosidade}<dt>{t.brilho}</dt><dd>{t.massas(dela.luminosidade)}</dd>{/if}
      {@render dadosDoResto(dela)}
      <dt>{t.volta}</dt><dd>{textos.sistema.periodo(anoDe(c.distancia, massaDaVolta(qual)))}</dd>
    </dl>
    <button type="button" disabled={bloqueada} onclick={() => sessao.excluirCompanheira(qual)}>{t.excluir}</button>
  </section>
{/each}
{#if companheiras.length < 2}
  <button type="button" class="larga" disabled={bloqueada} onclick={() => sessao.adicionarCompanheira()}>{t.adicionar}</button>
{/if}

<button type="button" class="principal larga" onclick={criar}>{sessao.sistema.estrelaCriada ? t.seguir : t.criar}</button>

<h2>{t.dados}</h2>
<dl data-dados-da-estrela>
  <dt>{t.tipo}</dt><dd>{t.tipos[tipo]}</dd>
  {#if d.tipo === 'estrela' || d.tipo === 'anaBranca'}
    <dt>{t.temperatura}</dt><dd>{t.kelvin(d.temperatura)}</dd>
    <dt>{t.brilho}</dt><dd>{t.massas(d.luminosidade)}</dd>
  {/if}
  {#if d.tipo === 'estrela'}<dt>{t.raio}</dt><dd>{t.massas(d.raio)}</dd>{:else}<dt>{t.raio}</dt><dd>{t.km(d.raio * RAIO_DO_SOL_KM)}</dd>{/if}
  {#if d.tipo === 'estrela'}<dt>{t.vida}</dt><dd>{t.tempo(d.vida)}</dd>{/if}
  {@render dadosDoResto(d)}
  <dt>{t.zona}</dt><dd>{d.luminosidade ? t.entre(d.zona.interna, d.zona.externa) : t.semZona}</dd>
  {#if d.tipo === 'estrela'}<dt>{t.erupcoes}</dt><dd>{t.niveis[d.erupcoes]}</dd>{/if}
</dl>

<Parecer partes={[{
  id: 'estrela', nivel: !parecer.permite ? 'grave' : parecer.cada.some((p) => p.motivos.length) ? 'aviso' : 'bom', resposta: parecer.permite ? t.permite : t.naoPermite,
  // Com mais de uma estrela, cada motivo diz de qual é. Se alguma permite, o que as outras impedem vira só aviso.
  motivos: parecer.cada.flatMap((p, i) => p.motivos.map((m) => ({
    texto: parecer.cada.length > 1 ? `${t.nomeDaEstrela(LETRAS[i]!)}: ${t.motivos[m.motivo]}` : t.motivos[m.motivo],
    nivel: m.impede && !parecer.permite ? 'grave' as const : 'aviso' as const,
  }))),
}]} />

<dialog bind:this={primeiro} aria-labelledby="estrela-1">
  <h2 id="estrela-1">{t.primeiro}</h2>
  <p>{t.primeiroTexto(nomes(false))}</p>
  <div class="linha">
    <button type="button" onclick={() => primeiro.close()}>{t.cancelar}</button>
    <button type="button" class="principal" onclick={() => { primeiro.close(); segundo.showModal(); }}>{t.continuar}</button>
  </div>
</dialog>
<dialog bind:this={segundo} aria-labelledby="estrela-2">
  <h2 id="estrela-2">{t.segundo}</h2>
  <p>{t.segundoTexto(nomes(true))}</p>
  <div class="linha">
    <button type="button" onclick={() => segundo.close()}>{t.cancelar}</button>
    <button type="button" class="principal" onclick={() => { segundo.close(); void sessao.desbloquearEstrela(); }}>{t.confirmar}</button>
  </div>
</dialog>

<style>
  .companheira { border: 1px solid var(--borda); border-radius: 8px; margin: 8px 0; padding: 2px 12px 10px; }
  .companheira h3 { margin: 10px 0 0; font-size: 14px; font-weight: 600; }
</style>
