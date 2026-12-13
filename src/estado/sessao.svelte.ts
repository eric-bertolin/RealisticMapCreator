/**
 * Planeta aberto: aplica as ações do usuário, guarda o desfazer, pede os
 * cálculos e salva sozinho. É a única parte que muda os dados.
 */
import type { Armazenamento } from '../armazenamento/banco';
import { GRADE_MEDIA } from '../nucleo/grade';
import { faixaDeMar, parteDeMar } from '../nucleo/continentes';
import { lerIdade } from '../nucleo/envelhecer';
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
import type { ClimaParaTela, MomentoSalvo, RelevoParaTela } from '../processos/tarefas';
import { textos } from '../textos';
import { LinhaDeAcoes } from './linhaDeAcoes';
import {
  Conversor, condicoesDasEscolhas, envelhecidos, escolhasIniciais, instanteDe, mapasDe, mapasDoInicio, mesmoRelevo, mudarEscolhas, novaSemente,
  paraDesenho, trocarEstrela, ultimoMomento, type Escolhas, type Foto, type Instante, type Mapas,
} from './planeta';

const ESPERA_PARA_SALVAR_MS = 400;
/** Parte de terra suposta enquanto não há continentes: a da Terra. */
const TERRA_SUPOSTA = 0.29;

/** Saltos maiores guardam menos fotos. Em milhões de anos. */
const SALTO_COM_TODAS = 500, ENTRE_FOTOS = [10, 50] as const;
/** Cada pedaço do avanço é um pedido: ao cancelar, os que já terminaram ficam. */
const PEDACO = 50;

/** Uma mudança no passado que apaga o que vem depois espera a resposta do usuário. */
export interface Pergunta { perde: 'depois' | 'tudo'; momento: number; ate: number; aceitar(): void }

