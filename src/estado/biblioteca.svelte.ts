/** Galáxias guardadas no navegador: listar, renomear, excluir, baixar e carregar arquivos. */
import type { Armazenamento, ItemSalvo } from '../armazenamento/banco';
import { blocosCitados, type Blocos, type MotivoDoErro, type Save } from '../armazenamento/formato';
import { Processador } from '../processos/processador';

export type ErroDaBiblioteca = MotivoDoErro | 'naoListou' | 'naoBaixou' | 'naoGravou';
export interface Baixado { nome: string; bytes: Uint8Array }

export class Biblioteca {
  /** Nula até a primeira leitura do banco. */
  itens = $state.raw<ItemSalvo[] | null>(null);
  erro = $state<ErroDaBiblioteca | null>(null);
  ocupada = $state(false);
  /** Um arquivo de uma galáxia que já existe espera a resposta do usuário. */
  conflito = $state.raw<{ save: Save; blocos: Blocos; existente: ItemSalvo } | null>(null);
  #armazenamento: Armazenamento;

  constructor(armazenamento: Armazenamento) { this.#armazenamento = armazenamento; }

  async listar(): Promise<void> {
    try { this.itens = await this.#armazenamento.listar(); } catch { this.itens = []; this.erro = 'naoListou'; }
  }
  renomear(id: string, nome: string): Promise<void> {
    return this.#fazer('naoGravou', async () => {
      await this.#armazenamento.gravar({ ...(await this.#armazenamento.abrir(id)), nome }, new Map());
      await this.listar();
    });
  }
  /** Cópia independente de uma galáxia, com tudo, inclusive a história. Devolve o identificador dela. */
  async duplicar(id: string, nome: (original: string, n: number) => string): Promise<string | null> {
    let nova: string | null = null;
    await this.#fazer('naoGravou', async () => {
      const save = await this.#armazenamento.abrir(id), blocos = await this.#armazenamento.lerBlocos(id, blocosCitados(save).map((r) => r.id));
      const usados = (this.itens ?? []).map((i) => i.nome);
      let n = 1;
      while (usados.includes(nome(save.nome, n))) n++;
      const copia: Save = { ...save, id: crypto.randomUUID(), nome: nome(save.nome, n), alteradoEm: new Date().toISOString() };
      await this.#armazenamento.gravar(copia, blocos);
      await this.listar();
      nova = copia.id;
    });
    return nova;
  }
  excluir(id: string): Promise<void> {
    return this.#fazer('naoGravou', async () => { await this.#armazenamento.excluir(id); await this.listar(); });
  }

  async baixar(id: string): Promise<Baixado | null> {
    let pronto: Baixado | null = null;
    await this.#fazer('naoBaixou', async () => {
      const save = await this.#armazenamento.abrir(id), blocos = await this.#armazenamento.lerBlocos(id, blocosCitados(save).map((r) => r.id));
      pronto = { nome: save.nome, bytes: await this.#fora((p) => p.executar('fazerArquivo', { save, blocos })) };
    });
    return pronto;
  }

  /** Devolve a galáxia que entrou, ou nulo se deu erro ou se falta o usuário decidir. */
  async carregar(arquivo: Blob): Promise<string | null> {
    let entrou: string | null = null;
    this.conflito = null;
    await this.#fazer('invalido', async () => {
      const bytes = new Uint8Array(await arquivo.arrayBuffer()), lido = await this.#fora((p) => p.executar('lerArquivo', { bytes }));
      if ('motivo' in lido) { this.erro = lido.motivo; return; }
      await this.listar();
      const existente = this.itens?.find((i) => i.id === lido.save.id);
      if (existente) this.conflito = { ...lido, existente };
      else entrou = await this.#guardar(lido.save, lido.blocos);
    });
    return entrou;
  }
  /** Com `copia`, as duas ficam, com nomes diferentes. Sem ela, a do arquivo toma o lugar da que existe. */
  async resolver(copia: ((nome: string) => string) | null): Promise<string | null> {
    const c = this.conflito;
    if (!c) return null;
    this.conflito = null;
    let entrou: string | null = null;
    await this.#fazer('naoGravou', async () => {
      entrou = await this.#guardar(copia ? { ...c.save, id: crypto.randomUUID(), nome: copia(c.save.nome) } : c.save, c.blocos);
    });
    return entrou;
  }
  async #guardar(save: Save, blocos: Blocos): Promise<string | null> {
    try { await this.#armazenamento.gravar(save, blocos); } catch { this.erro = 'naoGravou'; return null; }
    await this.listar();
    return save.id;
  }

  async #fazer(erro: ErroDaBiblioteca, acao: () => Promise<void>): Promise<void> {
    if (this.ocupada) return;
    this.ocupada = true;
    this.erro = null;
    try { await acao(); } catch { this.erro = erro; } finally { this.ocupada = false; }
  }
  /** Compactar dezenas de MB travaria a tela. */
  async #fora<R>(fazer: (p: Processador) => Promise<R>): Promise<R> {
    const p = new Processador();
    try { return await fazer(p); } finally { p.encerrar(); }
  }
}
