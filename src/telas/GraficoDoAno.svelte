<script lang="ts">
  import { textos } from '../textos';

  /** 12 meses, em °C e em mm. */
  let { temperatura, chuva }: { temperatura: number[]; chuva: number[] } = $props();
  const t = textos.clima;
  const ESQUERDA = 30, DIREITA = 270, TOPO = 10, BASE = 100;

  const passo = (DIREITA - ESQUERDA) / 12;
  const x = (m: number) => ESQUERDA + (m + 0.5) * passo;
  const menor = $derived(Math.min(0, Math.floor(Math.min(...temperatura) / 10) * 10));
  const maior = $derived(Math.max(menor + 20, Math.ceil(Math.max(...temperatura) / 10) * 10));
  const maisChuva = $derived(Math.max(100, Math.ceil(Math.max(...chuva) / 100) * 100));
  const y = (v: number) => BASE - ((v - menor) / (maior - menor)) * (BASE - TOPO);
  const altura = (v: number) => (v / maisChuva) * (BASE - TOPO);
</script>

<svg viewBox="0 0 302 118" role="img" aria-label={t.grafico}>
  {#each [menor, maior] as v (v)}
    <line class="grade" x1={ESQUERDA} x2={DIREITA} y1={y(v)} y2={y(v)} /><text class="t" x={ESQUERDA - 4} y={y(v) + 3} text-anchor="end">{t.grausCurtos(v)}</text>
  {/each}
  <text class="c" x={DIREITA + 4} y={TOPO + 3}>{t.chuvaCurta(maisChuva)}</text><text class="c" x={DIREITA + 4} y={BASE + 3}>0</text>
  {#each chuva as v, m (m)}
    <rect x={x(m) - passo / 2 + 1.5} width={passo - 3} y={BASE - altura(v)} height={altura(v)}><title>{t.meses[m]}: {t.mm(v)}, {t.graus(temperatura[m]!)}</title></rect>
    <text x={x(m)} y="114" text-anchor="middle">{t.meses[m]![0]}</text>
  {/each}
  {#if menor < 0 && maior > 0}<line class="zero" x1={ESQUERDA} x2={DIREITA} y1={y(0)} y2={y(0)} />{/if}
  <polyline points={temperatura.map((v, m) => `${x(m)},${y(v)}`).join(' ')} />
</svg>
<p class="ajuda"><i class="barra"></i>{t.camadas.chuva} ({t.unidadeDaChuva}) <i class="linha-t"></i>{t.camadas.temperatura} ({t.unidadeDaTemperatura})</p>

<style>
  svg { display: block; width: 100%; }
  text { font-size: 10px; fill: var(--texto-fraco); }
  .t { fill: #ff9d73; }
  .c { fill: #66b4ee; }
  .grade { stroke: var(--borda); }
  .zero { stroke: #5a6f88; stroke-dasharray: 3 3; }
  rect { fill: #2f7fb8; }
  polyline { fill: none; stroke: #ff9d73; stroke-width: 2; stroke-linejoin: round; pointer-events: none; }
  i { display: inline-block; margin: 0 5px 0 0; }
  .barra { width: 9px; height: 9px; background: #2f7fb8; }
  .linha-t { width: 14px; height: 2px; margin-left: 12px; vertical-align: middle; background: #ff9d73; }
</style>
