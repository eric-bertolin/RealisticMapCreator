import { describe, expect, it } from 'vitest';
import { deArquivo, paraArquivo } from '../armazenamento/arquivo';
import { blocosDoPlaneta, criarSave, VERSAO_DOS_CALCULOS } from '../armazenamento/formato';
import type { Desfecho } from '../nucleo/gravidade';
import { simularGravidade } from '../nucleo/gravidade';
import { calcularEstrela } from '../nucleo/estrela';
import { TERRA_DE_HOJE } from '../nucleo/mundo';
import { concluir } from '../nucleo/tarefa';
import { VIA_LACTEA, LUGAR_DO_SOL } from '../nucleo/galaxia';
import { Conversor, type Gerado } from './conversor';
import { LinhaDeAcoes } from './linhaDeAcoes';
import { escolhasIniciais, mudarEscolhas, type Escolhas, type Instante } from './planeta';
import {
  alcance, aplicarDesfecho, astrosDe, atrasado, comPlanetaNovo, distanciaCorrigida, mudarEstrela, nomeLivre, problemasDe, sistemaInicial, trocarPlaneta, type Sistema,
} from './sistema';

const planeta = (nome: string, distancia: number, massa = 1, mais: Partial<Escolhas> = {}): Escolhas => ({
  ...escolhasIniciais(), nome, placas: new Uint8Array(96).fill(1), giros: [[0, 1, 2], [3, 4, 5.5]], continentes: new Uint8Array(96).fill(1),
  corpo: { ...TERRA_DE_HOJE, massa, distancia }, corpoCriado: true, ...mais,
});
const com = (...planetas: Escolhas[]): Sistema => ({ ...sistemaInicial(), estrelaCriada: true, planetas });
const foto = (momentoMa: number): Instante => ({
  momentoMa, estado: new Uint8Array(8).fill(momentoMa), giros: [[1, 0, 0]],
  resumo: { co2: 3e-4, temperatura: 16, perdida: 0.07, terra: 0.3, placas: 1, eventos: [{ momentoMa, tipo: 'colisao' }] },
});
/** Três fotos, com a tela no momento 20. */
const comHistoria = (nome: string, distancia: number): Escolhas => {
  const e = planeta(nome, distancia);
  return {
    ...e, momento: 20, fotos: [foto(10), foto(20), foto(30)], inicio: { placas: e.placas, giros: e.giros, continentes: e.continentes },
    placas: new Uint8Array(96), giros: [[1, 0, 0]], continentes: new Uint8Array(96),
  };
};
const gravidade = (s: Sistema): Desfecho =>
  concluir(simularGravidade({ massaDaEstrela: s.estrela.massa, raioDaEstrela: calcularEstrela(s.estrela).raio, astros: astrosDe(s), anos: 0 }));

describe('o save do sistema', () => {
  const pronto = (versao = VERSAO_DOS_CALCULOS): Gerado => ({ foto: { altura: new Int16Array(96).fill(-300) }, versao });

  it('salvar e abrir devolve todos os planetas, com história e o que foi redesenhado nela', () => {
    const a = mudarEscolhas(comHistoria('A', 1), { continentes: new Uint8Array(96).fill(1) }).novas, b = planeta('B', 2, 3);
    const s = { ...com(a, b), momento: 20 }, { save, blocos } = new Conversor(criarSave('g')).paraSave(s, (e) => (e === a ? pronto() : null));
    const aberto = deArquivo(paraArquivo(save, blocos)), c = new Conversor(aberto.save), lido = c.deSave(s.id)!;
    expect(lido).toMatchObject({ id: s.id, nome: s.nome, lugar: s.lugar, estrela: s.estrela, estrelaCriada: true, momento: 20 });
    expect(lido.planetas.map((p) => [p.nome, p.momento, p.fotos.length, p.corpo.distancia])).toEqual([['A', 20, 2, 1], ['B', 0, 0, 2]]);
    const [la, lb] = lido.planetas.map((p) => c.abrir(p, aberto.blocos));
    // Abre no começo; os mapas do momento da tela saem do estado guardado.
    expect(la!.escolhas).toEqual({ ...a, ...a.inicio, momento: 0, inicio: null });
    expect(la!.momento).toBe(20);
    expect(la!.gerado!.versao).toBe(VERSAO_DOS_CALCULOS);
    expect(lb).toEqual({ escolhas: b, momento: 0, gerado: null });
  });

  it('um planeta que não foi aberto é salvo de novo sem ser lido, só com o nome novo', () => {
    const primeiro = new Conversor(criarSave('g')).paraSave(com(planeta('A', 1), planeta('B', 2)), () => pronto(1));
    const c = new Conversor(primeiro.save), s = c.deSave(primeiro.save.sistemas[0]!.id)!;
    const { save, blocos } = c.paraSave(trocarPlaneta(s, { ...s.planetas[1]!, nome: 'Novo' }), () => null);
    expect(blocos.size).toBe(0);
    const [a, b] = save.sistemas[0]!.planetas;
    expect(a).toEqual(primeiro.save.sistemas[0]!.planetas[0]);
    expect(b).toEqual({ ...primeiro.save.sistemas[0]!.planetas[1], nome: 'Novo' });
    expect(b!.versaoDosCalculos).toBe(1); // continua de fórmulas antigas, para a tela perguntar
  });

  it('um mapa que não mudou continua no mesmo bloco', () => {
    const c = new Conversor(criarSave('g')), s = com(planeta('A', 1)), refs = (q: Sistema) => blocosDoPlaneta(c.paraSave(q, () => null).save.sistemas[0]!.planetas[0]!);
    const [placas, continentes] = refs(s), [p2, c2] = refs(trocarPlaneta(s, { ...s.planetas[0]!, continentes: new Uint8Array(96) }));
    expect(p2).toEqual(placas);
    expect(c2).not.toEqual(continentes);
  });
});

