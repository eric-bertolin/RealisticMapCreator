import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { montarClima, montarMundo, sortearDesenho } from '../nucleo/apoioDeTeste';
import { GRADE_DO_CLIMA, resumirTerreno } from '../nucleo/clima';
import { TERRA } from '../nucleo/constantes';
import { LATLON_PEQUENO, exportarPlaneta, type PedidoDeExportacao } from '../nucleo/exportacao';
import { celulaDaDirecao, GRADE_MEDIA, totalDeCelulas } from '../nucleo/grade';
import { calcularRecursos, paraTela, semMoldura } from '../nucleo/mapaDeRecursos';
import { GEMAS, MINERAIS, SOLOS, FERTILIDADE } from '../nucleo/recursos';
import { calcularSuperficie } from '../nucleo/superficie';
import { concluir } from '../nucleo/tarefa';
import { tarefas } from './tarefas';

const BYTES = { uint8: 1, uint16: 2, int16: 2, float32: 4 } as const;

function montarPedido(largura: number): PedidoDeExportacao {
  const n = GRADE_MEDIA, desenho = sortearDesenho('exportar');
  const mundo = montarMundo(desenho, n);
  const relevo = concluir(tarefas.rios({ semente: desenho.semente, restante: 1, altura: mundo.bruta, n }));
  const clima = montarClima(relevo.nivel, n), porFace = n * n;
  const faces = [0, 1, 2, 3, 4, 5].map((face) => concluir(calcularSuperficie({
    n, face, altura: relevo.nivel.subarray(face * porFace, (face + 1) * porFace), temperatura: clima.ar.temperatura, chuva: clima.chuva, condicoes: TERRA,
  })));
  const texturas = concluir(tarefas.texturas({
    n, faces, ar: clima.ar, chuva: clima.chuva, corrente: clima.corrente, terreno: resumirTerreno(relevo.nivel, n, GRADE_DO_CLIMA), nivel: relevo.nivel, condicoes: TERRA,
  }));
  const c = mundo.campos;
  return {
    geral: { nome: 'Teste' }, textos: { descricoes: { altura: 'Altura do chão' }, leiaMe: 'leia' }, largura, raio: 1, gravidade: 1, vida: true,
    fino: { n, superficie: relevo.superficie, drenagem: relevo.drenagem, climaComMoldura: texturas.vida },
    clima: { temperatura: texturas.temperatura, chuva: texturas.chuva, vento: texturas.vento, corrente: texturas.corrente },
    mensal: texturas.mensal,
    crosta: {
      n: c.n, costa: c.costa, limite: c.limite, sobe: c.sobe, colide: c.colide, largo: c.largo, abre: c.abre, historia: null,
      marcos: mundo.marcos, idade: mundo.idade, continentes: desenho.continentes, placas: desenho.placas,
    },
    momentoMa: 0,
    historia: [{ momentoMa: 0, continentes: desenho.continentes, placas: desenho.placas, resumo: null, giros: desenho.giros }],
    imagens: [{ nome: 'natural', largura, altura: largura / 2, rgba: new Uint8Array(2 * largura * largura).fill(128) }],
    cores: { solo: SOLOS.map(() => '#808080'), rocha: ['#000000', '#111111', '#222222', '#333333', '#444444', '#555555'] },
  };
}

