<script lang="ts">
  import type { ItemSalvo } from '../armazenamento/banco';
  import type { Biblioteca } from '../estado/biblioteca.svelte';
  import { textos } from '../textos';
  import { retratar } from '../visual/galaxia';
  import { entregar } from './arquivo';

  interface Props { biblioteca: Biblioteca; abrir: (id: string) => void; voltar: () => void; escolherArquivo: () => void }
  let { biblioteca, abrir, voltar, escolherArquivo }: Props = $props();
  const t = textos.biblioteca;
  let exclusao: HTMLDialogElement, copia: HTMLDialogElement;
  let alvo = $state.raw<ItemSalvo | null>(null);
  let renomeando = $state<string | null>(null);
  let nome = $state('');
  const imagens = $state<Record<string, string>>({});

  $effect(() => {
    const controle = new AbortController(), itens = (biblioteca.itens ?? []).filter((i) => i.galaxia);
    void retratar(itens.map((i) => i.galaxia!), (k, imagem) => { imagens[itens[k]!.id] = imagem; }, controle.signal).catch(() => {});
    return () => controle.abort();
  });

  const focar = (campo: HTMLInputElement) => { campo.focus(); campo.select(); };
  async function renomear(ev: SubmitEvent, item: ItemSalvo) {
    ev.preventDefault();
    const novo = nome.trim();
    renomeando = null;
    if (novo && novo !== item.nome) await biblioteca.renomear(item.id, novo);
  }
  async function baixar(id: string) {
    const pronto = await biblioteca.baixar(id);
    if (pronto) entregar(pronto);
  }
</script>

<div class="alto">
  <h1>{t.titulo}</h1>
  <button type="button" disabled={biblioteca.ocupada} onclick={escolherArquivo}>{textos.inicio.arquivo}</button>
  <button type="button" onclick={voltar}>{textos.inicio.voltar}</button>
</div>
{#if !biblioteca.itens?.length}<p>{t.vazia}</p>{/if}
<ul data-galaxias={biblioteca.itens?.length ?? 0}>
  {#each biblioteca.itens ?? [] as item (item.id)}
    <li>
      <div class="imagem">{#if imagens[item.id]}<img src={imagens[item.id]} alt="" />{/if}</div>
      <div class="texto">
        {#if renomeando === item.id}
          <form class="linha" onsubmit={(ev) => renomear(ev, item)}>
            <input type="text" maxlength="40" autocomplete="off" spellcheck="false" aria-label={t.nome} bind:value={nome} use:focar
              onkeydown={(ev) => { if (ev.key === 'Escape') renomeando = null; }} />
            <button type="submit">{t.salvarNome}</button>
          </form>
        {:else}<h2>{item.nome}</h2>{/if}
        {#if item.problema}<p class="erro">{t.erros[item.problema]}</p>
        {:else}
          <p>{item.galaxia ? `${textos.galaxia.tipos[item.galaxia.tipo]}. ` : ''}{t.resumo(item.sistemas, item.planetas)}</p>
          <p>{t.quando(item.alteradoEm)}</p>
        {/if}
        <div class="acoes">
          <button type="button" class="principal" disabled={!!item.problema || biblioteca.ocupada} onclick={() => abrir(item.id)}>{t.abrir}</button>
          <button type="button" disabled={!!item.problema || biblioteca.ocupada} onclick={() => { nome = item.nome; renomeando = item.id; }}>{t.renomear}</button>
          <button type="button" disabled={!!item.problema || biblioteca.ocupada} onclick={() => baixar(item.id)}>{t.baixar}</button>
          <button type="button" disabled={!!item.problema || biblioteca.ocupada} onclick={() => { alvo = item; copia.showModal(); }}>{t.duplicar}</button>
          <button type="button" disabled={biblioteca.ocupada} onclick={() => { alvo = item; exclusao.showModal(); }}>{t.excluir}</button>
        </div>
      </div>
    </li>
  {/each}
</ul>

<dialog bind:this={copia} aria-labelledby="duplicar-galaxia">
  <h2 id="duplicar-galaxia">{t.duplicarPergunta(alvo?.nome ?? '')}</h2>
  <p>{t.duplicarAviso}</p>
  <div class="linha">
    <button type="button" onclick={() => copia.close()}>{t.cancelar}</button>
    <button type="button" class="principal" onclick={() => { copia.close(); if (alvo) void biblioteca.duplicar(alvo.id, textos.nomes.copia); }}>{t.duplicar}</button>
  </div>
</dialog>

<dialog bind:this={exclusao} aria-labelledby="excluir-galaxia">
  <h2 id="excluir-galaxia">{t.excluirPergunta(alvo?.nome ?? '')}</h2>
  <p>{t.excluirAviso}</p>
  <div class="linha">
    <button type="button" onclick={() => exclusao.close()}>{t.cancelar}</button>
    <button type="button" class="perigo" onclick={() => { exclusao.close(); if (alvo) void biblioteca.excluir(alvo.id); }}>{t.excluir}</button>
  </div>
</dialog>

<style>
  .alto { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  h1 { flex: 1; font-size: 28px; }
  ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 440px), 1fr)); gap: 14px; margin: 22px 0; padding: 0; list-style: none; }
  li { display: flex; gap: 16px; padding: 14px; background: var(--painel); border: 1px solid var(--borda); border-radius: 10px; }
  .imagem { flex: none; align-self: flex-start; width: 150px; aspect-ratio: 3 / 2; background: #04060b; border-radius: 6px; overflow: hidden; }
  .imagem img { display: block; width: 100%; height: 100%; object-fit: cover; }
  .texto { flex: 1; min-width: 0; }
  li h2 { margin: 0; font-size: 17px; overflow: hidden; text-overflow: ellipsis; }
  li p { margin: 3px 0 0; color: var(--texto-fraco); font-size: 13px; }
  li p.erro { color: var(--erro); }
  .acoes { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
  .acoes button { min-height: 32px; padding: 0 11px; font-size: 13.5px; }
  form { margin: 0; }
</style>
