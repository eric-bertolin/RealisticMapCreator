/**
 * Planeta aberto: aplica as ações do usuário, guarda o desfazer, pede os
 * cálculos e salva sozinho. É a única parte que muda os dados.
 */
import type { Armazenamento } from '../armazenamento/banco';
import { GRADE_MEDIA } from '../nucleo/grade';
import { faixaDeMar } from '../nucleo/continentes';
import { sortearGiros } from '../nucleo/placas';
import { TERRA } from '../nucleo/constantes';
import { Equipe, gerarPlaneta } from '../processos/gerarPlaneta';
import { foiCancelado } from '../processos/processador';
import type { ClimaParaTela, RelevoParaTela } from '../processos/tarefas';
import { textos } from '../textos';
import { LinhaDeAcoes } from './linhaDeAcoes';
import { Conversor, escolhasIniciais, mesmoRelevo, novaSemente, paraDesenho, type Escolhas, type Foto } from './planeta';

const ESPERA_PARA_SALVAR_MS = 400;

/** Segundos desde o pedido até cada parte aparecer. */
type Tempos = Record<'previa' | 'relevo' | 'completo', number | null>;

export class Sessao {
  escolhas = $state.raw<Escolhas>(escolhasIniciais());
  relevo = $state.raw<RelevoParaTela | null>(null);
  /** Sempre do mesmo planeta que `relevo`. Nulo até ficar pronto. */
  clima = $state.raw<ClimaParaTela | null>(null);
  /** O planeta salvo foi gerado com fórmulas antigas, e refazê-lo mudaria o resultado. */
  formulasMudaram = $state(false);
  /** Progresso da geração, de 0 a 1, ou nulo quando não há cálculo. */
  progresso = $state<number | null>(null);
  sorteando = $state(false);
  erro = $state('');
  salvamento = $state<'salvo' | 'salvando' | 'falhou' | null>(null);
  tempos = $state<Tempos>({ previa: null, relevo: null, completo: null });
  paraDesfazer = $state<string>();
  paraRefazer = $state<string>();

  #linha = new LinhaDeAcoes<Escolhas>(this.escolhas);
  #equipe = new Equipe();
  #armazenamento: Armazenamento;
  #conversor = new Conversor(textos.nomes.galaxia);
  #controle: AbortController | undefined;
  #sorteio: AbortController | undefined;
  /** Escolhas que deram origem ao relevo da tela, e a foto dele. */
  #origem = $state.raw<{ escolhas: Escolhas; foto: Foto } | null>(null);
  #espera: ReturnType<typeof setTimeout> | undefined;
  #gravacao: Promise<void> = Promise.resolve();

