import { describe, expect, it } from 'vitest';
import { deArquivo, paraArquivo } from '../armazenamento/arquivo';
import { blocosDoPlaneta, criarSave, VERSAO_DOS_CALCULOS } from '../armazenamento/formato';
import type { Desfecho } from '../nucleo/gravidade';
import { simularGravidade } from '../nucleo/gravidade';
import { calcularEstrela } from '../nucleo/estrela';
import { calcularMundo, TERRA_DE_HOJE } from '../nucleo/mundo';
import { concluir } from '../nucleo/tarefa';
import { VIA_LACTEA, LUGAR_DO_SOL } from '../nucleo/galaxia';
import { Conversor, type Gerado } from './conversor';
import { LinhaDeAcoes } from './linhaDeAcoes';
import { escolhasIniciais, mudarEscolhas, type Escolhas, type Instante } from './planeta';
import {
  acertarSatelites, alcance, avisosDosPequenos, comCinturaoNovo, comCometaNovo, aplicarDesfecho, astrosDe, atrasado, comCopia, comPlanetaNovo, comSateliteNovo, distanciaCorrigida, faixaDoSatelite, mudarEstrela, nomeLivre,
  problemasDe, problemasDosSatelites, satelitesDe, semCompanheira, sistemaInicial, todosOsProblemas, trocarPlaneta, type Sistema,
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

describe('satélites e anéis', () => {
  const gigante = planeta('J', 5.2, 317.8, { corpo: { ...TERRA_DE_HOJE, tipo: 'gasoso', massa: 317.8, distancia: 5.2, dia: 9.9 }, placas: null, continentes: null });
  /** Um sistema com o gigante e `n` satélites confirmados. */
  const comLuas = (n: number, base = com(gigante)): Sistema => {
    let s = base;
    for (let i = 0; i < n; i++) {
      const { sistema, id } = comSateliteNovo(s, gigante.id, `J ${i + 1}`);
      s = { ...sistema, planetas: sistema.planetas.map((p) => (p.id === id ? { ...p, corpoCriado: true } : p)) };
    }
    return s;
  };

  it('um satélite novo nasce preso ao planeta, dentro da faixa e sem problemas', () => {
    const s = comLuas(4), luas = satelitesDe(s, gigante.id), [menor, maior] = faixaDoSatelite(s, gigante.id);
    expect(luas.map((l) => l.nome)).toEqual(['J 1', 'J 2', 'J 3', 'J 4']);
    for (const l of luas) {
      expect(l.centro).toEqual({ id: gigante.id, massa: 317.8, distancia: 5.2, excentricidade: gigante.corpo.excentricidade });
      expect(l.corpo.distancia).toBeGreaterThanOrEqual(menor);
      expect(l.corpo.distancia).toBeLessThanOrEqual(maior);
    }
    expect(todosOsProblemas(s)).toEqual([]);
    expect(astrosDe(s).map((a) => a.id)).toEqual([gigante.id]); // satélites não entram nas órbitas da estrela
  });

  it('avisa do satélite longe demais e do que cruza os anéis', () => {
    const s = comLuas(1), [l] = satelitesDe(s, gigante.id);
    const longe = trocarPlaneta(s, { ...l!, corpo: { ...l!.corpo, distancia: 0.3 } });
    expect(problemasDosSatelites(longe, gigante.id)).toMatchObject([{ tipo: 'longe', nivel: 'grave', ids: [l!.id], centro: gigante.id }]);
    const raio = 11.2 * 4.26e-5, comAnel = trocarPlaneta(s, { ...s.planetas[0]!, aneis: { interno: 1.2, externo: 2.2, gelo: 1, densidade: 0.7 } });
    const noAnel = trocarPlaneta(comAnel, { ...l!, corpo: { ...l!.corpo, distancia: 2 * raio } });
    expect(problemasDosSatelites(noAnel, gigante.id).map((p) => p.tipo)).toContain('anel');
  });

  it('o satélite acompanha o planeta, e some com ele', () => {
    const s = comLuas(2), j = s.planetas[0]!;
    const maior = trocarPlaneta(s, { ...j, corpo: { ...j.corpo, massa: 400, distancia: 6 } });
    for (const l of satelitesDe(maior, j.id)) expect(l.centro).toMatchObject({ massa: 400, distancia: 6 });
    expect(acertarSatelites({ ...s, planetas: s.planetas.filter((p) => p !== j) }).planetas).toEqual([]);
  });

  it('salvar e abrir guarda o planeta de cada satélite e os anéis', () => {
    const s0 = comLuas(1), aneis = { interno: 1.3, externo: 2.2, gelo: 0.8, densidade: 0.5 };
    const s = trocarPlaneta(s0, { ...s0.planetas[0]!, aneis });
    const { save, blocos } = new Conversor(criarSave('g')).paraSave(s, () => null);
    const aberto = deArquivo(paraArquivo(save, blocos)), c = new Conversor(aberto.save), lido = c.deSave(s.id)!;
    const [j, l] = lido.planetas.map((p) => c.abrir(p, aberto.blocos)!.escolhas);
    expect(j!.aneis).toEqual(aneis);
    expect(l!.centro).toEqual(s.planetas[1]!.centro);
    expect(l!.corpo).toEqual(s.planetas[1]!.corpo);
  });
});

describe('duplicar', () => {
  const retoque = (momentoMa: number) => ({ momentoMa, altura: new Int16Array(96).fill(500), bioma: null, rios: [] });

  it('a cópia de um planeta leva o começo, numa órbita sem problemas, e o original não muda', () => {
    const a = { ...comHistoria('Terra', 1), retoques: [retoque(0), retoque(20)], vidaForcada: true }, s = com(a);
    const { sistema, id } = comCopia(s, a, 'Terra (cópia)'), copia = sistema.planetas.find((p) => p.id === id)!;
    expect(sistema.planetas[0]).toBe(a);
    expect(copia).toMatchObject({ nome: 'Terra (cópia)', momento: 0, fotos: [], inicio: null, refazerAte: null, semente: a.semente, vidaForcada: true });
    expect(copia.id).not.toBe(a.id);
    expect(copia.continentes).toBe(a.inicio!.continentes);
    expect(copia.placas).toBe(a.inicio!.placas);
    expect(copia.retoques.map((r) => r.momentoMa)).toEqual([0]);
    expect(todosOsProblemas(sistema)).toEqual([]);
    expect(sistema.momento).toBe(s.momento);
  });

  it('a cópia de um satélite gira em volta do mesmo planeta, e a de um planeta vai sem os satélites', () => {
    const j = planeta('J', 5.2, 317.8, { corpo: { ...TERRA_DE_HOJE, tipo: 'gasoso', massa: 317.8, distancia: 5.2, dia: 9.9 }, placas: null, continentes: null });
    const novo = comSateliteNovo(com(j), j.id, 'J I'), s = { ...novo.sistema, planetas: novo.sistema.planetas.map((p) => (p.id === novo.id ? { ...p, corpoCriado: true } : p)) };
    const lua = satelitesDe(s, j.id)[0]!, copiaDaLua = comCopia(s, lua, 'J I (cópia)');
    expect(satelitesDe(copiaDaLua.sistema, j.id).map((l) => l.nome)).toEqual(['J I', 'J I (cópia)']);
    expect(problemasDosSatelites(copiaDaLua.sistema, j.id)).toEqual([]);
    const copiaDeJ = comCopia(s, j, 'J (cópia)');
    expect(satelitesDe(copiaDeJ.sistema, copiaDeJ.id)).toEqual([]);
  });

  it('a cópia de um sistema salvo tem identificadores novos, o lugar pedido e começa do começo', () => {
    const a = { ...comHistoria('A', 1), retoques: [retoque(0), retoque(20)] }, b = planeta('B', 2, 3);
    const s = { ...com(a, b), momento: 20 }, c = new Conversor(criarSave('g'));
    c.paraSave(s, (e) => (e.id === b.id ? { foto: { altura: new Int16Array(96).fill(-300) }, versao: VERSAO_DOS_CALCULOS } : null));
    const id = c.duplicarSistema(s.id, 'Cópia', [0.2, 0.1])!, copia = c.deSave(id)!, original = c.deSave(s.id)!;
    expect(copia).toMatchObject({ nome: 'Cópia', lugar: [0.2, 0.1], momento: 0, estrela: original.estrela });
    expect(copia.planetas.map((p) => [p.nome, p.momento, p.fotos.length])).toEqual([['A', 0, 0], ['B', 0, 0]]);
    expect(copia.planetas.some((p) => original.planetas.some((q) => q.id === p.id))).toBe(false);
    const [pa, pb] = copia.planetas.map((p) => p.fechado!);
    expect(pa!.retoques.map((r) => r.momentoMa)).toEqual([0]);
    // B estava pronto no começo: a cópia leva os mapas, nos mesmos blocos. A só estava pronto em outro momento.
    expect(pb!.gerado).toBe(true);
    expect(pa!.gerado).toBe(false);
    expect(blocosDoPlaneta(pb!)).toEqual(blocosDoPlaneta(original.planetas[1]!.fechado!));
    expect(c.duplicarSistema('nenhum', 'x', [0, 0])).toBeNull();
  });

  it('a cópia de um satélite salvo continua presa à cópia do planeta', () => {
    const j = planeta('J', 5.2, 317.8, { corpo: { ...TERRA_DE_HOJE, tipo: 'gasoso', massa: 317.8, distancia: 5.2, dia: 9.9 }, placas: null, continentes: null });
    const { sistema, id: lua } = comSateliteNovo(com(j), j.id, 'J I'), c = new Conversor(criarSave('g'));
    c.paraSave(sistema, () => null);
    const copia = c.deSave(c.duplicarSistema(sistema.id, 'Cópia', [0, 0.3])!)!;
    const [cj, cl] = copia.planetas;
    expect(cl!.id).not.toBe(lua);
    expect(cl!.centro!.id).toBe(cj!.id);
  });
});

describe('cinturões e cometas', () => {
  it('nascem sem avisos num sistema parecido com o Solar, e voltam iguais do save', () => {
    let s = com(planeta('Terra', 1), planeta('Júpiter', 5.2, 317.8));
    s = comCinturaoNovo(s, 'Principal').sistema;
    expect(s.cinturoes[0]).toMatchObject({ interno: 2.2, externo: 3.3 });
    s = comCometaNovo(s, 'Halley').sistema;
    expect(s.cometas[0]).toMatchObject({ periastro: 0.586, afastamento: 35.1 });
    expect(avisosDosPequenos(s).map((a) => [a.tipo, a.planetas.length])).toEqual([['cruza', 2]]);
    s = comCometaNovo(s, 'Outro').sistema; // os seguintes são sorteados
    expect(s.cometas[1]!.periastro).not.toBe(0.586);
    const { save, blocos } = new Conversor(criarSave('g')).paraSave(s, () => null);
    const lido = new Conversor(deArquivo(paraArquivo(save, blocos)).save).deSave(s.id)!;
    expect(lido.cinturoes).toEqual(s.cinturoes);
    expect(lido.cometas).toEqual(s.cometas);
  });
});

describe('duas e três estrelas', () => {
  const companheira = (massa: number, distancia: number) => ({ tipo: 'estrela' as const, massa, distancia, excentricidade: 0, periastro: 0, posicao: 0, plano: 0, no: 0 });

  it('um planeta novo num par próximo gira em volta das duas, e um longe demais da estrela dele ganha aviso e Corrigir', () => {
    const par = { ...sistemaInicial(), estrelaCriada: true, estrela: { ...sistemaInicial().estrela, companheiras: [companheira(0.8, 0.1)] } };
    const { sistema, id } = comPlanetaNovo(par, 'Terra');
    expect(sistema.planetas[0]!.corpo.em).toBe('AB');
    expect(problemasDe(sistema, astrosDe(sistema))).toEqual([]);
    // Num par largo, fica em volta da primeira; levado para longe, recebe o aviso, e o Corrigir o traz de volta.
    const largo = { ...par, estrela: { ...par.estrela, companheiras: [companheira(0.8, 20)] } }, s = comPlanetaNovo(largo, 'Terra').sistema;
    expect(s.planetas[0]!.corpo.em).toBeUndefined();
    const longe = trocarPlaneta(s, { ...s.planetas[0]!, corpoCriado: true, corpo: { ...s.planetas[0]!.corpo, distancia: 6 } });
    expect(problemasDe(longe, astrosDe(longe))).toMatchObject([{ tipo: 'estrelas', lado: 'fora' }]);
    const perto = distanciaCorrigida(longe, astrosDe(longe), longe.planetas[0]!.id)!;
    expect(perto).toBeLessThan(6);
    expect(id).toBeTruthy();
  });

  it('excluir uma companheira tira quem girava em volta dela e muda quem girava em volta do par', () => {
    const estrela = { ...sistemaInicial().estrela, companheiras: [companheira(0.5, 30), companheira(0.4, 600)] };
    let s: Sistema = { ...com(planeta('A1', 1), planeta('B1', 1, 1, { corpo: { ...TERRA_DE_HOJE, em: 'B' } }), planeta('AB1', 100, 1, { corpo: { ...TERRA_DE_HOJE, distancia: 100, em: 'AB' } }),
      planeta('C1', 1, 1, { corpo: { ...TERRA_DE_HOJE, em: 'C' } })), estrela };
    s = comCinturaoNovo(s, 'Cinturão').sistema;
    const sem = semCompanheira(s, 1);
    expect(sem.estrela.companheiras).toEqual([companheira(0.4, 600)]);
    expect(sem.planetas.map((p) => [p.nome, p.corpo.em])).toEqual([['A1', undefined], ['AB1', undefined], ['C1', 'B']]);
    expect(semCompanheira(semCompanheira(s, 2), 1).estrela.companheiras).toBeUndefined();
  });

  it('a estrela com companheiras e os hospedeiros voltam iguais do save', () => {
    const estrela = { massa: 10, idade: 3, metais: 0, tipo: 'buracoNegro' as const, companheiras: [{ ...companheira(1, 40), tipo: 'anaBranca' as const, massa: 0.6 }] };
    let s: Sistema = { ...com(planeta('Terra', 1, 1, { corpo: { ...TERRA_DE_HOJE, em: 'B' } })), estrela };
    s = comCometaNovo(s, 'Cometa').sistema;
    const { save, blocos } = new Conversor(criarSave('g')).paraSave(s, () => null);
    const lido = new Conversor(deArquivo(paraArquivo(save, blocos)).save).deSave(s.id)!;
    expect(lido.estrela).toEqual(estrela);
    expect(lido.planetas[0]!.corpo.em).toBe('B');
    expect(lido.cometas).toEqual(s.cometas);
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

describe('save da versão 6, feito pelo programa da parte 7', () => {
  it('abre igual, sem satélites nem anéis, e com o mesmo céu', async () => {
    const { readFileSync } = await import('node:fs');
    const pasta = new URL('../armazenamento/exemplos/', import.meta.url);
    const esperado = JSON.parse(readFileSync(new URL('versao6.esperado.json', pasta), 'utf8')) as Sistema;
    const aberto = deArquivo(readFileSync(new URL('versao6.galaxia', pasta)));
    expect(aberto.save.galaxia).toMatchObject({ tipo: 'irregular', metais: -0.4, corDoDisco: '#336699' });
    const c = new Conversor(aberto.save), s = c.deSave(aberto.save.sistemas[0]!.id)!;
    expect(s).toMatchObject({ nome: esperado.nome, lugar: esperado.lugar, estrela: esperado.estrela, momento: 30 });
    const antes = esperado.planetas;
    const planetas = s.planetas.map((p) => c.abrir(p, aberto.blocos)!);
    expect(planetas.map((p) => p.escolhas.nome)).toEqual(antes.map((p) => p.nome));
    for (const [i, p] of planetas.entries()) {
      expect(p.escolhas).toMatchObject({ corpo: antes[i]!.corpo, corpoCriado: antes[i]!.corpoCriado, centro: null, aneis: null });
      expect(calcularMundo(p.escolhas.corpo, s.estrela, calcularEstrela(s.estrela))).toEqual(calcularMundo(antes[i]!.corpo, esperado.estrela, calcularEstrela(esperado.estrela)));
    }
    const [velho] = planetas;
    expect(Array.from(velho!.escolhas.placas!)).toEqual(Array.from({ length: 96 }, (_, i) => i % 4));
    expect(velho!.escolhas.fotos.map((f) => f.momentoMa)).toEqual([15, 30]);
    expect(velho!.momento).toBe(30);
  });
});
