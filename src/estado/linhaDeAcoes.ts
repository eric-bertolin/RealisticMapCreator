/**
 * Desfazer e refazer. Guarda versões inteiras dos dados, que nunca são
 * alteradas no lugar. Partes pesadas (mapas) ficam fora, só com a referência,
 * então cada versão ocupa pouca memória.
 */
export class LinhaDeAcoes<T> {
  #passado: { acao: string; dados: T }[] = [];
  #futuro: { acao: string; dados: T }[] = [];
  #atual: T;
  readonly limite: number;

  constructor(inicial: T, limite = 50) {
    this.#atual = inicial;
    this.limite = limite;
  }

  get atual(): T { return this.#atual; }
  /** Nome da ação que seria desfeita ou refeita, para mostrar no botão. */
  get paraDesfazer(): string | undefined { return this.#passado.at(-1)?.acao; }
  get paraRefazer(): string | undefined { return this.#futuro.at(-1)?.acao; }

  aplicar(acao: string, dados: T): void {
    this.#passado.push({ acao, dados: this.#atual });
    if (this.#passado.length > this.limite) this.#passado.shift();
    this.#futuro = [];
    this.#atual = dados;
  }

  /** Troca a versão atual sem criar uma ação. Serve para mudar só o que está sendo visto. */
  substituir(dados: T): void { this.#atual = dados; }

  /** Troca uma parte em todas as versões, sem criar uma ação: serve para completar dados que ainda não tinham sido lidos. */
  mapear(trocar: (dados: T) => T): void {
    for (const lista of [this.#passado, this.#futuro]) for (const v of lista) v.dados = trocar(v.dados);
    this.#atual = trocar(this.#atual);
  }

  desfazer(): boolean { return this.#mover(this.#passado, this.#futuro); }
  refazer(): boolean { return this.#mover(this.#futuro, this.#passado); }

  /** Versões ainda alcançáveis: os mapas que elas citam não podem ser apagados. */
  versoes(): T[] {
    return [...this.#passado, ...this.#futuro].map((v) => v.dados).concat(this.#atual);
  }

  #mover(de: { acao: string; dados: T }[], para: { acao: string; dados: T }[]): boolean {
    const alvo = de.pop();
    if (!alvo) return false;
    para.push({ acao: alvo.acao, dados: this.#atual });
    this.#atual = alvo.dados;
    return true;
  }
}
