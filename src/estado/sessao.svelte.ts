/**
 * Planeta aberto: aplica as ações do usuário, guarda o desfazer, pede os
 * cálculos e salva sozinho. É a única parte que muda os dados.
 */
import type { Armazenamento } from '../armazenamento/banco';
import { GRADE_MEDIA } from '../nucleo/grade';
import { faixaDeMar, parteDeMar } from '../nucleo/continentes';
import { ajustarEstrela, avaliarEstrela, calcularEstrela, sortearEstrela, type Estrela } from '../nucleo/estrela';
import {
  ajustarCorpo, avaliarHumanos, avaliarVida, calcularMundo, condicoesDe, incertezas, mudarGas, sortearCorpo, type Corpo, type Situacao,
} from '../nucleo/mundo';
import type { Estimativa } from '../nucleo/clima';
import { sortearGiros } from '../nucleo/placas';
import { criarSorteio } from '../nucleo/sorteio';
import { Equipe, gerarPlaneta } from '../processos/gerarPlaneta';
import { foiCancelado, Processador } from '../processos/processador';
import { buscarTabelas } from '../processos/radiacao';
import type { ClimaParaTela, RelevoParaTela } from '../processos/tarefas';
import { textos } from '../textos';
import { LinhaDeAcoes } from './linhaDeAcoes';
import {
  Conversor, condicoesDasEscolhas, escolhasIniciais, mesmoRelevo, novaSemente, paraDesenho, trocarEstrela, type Escolhas, type Foto,
} from './planeta';

