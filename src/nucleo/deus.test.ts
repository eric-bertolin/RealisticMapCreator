/** God Mode: nos extremos dos controles, nenhum cálculo pode dar valor inválido. */
import { describe, expect, it } from 'vitest';
import { lerTabelas, lerTerra, montarClima } from './apoioDeTeste';
import { estimarClima } from './clima';
import { DEUS } from './constantes';
import { ajustarEstrela, calcularEstrela, LIMITES_LIVRES, limitesDaEstrela, SOL, type Estrela } from './estrela';
import { calcularMundo, condicoesDe, limitesDoCorpo, mudarGas, TERRA_DE_HOJE, type Corpo } from './mundo';
import { concluir } from './tarefa';

const N = 128, real = lerTerra();

function semInvalidos(objeto: unknown, caminho = ''): void {
  if (typeof objeto === 'number') { if (!Number.isFinite(objeto)) throw new Error(`${caminho} = ${objeto}`); return; }
  if (objeto && typeof objeto === 'object') for (const [nome, valor] of Object.entries(objeto)) semInvalidos(valor, `${caminho}.${nome}`);
}

describe('limites do God Mode', () => {
  it('são mais largos que os físicos, e earthlike não vale neles', () => {
    const sol = calcularEstrela(SOL), normal = limitesDoCorpo(TERRA_DE_HOJE, sol, false), deus = limitesDoCorpo(TERRA_DE_HOJE, sol, true, null, true);
    for (const nome of Object.keys(normal) as (keyof typeof normal)[]) {
      expect(deus[nome][0]).toBeLessThanOrEqual(normal[nome][0]);
      expect(deus[nome][1]).toBeGreaterThanOrEqual(normal[nome][1]);
    }
    const e = limitesDaEstrela(SOL, false), d = limitesDaEstrela(SOL, true, true);
    expect(d.massa[0]).toBeLessThan(e.massa[0]);
    expect(d.massa[1]).toBeGreaterThan(e.massa[1]);
  });

  it('a luz e a temperatura livres mudam a estrela e ficam ao ajustar', () => {
    const livre: Estrela = { ...SOL, livre: { luz: 10, temperatura: 0.5 } }, d = calcularEstrela(livre), sol = calcularEstrela(SOL);
    expect(d.luminosidade / sol.luminosidade).toBeCloseTo(10, 6);
    expect(d.temperatura / sol.temperatura).toBeCloseTo(0.5, 6);
    expect(d.zona.interna).toBeGreaterThan(sol.zona.interna);
    expect(ajustarEstrela(livre, false).livre).toEqual(livre.livre);
    expect(ajustarEstrela({ ...SOL, livre: { luz: 1e9, temperatura: 1 } }, false, true).livre!.luz).toBe(LIMITES_LIVRES.luz[1]);
    expect(ajustarEstrela({ ...SOL, livre: { luz: 1, temperatura: 1 } }, false).livre).toBeUndefined();
  });

  const estrelas: [string, Estrela][] = [
    ['estrela de 0,08 massa solar', ajustarEstrela({ massa: DEUS.estrelaMinima, idade: 5, metais: DEUS.metalMinimo }, false, true)],
    ['estrela de 150 massas solares', ajustarEstrela({ massa: DEUS.estrelaMaxima, idade: DEUS.idadeMinima, metais: DEUS.metalMaximo }, false, true)],
    ['luz e temperatura no mínimo', { ...SOL, livre: { luz: LIMITES_LIVRES.luz[0], temperatura: LIMITES_LIVRES.temperatura[0] } }],
    ['luz e temperatura no máximo', { ...SOL, livre: { luz: LIMITES_LIVRES.luz[1], temperatura: LIMITES_LIVRES.temperatura[1] } }],
  ];
  for (const [nome, estrela] of estrelas)
    it(`${nome}: a estrela e um planeta em volta dela não têm valor inválido`, () => {
      const d = calcularEstrela(estrela);
      semInvalidos(d);
      expect(d.luminosidade).toBeGreaterThan(0);
      expect(d.raio).toBeGreaterThan(0);
      const corpo = { ...TERRA_DE_HOJE, distancia: Math.max(DEUS.distanciaMinima, d.zona.interna) }, mundo = calcularMundo(corpo, estrela, d);
      semInvalidos(mundo);
      const condicoes = condicoesDe(corpo, mundo);
      semInvalidos(concluir(estimarClima({ condicoes, terra: 0.3, tabelas: lerTabelas() })));
    });

  const s = calcularEstrela(SOL), corpos: [string, Partial<Corpo>][] = [
    ['massa mínima', { massa: DEUS.massaMinima }], ['massa máxima e ferro máximo', { massa: DEUS.massaMaxima, ferro: DEUS.ferroMaximo }],
    ['perto demais da estrela', { distancia: DEUS.distanciaMinima }], ['longe demais', { distancia: DEUS.distanciaMaxima }],
    ['órbita quase parabólica', { excentricidade: DEUS.excentricidadeMaxima }],
    ['dia de 1 hora', { dia: DEUS.diaMinimo }], ['dia de 20 mil horas', { dia: DEUS.diaMaximo }],
    ['quase sem ar', { pressao: DEUS.pressaoMinima }], ['100 bar', { pressao: DEUS.pressaoMaxima }],
  ];
  const gases: [string, (c: Corpo) => Corpo][] = [
    ['oxigênio máximo', (c) => mudarGas(c, 'oxigenio', DEUS.oxigenioMaximo)], ['argônio máximo', (c) => mudarGas(c, 'argonio', DEUS.argonioMaximo)],
    ['CO₂ máximo e 100 bar', (c) => mudarGas({ ...c, pressao: DEUS.pressaoMaxima }, 'co2', DEUS.co2Maximo)], ['CO₂ mínimo', (c) => mudarGas(c, 'co2', DEUS.co2Minimo)],
    ['metano máximo', (c) => mudarGas(c, 'metano', DEUS.metanoMaximo)],
  ];
  const casos: [string, Corpo][] = [
    ...corpos.map(([nome, m]): [string, Corpo] => [nome, { ...TERRA_DE_HOJE, ...m }]),
    ...gases.map(([nome, f]): [string, Corpo] => [nome, f(TERRA_DE_HOJE)]),
  ];
  for (const [nome, corpo] of casos)
    it(`${nome}: mundo e clima completo sem valor inválido`, () => {
      const mundo = calcularMundo(corpo, SOL, s), condicoes = condicoesDe(corpo, mundo);
      semInvalidos(mundo);
      semInvalidos(condicoes);
      const estimativa = concluir(estimarClima({ condicoes, terra: 0.3, tabelas: lerTabelas() }));
      semInvalidos(estimativa);
      const c = montarClima(real.altura, N, condicoes);
      for (const campo of [c.ar.temperatura, c.ar.vento, c.corrente, c.chuva])
        for (const v of campo) if (!Number.isFinite(v)) throw new Error('valor inválido no clima');
      for (const v of c.chuva) if (v < 0) throw new Error('chuva negativa');
    }, 30_000);
});