const momentoSalvo = (i: Pick<Instante, 'estado' | 'edicao'> | null): MomentoSalvo | null => i?.estado ? {
  estado: i.estado, edicao: i.edicao?.placas ? { placas: i.edicao.placas, giros: i.edicao.giros, continentes: i.edicao.continentes } : null,
} : null;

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

  pergunta = $state.raw<Pergunta | null>(null);
  /** Progresso do avanço no tempo, de 0 a 1, e segundos que o último levou. */
  avanco = $state<number | null>(null);
  tempoDoAvanco = $state<number | null>(null);
  /** Momento visto enquanto o controle do tempo é arrastado. */
  visto = $state.raw<(Mapas & { momento: number }) | null>(null);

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

  /** O que está nos controles: vale para o começo. */
  estrela = $derived(this.rascunhoDaEstrela ?? this.escolhas.estrela);
  corpo = $derived(this.rascunhoDoCorpo ?? this.escolhas.corpo);
  dadosDoInicio = $derived(calcularEstrela(this.estrela));
  #arrastando = $derived(this.rascunhoDaEstrela !== null || this.rascunhoDoCorpo !== null);
  #naTela = $derived(this.visto ? { ...this.escolhas, momento: this.visto.momento } : this.escolhas);
  /** A estrela e o planeta no momento da tela. Mexer nos controles volta ao começo. */
  hoje = $derived(this.#arrastando ? { estrela: this.estrela, corpo: this.corpo, restante: 1 } : envelhecidos(this.#naTela));
  dados = $derived(calcularEstrela(this.hoje.estrela));
  parecerDaEstrela = $derived(avaliarEstrela(this.hoje.estrela, this.dados));
  mundo = $derived(calcularMundo(this.hoje.corpo, this.hoje.estrela, this.dados));
  condicoes = $derived(condicoesDe(this.hoje.corpo, this.dados, this.mundo));
  incertezas = $derived(incertezas(this.condicoes, this.hoje.corpo.metano));
  instante = $derived(instanteDe(this.#naTela));
  ultimo = $derived(ultimoMomento(this.escolhas));
  /** O clima completo vale mais que a estimativa, quando é deste planeta. */
  climaAtual = $derived(this.relevoAtual && !this.#arrastando && !this.visto ? this.clima : null);
  termometro = $derived(this.climaAtual?.resumo.termometro ?? this.estimativa);
  agua = $derived(this.climaAtual?.resumo.agua ?? this.estimativa?.agua ?? 'liquida');
  #situacao = $derived<Situacao>({
    corpo: this.hoje.corpo, estrela: this.hoje.estrela, dados: this.dados, mundo: this.mundo,
    agua: this.escolhas.agua * this.hoje.restante, crostaUnica: this.escolhas.crostaUnica, termometro: this.termometro,
  });
  vida = $derived(avaliarVida(this.#situacao, this.parecerDaEstrela.permite));
  humanos = $derived(avaliarHumanos(this.#situacao));
  #terra = $derived(this.escolhas.continentes ? 1 - parteDeMar(this.escolhas.continentes, GRADE_MEDIA) : TERRA_SUPOSTA);

  /** Só para a estimativa, que precisa responder enquanto o planeta é gerado. */
  #ajudante = new Processador();
  #estimando = false;
  #proxima: { condicoes: Sessao['condicoes']; terra: number } | null = null;
  #busca: AbortController | undefined;
  #avancando: AbortController | undefined;
  /** Mapas das fotos já abertas. Sem isto, voltar a um momento daria outros objetos, e o planeta pareceria ter mudado. */
  #mapas = new WeakMap<Uint8Array, Promise<Mapas>>();
  #pedido = 0;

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
      this.#linha = new LinhaDeAcoes(lido.momento ? await this.#noMomento(lido.escolhas, lido.momento) : lido.escolhas);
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

  /** Se a mudança apaga parte da história, espera a confirmação do usuário. */
  aplicar(acao: string, mudancas: Partial<Escolhas>): void {
    const { novas, perde } = mudarEscolhas(this.escolhas, mudancas), { momento } = this.escolhas;
    if (perde === 'nada') this.#registrar(acao, novas);
    else this.pergunta = { perde, momento, ate: this.ultimo, aceitar: () => { this.pergunta = null; this.#registrar(acao, novas); } };
  }

  /** A mudança não vale: os painéis e o globo voltam ao que estava salvo. */
  recusar(): void {
    this.pergunta = null;
    this.escolhas = { ...this.escolhas };
  }

  #registrar(acao: string, escolhas: Escolhas): void {
    this.#linha.aplicar(acao, escolhas);
    this.#aposMudar();
  }

  /** Mapas de um momento que já tem foto. */
  #mapasEm(e: Escolhas, momento: number): Promise<Mapas> {
    const foto = e.fotos.find((f) => f.momentoMa === momento), inicio = mapasDoInicio(e);
    if (!foto) return Promise.resolve(inicio);
    const { edicao, estado, giros } = foto;
    if (edicao) return Promise.resolve(mapasDe(edicao));
    if (!estado) return Promise.resolve(inicio);
    let mapas = this.#mapas.get(estado);
    if (!mapas) {
      mapas = this.#equipe.proximo().executar('abrirFoto', { estado }).then((m) => ({ ...m, giros }));
      mapas.catch(() => this.#mapas.delete(estado));
      this.#mapas.set(estado, mapas);
    }
    return mapas;
  }

  async #noMomento(e: Escolhas, momento: number): Promise<Escolhas> {
    return { ...e, ...await this.#mapasEm(e, momento), momento, inicio: momento ? mapasDoInicio(e) : null };
  }

  /** Foto mais próxima de um momento qualquer. */
  #fotoPerto(momento: number): number {
    return [0, ...this.escolhas.fotos.map((f) => f.momentoMa)].reduce((a, b) => (Math.abs(b - momento) < Math.abs(a - momento) ? b : a));
  }

  /** Mostra os continentes de um momento, sem sair do que está aberto. Só o último pedido aparece. */
  async espiar(momento: number): Promise<void> {
    const alvo = this.#fotoPerto(momento), pedido = ++this.#pedido;
    try {
      const mapas = await this.#mapasEm(this.escolhas, alvo);
      if (pedido === this.#pedido) this.visto = { ...mapas, momento: alvo };
    } catch (e) {
      if (!foiCancelado(e)) this.erro = textos.tempo.erro;
    }
  }

  /** Vai até um momento que já existe. Se o planeta já tinha sido gerado, ele é refeito lá. */
  async irPara(momento: number): Promise<void> {
    const e = this.escolhas, alvo = this.#fotoPerto(momento), pedido = ++this.#pedido;
    try {
      if (alvo !== e.momento) {
        const novas = await this.#noMomento(e, alvo);
        if (pedido !== this.#pedido || e !== this.escolhas) return;
        this.#linha.substituir(novas);
        this.#aposMudar();
      }
      this.visto = null;
      if (this.relevo && !this.relevoAtual) void this.gerar();
    } catch (erro) {
      this.visto = null;
      if (!foiCancelado(erro)) this.erro = textos.tempo.erro;
    }
  }

  /** Avança a partir do momento da tela. O que já existe é reaproveitado. */
  async avancar(salto: number): Promise<void> {
    const e = this.escolhas, alvo = e.momento + salto, de = ultimoMomento(e), inicio = mapasDoInicio(e);
    if (alvo <= de) {
      // Com fotos espaçadas, o salto pode cair entre duas: vale a seguinte.
      await this.irPara(e.fotos.find((f) => f.momentoMa >= alvo)!.momentoMa);
      return;
    }
    const desenho = paraDesenho({ ...e, ...inicio });
    if (!desenho || this.avanco !== null) return;
    this.cancelar();
    const meu = (this.#avancando = new AbortController()), antes = performance.now();
    this.erro = '';
    this.avanco = 0;
    this.tempoDoAvanco = null;
    this.visto = null;
    const cada = ENTRE_FOTOS[salto > SALTO_COM_TODAS ? 1 : 0], terra = 1 - parteDeMar(desenho.continentes, GRADE_MEDIA);
    const { estrela, corpo, crostaUnica } = e, raio = calcularMundo(corpo, estrela, calcularEstrela(estrela)).raio;
    let anterior: Pick<Instante, 'estado' | 'edicao'> | null = e.fotos.at(-1) ?? null;
    const novas: Omit<Instante, 'resumo'>[] = [], resumos: Pick<Instante['resumo'], 'terra' | 'placas' | 'eventos'>[] = [];
    try {
      const idades = buscarTabelas().then((tabelas) => this.#equipe.proximo().executar('envelhecer',
        { corpo, estrela, crostaUnica, terra, ate: alvo, tabelas }));
      idades.catch(() => {});
      if (crostaUnica) for (let t = de + cada; t < alvo + cada; t += cada) {
        // Nada anda. O que o usuário redesenhou continua valendo.
        novas.push({ momentoMa: Math.min(t, alvo), estado: null, giros: [], ...(anterior?.edicao && { edicao: anterior.edicao }) });
        resumos.push({ terra: 1 - parteDeMar(anterior?.edicao?.continentes ?? desenho.continentes, GRADE_MEDIA), placas: 1, eventos: [] });
      } else try {
        for (let t = de; t < alvo; t = novas.at(-1)!.momentoMa) {
          const fotos = await this.#equipe.principal.executar('avancar', {
            desenho: { ...desenho, placas: desenho.placas!, raio }, momento: momentoSalvo(anterior), ate: Math.min(alvo, t + PEDACO), cada,
          }, { sinal: meu.signal, aoProgredir: (v) => { this.avanco = (t - de + v * Math.min(PEDACO, alvo - t)) / (alvo - de); } });
          for (const { momentoMa, estado, giros, placas, continentes, terra: parte, eventos } of fotos) {
            novas.push({ momentoMa, estado, giros });
            resumos.push({ terra: parte, placas: giros.length, eventos });
            this.#mapas.set(estado, Promise.resolve({ placas, giros, continentes }));
          }
          anterior = novas.at(-1)!;
        }
      } catch (erro) {
        if (!foiCancelado(erro) || !novas.length) throw erro;
      }
      const contas = await idades;
      // O desenho mudou durante a conta: ela não vale mais.
      if (e !== this.escolhas) return;
      const fotos = [...e.fotos, ...novas.map((f, i): Instante => {
        const { co2, temperatura, perdida } = lerIdade(contas, f.momentoMa);
        return { ...f, resumo: { co2, temperatura, perdida, ...resumos[i]! } };
      })];
      const chegou = fotos.at(-1)!.momentoMa, fim = { ...e, inicio, fotos, refazerAte: e.refazerAte && chegou < e.refazerAte ? e.refazerAte : null };
      this.#registrar(textos.acoes.avancar, await this.#noMomento(fim, chegou));
      this.tempoDoAvanco = (performance.now() - antes) / 1000;
      if (this.relevo) void this.gerar();
    } catch (erro) {
      if (!foiCancelado(erro)) this.erro = textos.tempo.erro;
    } finally {
      if (this.#avancando === meu) this.avanco = null;
    }
  }

  pararDeAvancar(): void { this.#avancando?.abort(); }

  desfazer(): void { if (this.#linha.desfazer()) this.#aposMudar(); }
  refazer(): void { if (this.#linha.refazer()) this.#aposMudar(); }

  /** A estrela continua a mesma. */
  novo(): void {
    const { estrela, estrelaCriada } = this.escolhas, novas = escolhasIniciais();
    this.#registrar(textos.acoes.novo, { ...novas, ...trocarEstrela(novas, estrela), estrelaCriada });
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
    const ajustado = this.soEarthlike ? ajustarCorpo(corpo, calcularEstrela(this.escolhas.estrela), true) : corpo;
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
    return this.mudarCorpo(textos.acoes.sortearCorpo, sortearCorpo(criarSorteio(novaSemente(), 'corpo'), this.dadosDoInicio, this.soEarthlike));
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
    const momento = momentoSalvo(instanteDe(escolhas)), { restante } = envelhecidos(escolhas);
    this.#controle?.abort();
    const meu = (this.#controle = new AbortController());
    this.erro = '';
    this.formulasMudaram = false;
    this.progresso = 0;
    this.tempos = { previa: null, relevo: null, completo: null };
    const inicio = performance.now();
    const passou = () => (performance.now() - inicio) / 1000;
    try {
      const { campos, relevo, clima } = await gerarPlaneta(this.#equipe, { ...desenho, momento, restante }, condicoesDasEscolhas(escolhas), {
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
    this.#avancando?.abort();
    this.#equipe.encerrar();
    this.#ajudante.encerrar();
  }

  #aposMudar(): void {
    // Um cálculo do desenho antigo não serve mais.
    const antes = this.escolhas;
    this.#busca?.abort();
    this.#avancando?.abort();
    this.visto = null;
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
