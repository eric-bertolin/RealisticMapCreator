<script lang="ts">
  import type { Sessao } from '../estado/sessao.svelte';
  import { ajustarEstrela, limitesDaEstrela, SOL, tipoDaEstrela, type Estrela } from '../nucleo/estrela';
  import { metaisDaEstrela } from '../nucleo/galaxia';
  import { textos } from '../textos';
  import Dado from './Dado.svelte';
  import Deslizador from './Deslizador.svelte';
  import Parecer from './Parecer.svelte';

  let { sessao, seguir }: { sessao: Sessao; seguir: () => void } = $props();
  const t = textos.estrela;
  let primeiro: HTMLDialogElement, segundo: HTMLDialogElement;

  const e = $derived(sessao.estrela), d = $derived(sessao.dadosDaEstrela), parecer = $derived(sessao.parecerDaEstrela);
  const limites = $derived(limitesDaEstrela(e.massa, sessao.soEarthlike));
  const tipo = $derived(tipoDaEstrela(d.temperatura));

  const mover = (m: Partial<Estrela>) => { sessao.rascunhoDaEstrela = ajustarEstrela({ ...e, ...m }, sessao.soEarthlike); };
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

<Deslizador id="massa" nome={t.massa} texto={t.massas(e.massa)} valor={e.massa} faixa={limites.massa} log parado={bloqueada}
  aoMover={(massa) => mover({ massa })} aoSoltar={(massa) => soltar({ massa })} />
<Deslizador id="idade" nome={t.idade} texto={t.tempo(e.idade)} valor={e.idade} faixa={limites.idade} parado={bloqueada}
  aoMover={(idade) => mover({ idade })} aoSoltar={(idade) => soltar({ idade })} />
<Deslizador id="metais" nome={t.metais} texto={t.vezesOSol(e.metais)} valor={e.metais} faixa={limites.metais} parado={bloqueada}
  aoMover={(metais) => mover({ metais })} aoSoltar={(metais) => soltar({ metais })} />
<p class="ajuda">{t.metaisAjuda}</p>
{#if sessao.metaisEstranhos && sessao.galaxia}
  {@const esperado = metaisDaEstrela(sessao.galaxia.galaxia, sessao.sistema.lugar)}
  <div class="aviso" data-aviso="metais">
    <p>{t.metaisEstranhos[sessao.metaisEstranhos](t.vezesOSol(esperado))}</p>
    {#if !bloqueada}<button type="button" onclick={() => soltar({ metais: esperado })}>{t.usarEsperado}</button>{/if}
  </div>
{/if}

<button type="button" class="principal larga" onclick={criar}>{sessao.sistema.estrelaCriada ? t.seguir : t.criar}</button>

<h2>{t.dados}</h2>
<dl data-dados-da-estrela>
  <dt>{t.tipo}</dt><dd>{t.tipos[tipo]}</dd>
  <dt>{t.temperatura}</dt><dd>{t.kelvin(d.temperatura)}</dd>
  <dt>{t.brilho}</dt><dd>{t.massas(d.luminosidade)}</dd>
  <dt>{t.raio}</dt><dd>{t.massas(d.raio)}</dd>
  <dt>{t.vida}</dt><dd>{t.tempo(d.vida)}</dd>
  <dt>{t.zona}</dt><dd>{t.entre(d.zona.interna, d.zona.externa)}</dd>
  <dt>{t.erupcoes}</dt><dd>{t.niveis[d.erupcoes]}</dd>
</dl>

<Parecer partes={[{
  id: 'estrela', nivel: !parecer.permite ? 'grave' : parecer.motivos.length ? 'aviso' : 'bom', resposta: parecer.permite ? t.permite : t.naoPermite,
  motivos: parecer.motivos.map((m) => ({ texto: t.motivos[m.motivo], nivel: m.impede ? 'grave' : 'aviso' })),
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
