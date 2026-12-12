import { expect, it } from 'vitest';
import { LinhaDeAcoes } from './linhaDeAcoes';

it('desfaz, refaz e descarta o futuro ao agir de novo', () => {
  const l = new LinhaDeAcoes(0);
  l.aplicar('um', 1);
  l.aplicar('dois', 2);
  expect(l.paraDesfazer).toBe('dois');
  expect([l.desfazer(), l.atual, l.paraRefazer]).toEqual([true, 1, 'dois']);
  expect([l.refazer(), l.atual]).toEqual([true, 2]);
  l.desfazer();
  l.aplicar('três', 3);
  expect([l.refazer(), l.atual]).toEqual([false, 3]);
});

it('guarda só o limite de ações', () => {
  const l = new LinhaDeAcoes(0);
  for (let i = 1; i <= 60; i++) l.aplicar(`${i}`, i);
  let vezes = 0;
  while (l.desfazer()) vezes++;
  expect([vezes, l.atual]).toEqual([50, 10]);
});