describe('exportação do planeta', () => {
  const largura = 256, pedido = montarPedido(largura), arquivos = unzipSync(concluir(exportarPlaneta(pedido)));
  const json = JSON.parse(strFromU8(arquivos['planeta.json']!)) as {
    nome: string; arquivos: { caminho: string; tipo: keyof typeof BYTES; grade: string; n?: number; largura?: number; altura?: number; camadas?: number; descricao: string; escala?: number }[];
    legendas: { solo: [number, string, number][] }; historia: { pasta: string }[];
  };
  const ler = (caminho: string) => {
    const d = json.arquivos.find((a) => a.caminho === caminho)!, b = arquivos[caminho]!.slice().buffer;
    return { d, v: d.tipo === 'float32' ? new Float32Array(b) : d.tipo === 'uint16' ? new Uint16Array(b) : d.tipo === 'int16' ? new Int16Array(b) : new Uint8Array(b) };
  };

  it('descreve cada arquivo com o tamanho certo', () => {
    expect(json.nome).toBe('Teste');
    expect(arquivos['LEIA-ME.txt']).toBeDefined();
    for (const a of json.arquivos) {
      expect(arquivos[a.caminho], a.caminho).toBeDefined();
      if (a.caminho.endsWith('.png')) continue;
      const pontos = a.grade === 'programa' ? totalDeCelulas(a.n!) : a.largura! * a.altura!;
      expect(arquivos[a.caminho]!.byteLength, a.caminho).toBe(pontos * BYTES[a.tipo] * (a.camadas ?? 1));
    }
    expect(json.arquivos.find((a) => a.caminho === 'grade/altura.bin')!.descricao).toBe('Altura do chão');
    for (const m of MINERAIS) expect(arquivos[`grade/minerios/${m}.bin`], m).toBeDefined();
    for (const g of GEMAS) expect(arquivos[`grade/gemas/${g}.bin`], g).toBeDefined();
    expect(arquivos['grade/minerios/diamante.bin']).toBeUndefined();
    expect(arquivos['latlon/mensal/temperatura.bin']!.byteLength).toBe(LATLON_PEQUENO.largura * LATLON_PEQUENO.altura * 2 * 13);
    expect(arquivos[`${json.historia[0]!.pasta}grade/crosta.bin`]).toBeDefined();
  });

  it('põe cada ponto do mapa plano no lugar certo', () => {
    const grade = ler('grade/clima.bin').v, plano = ler('latlon/clima.bin').v, n = GRADE_MEDIA, altura = largura / 2;
    let iguais = 0, total = 0;
    for (let y = 5; y < altura; y += 11)
      for (let x = 3; x < largura; x += 13) {
        const lat = Math.PI / 2 - ((y + 0.5) / altura) * Math.PI, lon = -Math.PI + ((x + 0.5) / largura) * 2 * Math.PI;
        const k = celulaDaDirecao(n, Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon));
        total++;
        if (plano[y * largura + x] === grade[k]) iguais++;
      }
    expect(iguais).toBe(total);
  });

  it('dá solo e fertilidade só em terra, coerentes com a legenda', () => {
    const solo = ler('grade/solo.bin').v, fertilidade = ler('grade/fertilidade.bin').v, altura = ler('grade/altura.bin').v, npp = ler('grade/produtividade.bin').v;
    let terra = 0, comSolo = 0;
    for (let k = 0; k < solo.length; k++) {
      if (altura[k]! <= 0) { expect(solo[k]).toBe(0); expect(npp[k]).toBe(0); continue; }
      terra++;
      if (solo[k]) comSolo++;
      expect(fertilidade[k]).toBe(FERTILIDADE[solo[k]!]);
    }
    expect(comSolo / terra).toBeGreaterThan(0.8);
    expect(json.legendas.solo.map((l) => l[1])).toContain('molissolo');
    expect(Math.max(...npp)).toBeGreaterThan(1000);
  });

  it('acha minérios onde as placas dizem', () => {
    const algum = (m: string) => ler(`grade/minerios/${m}.bin`).v.some((v) => v > 50);
    expect(algum('cobre')).toBe(true);
    expect(algum('zinco')).toBe(true);
  });

  it('mostra na tela os mesmos recursos que exporta', () => {
    const tela = paraTela(concluir(calcularRecursos(pedido))), mn = tela.mn, m = 6 * (mn + 2) ** 2;
    const comparar = (pilha: Uint8Array, i: number, caminho: string) => {
      const naTela = semMoldura(pilha.subarray(i * m, (i + 1) * m), mn), arquivo = ler(caminho).v;
      expect(naTela.length, caminho).toBe(arquivo.length);
      for (let k = 0; k < arquivo.length; k += 97) expect(naTela[k], caminho).toBe(arquivo[k]);
    };
    MINERAIS.forEach((nome, i) => comparar(tela.minerais, i, `grade/minerios/${nome}.bin`));
    GEMAS.forEach((nome, i) => comparar(tela.gemas, i, `grade/gemas/${nome}.bin`));
    comparar(tela.rocha, 0, 'grade/rocha.bin');
    // Os resumos somam a superfície inteira.
    expect(tela.resumo.rochas.reduce((t, v) => t + v, 0)).toBeCloseTo(1, 3);
    expect(tela.resumo.solos.reduce((t, v) => t + v, 0)).toBeCloseTo(1, 3);
  });

  it('gera PNGs válidos', () => {
    for (const nome of ['natural', 'mapaDeAltura', 'solo', 'rocha', 'produtividade']) {
      const png = arquivos[`imagens/${nome}.png`]!, v = new DataView(png.buffer, png.byteOffset);
      expect([...png.subarray(1, 4)].map((c) => String.fromCharCode(c)).join(''), nome).toBe('PNG');
      expect(v.getUint32(16)).toBe(largura);
      expect(v.getUint32(20)).toBe(largura / 2);
    }
  });
});
