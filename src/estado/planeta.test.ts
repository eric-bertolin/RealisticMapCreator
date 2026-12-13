import { expect, it } from 'vitest';
import { deArquivo, paraArquivo } from '../armazenamento/arquivo';
import { SOL } from '../nucleo/estrela';
import { TERRA_DE_HOJE } from '../nucleo/mundo';
import { Conversor, envelhecidos, escolhasIniciais, instanteDe, mesmoRelevo, mudarEscolhas, paraDesenho, trocarEstrela, type Escolhas, type Instante } from './planeta';

const nomes = { sistema: 's', planeta: 'p' };
const completas = (): Escolhas => ({
  ...escolhasIniciais(), placas: new Uint8Array(96).fill(1), giros: [[0, 1, 2], [3, 4, 5.5]],
  continentes: new Uint8Array(96).fill(1), agua: 0.7,
  estrela: { massa: 0.8, idade: 6, metais: 0.2 }, estrelaCriada: true, corpo: { ...TERRA_DE_HOJE, massa: 1.4, distancia: 0.6 }, corpoCriado: true,
});

it('salvar e abrir devolve as mesmas escolhas', () => {
  const escolhas = completas();
  const foto = { altura: new Int16Array(96).fill(-300) };
  const { save, blocos } = new Conversor('g').paraSave(escolhas, foto, nomes);
  const aberto = deArquivo(paraArquivo(save, blocos));
  expect(new Conversor('g', aberto.save).deSave(aberto.blocos)).toEqual({ escolhas, momento: 0, relevo: true, formulasAntigas: false });
  // Um planeta feito com fórmulas anteriores é reconhecido, para a tela perguntar antes de refazer.
  aberto.save.sistemas[0]!.planetas[0]!.versaoDosCalculos = 1;
  expect(new Conversor('g', aberto.save).deSave(aberto.blocos)!.formulasAntigas).toBe(true);
});

const foto = (momentoMa: number): Instante => ({
  momentoMa, estado: new Uint8Array(8).fill(momentoMa), giros: [[1, 0, 0]],
  resumo: { co2: 3e-4, temperatura: 16, perdida: 0.07, terra: 0.3, placas: 1, eventos: [{ momentoMa, tipo: 'colisao' }] },
});
/** Três fotos, com a tela no momento 20. */
const comHistoria = (): Escolhas => {
  const e = completas();
  return {
    ...e, momento: 20, fotos: [foto(10), foto(20), foto(30)], inicio: { placas: e.placas, giros: e.giros, continentes: e.continentes },
    placas: new Uint8Array(96), giros: [[1, 0, 0]], continentes: new Uint8Array(96),
  };
};

it('salvar e abrir devolve a história, inclusive o que foi redesenhado nela', () => {
  const e = mudarEscolhas(comHistoria(), { continentes: new Uint8Array(96).fill(1) }).novas;
  const { save, blocos } = new Conversor('g').paraSave(e, { altura: new Int16Array(96) }, nomes);
  const aberto = deArquivo(paraArquivo(save, blocos)), lido = new Conversor('g', aberto.save).deSave(aberto.blocos)!;
  expect(lido.momento).toBe(20);
  expect(lido.relevo).toBe(true);
  // Abre no começo; os mapas do momento da tela saem do estado guardado.
  expect(lido.escolhas).toEqual({ ...e, ...e.inicio, momento: 0, inicio: null });
});

