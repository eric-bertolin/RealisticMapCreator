import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { SOL } from '../nucleo/estrela';
import { TERRA_DE_HOJE } from '../nucleo/mundo';
import { deArquivo, paraArquivo } from './arquivo';
import {
  VERSAO_DO_FORMATO, VERSAO_DOS_CALCULOS, adicionarBloco, criarSave, type Blocos,
} from './formato';

function exemplo() {
  const blocos: Blocos = new Map();
  const save = criarSave('Galáxia de teste');
  save.sistemas.push({
    id: 's', nome: 'Sistema', estrela: { massa: 0.8, idade: 6, metais: 0.1, criada: true }, planetas: [{
      id: 'p', nome: 'Planeta', semente: 'abc', versaoDosCalculos: VERSAO_DOS_CALCULOS, momentoMa: 10, gerado: true, refazerAte: null,
      corpo: { ...TERRA_DE_HOJE, massa: 2, criado: true },
      desenho: {
        n: 4, crostaUnica: false, quantidadeDePlacas: 8, agua: 1, ilhas: true, giros: [[0, 4, 0]],
        placas: adicionarBloco(blocos, new Uint8Array(96)), continentes: adicionarBloco(blocos, new Uint8Array(96).fill(1)),
      },
      historico: [0, 10].map((momentoMa) => ({
        momentoMa, n: 4, camadas: {
          altura: adicionarBloco(blocos, Int16Array.from({ length: 96 }, (_, i) => i * 100 - 5000)),
          placa: adicionarBloco(blocos, new Uint8Array(96).fill(momentoMa)),
        },
      })),
    }],
  });
  return { save, blocos };
}

const motivo = (f: () => unknown) => {
  try { f(); } catch (e) { return (e as { motivo?: string }).motivo; }
  return 'nenhum';
};

describe('arquivo do save', () => {
  it('salvar e abrir não altera nada, inclusive o histórico', () => {
    const original = exemplo();
    expect(deArquivo(paraArquivo(original.save, original.blocos))).toEqual(original);
  });

  it('deixa de fora blocos que ninguém cita', () => {
    const { save, blocos } = exemplo();
    adicionarBloco(blocos, new Float32Array(1000));
    expect(deArquivo(paraArquivo(save, blocos)).blocos.size).toBe(6);
  });

  it('abre um save da versão 1, que não tinha desenho', () => {
    const { save, blocos } = exemplo();
    const antigo = structuredClone(save) as { versaoDoFormato: number; sistemas: { planetas: { desenho?: unknown }[] }[] };
    antigo.versaoDoFormato = 1;
    delete antigo.sistemas[0]!.planetas[0]!.desenho;
    const aberto = deArquivo(paraArquivo(antigo as never, blocos));
    expect(aberto.save.versaoDoFormato).toBe(VERSAO_DO_FORMATO);
    expect(aberto.save.sistemas[0]!.planetas[0]!.desenho).toBeNull();
    expect(aberto.blocos.size).toBe(4);
  });

  it('abre um save da versão 2, em que todo planeta era a Terra', () => {
    const { save, blocos } = exemplo();
    const antigo = structuredClone(save) as { versaoDoFormato: number; sistemas: { estrela?: unknown; planetas: { corpo?: unknown }[] }[] };
    antigo.versaoDoFormato = 2;
    delete antigo.sistemas[0]!.estrela;
    delete antigo.sistemas[0]!.planetas[0]!.corpo;
    const [sistema] = deArquivo(paraArquivo(antigo as never, blocos)).save.sistemas;
    expect(sistema!.estrela).toEqual({ ...SOL, criada: true });
    expect(sistema!.planetas[0]!.corpo).toEqual({ ...TERRA_DE_HOJE, criado: true });
    expect(sistema!.planetas[0]!.desenho).toEqual(save.sistemas[0]!.planetas[0]!.desenho);
  });

  it('abre um save da versão 3, que só tinha o momento do desenho', () => {
    const { save, blocos } = exemplo();
    const antigo = structuredClone(save) as { versaoDoFormato: number; sistemas: { planetas: { gerado?: unknown; refazerAte?: unknown }[] }[] };
    antigo.versaoDoFormato = 3;
    delete antigo.sistemas[0]!.planetas[0]!.gerado;
    delete antigo.sistemas[0]!.planetas[0]!.refazerAte;
    const aberto = deArquivo(paraArquivo(antigo as never, blocos));
    expect(aberto.save).toEqual(save);
  });

  it('recusa arquivos estranhos, incompletos ou de versão mais nova', () => {
    const { save, blocos } = exemplo();
    const so = (texto: object) => zipSync({ 'galaxia.json': strToU8(JSON.stringify(texto)) });
    expect(motivo(() => deArquivo(new Uint8Array([1, 2, 3])))).toBe('invalido');
    expect(motivo(() => deArquivo(so({ a: 1 })))).toBe('invalido');
    expect(motivo(() => deArquivo(so({ ...save, versaoDoFormato: VERSAO_DO_FORMATO + 1 })))).toBe('versaoNova');
    expect(motivo(() => deArquivo(so(save)))).toBe('incompleto');
    blocos.clear();
    expect(motivo(() => paraArquivo(save, blocos))).toBe('incompleto');
  });
});