const ESPERA_PARA_SALVAR_MS = 400;
/** Parte de terra suposta enquanto não há continentes: a da Terra. */
const TERRA_SUPOSTA = 0.29;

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

  /** Os controles e o dado ficam só na faixa que permite água líquida. Não é salvo. */
  soEarthlike = $state(false);
  /** Valores de um controle que ainda está sendo arrastado. */
  rascunhoDaEstrela = $state.raw<Estrela | null>(null);
  rascunhoDoCorpo = $state.raw<Corpo | null>(null);
  /** Temperatura aproximada do planeta que está nos controles. */
  estimativa = $state.raw<Estimativa | null>(null);
  ajustandoCo2 = $state(false);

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

  estrela = $derived(this.rascunhoDaEstrela ?? this.escolhas.estrela);
  corpo = $derived(this.rascunhoDoCorpo ?? this.escolhas.corpo);
  dados = $derived(calcularEstrela(this.estrela));
  parecerDaEstrela = $derived(avaliarEstrela(this.estrela, this.dados));
  mundo = $derived(calcularMundo(this.corpo, this.estrela, this.dados));
  condicoes = $derived(condicoesDe(this.corpo, this.dados, this.mundo));
  incertezas = $derived(incertezas(this.condicoes, this.corpo.metano));
  #arrastando = $derived(this.rascunhoDaEstrela !== null || this.rascunhoDoCorpo !== null);
  /** O clima completo vale mais que a estimativa, quando é deste planeta. */
  climaAtual = $derived(this.relevoAtual && !this.#arrastando ? this.clima : null);
  termometro = $derived(this.climaAtual?.resumo.termometro ?? this.estimativa);
  agua = $derived(this.climaAtual?.resumo.agua ?? this.estimativa?.agua ?? 'liquida');
  #situacao = $derived<Situacao>({
    corpo: this.corpo, estrela: this.estrela, dados: this.dados, mundo: this.mundo,
    agua: this.escolhas.agua, crostaUnica: this.escolhas.crostaUnica, termometro: this.termometro,
  });
  vida = $derived(avaliarVida(this.#situacao, this.parecerDaEstrela.permite));
  humanos = $derived(avaliarHumanos(this.#situacao));
  #terra = $derived(this.escolhas.continentes ? 1 - parteDeMar(this.escolhas.continentes, GRADE_MEDIA) : TERRA_SUPOSTA);

  /** Só para a estimativa, que precisa responder enquanto o planeta é gerado. */
  #ajudante = new Processador();
  #estimando = false;
  #proxima: { condicoes: Sessao['condicoes']; terra: number } | null = null;
  #busca: AbortController | undefined;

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

  /** A estrela continua a mesma. */
  novo(): void {
    const { estrela, estrelaCriada } = this.escolhas, novas = escolhasIniciais();
    this.aplicar(textos.acoes.novo, { ...novas, ...trocarEstrela(novas, estrela), estrelaCriada });
  }

  /** Chamado a cada mudança nos controles. Uma conta por vez: só a última que esperava é feita. */
  estimar(): void {
    this.#proxima = { condicoes: this.condicoes, terra: this.#terra };
    if (!this.#estimando) void this.#estimarProxima();
  }

  async #estimarProxima(): Promise<void> {
    this.#estimando = true;
    try {
      const tabelas = await buscarTabelas();
      while (this.#proxima) {
        const pedido = this.#proxima;
        this.#proxima = null;
        this.estimativa = await this.#ajudante.executar('estimativa', { ...pedido, tabelas });
      }
    } catch (e) {
      if (!foiCancelado(e)) this.erro = textos.mundo.semEstimativa;
    } finally {
      this.#estimando = false;
    }
  }

  mudarEstrela(acao: string, estrela: Estrela): void {
    this.rascunhoDaEstrela = null;
    this.#busca?.abort();
    this.aplicar(acao, trocarEstrela(this.escolhas, ajustarEstrela(estrela, this.soEarthlike)));
  }

  sortearEstrela(): void {
    this.mudarEstrela(textos.acoes.sortearEstrela, sortearEstrela(criarSorteio(novaSemente(), 'estrela'), this.soEarthlike));
  }

  /** Com a opção earthlike, o CO₂ acompanha as outras mudanças. `acharCo2` pede a busca mesmo sem ela. */
  async mudarCorpo(acao: string, corpo: Corpo, acharCo2 = this.soEarthlike): Promise<void> {
    const ajustado = this.soEarthlike ? ajustarCorpo(corpo, this.dados, true) : corpo;
    this.#busca?.abort();
    if (!acharCo2) { this.rascunhoDoCorpo = null; this.aplicar(acao, { corpo: ajustado }); return; }
    const minha = (this.#busca = new AbortController());
    this.rascunhoDoCorpo = ajustado;
    this.ajustandoCo2 = true;
    try {
      const co2 = await this.#equipe.proximo().executar('co2', {
        corpo: ajustado, estrela: this.escolhas.estrela, terra: this.#terra, tabelas: await buscarTabelas(),
      }, { sinal: minha.signal });
      if (this.#busca !== minha || minha.signal.aborted) return;
      this.rascunhoDoCorpo = null;
      this.aplicar(acao, { corpo: mudarGas(ajustado, 'co2', co2) });
    } catch (e) {
      if (this.#busca === minha) this.rascunhoDoCorpo = null;
      if (!foiCancelado(e)) this.erro = textos.mundo.semEstimativa;
    } finally {
      if (this.#busca === minha) this.ajustandoCo2 = false;
    }
  }

  sortearCorpo(): Promise<void> {
    return this.mudarCorpo(textos.acoes.sortearCorpo, sortearCorpo(criarSorteio(novaSemente(), 'corpo'), this.dados, this.soEarthlike));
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
      semente: novaSemente(), mar: faixaDeMar(agua, this.mundo).esperada, placas: crostaUnica ? null : placas, n: GRADE_MEDIA,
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
      const { campos, relevo, clima } = await gerarPlaneta(this.#equipe, desenho, condicoesDasEscolhas(escolhas), {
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
    this.#busca?.abort();
    this.#equipe.encerrar();
    this.#ajudante.encerrar();
  }

  #aposMudar(): void {
    // Um cálculo do desenho antigo não serve mais.
    const antes = this.escolhas;
    this.#busca?.abort();
    this.#mostrarAtual();
    if (this.progresso !== null && !mesmoRelevo(antes, this.escolhas)) this.cancelar();
    this.erro = '';
    this.formulasMudaram = false;
    this.#agendarSalvamento();
  }

  #mostrarAtual(): void {
    this.rascunhoDaEstrela = this.rascunhoDoCorpo = null;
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