it('mudar o passado apaga só o que vem depois, e mudar o começo apaga tudo', () => {
  const e = comHistoria(), continentes = new Uint8Array(96).fill(1);
  const meio = mudarEscolhas(e, { continentes });
  expect(meio.perde).toBe('depois');
  expect(meio.novas.fotos.map((f) => f.momentoMa)).toEqual([10, 20]);
  expect(meio.novas.refazerAte).toBe(30);
  expect(instanteDe(meio.novas)!.edicao).toEqual({ placas: e.placas, giros: e.giros, continentes });
  expect(instanteDe(e)!.edicao).toBeUndefined(); // a versão de antes continua intacta, para o desfazer
  // Sem nada depois, outra mudança não precisa de aviso.
  expect(mudarEscolhas(meio.novas, { giros: [] }).perde).toBe('nada');

  const tudo = mudarEscolhas(e, { corpo: { ...e.corpo, massa: 2 } });
  expect(tudo.perde).toBe('tudo');
  expect(tudo.novas).toMatchObject({ momento: 0, inicio: null, fotos: [], refazerAte: 30, continentes: e.inicio!.continentes });
  // Nada muda de fato, ou não afeta a história.
  expect(mudarEscolhas(e, { corpo: { ...e.corpo } }).perde).toBe('nada');
  expect(mudarEscolhas(e, { agua: 2, ilhas: false, quantidadeDePlacas: 9 }).perde).toBe('nada');
});

it('a estrela, o ar e a água são os do momento da tela', () => {
  const e = comHistoria(), h = envelhecidos(e);
  expect(h.estrela.idade).toBeCloseTo(6.02);
  expect(h.corpo.co2).toBe(3e-4);
  expect(h.restante).toBeCloseTo(0.9);
  expect(envelhecidos({ ...e, momento: 0 })).toEqual({ estrela: e.estrela, corpo: e.corpo, restante: 1 });
  expect(mesmoRelevo(e, { ...e, momento: 30 })).toBe(false);
});

it('um mapa que não mudou continua no mesmo bloco, e o planeta é o mesmo', () => {
  const c = new Conversor('g'), e = completas();
  const a = c.paraSave(e, null, nomes).save;
  const b = c.paraSave({ ...e, continentes: new Uint8Array(96) }, null, nomes).save;
  const desenho = (s: typeof a) => s.sistemas[0]!.planetas[0]!.desenho!;
  expect(desenho(b).placas).toEqual(desenho(a).placas);
  expect(desenho(b).continentes).not.toEqual(desenho(a).continentes);
  expect(b.sistemas[0]!.planetas[0]!.id).toBe(a.sistemas[0]!.planetas[0]!.id);
});

it('sabe quando o relevo precisa ser refeito', () => {
  const e = completas();
  expect(mesmoRelevo(e, { ...e, agua: 3, quantidadeDePlacas: 8 })).toBe(true);
  expect(mesmoRelevo(e, { ...e, giros: [] })).toBe(false);
  // Estrela e planeta mudam o clima e o relevo; argônio e oxigênio, não.
  expect(mesmoRelevo(e, { ...e, corpo: { ...e.corpo, massa: 2 } })).toBe(false);
  expect(mesmoRelevo(e, { ...e, estrela: { ...e.estrela, idade: 3 } })).toBe(false);
  expect(mesmoRelevo(e, { ...e, corpo: { ...e.corpo, oxigenio: 0.1 } })).toBe(true);
  expect(mesmoRelevo({ ...e, crostaUnica: true }, { ...e, crostaUnica: true, giros: [] })).toBe(true);
});

it('antes de ser criado, o planeta acompanha a zona habitável da estrela', () => {
  const e = escolhasIniciais(), ana = { massa: 0.3, idade: 5, metais: 0 };
  expect(trocarEstrela(e, SOL).corpo).toEqual(TERRA_DE_HOJE);
  expect(trocarEstrela(e, ana).corpo!.distancia).toBeLessThan(0.12);
  expect(trocarEstrela({ ...e, corpoCriado: true }, ana).corpo).toBeUndefined();
});

it('só gera com continentes e, nas placas móveis, com placas', () => {
  const e = completas();
  expect(paraDesenho(e)).not.toBeNull();
  expect(paraDesenho({ ...e, continentes: null })).toBeNull();
  expect(paraDesenho({ ...e, placas: null })).toBeNull();
  expect(paraDesenho({ ...e, placas: null, crostaUnica: true })).not.toBeNull();
});