describe('vários sistemas na galáxia', () => {
  it('salvar um não mexe nos outros, e sem estrela criada ele não existe', () => {
    const c = new Conversor(criarSave('g')), a = { ...com(planeta('A', 1)), nome: 'S1' }, b = { ...com(planeta('B', 2)), nome: 'S2', lugar: [0.1, -0.3] as const };
    const primeiro = c.paraSave(a, () => null).save.sistemas[0];
    expect(c.paraSave({ ...b, estrelaCriada: false }, () => null).save.sistemas).toHaveLength(1);
    const { save, blocos } = c.paraSave(b, () => null);
    expect(save.sistemas.map((s) => [s.nome, s.lugar])).toEqual([['S1', a.lugar], ['S2', [0.1, -0.3]]]);
    expect(save.sistemas[0]).toBe(primeiro);
    expect(blocos.size).toBe(2); // só os mapas do que mudou
    c.renomearSistema(a.id, 'Novo');
    expect(c.deSave(a.id)!.nome).toBe('Novo');
    c.excluirSistema(a.id);
    expect(c.save.sistemas.map((s) => s.id)).toEqual([b.id]);
    expect(c.deSave(a.id)).toBeNull();
  });
});

describe('o tempo do sistema', () => {
  it('o planeta que avança leva o sistema, e os outros ficam atrasados', () => {
    const a = planeta('A', 1), b = planeta('B', 2), s = com(a, b);
    const depois = trocarPlaneta(s, { ...comHistoria('A', 1), id: a.id });
    expect(depois.momento).toBe(20);
    expect(alcance(depois)).toBe(30);
    expect(depois.planetas.map((p) => atrasado(depois, p))).toEqual([false, true]);
    expect(trocarPlaneta(depois, { ...b, nome: 'C' }).momento).toBe(20);
  });

  it('mudar a estrela recomeça a história de todos', () => {
    const s = { ...com(comHistoria('A', 1), planeta('B', 2)), momento: 20 }, novo = mudarEstrela(s, { ...s.estrela, massa: 0.9 });
    expect(novo.momento).toBe(0);
    expect(novo.planetas.every((p) => p.momento === 0 && !p.fotos.length && p.estrela.massa === 0.9)).toBe(true);
    expect(novo.planetas[0]!.continentes).toEqual(s.planetas[0]!.inicio!.continentes);
  });

  it('trocar uma parte em todas as versões não mexe no desfazer', () => {
    const l = new LinhaDeAcoes(1);
    l.aplicar('a', 2); l.aplicar('b', 3); l.desfazer();
    l.mapear((v) => v * 10);
    expect([l.atual, l.paraDesfazer, l.paraRefazer]).toEqual([20, 'a', 'b']);
    l.refazer();
    expect(l.atual).toBe(30);
  });
});

