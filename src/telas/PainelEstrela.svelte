<script lang="ts">
  import type { Sessao } from '../estado/sessao.svelte';
  import { ajustarEstrela, limitesDaEstrela, SOL, type Estrela } from '../nucleo/estrela';
  import { textos } from '../textos';
  import Dado from './Dado.svelte';
  import Deslizador from './Deslizador.svelte';
  import Parecer from './Parecer.svelte';

  let { sessao, seguir }: { sessao: Sessao; seguir: () => void } = $props();
  const t = textos.estrela;

  const e = $derived(sessao.estrela), d = $derived(sessao.dados), parecer = $derived(sessao.parecerDaEstrela);
  const limites = $derived(limitesDaEstrela(e.massa, sessao.soEarthlike));
  const tipo = $derived(([[3700, 'M'], [5200, 'K'], [6000, 'G'], [7500, 'F'], [10_000, 'A'], [30_000, 'B']] as const)
    .find(([ate]) => d.temperatura < ate)?.[1] ?? 'O');

  const mover = (m: Partial<Estrela>) => { sessao.rascunhoDaEstrela = ajustarEstrela({ ...e, ...m }, sessao.soEarthlike); };
  const soltar = (m: Partial<Estrela>) => sessao.mudarEstrela(textos.acoes.estrela, { ...e, ...m });

  function limitar(sim: boolean) {
    sessao.soEarthlike = sim;
    if (sim) sessao.mudarEstrela(textos.acoes.estrela, sessao.escolhas.estrela);
  }
  function criar() {
    if (!sessao.escolhas.estrelaCriada) sessao.aplicar(textos.acoes.criarEstrela, { estrelaCriada: true });
    seguir();
  }
</script>

<label class="marca"><input type="checkbox" checked={sessao.soEarthlike} onchange={(ev) => limitar(ev.currentTarget.checked)} />{t.soEarthlike}</label>
<p class="ajuda">{t.soEarthlikeAjuda}</p>
<div class="linha">
  <button type="button" onclick={() => sessao.sortearEstrela()}><Dado />{t.sortear}</button>
  <button type="button" onclick={() => sessao.mudarEstrela(textos.acoes.sol, SOL)}>{t.sol}</button>
</div>

<Deslizador id="massa" nome={t.massa} texto={t.massas(e.massa)} valor={e.massa} faixa={limites.massa} log
  aoMover={(massa) => mover({ massa })} aoSoltar={(massa) => soltar({ massa })} />
<Deslizador id="idade" nome={t.idade} texto={t.tempo(e.idade)} valor={e.idade} faixa={limites.idade}
  aoMover={(idade) => mover({ idade })} aoSoltar={(idade) => soltar({ idade })} />
<Deslizador id="metais" nome={t.metais} texto={t.vezesOSol(e.metais)} valor={e.metais} faixa={limites.metais}
  aoMover={(metais) => mover({ metais })} aoSoltar={(metais) => soltar({ metais })} />
<p class="ajuda">{t.metaisAjuda}</p>

<button type="button" class="principal larga" onclick={criar}>{sessao.escolhas.estrelaCriada ? t.seguir : t.criar}</button>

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
