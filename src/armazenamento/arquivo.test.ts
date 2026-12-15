import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { SOL } from '../nucleo/estrela';
import { GALAXIAS, LUGAR_DO_SOL, VIA_LACTEA } from '../nucleo/galaxia';
import { TERRA_DE_HOJE } from '../nucleo/mundo';
import { ORBITA_PLANA } from '../nucleo/orbitas';
import { deArquivo, paraArquivo } from './arquivo';
import {
  VERSAO_DO_FORMATO, VERSAO_DOS_CALCULOS, adicionarBloco, criarSave, type Blocos,
} from './formato';

function exemplo() {
  const blocos: Blocos = new Map();
  const save = criarSave('Galáxia de teste');
  save.sistemas.push({
    id: 's', nome: 'Sistema', lugar: [0.2, -0.4], estrela: { massa: 0.8, idade: 6, metais: 0.1, criada: true }, momentoMa: 10, cinturoes: [], cometas: [], planetas: [{
      id: 'p', nome: 'Planeta', semente: 'abc', versaoDosCalculos: VERSAO_DOS_CALCULOS, momentoMa: 10, gerado: true, refazerAte: null,
      corpo: { ...TERRA_DE_HOJE, massa: 2, criado: true }, orbita: ORBITA_PLANA, centro: null, aneis: null,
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
      retoques: [{
        momentoMa: 10, altura: adicionarBloco(blocos, Int16Array.from({ length: 96 }, (_, i) => i - 40)), bioma: adicionarBloco(blocos, new Uint8Array(96).fill(3)),
        rios: [adicionarBloco(blocos, Float32Array.of(1, 0, 0, 0.9, 0.1, 0, 0.8, 0.2, 0))],
      }],
      vidaForcada: true,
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
    expect(deArquivo(paraArquivo(save, blocos)).blocos.size).toBe(9);
  });

  it('abre um save da versão 1, que não tinha desenho', () => {
    const { save, blocos } = exemplo();
    const antigo = structuredClone(save) as { versaoDoFormato: number; sistemas: { planetas: { desenho?: unknown; retoques?: unknown }[] }[] };
    antigo.versaoDoFormato = 1;
    delete antigo.sistemas[0]!.planetas[0]!.desenho;
    delete antigo.sistemas[0]!.planetas[0]!.retoques;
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
    expect(aberto.save).toEqual({ ...save, sistemas: [{ ...save.sistemas[0], lugar: LUGAR_DO_SOL }] });
  });

  it('abre um save da versão 4, que tinha um planeta só e deixava desenhar antes de confirmar', () => {
    const antigo = (mudar: (s: ReturnType<typeof exemplo>['save']['sistemas'][0]) => void) => {
      const { save, blocos } = exemplo(), s = save.sistemas[0]!;
      save.versaoDoFormato = 4;
      delete (s as { momentoMa?: number }).momentoMa;
      delete (s.planetas[0] as { orbita?: unknown }).orbita;
      mudar(s);
      return deArquivo(paraArquivo(save, blocos));
    };
    expect(antigo(() => {}).save.versaoDoFormato).toBe(VERSAO_DO_FORMATO);
    const desenhado = antigo((s) => { s.estrela.criada = false; s.planetas[0]!.corpo.criado = false; }).save.sistemas[0]!;
    expect(desenhado).toMatchObject({ momentoMa: 10, estrela: { criada: true }, planetas: [{ corpo: { criado: true }, orbita: ORBITA_PLANA }] });
    // Um planeta que nunca foi confirmado nem desenhado era só a prévia.
    const vazio = antigo((s) => {
      Object.assign(s.planetas[0]!, { gerado: false, momentoMa: 0, historico: [], desenho: null });
      s.planetas[0]!.corpo.criado = false;
    }).save.sistemas[0]!;
    expect(vazio).toMatchObject({ momentoMa: 0, estrela: { criada: true }, planetas: [] });
  });

  it('abre um save da versão 5, que não guardava a galáxia', () => {
    const abrir = (criada: boolean) => {
      const { save, blocos } = exemplo(), antigo = save as Partial<typeof save>;
      antigo.versaoDoFormato = 5;
      delete antigo.galaxia;
      delete (save.sistemas[0] as { lugar?: unknown }).lugar;
      save.sistemas[0]!.estrela.criada = criada;
      return { antes: structuredClone(save), depois: deArquivo(paraArquivo(save, blocos)).save };
    };
    const { antes, depois } = abrir(true);
    expect(depois).toEqual({ ...antes, versaoDoFormato: VERSAO_DO_FORMATO, galaxia: VIA_LACTEA, sistemas: [{ ...antes.sistemas[0], lugar: LUGAR_DO_SOL }] });
    expect(abrir(false).depois.sistemas).toEqual([]); // a estrela era só a prévia
  });

  it('abre um save da versão 6, que não tinha satélites nem anéis', () => {
    const { save, blocos } = exemplo(), antes = structuredClone(save);
    save.versaoDoFormato = 6;
    for (const p of save.sistemas[0]!.planetas) { delete (p as Partial<typeof p>).centro; delete (p as Partial<typeof p>).aneis; }
    expect(deArquivo(paraArquivo(save, blocos)).save).toEqual({ ...antes, versaoDoFormato: VERSAO_DO_FORMATO });
  });

  it('abre um save da versão 7, que não tinha cinturões nem cometas', () => {
    const { save, blocos } = exemplo(), antes = structuredClone(save);
    save.versaoDoFormato = 7;
    for (const s of save.sistemas) { delete (s as Partial<typeof s>).cinturoes; delete (s as Partial<typeof s>).cometas; }
    expect(deArquivo(paraArquivo(save, blocos)).save).toEqual({ ...antes, versaoDoFormato: VERSAO_DO_FORMATO });
  });

  it('abre um save da versão 9, que não tinha edições do God Mode', () => {
    const { save, blocos } = exemplo(), antes = structuredClone(save);
    save.versaoDoFormato = 9;
    for (const p of save.sistemas[0]!.planetas) delete (p as Partial<typeof p>).retoques;
    for (const p of antes.sistemas[0]!.planetas) p.retoques = [];
    expect(deArquivo(paraArquivo(save, blocos)).save).toEqual({ ...antes, versaoDoFormato: VERSAO_DO_FORMATO });
  });

  it('abre um save da versão 10, que não tinha vida forçada', () => {
    const { save, blocos } = exemplo(), antes = structuredClone(save);
    save.versaoDoFormato = 10;
    for (const p of save.sistemas[0]!.planetas) delete (p as Partial<typeof p>).vidaForcada;
    for (const p of antes.sistemas[0]!.planetas) p.vidaForcada = false;
    expect(deArquivo(paraArquivo(save, blocos)).save).toEqual({ ...antes, versaoDoFormato: VERSAO_DO_FORMATO });
  });

  it('guarda cinturões e cometas', () => {
    const { save, blocos } = exemplo(), s = save.sistemas[0]!;
    s.cinturoes.push({ id: 'c', nome: 'Cinturão', interno: 2.2, externo: 3.3, massa: 4e-4, gelo: 0.1, espessura: 8 });
    s.cometas.push({ id: 'h', nome: 'Halley', periastro: 0.586, afastamento: 35.1, raio: 5.5, orbita: { ...ORBITA_PLANA, plano: 162 } });
    expect(deArquivo(paraArquivo(save, blocos)).save).toEqual(save);
  });

  it('guarda satélites e anéis', () => {
    const { save, blocos } = exemplo(), [p] = save.sistemas[0]!.planetas;
    save.sistemas[0]!.planetas.push({ ...structuredClone(p!), id: 'l', nome: 'Lua', centro: 'p', desenho: null, historico: [], gerado: false });
    p!.aneis = { interno: 1.2, externo: 2.1, gelo: 0.9, densidade: 0.6 };
    expect(deArquivo(paraArquivo(save, blocos)).save).toEqual(save);
  });

  it('guarda a aparência da galáxia', () => {
    const save = criarSave('g', { ...GALAXIAS.irregular, metais: -0.7, corDoDisco: '#123456' });
    expect(deArquivo(paraArquivo(save, new Map())).save).toEqual(save);
  });

  it('recusa arquivos estranhos, incompletos ou de versão mais nova', () => {
    const { save, blocos } = exemplo();
    const so = (texto: object) => zipSync({ 'galaxia.json': strToU8(JSON.stringify(texto)) });
    expect(motivo(() => deArquivo(new Uint8Array([1, 2, 3])))).toBe('invalido');
    expect(motivo(() => deArquivo(so({ a: 1 })))).toBe('invalido');
    expect(motivo(() => deArquivo(so({ ...save, versaoDoFormato: VERSAO_DO_FORMATO + 1 })))).toBe('versaoNova');
    expect(motivo(() => deArquivo(so(save)))).toBe('incompleto');
    for (const ruim of [{ galaxia: null }, { galaxia: { ...VIA_LACTEA, tipo: 'x' } }, { alteradoEm: 5 }, { sistemas: [{ id: 's' }] }, { versaoDoFormato: 3, sistemas: [{}] }])
      expect(motivo(() => deArquivo(so({ ...save, ...ruim })))).toBe('invalido');
    blocos.clear();
    expect(motivo(() => paraArquivo(save, blocos))).toBe('incompleto');
  });
});
