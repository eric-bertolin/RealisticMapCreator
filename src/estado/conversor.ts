/** A passagem do sistema aberto para o save, e a volta. */
import {
  VERSAO_DOS_CALCULOS, adicionarBloco,
  type Bloco, type Blocos, type FotoDoPlaneta, type Planeta, type RefBloco, type Save,
} from '../armazenamento/formato';
import type { Lugar } from '../nucleo/galaxia';
import { GRADE_MEDIA } from '../nucleo/grade';
import type { Estrela } from '../nucleo/estrela';
import type { Centro } from '../nucleo/mundo';
import type { Retoques } from '../nucleo/retoques';
import { mapasDoInicio, type Escolhas, type Foto, type Instante } from './planeta';
import { centroDe, type Sistema } from './sistema';

/** O planeta pronto que corresponde às escolhas, com a versão das fórmulas que o geraram. */
export interface Gerado { foto: Foto; versao: number }
export interface PlanetaLido {
  /** No momento 0. Os mapas do `momento` em que o planeta estava ainda precisam ser abertos. */
  escolhas: Escolhas;
  momento: number;
  /** Nulo se o planeta não tinha sido gerado. */
  gerado: Gerado | null;
}

/** Guarda a galáxia aberta. Os sistemas que não estão na tela ficam como foram salvos. */
export class Conversor {
  #save: Save;
  #refs = new WeakMap<Bloco, RefBloco>();

