<script lang="ts">
  import { espacoUsado } from '../armazenamento/banco';
  import { textos } from '../textos';

  const t = textos.ajustes;
  let janela: HTMLDialogElement;
  let dados = $state.raw<{ bytes: number; protegido: boolean } | null>(null);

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
  <p class="ajuda">{t.depois}</p>
  <div class="linha"><button type="button" onclick={() => janela.close()}>{t.fechar}</button></div>
</dialog>
