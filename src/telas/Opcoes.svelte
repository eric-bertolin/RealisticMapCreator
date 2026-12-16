<script lang="ts" generics="V extends string">
  /** Grupo de opções em que só uma vale, mostrado como botões lado a lado. */
  /** `parado`: só mostra, sem deixar mudar. */
  interface Props { nome: string; opcoes: readonly (readonly [V, string])[]; valor: V; aoMudar: (valor: V) => void; parado?: boolean }
  let { nome, opcoes, valor, aoMudar, parado = false }: Props = $props();
  const id = $props.id();
</script>

<fieldset>
  <legend>{nome}</legend>
  <div>
    {#each opcoes as [v, rotulo] (v)}
      <label>
        <input type="radio" name={id} value={v} checked={valor === v} disabled={parado} onchange={() => aoMudar(v)} />
        <span>{rotulo}</span>
      </label>
    {/each}
  </div>
</fieldset>

<style>
  fieldset { margin: 12px 0 0; padding: 0; border: 0; min-width: 0; }
  legend { padding: 0; margin-bottom: 6px; }
  /* Os botões quebram de linha inteiros, sem partir o texto; o espaço de 1 px entre eles desenha as divisões. */
  div { display: flex; flex-wrap: wrap; gap: 1px; border: 1px solid var(--borda); border-radius: 6px; background: var(--borda); overflow: hidden; }
  label { position: relative; flex: 1 1 auto; margin: 0; cursor: pointer; }
  input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
  span { display: grid; place-items: center; width: 100%; height: 100%; min-height: 34px; padding: 0 10px; font-size: 14px; white-space: nowrap; background: var(--campo); transition: background-color 0.12s, color 0.12s; }
  label:hover span { color: var(--destaque); }
  label input:checked + span { background: var(--destaque); color: #04202a; font-weight: 600; }
  input:focus-visible + span { outline: 2px solid var(--texto); outline-offset: -3px; }
</style>
