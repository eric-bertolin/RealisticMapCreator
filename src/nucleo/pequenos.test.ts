import { describe, expect, it } from 'vitest';
import { calcularEstrela, SOL } from './estrela';
import { anoDe, ORBITA_PLANA, type Astro } from './orbitas';
import {
  avaliarCinturao, avaliarCometa, cinturaoLivre, faixaLimpa, inicioDaCauda, lugarDoCinturao, maresDe, sortearCometa, trajetoDoCometa, type Cinturao, type Cometa,
} from './pequenos';
import { criarSorteio } from './sorteio';

const astro = (id: string, massa: number, distancia: number, excentricidade = 0): Astro =>
  ({ id, massa, distancia, excentricidade, raio: 1, densidade: 1, ...ORBITA_PLANA });
const terra = astro('terra', 1, 1), marte = astro('marte', 0.107, 1.524, 0.093), jupiter = astro('jupiter', 317.8, 5.2, 0.048);
const principal: Cinturao = { id: 'c', nome: 'Principal', interno: 2.2, externo: 3.3, massa: 4e-4, gelo: 0.1, espessura: 8 };
const halley: Cometa = { id: 'h', nome: 'Halley', periastro: 0.586, afastamento: 35.1, raio: 5.5, orbita: { ...ORBITA_PLANA, plano: 162 } };
const raioDoSol = calcularEstrela(SOL).raio;

describe('cinturões', () => {
  it('Júpiter limpa de cerca de 4,1 a 6,6 UA, e o cinturão principal fica livre', () => {
    const [a, b] = faixaLimpa(jupiter, 1);
    expect(a).toBeGreaterThan(3.9);
    expect(a).toBeLessThan(4.4);
    expect(b).toBeGreaterThan(6.2);
    expect(b).toBeLessThan(6.9);
    expect(avaliarCinturao(principal, [terra, marte, jupiter], 1)).toEqual([]);
  });

  it('avisa quem espalha o cinturão, e Corrigir fica com o maior pedaço livre', () => {
    const largo = { ...principal, interno: 1.2, externo: 5 };
    expect(avaliarCinturao(largo, [terra, marte, jupiter], 1)).toEqual([{ tipo: 'espalha', id: 'c', planetas: ['marte', 'jupiter'] }]);
    const [a, b] = cinturaoLivre(largo, [terra, marte, jupiter], 1)!;
    expect(a).toBeGreaterThan(1.524 * 1.093);
    expect(b).toBeLessThan(faixaLimpa(jupiter, 1)[0]);
    expect(avaliarCinturao({ ...largo, interno: a, externo: b }, [terra, marte, jupiter], 1)).toEqual([]);
    // Coberto por um planeta, não sobra nada que valha.
    expect(cinturaoLivre({ ...principal, interno: 5, externo: 5.4 }, [jupiter], 1)).toBeNull();
  });

  it('um cinturão novo vai para o lugar do principal, ou para fora do último planeta', () => {
    expect(lugarDoCinturao([terra, jupiter], 1, 1)).toEqual([2.2, 3.3]);
    const [a, b] = lugarDoCinturao([astro('g', 317.8, 2.7)], 1, 1);
    expect(a).toBeGreaterThan(faixaLimpa(astro('g', 317.8, 2.7), 1)[1]);
    expect(b).toBeGreaterThan(a);
  });
});

describe('cometas', () => {
  it('o Halley volta a cada 75 anos, tem cauda e cruza as órbitas da Terra e de Júpiter', () => {
    expect(anoDe(trajetoDoCometa(halley).distancia, 1)).toBeCloseTo(75.4, 0);
    expect(halley.periastro).toBeLessThan(inicioDaCauda(1));
    expect(avaliarCometa(halley, [terra, jupiter], 1, raioDoSol)).toEqual([{ tipo: 'cruza', id: 'h', planetas: ['terra', 'jupiter'] }]);
  });

  it('a cauda começa mais longe de estrelas mais fortes, e um cometa que roça a estrela se despedaça', () => {
    expect(inicioDaCauda(4)).toBeCloseTo(5.6, 5);
    expect(avaliarCometa({ ...halley, periastro: 0.003 }, [], 1, raioDoSol).map((a) => a.tipo)).toEqual(['despedaca']);
  });

  it('o sorteio dá órbitas alongadas dentro dos limites', () => {
    for (let i = 0; i < 50; i++) {
      const c = sortearCometa(criarSorteio(String(i), 'cometa'), 1);
      expect(c.afastamento).toBeGreaterThanOrEqual(c.periastro);
      expect(c.afastamento).toBeLessThanOrEqual(1000);
      expect(c.orbita.plano).toBeGreaterThanOrEqual(0);
      expect(c.orbita.plano).toBeLessThanOrEqual(180);
    }
  });
});

describe('marés', () => {
  const sol = { nome: 'Sol', massa: 332_946, distancia: 1, travada: false, excentricidade: 0.0167 };
  const lua = { nome: 'Lua', massa: 0.0123, distancia: 384_400 / 1.496e8, travada: false, excentricidade: 0.055 };

  it('a Lua dá 0,36 m e o Sol 0,16 m em mar aberto', () => {
    const m = maresDe(1, 1, [sol, lua]);
    expect(m.partes[0]).toMatchObject({ nome: 'Lua' });
    expect(m.partes[0]!.altura).toBeCloseTo(0.36, 2);
    expect(m.partes[1]!.altura).toBeCloseTo(0.16, 2);
    expect(m.total).toBeCloseTo(0.52, 1);
  });

  it('a fonte em que o planeta travou a face só puxa pelo alongamento da órbita', () => {
    const solto = maresDe(1, 1, [sol]).total, travado = maresDe(1, 1, [{ ...sol, travada: true }]).total;
    expect(travado).toBeCloseTo(3 * 0.0167 * solto, 6);
    expect(maresDe(1, 1, [{ ...sol, travada: true, excentricidade: 0 }]).total).toBe(0);
  });
});
