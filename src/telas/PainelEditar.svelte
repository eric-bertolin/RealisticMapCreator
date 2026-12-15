<script lang="ts" module>
  import { RETOQUE as R } from '../nucleo/constantes';
  /** A ferramenta e o pincel continuam iguais ao voltar para a aba, enquanto a página estiver aberta. */
  const escolha = $state({ ferramenta: 'subir' as 'subir' | 'descer' | 'nivelar' | 'rio' | 'bioma' | 'apagar' | 'girar', tamanho: 800, forca: R.forca as number, bioma: 0 });
</script>

<script lang="ts">
  /** God Mode: pincel de altura, rios desenhados e biomas forçados, por cima do planeta gerado. */
  import { onMount } from 'svelte';
  import type { Sessao } from '../estado/sessao.svelte';
  import { LISTA_DE_BIOMAS } from '../nucleo/climas';
  import { RAIO_DA_TERRA_KM } from '../nucleo/constantes';
  import { areasDaFace, celulaDaDirecao, GRADE_MEDIA, totalDeCelulas, type Vetor } from '../nucleo/grade';
  import { apagarRios, mudarAltura, mudarBioma, pincelar, tracarRio, type Retoques } from '../nucleo/retoques';
  import { textos } from '../textos';
  import type { Globo, Toque } from '../visual/globo';
  import Opcoes from './Opcoes.svelte';

  let { sessao, globo }: { sessao: Sessao; globo: Globo } = $props();
  const t = textos.editar, n = GRADE_MEDIA, total = totalDeCelulas(n);
  type Ferramenta = keyof typeof t.nomes;
  const FERRAMENTAS = (['subir', 'descer', 'nivelar', 'rio', 'bioma', 'apagar', 'girar'] as const).map((f) => [f, t.nomes[f]] as const);

  const ferramenta = $derived<Ferramenta>(escolha.ferramenta), forca = $derived(escolha.forca), bioma = $derived(escolha.bioma);
  /** A última pincelada fica na tela até o planeta ser refeito com ela. */
  let esperando = $state(false);

  let marcas: Float32Array | null = null, pontos: Vetor[] = [], anterior: Vetor | null = null, alvo = 0;

  /** Enquanto uma edição é aplicada, o painel continua: outra pincelada recomeça o cálculo. */
  const pronto = $derived(sessao.retocando || (sessao.relevoAtual && sessao.clima !== null));
  const raio = $derived(escolha.tamanho / 2 / (RAIO_DA_TERRA_KM * sessao.mundo.raio));
  const atuais = $derived<Omit<Retoques, 'momentoMa'>>(sessao.retoques ?? { altura: null, bioma: null, rios: [] });

  $effect(() => { globo.raioDoPincel = pronto && ferramenta !== 'girar' ? (ferramenta === 'rio' ? Math.min(raio, 0.01) : raio) : 0; });
  $effect(() => { globo.aoTocar = pronto && ferramenta !== 'girar' ? tocar : undefined; });
  $effect(() => { if (esperando && sessao.progresso === null) { esperando = false; globo.mostrarRastro(null); } });

  onMount(() => () => {
    globo.aoTocar = undefined;
    globo.raioDoPincel = 0;
    globo.mostrarRastro(null);
  });

  const tocar: Toque = (fase, p) => {
    if (fase === 'inicio') {
      marcas = new Float32Array(total);
      pontos = p ? [p] : [];
      anterior = p;
      const media = sessao.relevo?.n ? sessao.relevo.alturaMedia : null;
      alvo = p && media ? media[celulaDaDirecao(n, ...p)]! : 0;
    }
    if (!marcas) return;
    if (fase === 'cancelado') { marcas = null; globo.mostrarRastro(null); return; }
    if (p) {
      // O rio aparece como um traço fino; o resto, com o tamanho do pincel.
      pincelar(marcas, n, anterior ?? p, p, ferramenta === 'rio' ? Math.max(raio / 4, 0.004) : raio);
      pontos.push(p);
      globo.mostrarRastro(marcas);
    }
    anterior = p;
    if (fase !== 'fim') return;
    const feitas = marcas;
    marcas = null;
    aplicar(feitas);
  };

  function aplicar(feitas: Float32Array) {
    const r = atuais;
    let novo: Omit<Retoques, 'momentoMa'> | null = null;
    if (ferramenta === 'subir' || ferramenta === 'descer' || ferramenta === 'nivelar')
      novo = { ...r, altura: mudarAltura(r.altura, feitas, ferramenta, forca, sessao.relevo?.alturaMedia ?? null, alvo) };
    else if (ferramenta === 'bioma') novo = { ...r, bioma: mudarBioma(r.bioma, feitas, bioma) };
    else if (ferramenta === 'apagar') novo = { altura: mudarAltura(r.altura, feitas, 'apagar', 0, null, 0), bioma: mudarBioma(r.bioma, feitas, -1), rios: apagarRios(r.rios, feitas, n) };
    else if (ferramenta === 'rio') {
      const rio = tracarRio(pontos);
      if (rio) novo = { ...r, rios: [...r.rios, rio] };
    }
    if (!novo || ferramenta === 'girar') { globo.mostrarRastro(null); return; }
    esperando = true;
    sessao.retocar(textos.acoes.retoques[ferramenta], novo);
    if (sessao.progresso === null) { esperando = false; globo.mostrarRastro(null); }
  }

  const areaDaCelula = $derived.by(() => {
    const a = areasDaFace(n), km = RAIO_DA_TERRA_KM * sessao.mundo.raio;
    return (k: number) => a[k % (n * n)]! * km * km;
  });
  const area = (sim: (k: number) => boolean) => { let s = 0; for (let k = 0; k < total; k++) if (sim(k)) s += areaDaCelula(k); return s; };
  const resumo = $derived({
    altura: atuais.altura ? area((k) => atuais.altura![k] !== 0) : 0,
    biomas: atuais.bioma ? area((k) => atuais.bioma![k] !== 0) : 0,
    rios: atuais.rios.length,
  });
  const arredondar = (km2: number) => Number(km2.toPrecision(2));
