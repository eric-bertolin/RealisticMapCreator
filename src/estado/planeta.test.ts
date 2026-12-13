import { expect, it } from 'vitest';
import { deArquivo, paraArquivo } from '../armazenamento/arquivo';
import { SOL } from '../nucleo/estrela';
import { TERRA_DE_HOJE } from '../nucleo/mundo';
import { Conversor, escolhasIniciais, mesmoRelevo, paraDesenho, trocarEstrela, type Escolhas } from './planeta';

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
  expect(new Conversor('g', aberto.save).deSave(aberto.blocos)).toEqual({ escolhas, relevo: true, formulasAntigas: false });
  // Um planeta feito com fórmulas anteriores é reconhecido, para a tela perguntar antes de refazer.
  aberto.save.sistemas[0]!.planetas[0]!.versaoDosCalculos = 1;
  expect(new Conversor('g', aberto.save).deSave(aberto.blocos)!.formulasAntigas).toBe(true);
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