  constructor(save: Save) { this.#save = save; }
  get save(): Save { return this.#save; }

  #mudar(sistemas: Save['sistemas']): void { this.#save = { ...this.#save, alteradoEm: new Date().toISOString(), sistemas }; }
  excluirSistema(id: string): void { this.#mudar(this.#save.sistemas.filter((s) => s.id !== id)); }
  renomearSistema(id: string, nome: string): void { this.#mudar(this.#save.sistemas.map((s) => (s.id === id ? { ...s, nome } : s))); }

  /**
   * Cópia de um sistema salvo, com outro nome e lugar, no começo da história. Os planetas levam os dados, o desenho
   * e as edições do começo; os mapas prontos só vão se eram do começo. Os blocos são os mesmos do original.
   */
  duplicarSistema(id: string, nome: string, lugar: Lugar): string | null {
    const s = this.#save.sistemas.find((q) => q.id === id);
    if (!s) return null;
    const novoId = new Map(s.planetas.map((p) => [p.id, crypto.randomUUID()]));
    const planetas = s.planetas.map((p): Planeta => {
      const comeco = p.historico.find((f) => !f.momentoMa && Object.keys(f.camadas).length);
      return {
        ...p, id: novoId.get(p.id)!, centro: p.centro ? (novoId.get(p.centro) ?? null) : null, momentoMa: 0, refazerAte: null,
        gerado: p.gerado && comeco !== undefined, historico: p.gerado && comeco ? [comeco] : [], retoques: p.retoques.filter((r) => !r.momentoMa),
      };
    });
    const copia = {
      ...s, id: crypto.randomUUID(), nome, lugar, momentoMa: 0, planetas,
      cinturoes: s.cinturoes.map((c) => ({ ...c, id: crypto.randomUUID() })), cometas: s.cometas.map((c) => ({ ...c, id: crypto.randomUUID() })),
    };
    this.#mudar([...this.#save.sistemas, copia]);
    return copia.id;
  }

  /** Planetas que não foram abertos passam como estavam, e os mapas deles já estão guardados. */
  paraSave(s: Sistema, gerado: (e: Escolhas) => Gerado | null): { save: Save; blocos: Blocos } {
    const blocos: Blocos = new Map();
    const { sistemas } = this.#save;
    // Um sistema só existe quando a estrela existe.
    if (!s.estrelaCriada) this.#mudar(sistemas.filter((q) => q.id !== s.id));
    else {
      const novo = {
        id: s.id, nome: s.nome, lugar: s.lugar, estrela: { ...s.estrela, criada: true }, momentoMa: s.momento,
        cinturoes: s.cinturoes.map((c) => ({ ...c })), cometas: s.cometas.map((c) => ({ ...c, orbita: { ...c.orbita } })),
        planetas: s.planetas.map((e) => (e.fechado ? { ...e.fechado, nome: e.nome, orbita: e.orbita, aneis: e.aneis } : this.#planeta(e, gerado(e), blocos))),
      };
      this.#mudar(sistemas.some((q) => q.id === s.id) ? sistemas.map((q) => (q.id === s.id ? novo : q)) : [...sistemas, novo]);
    }
    return { save: this.#save, blocos };
  }

  #planeta(e: Escolhas, gerado: Gerado | null, blocos: Blocos): Planeta {
    const guardar = (bloco: Bloco): RefBloco => {
      let ref = this.#refs.get(bloco);
      if (ref) blocos.set(ref.id, bloco);
      else this.#refs.set(bloco, (ref = adicionarBloco(blocos, bloco)));
      return ref;
    };
    // Os mapas prontos são os do momento da tela; os dos outros são refeitos quando o usuário vai até eles.
    const prontas = Object.fromEntries(Object.entries(gerado?.foto ?? {}).map(([nome, bloco]) => [nome, guardar(bloco)]));
    const historico: FotoDoPlaneta[] = gerado && !e.momento ? [{ momentoMa: 0, n: GRADE_MEDIA, camadas: prontas }] : [];
    for (const f of e.fotos) historico.push({
      momentoMa: f.momentoMa, n: GRADE_MEDIA, giros: [...f.giros], resumo: f.resumo,
      camadas: { ...(f.momentoMa === e.momento ? prontas : {}), ...(f.estado && { estado: guardar(f.estado) }) },
      ...(f.edicao && { edicao: {
        placas: f.edicao.placas && guardar(f.edicao.placas), giros: [...f.edicao.giros], continentes: guardar(f.edicao.continentes),
      } }),
    });
    const inicio = mapasDoInicio(e);
    return {
      id: e.id, nome: e.nome, corpo: { ...e.corpo, criado: e.corpoCriado }, orbita: e.orbita, centro: e.centro?.id ?? null, aneis: e.aneis, semente: e.semente,
      versaoDosCalculos: gerado?.versao ?? VERSAO_DOS_CALCULOS, momentoMa: e.momento, gerado: gerado !== null, refazerAte: e.refazerAte, historico,
      desenho: {
        n: GRADE_MEDIA, crostaUnica: e.crostaUnica, quantidadeDePlacas: e.quantidadeDePlacas,
        placas: inicio.placas && guardar(inicio.placas), giros: [...inicio.giros],
        continentes: inicio.continentes && guardar(inicio.continentes), agua: e.agua, ilhas: e.ilhas,
      },
      vidaForcada: e.vidaForcada,
      retoques: e.retoques.map((r) => ({
        momentoMa: r.momentoMa, altura: r.altura && guardar(r.altura), bioma: r.bioma && guardar(r.bioma), rios: r.rios.map(guardar),
      })),
    };
  }

  /** Um sistema do save, com todos os planetas fechados. */
  deSave(id: string): Sistema | null {
    const s = this.#save.sistemas.find((q) => q.id === id);
    if (!s) return null;
    const { criada: estrelaCriada, ...estrela } = s.estrela;
    const centro = (p: Planeta): Centro | null => {
      const q = p.centro ? s.planetas.find((x) => x.id === p.centro) : undefined;
      return q ? centroDe({ id: q.id, corpo: q.corpo }) : null;
    };
    return {
      id, nome: s.nome, lugar: s.lugar, estrela, estrelaCriada, momento: s.momentoMa, planetas: s.planetas.map((p) => semMapas(p, estrela, centro(p))),
      cinturoes: s.cinturoes, cometas: s.cometas,
    };
  }

  /** Completa um planeta fechado com os mapas dele. */
  abrir(e: Escolhas, blocos: Blocos): PlanetaLido {
    const p = e.fechado!, d = p.desenho;
    const ler = (ref: RefBloco | null | undefined) => {
      const bloco = ref && blocos.get(ref.id);
      if (ref && bloco) this.#refs.set(bloco, ref);
      return (bloco ?? null) as Uint8Array<ArrayBuffer> | null;
    };
    const fotos = p.historico.flatMap((f): Instante[] => {
      if (!f.momentoMa || !f.resumo) return [];
      const continentes = f.edicao && ler(f.edicao.continentes);
      return [{
        momentoMa: f.momentoMa, estado: ler(f.camadas.estado), giros: f.giros ?? [], resumo: f.resumo,
        ...(f.edicao && continentes && { edicao: { placas: ler(f.edicao.placas), giros: f.edicao.giros, continentes } }),
      }];
    });
    const { estado: _, ...prontas } = p.historico.find((f) => f.momentoMa === e.momento)?.camadas ?? {};
    const foto = Object.fromEntries(Object.entries(prontas).map(([nome, ref]) => [nome, ler(ref)!])) as Foto;
    const { fechado: __, ...resto } = e;
    const retoques = p.retoques.map((r): Retoques => ({
      momentoMa: r.momentoMa, altura: ler(r.altura) as Int16Array<ArrayBuffer> | null, bioma: ler(r.bioma),
      rios: r.rios.map((ref) => ler(ref) as Float32Array<ArrayBuffer> | null).filter((rio) => rio !== null),
    }));
    return {
      escolhas: { ...resto, placas: ler(d?.placas), giros: d?.giros ?? [], continentes: ler(d?.continentes), momento: 0, inicio: null, fotos, retoques },
      momento: e.momento, gerado: p.gerado ? { foto, versao: p.versaoDosCalculos } : null,
    };
  }
}

function semMapas(p: Planeta, estrela: Estrela, centro: Centro | null): Escolhas {
  const { criado: corpoCriado, ...corpo } = p.corpo, d = p.desenho;
  const fotos = p.historico.flatMap((f): Instante[] => (f.momentoMa && f.resumo ? [{ momentoMa: f.momentoMa, estado: null, giros: [], resumo: f.resumo }] : []));
  return {
    id: p.id, nome: p.nome, estrela, corpo, corpoCriado, orbita: p.orbita, centro, aneis: p.aneis, semente: p.semente,
    crostaUnica: d?.crostaUnica ?? false, quantidadeDePlacas: d?.quantidadeDePlacas ?? 12, agua: d?.agua ?? 1, ilhas: d?.ilhas ?? true,
    placas: null, giros: [], continentes: null, inicio: null, fotos, refazerAte: p.refazerAte, retoques: [], vidaForcada: p.vidaForcada ?? false,
    momento: fotos.some((f) => f.momentoMa === p.momentoMa) ? p.momentoMa : 0, fechado: p,
  };
}
