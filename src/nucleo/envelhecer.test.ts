import { expect, it } from 'vitest';
import { lerTabelas } from './apoioDeTeste';
import { envelhecer, estrelaEm, lerIdade, vulcanismoEm } from './envelhecer';
import { SOL } from './estrela';
import { TERRA_DE_HOJE } from './mundo';
import { baixarMar } from './rios';
import { concluir } from './tarefa';

const contar = (corpo = TERRA_DE_HOJE, ate = 500) =>
  concluir(envelhecer({ corpo, estrela: SOL, crostaUnica: false, terra: 0.29, ate, tabelas: lerTabelas() }));

it('na Terra, o Sol clareia, o CO₂ cai e a água fica', () => {
  const r = contar(), fim = r.at(-1)!;
  expect(r[0]).toMatchObject({ momentoMa: 0, co2: TERRA_DE_HOJE.co2, perdida: 0 });
  for (let i = 1; i < r.length; i++) expect(r[i]!.co2).toBeLessThan(r[i - 1]!.co2);
  expect(fim.temperatura - r[0]!.temperatura).toBeGreaterThan(1);
  expect(fim.temperatura - r[0]!.temperatura).toBeLessThan(8);
  expect(fim.perdida).toBe(0);
  // Avançar mais não muda o que já foi calculado.
  expect(contar(TERRA_DE_HOJE, 600).slice(0, r.length)).toEqual(r);
}, 60_000);

it('um planeta quente perde o mar, e um congelado mantém o CO₂', () => {
  const quente = contar({ ...TERRA_DE_HOJE, distancia: 0.93 }).at(-1)!;
  expect(quente.temperatura).toBeGreaterThan(47);
  expect(quente.perdida).toBeGreaterThan(0);
  const frio = contar({ ...TERRA_DE_HOJE, distancia: 2 });
  expect(frio.every((x) => x.co2 === TERRA_DE_HOJE.co2)).toBe(true);
}, 60_000);

it('lê momentos entre duas contas e envelhece a estrela', () => {
  const contas = [{ momentoMa: 0, co2: 4e-4, temperatura: 10, perdida: 0 }, { momentoMa: 50, co2: 1e-4, temperatura: 20, perdida: 1 }];
  expect(lerIdade(contas, 25)).toEqual({ momentoMa: 25, co2: 2e-4, temperatura: 15, perdida: 0.5 });
  expect(lerIdade(contas, 50).co2).toBe(1e-4);
  expect(estrelaEm(SOL, 500).idade).toBeCloseTo(SOL.idade + 0.5);
  expect(estrelaEm(SOL, 0)).toBe(SOL);
  expect(vulcanismoEm(1, false, 0)).toBe(1);
  expect(vulcanismoEm(1, true, 500)).toBeLessThan(vulcanismoEm(1, false, 500));
});

it('com menos água, o mar baixa até sobrar o volume certo', () => {
  const n = 8, altura = Float32Array.from({ length: 6 * n * n }, (_, k) => (k % 2 ? 500 : -4000));
  expect(baixarMar(altura, n, 1)).toBe(altura);
  const meio = baixarMar(altura, n, 0.5);
  expect(meio[0]).toBeCloseTo(-2000, -1);
  expect(meio[1]).toBeCloseTo(2500, -1);
});
