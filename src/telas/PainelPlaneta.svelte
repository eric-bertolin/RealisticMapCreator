<script lang="ts">
  import type { Sessao } from '../estado/sessao.svelte';
  import { RAIO_DA_TERRA_KM } from '../nucleo/constantes';
  import { GASES, limitesDoCorpo, mudarGas, nitrogenio, TERRA_DE_HOJE, type Corpo, type Gas } from '../nucleo/mundo';
  import { textos } from '../textos';
  import Dado from './Dado.svelte';
  import Deslizador from './Deslizador.svelte';
  import Opcoes from './Opcoes.svelte';
  import Parecer from './Parecer.svelte';

  let { sessao, seguir }: { sessao: Sessao; seguir: () => void } = $props();
  type Medida = Exclude<keyof Corpo, 'giro'>;
  const t = textos.mundo;

  const c = $derived(sessao.corpo), m = $derived(sessao.mundo), temperatura = $derived(sessao.termometro);
  const limites = $derived(limitesDoCorpo(c, sessao.dadosDoInicio, sessao.soEarthlike));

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
    if (!sessao.escolhas.corpoCriado) sessao.aplicar(textos.acoes.criarPlaneta, { corpoCriado: true });
    seguir();
  }
</script>

{#snippet controle(nome: Medida, rotulo: string, texto: string, log = false)}
  <Deslizador id={nome} nome={rotulo} {texto} valor={c[nome]} faixa={limites[nome]} {log} aoMover={mover(nome)} aoSoltar={soltar(nome)} />
{/snippet}

<label class="marca"><input type="checkbox" checked={sessao.soEarthlike} onchange={(ev) => limitar(ev.currentTarget.checked)} />{t.soEarthlike}</label>
<p class="ajuda">{t.soEarthlikeAjuda}</p>
<div class="linha">
  <button type="button" disabled={sessao.ajustandoCo2} onclick={() => sessao.sortearCorpo()}><Dado />{t.sortear}</button>
  <button type="button" onclick={() => sessao.mudarCorpo(textos.acoes.terraDeHoje, TERRA_DE_HOJE, false)}>{t.terra}</button>
</div>

<h2>{t.tamanho}</h2>
{@render controle('massa', t.massa, t.massas(c.massa), true)}
{@render controle('ferro', t.ferro, t.parte(c.ferro))}

<h2>{t.orbita}</h2>
{@render controle('distancia', t.distancia, t.ua(c.distancia), true)}
{@render controle('excentricidade', t.excentricidade, t.alongada(c.excentricidade))}
<Opcoes nome={t.giro} opcoes={[['auto', t.giros.auto], ['livre', t.giros.livre], ['travado', t.giros.travado]] as const}
  valor={c.giro} aoMudar={(giro) => void sessao.mudarCorpo(textos.acoes.corpo, { ...c, giro })} />
<p class="ajuda" data-giro={m.travada ? 'travada' : 'livre'}>{t.giroAjuda[c.giro](m.travada)}</p>
{#if !m.travada}
  {@render controle('dia', t.dia, t.duracao(c.dia), true)}
  {@render controle('inclinacao', t.inclinacao, t.grausDoEixo(c.inclinacao))}
{/if}

<h2>{t.ar}</h2>
{@render controle('pressao', t.pressao, t.bar(c.pressao), true)}
{@render controle('oxigenio', t.oxigenio, t.parteDoAr(c.oxigenio))}
{@render controle('argonio', t.argonio, t.parteDoAr(c.argonio))}
{@render controle('co2', t.co2, t.parteDoAr(c.co2), true)}
{@render controle('metano', t.metano, t.parteDoAr(c.metano), true)}
<p class="ajuda">{t.nitrogenio(nitrogenio(c))}</p>
<button type="button" class="larga" disabled={sessao.ajustandoCo2}
  onclick={() => sessao.mudarCorpo(textos.acoes.acharCo2, c, true)}>{sessao.ajustandoCo2 ? t.ajustando : t.acharCo2}</button>

<button type="button" class="principal larga" disabled={sessao.ajustandoCo2} onclick={criar}>{sessao.escolhas.corpoCriado ? t.seguir : t.criar}</button>
{#if !sessao.relevoAtual}<p class="ajuda">{t.previa}</p>{/if}

<h2>{t.dados}</h2>
<dl data-dados-do-planeta>
  <dt>{sessao.climaAtual ? t.media : t.estimada}</dt><dd data-media={temperatura?.media.toFixed(1)}>{temperatura ? t.graus(temperatura.media) : t.calculando}</dd>
  <dt>{t.frioECalor}</dt><dd>{temperatura ? t.dois(temperatura.minima, temperatura.maxima) : t.calculando}</dd>
  <dt>{t.agua}</dt><dd>{temperatura ? t.estados[sessao.agua] : t.calculando}</dd>
  <dt>{t.raio}</dt><dd>{t.km(m.raio * RAIO_DA_TERRA_KM)}</dd>
  <dt>{t.gravidade}</dt><dd>{t.g(m.gravidade)}</dd>
  <dt>{t.luz}</dt><dd>{t.massas(m.luz)}</dd>
  <dt>{t.ano}</dt><dd>{t.duracao(m.ano * 8766)}</dd>
  <dt>{t.travar}</dt><dd>{textos.estrela.tempo(m.tempoParaTravar)}</dd>
  <dt>{t.campo}</dt><dd>{t.campos[m.campo]}</dd>
</dl>

<Parecer partes={[{
  id: 'vida', titulo: t.vida, nivel: sessao.vida.nivel, resposta: t.niveisDaVida[sessao.vida.nivel],
  motivos: sessao.vida.motivos.map((x) => ({ texto: t.motivosDaVida[x.motivo], nivel: x.nivel })),
}, {
  id: 'humanos', titulo: t.humanos, nivel: sessao.humanos.nivel, resposta: t.niveisHumanos[sessao.humanos.nivel],
  motivos: sessao.humanos.motivos.map((x) => ({ texto: t.motivosHumanos[x.motivo], nivel: x.nivel })),
}]}>
  {#if sessao.incertezas.length}
    <p class="aviso" data-incerto><strong>{t.incerto}.</strong> {t.incertoAjuda} {sessao.incertezas.map((x) => t.incertezas[x]).join(', ')}.</p>
  {/if}
</Parecer>
