<script lang="ts">
  import { espacoUsado } from '../armazenamento/banco';
  import {
    IDIOMAS, mudarGodMode, mudarPreferencia, preferencias, QUALIDADES, SISTEMAS_DE_UNIDADES, VELOCIDADES_INICIAIS,
  } from '../estado/preferencias.svelte';
  import { LARGURAS_DA_EXPORTACAO, MAIOR_LARGURA_DOS_NUMEROS } from '../nucleo/exportacao';
  import { textos } from '../textos';

  /** Dentro do jogo: a exportação do planeta aberto. `exportar` só existe com um planeta aberto. */
  let { exportar, podeExportar = false, exportando = null }: {
    exportar?: (largura: number) => Promise<void>; podeExportar?: boolean; exportando?: number | null;
  } = $props();

  const t = textos.ajustes, x = textos.exportacao, g = textos.deus;
  let janela: HTMLDialogElement;
  let dados = $state.raw<{ bytes: number; protegido: boolean } | null>(null);
  let largura = $state<number>(1024);

  async function abrir() {
    dados = await espacoUsado();
    janela.showModal();
  }
</script>

<button type="button" onclick={abrir}>{textos.inicio.ajustes}</button>
<dialog bind:this={janela} aria-labelledby="ajustes-titulo">
  <h2 id="ajustes-titulo">{textos.inicio.ajustes}</h2>
  {#if dados}
    <dl>
      <dt>{t.espaco}</dt><dd>{t.mb(dados.bytes)}</dd>
      <dt>{t.protecao}</dt><dd>{dados.protegido ? t.protegido.sim : t.protegido.nao}</dd>
    </dl>
  {:else}<p>{t.semDados}</p>{/if}
  <p class="aviso">{t.aviso}</p>
  {#if exportar}
    <section aria-labelledby="exportar-titulo">
      <h3 id="exportar-titulo">{x.titulo}</h3>
      {#if podeExportar}
        <p class="ajuda">{x.ajuda}</p>
        <label>{x.tamanho}
          <select bind:value={largura} disabled={exportando !== null}>
            {#each LARGURAS_DA_EXPORTACAO as l (l)}<option value={l}>{x.pixels(l)}</option>{/each}
          </select>
        </label>
        {#if largura > MAIOR_LARGURA_DOS_NUMEROS}<p class="ajuda">{x.soImagens(largura, MAIOR_LARGURA_DOS_NUMEROS)}</p>{/if}
        <div class="linha">
          <button type="button" disabled={exportando !== null} onclick={() => exportar(largura)}>
            {exportando === null ? x.exportar : x.exportando(exportando)}
          </button>
        </div>
      {:else}<p class="ajuda">{x.indisponivel}</p>{/if}
    </section>
  {/if}
  <section aria-labelledby="deus-titulo">
    <h3 id="deus-titulo">{g.titulo}</h3>
    <label class="marca"><input type="checkbox" checked={preferencias.godMode} onchange={(ev) => mudarGodMode(ev.currentTarget.checked)} />{g.ativar}</label>
    <p class="ajuda">{g.ajuda}</p>
    <p class="ajuda">{preferencias.godMode ? g.aviso : g.desligado}</p>
  </section>
  <section aria-labelledby="preferencias-titulo">
    <h3 id="preferencias-titulo">{t.preferencias}</h3>
    <p class="ajuda">{t.preferenciasAjuda}</p>
    <label>{t.qualidade}
      <select value={preferencias.qualidade} onchange={(ev) => mudarPreferencia('qualidade', ev.currentTarget.value as typeof preferencias.qualidade)}>
        {#each QUALIDADES as q (q)}<option value={q}>{t.qualidades[q]}</option>{/each}
      </select>
    </label>
    <p class="ajuda">{t.qualidadeAjuda}</p>
    <label>{t.velocidade}
      <select value={preferencias.velocidade} onchange={(ev) => mudarPreferencia('velocidade', ev.currentTarget.value as typeof preferencias.velocidade)}>
        {#each VELOCIDADES_INICIAIS as v (v)}<option value={v}>{t.velocidades[v]}</option>{/each}
      </select>
    </label>
    <label>{t.unidades}
      <select value={preferencias.unidades} onchange={(ev) => mudarPreferencia('unidades', ev.currentTarget.value as typeof preferencias.unidades)}>
        {#each SISTEMAS_DE_UNIDADES as u (u)}<option value={u}>{t.sistemas[u]}</option>{/each}
      </select>
    </label>
    <p class="ajuda">{t.unidadesAjuda}</p>
    <label class="marca"><input type="checkbox" checked={preferencias.zonaHabitavel}
      onchange={(ev) => mudarPreferencia('zonaHabitavel', ev.currentTarget.checked)} />{t.zonaHabitavel}</label>
    <p class="ajuda">{t.zonaHabitavelAjuda}</p>
    <label>{t.idioma}
      <select value={preferencias.idioma} onchange={(ev) => mudarPreferencia('idioma', ev.currentTarget.value as typeof preferencias.idioma)}>
        {#each IDIOMAS as i (i)}<option value={i}>{t.idiomas[i]}</option>{/each}
      </select>
    </label>
    <p class="ajuda">{t.idiomaAjuda}</p>
  </section>
  <div class="linha"><button type="button" onclick={() => janela.close()}>{t.fechar}</button></div>
</dialog>