  relevoAtual = $derived(this.#origem !== null && mesmoRelevo(this.#origem.escolhas, this.escolhas));
  podeGerar = $derived(paraDesenho(this.escolhas) !== null);

  constructor(armazenamento: Armazenamento) { this.#armazenamento = armazenamento; }

  /** Reabre o último planeta. O relevo não é salvo: se já existia, é refeito. Devolve se havia relevo. */
  async abrir(): Promise<boolean> {
    try {
      const guardado = await this.#armazenamento.abrirUltimo();
      if (!guardado) return false;
      const conversor = new Conversor(guardado.save.nome, guardado.save);
      const lido = conversor.deSave(guardado.blocos);
      // O usuário pode ter começado a desenhar enquanto o banco abria.
      if (!lido || this.#linha.paraDesfazer) return false;
      this.#conversor = conversor;
      this.#linha = new LinhaDeAcoes(lido.escolhas);
      this.#mostrarAtual();
      this.salvamento = 'salvo';
      this.formulasMudaram = lido.relevo && lido.formulasAntigas;
      if (lido.relevo && !lido.formulasAntigas) void this.gerar();
      return lido.relevo;
    } catch {
      this.erro = textos.planeta.naoAbriu;
      return false;
    }
  }

  aplicar(acao: string, mudancas: Partial<Escolhas>): void {
    this.#linha.aplicar(acao, { ...this.escolhas, ...mudancas });
    this.#aposMudar();
  }

  desfazer(): void { if (this.#linha.desfazer()) this.#aposMudar(); }
  refazer(): void { if (this.#linha.refazer()) this.#aposMudar(); }

  novo(): void {
    this.aplicar(textos.acoes.novo, escolhasIniciais());
  }

  async sortearPlacas(): Promise<void> {
    const semente = novaSemente(), quantidade = this.escolhas.quantidadeDePlacas;
    const placas = await this.#sortear((p, sinal) =>
      p.executar('placas', { semente, quantidade, n: GRADE_MEDIA }, { sinal }));
    if (placas) this.aplicar(textos.acoes.sortearPlacas, { placas, giros: sortearGiros(semente, placas, GRADE_MEDIA) });
  }

  async sortearContinentes(): Promise<void> {
    const { crostaUnica, placas, agua } = this.escolhas;
    const pedido = {
      semente: novaSemente(), mar: faixaDeMar(agua).esperada, placas: crostaUnica ? null : placas, n: GRADE_MEDIA,
    };
    const continentes = await this.#sortear((p, sinal) => p.executar('continentes', pedido, { sinal }));
    if (continentes) this.aplicar(textos.acoes.sortearContinentes, { continentes });
  }

  async #sortear<R>(fazer: (p: Equipe['principal'], sinal: AbortSignal) => Promise<R>): Promise<R | null> {
    this.#sorteio?.abort();
    const meu = (this.#sorteio = new AbortController());
    this.sorteando = true;
    try {
      return await fazer(this.#equipe.proximo(), meu.signal);
    } catch (e) {
      if (!foiCancelado(e)) this.erro = textos.relevo.erro;
      return null;
    } finally {
      if (this.#sorteio === meu) this.sorteando = false;
    }
  }

  async gerar(): Promise<void> {
    const escolhas = this.escolhas, desenho = paraDesenho(escolhas);
    if (!desenho) return;
    this.#controle?.abort();
    const meu = (this.#controle = new AbortController());
    this.erro = '';
    this.formulasMudaram = false;
    this.progresso = 0;
    this.tempos = { previa: null, relevo: null, completo: null };
    const inicio = performance.now();
    const passou = () => (performance.now() - inicio) / 1000;
    try {
      const { campos, relevo, clima } = await gerarPlaneta(this.#equipe, desenho, TERRA, {
        sinal: meu.signal,
        aoProgredir: (v) => { if (this.#controle === meu) this.progresso = v; },
        aoTerPrevia: (previa) => {
          this.clima = null;
          this.relevo = previa;
          this.#origem = { escolhas, foto: {} };
          this.tempos = { ...this.tempos, previa: passou() };
        },
        aoTerRelevo: (pronto) => {
          this.relevo = pronto;
          this.tempos = { ...this.tempos, relevo: passou() };
        },
      });
      this.clima = clima;
      this.tempos = { ...this.tempos, completo: passou() };
      const foto: Foto = { altura: relevo.alturaMedia, crosta: desenho.continentes, ...clima.foto };
      if (desenho.placas) { foto.placa = desenho.placas; foto.idadeDaCrosta = campos.idade as Uint8Array<ArrayBuffer>; }
      this.#origem = { escolhas, foto };
      this.#agendarSalvamento();
    } catch (e) {
      if (!foiCancelado(e)) this.erro = textos.relevo.erro;
    } finally {
      if (this.#controle === meu) this.progresso = null;
    }
  }

  cancelar(): void { this.#controle?.abort(); }

  encerrar(): void {
    clearTimeout(this.#espera);
    this.#equipe.encerrar();
  }

  #aposMudar(): void {
    // Um cálculo do desenho antigo não serve mais.
    const antes = this.escolhas;
    this.#mostrarAtual();
    if (this.progresso !== null && !mesmoRelevo(antes, this.escolhas)) this.cancelar();
    this.erro = '';
    this.formulasMudaram = false;
    this.#agendarSalvamento();
  }

  #mostrarAtual(): void {
    this.escolhas = this.#linha.atual;
    this.paraDesfazer = this.#linha.paraDesfazer;
    this.paraRefazer = this.#linha.paraRefazer;
  }

  #agendarSalvamento(): void {
    this.salvamento = 'salvando';
    clearTimeout(this.#espera);
    this.#espera = setTimeout(() => {
      // Uma gravação por vez, para a mais nova ficar por último.
      this.#gravacao = this.#gravacao.then(() => this.#gravar());
    }, ESPERA_PARA_SALVAR_MS);
  }

  async #gravar(): Promise<void> {
    try {
      const { sistema, planeta } = textos.nomes;
      const foto = this.relevoAtual && this.#origem?.foto.altura ? this.#origem.foto : null;
      const { save, blocos } = this.#conversor.paraSave(this.escolhas, foto, { sistema, planeta });
      await this.#armazenamento.gravar(save, blocos);
      this.salvamento = 'salvo';
    } catch {
      this.salvamento = 'falhou';
    }
  }
}