</script>

{#if !sessao.godMode}
  <p class="aviso">{t.soDeus}</p>
{:else if !pronto}
  <p class="ajuda">{t.falta}</p>
{:else}
  <Opcoes nome={t.ferramentas} opcoes={FERRAMENTAS} valor={ferramenta} aoMudar={(v) => (escolha.ferramenta = v)} />
  <p class="ajuda">{t.ajudas[ferramenta]}</p>

  {#if ferramenta !== 'girar'}
    <label for="tamanho-do-pincel">{t.tamanho} <output>{t.km(escolha.tamanho)}</output></label>
    <input id="tamanho-do-pincel" type="range" min="200" max="4000" step="100" bind:value={escolha.tamanho} />
  {/if}
  {#if ferramenta === 'subir' || ferramenta === 'descer'}
    <label for="forca">{t.forca} <output>{t.metros(escolha.forca)}</output></label>
    <input id="forca" type="range" min="100" max="5000" step="100" bind:value={escolha.forca} />
  {/if}
  {#if ferramenta === 'bioma'}
    <label>{t.bioma}
      <select bind:value={escolha.bioma}>
        {#each LISTA_DE_BIOMAS as b, i (b)}<option value={i}>{textos.clima.biomas[b]}</option>{/each}
      </select>
    </label>
  {/if}

  <p class="ajuda">{t.momento(sessao.escolhas.momento)}</p>
  {#if sessao.progresso !== null}<p class="ajuda" role="status">{t.refazendo}</p>{/if}

  <h2>{t.resumo}</h2>
  <dl data-retoques={`${resumo.altura > 0 ? 1 : 0}${resumo.biomas > 0 ? 1 : 0}${resumo.rios}`}>
    <dt>{t.altura}</dt><dd>{resumo.altura ? t.area(arredondar(resumo.altura)) : t.nenhuma}</dd>
    <dt>{t.biomas}</dt><dd>{resumo.biomas ? t.area(arredondar(resumo.biomas)) : t.nenhuma}</dd>
    <dt>{t.rios}</dt><dd>{resumo.rios ? t.quantos(resumo.rios) : t.nenhuma}</dd>
  </dl>
  <div class="linha">
    <button type="button" disabled={!sessao.retoques}
      onclick={() => sessao.retocar(textos.acoes.retoques.tudo, { altura: null, bioma: null, rios: [] })}>{t.apagarTudo}</button>
  </div>
{/if}
