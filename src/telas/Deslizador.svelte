<script lang="ts">
  /** Controle com rótulo e valor. Enquanto é arrastado chama `aoMover`; ao soltar, `aoSoltar`. */
  interface Props {
    id: string; nome: string; texto: string; valor: number; faixa: readonly [number, number];
    /** Anda em potências de 10, para dar precisão aos valores pequenos. */
    log?: boolean;
    parado?: boolean;
    aoMover: (valor: number) => void; aoSoltar: (valor: number) => void;
  }
  let { id, nome, texto, valor, faixa, log = false, parado = false, aoMover, aoSoltar }: Props = $props();
  const PASSOS = 1000;

  const medida = (v: number) => (log ? Math.log10(v) : v);
  const posicao = $derived.by(() => {
    const a = medida(faixa[0]), b = medida(faixa[1]);
    return b > a ? Math.round(Math.min(1, Math.max(0, (medida(valor) - a) / (b - a))) * PASSOS) : 0;
  });
  function ler(ev: { currentTarget: HTMLInputElement }): number {
    const p = ev.currentTarget.valueAsNumber / PASSOS, a = medida(faixa[0]), b = medida(faixa[1]);
    if (p <= 0) return faixa[0];
    if (p >= 1) return faixa[1];
    const v = a + (b - a) * p;
    return Math.min(faixa[1], Math.max(faixa[0], Number((log ? 10 ** v : v).toPrecision(3))));
  }
</script>

<label for={id}>{nome} <output>{texto}</output></label>
<input {id} type="range" min="0" max={PASSOS} value={posicao} disabled={parado} aria-valuetext={texto}
  oninput={(ev) => aoMover(ler(ev))} onchange={(ev) => aoSoltar(ler(ev))} />
