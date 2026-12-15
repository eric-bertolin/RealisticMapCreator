/**
 * Parte geral do `planeta.json` da exportação: o planeta, o ar, a luz, as estrelas,
 * os vizinhos (com o tamanho no céu), as marés e as avaliações. Os mapas são
 * montados fora da tela, por `nucleo/exportacao.ts`.
 */
import type { ResumoDoClima } from '../nucleo/clima';
import { ORBITA, RAIO_DA_TERRA_KM } from '../nucleo/constantes';
import { calcularEstrela, estrelasDe, type DadosDaEstrela, type Estrela } from '../nucleo/estrela';
import { LETRAS, hospedeiroValido, luzesEm, membrosDe, type Hospedeiro } from '../nucleo/estrelas';
import { nitrogenio, raioDoCorpo, tipoDe, type Corpo, type DadosDoMundo, type Motivo, type Nivel } from '../nucleo/mundo';
import { envelhecidos, type Escolhas } from './planeta';
import type { Sistema } from './sistema';

const graus = (rad: number): number => Number(((rad * 180) / Math.PI).toPrecision(4));
/** Diâmetro aparente, em graus, de um corpo de `raioUa` a `distanciaUa`. */
const noCeu = (raioUa: number, distanciaUa: number): number => graus(2 * Math.atan(raioUa / Math.max(distanciaUa, raioUa)));
const limpo = (x: number): number => Number(x.toPrecision(6));

export interface EntradaDaFicha {
  escolhas: Escolhas;
  sistema: Sistema;
  /** Estrela e planeta no momento exportado. */
  estrela: Estrela;
  corpo: Corpo;
  /** A estrela (ou o par) em volta da qual o planeta gira, como ele a vê. */
  dados: DadosDaEstrela;
  em: Hospedeiro;
  mundo: DadosDoMundo;
  clima: ResumoDoClima;
  /** Em oceanos da Terra, no momento exportado. */
  agua: number;
  terra: number;
  vida: { nivel: Nivel; motivos: Motivo<string>[] };
  humanos: { nivel: Nivel; motivos: Motivo<string>[] };
  mares: { total: number; partes: { nome: string; altura: number }[] } | null;
  nomeDaGalaxia: string;
}