describe('planetas do sistema', () => {
  it('um planeta novo nasce com nome livre e em lugar estável', () => {
    let s = com();
    for (let i = 0; i < 5; i++) {
      const novo = comPlanetaNovo(s, nomeLivre(s.planetas, (n) => `P${n}`));
      s = { ...novo.sistema, planetas: novo.sistema.planetas.map((p) => ({ ...p, corpoCriado: true })) };
    }
    expect(s.planetas.map((p) => p.nome)).toEqual(['P1', 'P2', 'P3', 'P4', 'P5']);
    expect(s.planetas[0]!.corpo.distancia).toBe(1);
    expect(problemasDe(s, astrosDe(s))).toEqual([]);
    expect(nomeLivre(s.planetas.slice(1), (n) => `P${n}`)).toBe('P1');
  });

  it('Corrigir leva ao lugar estável mais próximo', () => {
    const s = com(planeta('A', 1), planeta('B', 1.02)), b = s.planetas[1]!;
    expect(problemasDe(s, astrosDe(s))[0]).toMatchObject({ nivel: 'grave' });
    const distancia = distanciaCorrigida(s, astrosDe(s), b.id)!, novo = trocarPlaneta(s, { ...b, corpo: { ...b.corpo, distancia } });
    expect(problemasDe(novo, astrosDe(novo))).toEqual([]);
    expect(Math.abs(distancia - 1.02)).toBeLessThan(0.15);
  });

  it('dois planetas que colidem viram um, com as massas e a água somadas', () => {
    const a = planeta('A', 1, 1, { agua: 0.5 }), b = planeta('B', 1.02, 3), longe = comHistoria('C', 8), s = com(a, b, longe), d = gravidade(s);
    expect(d.tipo).toBe('colisao');
    const { sistema, mudaram } = aplicarDesfecho(s, d), [junto, resto] = sistema.planetas;
    expect(sistema.planetas.length).toBe(2);
    expect(junto).toMatchObject({ id: b.id, nome: 'B', agua: 1.5, placas: null, continentes: null, fotos: [], corpoCriado: true });
    expect(junto!.corpo.massa).toBe(4);
    expect(junto!.corpo.distancia).toBeGreaterThan(0.95);
    expect(junto!.corpo.distancia).toBeLessThan(1.07);
    // O outro continua como estava, com a história dele, só em outro ponto da órbita.
    expect(mudaram).toEqual([]);
    expect(resto).toEqual({ ...longe, orbita: resto!.orbita });
    expect(s.planetas.length).toBe(3); // o sistema de antes fica intacto, para o desfazer
  });

  it('quem foge ou cai some, e quem mudou de órbita recomeça a história', () => {
    const a = planeta('A', 1), b = comHistoria('B', 2), trajeto = { distancia: 2.5, excentricidade: 0.3, periastro: 10, posicao: 20, plano: 1, no: 5 };
    const vazio = { anos: new Float64Array(), estados: new Float64Array() };
    const { sistema, mudaram } = aplicarDesfecho(com(a, b), { tipo: 'fuga', anos: 9, envolvidos: [a.id], ids: [a.id, b.id], restantes: [{ id: b.id, trajeto }], resumo: vazio, final: vazio });
    expect(mudaram).toEqual([b.id]);
    expect(sistema.planetas).toMatchObject([{ nome: 'B', fotos: [], momento: 0, corpo: { distancia: 2.5, excentricidade: 0.3 }, orbita: { posicao: 20 } }]);
  });
});

describe('save da versão 5, feito pelo programa da parte 6', () => {
  it('abre na Via Láctea, no lugar do Sol, com a estrela, os planetas e a história iguais', async () => {
    const { readFileSync } = await import('node:fs');
    const pasta = new URL('../armazenamento/exemplos/', import.meta.url);
    const esperado = JSON.parse(readFileSync(new URL('versao5.esperado.json', pasta), 'utf8')) as { planetas: unknown[] };
    const aberto = deArquivo(readFileSync(new URL('versao5.galaxia', pasta)));
    expect(aberto.save.galaxia).toEqual(VIA_LACTEA);
    expect(aberto.save.sistemas).toHaveLength(1);
    const c = new Conversor(aberto.save), s = c.deSave(aberto.save.sistemas[0]!.id)!;
    expect(s.lugar).toEqual(LUGAR_DO_SOL);
    expect(JSON.parse(JSON.stringify(s))).toMatchObject(esperado);
    const [velha] = s.planetas.map((p) => c.abrir(p, aberto.blocos));
    expect(Array.from(velha!.escolhas.placas!)).toEqual(Array.from({ length: 96 }, (_, i) => i % 3));
    expect(velha!.escolhas.fotos.map((f) => f.momentoMa)).toEqual([10, 20]);
    expect(velha!.momento).toBe(20);
  });
});