export function fichaDoPlaneta(f: EntradaDaFicha): Record<string, unknown> {
  const { escolhas: e, sistema: s, corpo: c, mundo: m } = f;
  const raioUa = (x: Pick<Corpo, 'massa' | 'ferro' | 'tipo' | 'gelo'>) => raioDoCorpo(x) * ORBITA.raioDaTerra;
  const membros = membrosDe(f.estrela);
  // Distância até a estrela: a do planeta em volta do qual o satélite gira.
  const distancia = e.centro ? e.centro.distancia : c.distancia, excentricidade = e.centro ? e.centro.excentricidade : c.excentricidade;
  const luzes = luzesEm(f.estrela, hospedeiroValido(f.estrela, f.em), distancia, excentricidade, membros);
  const estrelas = estrelasDe(f.estrela).map((estrela, i) => {
    const d = membros[i]!.dados, luz = luzes[i]!.luz, longe = luz > 0 ? Math.sqrt(d.luminosidade / luz) : Infinity;
    return {
      letra: LETRAS[i], tipo: d.tipo, massa: limpo(estrela.massa), raio: limpo(d.raio), temperaturaK: Math.round(d.temperatura),
      luminosidade: limpo(d.luminosidade), luzNoPlaneta: limpo(luz), distanciaUA: limpo(longe),
      tamanhoNoCeuGraus: noCeu(d.raio * ORBITA.raioDoSol, longe),
    };
  });

  const outros = s.planetas.filter((p) => p.corpoCriado && p.id !== e.id);
  const satelites = outros.filter((p) => p.centro?.id === e.id).map((p) => ({
    nome: p.nome, tipo: tipoDe(p.corpo), massa: limpo(p.corpo.massa), raio: limpo(raioDoCorpo(p.corpo)), distanciaUA: limpo(p.corpo.distancia),
    tamanhoNoCeuGraus: {
      menor: noCeu(raioUa(p.corpo), p.corpo.distancia * (1 + p.corpo.excentricidade)),
      maior: noCeu(raioUa(p.corpo), p.corpo.distancia * (1 - p.corpo.excentricidade)),
    },
  }));
  const centro = e.centro ? outros.find((p) => p.id === e.centro!.id) : undefined;
  // Planetas em volta da mesma estrela: perto quando alinhados do mesmo lado, longe em lados opostos.
  const planetas = outros.filter((p) => !p.centro && p.id !== centro?.id).map((p) => {
    const a = envelhecidos(p).corpo.distancia;
    return {
      nome: p.nome, tipo: tipoDe(p.corpo), massa: limpo(p.corpo.massa), raio: limpo(raioDoCorpo(p.corpo)), distanciaDaEstrelaUA: limpo(a),
      tamanhoNoCeuGraus: { menor: noCeu(raioUa(p.corpo), a + distancia), maior: noCeu(raioUa(p.corpo), Math.max(Math.abs(a - distancia), 1e-6)) },
    };
  });

  return {
    nome: e.nome,
    sistema: { nome: s.nome, galaxia: f.nomeDaGalaxia, lugarNaGalaxia: s.lugar, momentoMa: s.momento },
    planeta: {
      tipo: tipoDe(c), massaTerras: limpo(c.massa), raioTerras: limpo(m.raio), raioKm: Math.round(m.raio * RAIO_DA_TERRA_KM),
      gravidadeG: limpo(m.gravidade), densidadeTerras: limpo(m.densidade), nucleoDeFerro: limpo(c.ferro), escapeKmS: limpo(m.escape),
      diaHoras: limpo(m.giro), anoEmAnosDaTerra: limpo(m.ano), diasNoAno: m.travada ? 1 : limpo((m.ano * 365.25 * 24) / m.giro),
      inclinacaoDoEixoGraus: c.inclinacao, distanciaDaEstrelaUA: limpo(distancia), excentricidade: limpo(excentricidade),
      faceTravada: m.travada, faceParaAEstrela: m.faceParaEstrela, campoMagnetico: m.campo,
      temperaturaMediaC: limpo(f.clima.temperatura), temperaturaMinimaC: limpo(f.clima.minima), temperaturaMaximaC: limpo(f.clima.maxima),
      chuvaMediaMmAno: Math.round(f.clima.chuva), agua: f.clima.agua, aguaEmOceanosDaTerra: limpo(f.agua), parteDeTerra: limpo(f.terra),
      semPlacasMoveis: e.crostaUnica, idadeDaEstrelaBilhoesDeAnos: limpo(f.estrela.idade), semente: e.semente,
    },
    ar: {
      pressaoBar: limpo(c.pressao), nevoa: limpo(m.nevoa),
      gases: { nitrogenio: limpo(nitrogenio(c)), oxigenio: limpo(c.oxigenio), argonio: limpo(c.argonio), co2: limpo(c.co2), metano: limpo(c.metano) },
    },
    luz: {
      intensidadeTerras: limpo(m.luz), corDaLuzK: Math.round(m.corDaLuz), raiosXTerras: limpo(m.raiosX),
      temperaturaDeEquilibrioK: Math.round(m.equilibrio), estrelaPrincipal: { ...calcularEstrela(f.estrela), zona: undefined, erupcoes: undefined },
    },
    estrelas,
    vizinhos: {
      ...(centro && {
        planetaCentral: {
          nome: centro.nome, tipo: tipoDe(centro.corpo), massa: limpo(centro.corpo.massa), raio: limpo(raioDoCorpo(centro.corpo)),
          tamanhoNoCeuGraus: noCeu(raioUa(centro.corpo), c.distancia),
        },
      }),
      satelites, planetas,
      cinturoes: s.cinturoes.map((b) => ({ nome: b.nome, deUA: b.interno, ateUA: b.externo })),
      cometas: s.cometas.map((k) => ({ nome: k.nome, periastroUA: k.periastro, afastamentoUA: k.afastamento })),
    },
    mares: f.mares && { totalM: limpo(f.mares.total), partes: f.mares.partes.map((p) => ({ nome: p.nome, alturaM: limpo(p.altura) })) },
    avaliacao: { vida: f.vida, vidaForcada: e.vidaForcada, humanos: f.humanos },
    unidades: {
      massa: 'massas da Terra (estrelas: do Sol)', raio: 'raios da Terra (estrelas: do Sol)', distancia: 'UA', tempo: 'milhões de anos (Ma)',
      temperatura: '°C, exceto onde diz K', gases: 'parte do ar, de 0 a 1',
    },
  };
}
