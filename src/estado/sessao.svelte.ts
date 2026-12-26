/**
 * Galáxia, sistema e planeta abertos: aplica as ações do usuário, guarda o desfazer, pede
 * os cálculos e salva sozinho. É a única parte que muda os dados.
 */
import { VERSAO_DOS_CALCULOS, blocosDoPlaneta, criarSave, type Blocos, type Save } from '../armazenamento/formato';
import type { Armazenamento } from '../armazenamento/banco';
import { raioDeHill, type Aneis, type TipoDeCorpo } from '../nucleo/astros';
import { ESTRELA, GALAXIA, ORBITA, PLANETA } from '../nucleo/constantes';
import { limitar } from '../nucleo/esfera';
import { GRADE_MEDIA } from '../nucleo/grade';
import { faixaDeMar, parteDeMar, type Continentes } from '../nucleo/continentes';
import { lerIdade } from '../nucleo/envelhecer';
import { ajustarCompanheira, ajustarEstrela, avaliarEstrelas, calcularEstrela, sortearEstrela, SOL, type Companheira, type Estrela } from '../nucleo/estrela';
import {
  avaliarEstrelas as problemasDasEstrelas, companheiraNova, dadosDoHospedeiro, distanciaDaCompanheira, hospedeiroValido, medidasDoHospedeiro, type Hospedeiro,
} from '../nucleo/estrelas';
import { saidaDoHospedeiro } from '../nucleo/gravidade';
import {
  ajustarCorpo, avaliarHumanos, avaliarVida, calcularMundo, condicoesDe, incertezas, limitesDoCorpo, mudarGas, sortearCorpo, TERRA_DE_HOJE, tipoDe,
  type Corpo, type DadosDoMundo, type EstadoDaAgua, type Nivel, type Situacao,
} from '../nucleo/mundo';
import type { Estimativa } from '../nucleo/clima';
import { metaisDaEstrela, metaisEstranhos, type Galaxia, type Lugar } from '../nucleo/galaxia';
import type { Desfecho } from '../nucleo/gravidade';
import type { Orbita, Problema } from '../nucleo/orbitas';
import { maresDe, sortearCometa, type Cinturao, type Cometa, type FonteDeMare } from '../nucleo/pequenos';
import { sortearGiros } from '../nucleo/placas';
import { criarSorteio } from '../nucleo/sorteio';
import { Equipe, gerarPlaneta, refazerBiomas, type ClimaBruto } from '../processos/gerarPlaneta';
import { foiCancelado, Processador } from '../processos/processador';
import { buscarTabelas } from '../processos/radiacao';
import type { ClimaParaTela, MomentoSalvo, RelevoParaTela } from '../processos/tarefas';
import type { ResultadoDosCampos } from '../nucleo/campos';
import type { FotoParaExportar, ImagemPronta, PedidoDeExportacao } from '../nucleo/exportacao';
import type { PedidoDeRecursos, RecursosParaTela } from '../nucleo/mapaDeRecursos';
import type { Baixado } from './biblioteca.svelte';
import { fichaDoPlaneta } from './exportar';
import { textos } from '../textos';
import { Conversor, type Gerado } from './conversor';
import { LinhaDeAcoes } from './linhaDeAcoes';
import {
  condicoesDasEscolhas, envelhecidos, escolhasIniciais, instanteDe, mapasDe, mapasDoInicio, mesmoRelevo, mudarEscolhas, novaSemente,
  paraDesenho, retoquesDe, trocarRetoques, ultimoMomento, type Escolhas, type Foto, type Instante, type Mapas,
} from './planeta';
import { preferencias } from './preferencias.svelte';
import type { Retoques } from '../nucleo/retoques';
import {
  acertarSatelites, acharPlaneta, alcance, avisosDosPequenos, cinturaoCorrigido, comCinturaoNovo, comCometaNovo, aplicarDesfecho, astrosDe, astrosDosSatelites, atrasado, comCopia, comPlanetaNovo, comSateliteNovo, criados,
  distanciaCorrigida, distanciaCorrigidaDoSatelite, estrelaDoMomento, faixaDoSatelite, hospedeiroDoPlaneta, massaEm, momentoMaisPerto, mudarEstrela, nomeLivre, planetaNoMomento, semCompanheira,
  planetarioDe, problemasDe, problemasDosSatelites, satelitesDe, sistemaInicial, todosOsProblemas, trocarPlaneta, type Sistema,
} from './sistema';

const ESPERA_PARA_SALVAR_MS = 400;
/** Sistemas que continuam prontos na memória, com o próprio Desfazer. Cada um pode ocupar dezenas de MB. */
const SISTEMAS_NA_MEMORIA = 5;
/** Parte de terra suposta enquanto não há continentes: a da Terra. */
const TERRA_SUPOSTA = 0.29;

/** Saltos maiores guardam menos fotos. Em milhões de anos. */
const SALTO_COM_TODAS = 500, ENTRE_FOTOS = [10, 50] as const;
/** Cada pedaço do avanço é um pedido: ao cancelar, os que já terminaram ficam. */
const PEDACO = 50;

/** Uma mudança no passado que apaga o que vem depois espera a resposta do usuário. */
export interface Pergunta { perde: 'depois' | 'tudo'; momento: number; ate: number; aceitar(): void }

/** Mudou o desenho por baixo das edições do God Mode: o usuário escolhe se elas ficam. */
export interface PerguntaDosRetoques { manter(): void; apagar(): void }

/** O que a tela do sistema mostra de cada planeta. */
export interface Ficha { id: string; corpo: Corpo; mundo: DadosDoMundo; media: number; agua: EstadoDaAgua; vida: Nivel; humanos: Nivel }

/** O que a última simulação fez, para contar ao usuário. `centro`: nome do planeta, se a simulação foi entre os satélites dele. */
export interface Noticia { tipo: Desfecho['tipo']; anos: number; envolvidos: string[]; mudaram: string[]; centro: string | null;
  /** Dois que continuam quase na mesma órbita sem se tocar. */
  revezam: string[] }

const TENTATIVAS_DO_DADO = 30;
/** O que muda o relevo por baixo das edições do God Mode. */
const DEBAIXO_DOS_RETOQUES = ['placas', 'giros', 'continentes', 'semente', 'crostaUnica', 'ilhas'] as const;
const SEM_RETOQUES = { altura: null, bioma: null, rios: [] };
const comVidaForcada = <T extends { nivel: Nivel }>(v: T, forcada: boolean): T => (forcada ? { ...v, nivel: 'bom' } : v);
/** Ângulo, em radianos, entre um sistema e a cópia dele na galáxia. Escolha. */
const COPIA_AO_LADO = 0.04;

/** Entre as duas escolhas, só mudaram os biomas forçados do momento da tela. */
function soOBiomaMudou(a: Escolhas, b: Escolhas): boolean {
  const ra = retoquesDe(a), rb = retoquesDe(b);
  if (ra === rb || (ra?.bioma ?? null) === (rb?.bioma ?? null) || (ra?.altura ?? null) !== (rb?.altura ?? null)) return false;
  const riosA = ra?.rios ?? [], riosB = rb?.rios ?? [];
  if (riosA !== riosB && (riosA.length || riosB.length)) return false;
  return mesmoRelevo({ ...a, retoques: b.retoques }, b);
}

const momentoSalvo = (i: Pick<Instante, 'estado' | 'edicao'> | null): MomentoSalvo | null => i?.estado ? {
  estado: i.estado, edicao: i.edicao?.placas ? { placas: i.edicao.placas, giros: i.edicao.giros, continentes: i.edicao.continentes } : null,
} : null;

/** Segundos desde o pedido até cada parte aparecer. */
type Tempos = Record<'previa' | 'relevo' | 'completo', number | null>;

export class Sessao {
  /** A galáxia aberta, como está salva. Os dados do sistema aberto podem estar um pouco à frente. */
  galaxia = $state.raw<Save | null>(null);
  /** Há um sistema aberto. Sem ele, `sistema` é só um valor inicial. */
  comSistema = $state(false);
  sistema = $state.raw<Sistema>(sistemaInicial());
  /** Planeta aberto. Continua aberto enquanto o usuário olha o sistema, para voltar sem refazer nada. */
  aberto = $state<string | null>(null);
  /** Sem planeta aberto, valores iniciais que não são salvos. */
  #nenhum = $derived(escolhasIniciais(this.sistema.estrela));
  escolhas = $derived<Escolhas>(acharPlaneta(this.sistema, this.aberto) ?? this.#nenhum);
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
  rascunhoDaOrbita = $state.raw<Orbita | null>(null);
  /** O usuário passou pelos dois avisos e pode mudar a estrela com planetas no sistema. Não é salvo. */
  desbloqueada = $state(false);
  /** Temperatura aproximada do planeta que está nos controles. */
  estimativa = $state.raw<Estimativa | null>(null);
  ajustandoCo2 = $state(false);

  pergunta = $state.raw<Pergunta | null>(null);
  perguntaDosRetoques = $state.raw<PerguntaDosRetoques | null>(null);
  /** O planeta está sendo refeito por causa de uma edição do God Mode: a tela continua mostrando o relevo. */
  retocando = $state(false);
  /** Progresso do avanço no tempo, de 0 a 1, e segundos que o último levou. */
  avanco = $state<number | null>(null);
  tempoDoAvanco = $state<number | null>(null);
  /** Momento visto enquanto o controle do tempo é arrastado. */
  visto = $state.raw<(Mapas & { momento: number }) | null>(null);

  /** Planetas na tela do sistema, pelo identificador. */
  fichas = $state.raw<ReadonlyMap<string, Ficha>>(new Map());
  /** Progresso da simulação da gravidade, de 0 a 1. */
  simulacao = $state<number | null>(null);
  noticia = $state.raw<Noticia | null>(null);

  #linha = new LinhaDeAcoes<Sistema>(this.sistema);
  #equipe = new Equipe();
  #armazenamento: Armazenamento;
  #conversor: Conversor | null = null;
  /** Um Desfazer por sistema, enquanto a página estiver aberta. O último usado fica no fim. */
  #linhas = new Map<string, LinhaDeAcoes<Sistema>>();
  /** Mapas que ainda não chegaram ao banco. */
  #pendentes: Blocos = new Map();
  #controle: AbortController | undefined;
  #sorteio: AbortController | undefined;
  /** Escolhas que deram origem ao relevo da tela. */
  #origem = $state.raw<{ escolhas: Escolhas } | null>(null);
  /** Placas, vulcões e idade do fundo do mar do relevo da tela, para a exportação. */
  #campos: ResultadoDosCampos | null = null;
  /** Clima antes das cores, do último planeta completo, para refazer só os biomas forçados. */
  #bruto: { escolhas: Escolhas; clima: ClimaBruto } | null = null;
  exportando = $state<number | null>(null);
  /** Recursos do clima `#recursosDe`, para a aba Recursos. */
  recursos = $state.raw<RecursosParaTela | null>(null);
  /** De 0 a 1 enquanto os recursos são calculados. */
  calculandoRecursos = $state<number | null>(null);
  #recursosDe: unknown = null;
  /** O último resultado completo de cada planeta, para o save saber se ele ainda vale. */
  #gerados = new Map<string, Gerado & { escolhas: Escolhas }>();
  /** Planetas que o usuário já gerou: são refeitos sozinhos ao abrir ou mudar de momento. */
  #refazer = new Set<string>();
  #lendo = new Map<string, Promise<Escolhas>>();
  #simulando: AbortController | undefined;
  #contasDasFichas = new Map<string, Promise<Estimativa>>();
  #espera: ReturnType<typeof setTimeout> | undefined;
  #gravacao: Promise<void> = Promise.resolve();

  relevoAtual = $derived(this.#origem !== null && mesmoRelevo(this.#origem.escolhas, this.escolhas));
  /** Sem os limites físicos, e com a edição do planeta gerado. Vale para todas as galáxias. */
  get godMode(): boolean { return preferencias.godMode; }
  /** Edições do God Mode no momento da tela. */
  retoques = $derived(retoquesDe(this.escolhas));
  /** Planetas em que o usuário já disse para manter as edições quando o desenho por baixo muda. Não é salvo. */
  #manterRetoques = new Set<string>();
  podeGerar = $derived(paraDesenho(this.escolhas) !== null);

  /** O que está nos controles: vale para o começo. */
  estrela = $derived(this.rascunhoDaEstrela ?? this.sistema.estrela);
  corpo = $derived(this.rascunhoDoCorpo ?? this.escolhas.corpo);
  orbita = $derived(this.rascunhoDaOrbita ?? this.escolhas.orbita);
  /** Em volta de quem o planeta aberto gira; num satélite, o planeta dele. */
  emDoAberto = $derived<Hospedeiro>(hospedeiroValido(this.estrela, this.escolhas.centro ? this.escolhas.centro.em : this.corpo.em));
  /** A estrela como o planeta aberto a vê. */
  dadosDoInicio = $derived(dadosDoHospedeiro(this.estrela, this.emDoAberto));
  #arrastando = $derived(this.rascunhoDaEstrela !== null || this.rascunhoDoCorpo !== null);
  #naTela = $derived(this.visto ? { ...this.escolhas, momento: this.visto.momento } : this.escolhas);
  /** A estrela e o planeta no momento da tela. Mexer nos controles volta ao começo. */
  hoje = $derived(this.#arrastando ? { estrela: this.estrela, corpo: this.corpo, restante: 1 } : envelhecidos(this.#naTela));
  dados = $derived(dadosDoHospedeiro(this.hoje.estrela, hospedeiroValido(this.hoje.estrela, this.escolhas.centro ? this.escolhas.centro.em : this.hoje.corpo.em)));
  /** A estrela no momento do sistema, para as telas dela. */
  /** A estrela do sistema no momento dele, ou a que está sendo arrastada. */
  estrelaDeHoje = $derived(this.rascunhoDaEstrela ?? estrelaDoMomento(this.sistema));
  dadosDaEstrela = $derived(calcularEstrela(this.estrelaDeHoje));
  parecerDaEstrela = $derived(avaliarEstrelas(this.estrelaDeHoje));
  /** Estrelas que se encostam, trocam matéria ou não ficam juntas. */
  problemasDasEstrelas = $derived(problemasDasEstrelas(this.estrelaDeHoje));
  criados = $derived(criados(this.sistema));
  /** A estrela tem mais ou menos metais do que se espera no lugar dela. */
  metaisEstranhos = $derived(this.galaxia && this.comSistema ? metaisEstranhos(this.galaxia.galaxia, this.sistema.lugar, this.estrela.metais) : null);
  estrelaBloqueada = $derived(this.criados.length > 0 && !this.desbloqueada);
  alcance = $derived(alcance(this.sistema));
  atrasado = $derived(this.aberto !== null && this.escolhas.corpoCriado && atrasado(this.sistema, this.escolhas));
  problemas = $derived(todosOsProblemas(this.sistema));
  avisosDosPequenos = $derived(avisosDosPequenos(this.sistema));
  /** Num satélite, o planeta dele. */
  centro = $derived(this.escolhas.centro ? acharPlaneta(this.sistema, this.escolhas.centro.id) ?? null : null);
  tipo = $derived(tipoDe(this.corpo));
  /** Num satélite, as distâncias possíveis em volta do planeta, em UA. */
  faixaDoSatelite = $derived(this.centro ? faixaDoSatelite(this.sistema, this.centro.id) : null);
  #troca = $derived({ id: this.escolhas.id, corpo: this.corpo, orbita: this.orbita });
  /** Com os valores que estão nos controles, mesmo antes de o planeta ser criado. */
  #astros = $derived(this.centro ? astrosDosSatelites(this.sistema, this.centro.id, this.#troca) : astrosDe(this.sistema, this.#troca));
  problemasDoPlaneta = $derived<Problema[]>((this.centro ? problemasDosSatelites(this.sistema, this.centro.id, this.#troca) : problemasDe(this.sistema, this.#astros))
    .filter((p) => (p.ids as string[]).includes(this.escolhas.id)));
  /** Problemas que os controles do planeta aberto causam aos satélites dele. */
  problemasDosSatelites = $derived(this.centro ? [] : problemasDosSatelites(this.sistema, this.escolhas.id, this.#troca));
  satelites = $derived(satelitesDe(this.sistema, this.escolhas.id));
  mundo = $derived(calcularMundo(this.hoje.corpo, this.hoje.estrela, this.dados, this.escolhas.centro));
  condicoes = $derived(condicoesDe(this.hoje.corpo, this.mundo));
  /** Só os rochosos têm clima calculado; nos outros, não há o que ficar incerto. */
  incertezas = $derived(this.tipo === 'rochoso' ? incertezas(this.condicoes, this.hoje.corpo.metano) : []);
  instante = $derived(instanteDe(this.#naTela));
  ultimo = $derived(ultimoMomento(this.escolhas));
  /** O clima completo vale mais que a estimativa, quando é deste planeta. */
  climaAtual = $derived(this.relevoAtual && !this.#arrastando && !this.visto ? this.clima : null);
  termometro = $derived(this.climaAtual?.resumo.termometro ?? this.estimativa);
  agua = $derived(this.climaAtual?.resumo.agua ?? this.estimativa?.agua ?? 'liquida');
  #situacao = $derived<Situacao>({
    corpo: this.hoje.corpo, estrela: this.hoje.estrela, dados: this.dados, mundo: this.mundo,
    agua: this.escolhas.agua * this.hoje.restante, crostaUnica: this.escolhas.crostaUnica, termometro: this.termometro, centro: this.escolhas.centro,
  });
  /** O cálculo, ou, com a vida forçada no God Mode, earthlike com os motivos do cálculo. */
  vida = $derived(comVidaForcada(avaliarVida(this.#situacao, avaliarEstrelas(this.hoje.estrela).permite), this.escolhas.vidaForcada));
  humanos = $derived(avaliarHumanos(this.#situacao));
  /** Quem puxa as marés do planeta aberto: a estrela e os satélites dele, ou, num satélite, o planeta. */
  #fontesDeMare = $derived.by((): FonteDeMare[] => {
    const c = this.hoje.corpo, centro = this.escolhas.centro, estrela = medidasDoHospedeiro(this.hoje.estrela, this.emDoAberto)[0] / ORBITA.massaDaTerra, m = this.mundo;
    if (centro) return [
      { nome: this.centro?.nome ?? '', massa: centro.massa, distancia: c.distancia, travada: m.travada, excentricidade: c.excentricidade },
      { nome: textos.mundo.aEstrela, massa: estrela, distancia: centro.distancia, travada: false, excentricidade: centro.excentricidade },
    ];
    return [
      { nome: textos.mundo.aEstrela, massa: estrela, distancia: c.distancia, travada: m.travada, excentricidade: c.excentricidade },
      ...this.satelites.filter((l) => l.corpoCriado).map((l) => ({ nome: l.nome, massa: l.corpo.massa, distancia: l.corpo.distancia, travada: false, excentricidade: l.corpo.excentricidade })),
    ];
  });
  /** Altura das marés em mar aberto. Só nos rochosos, que podem ter mar. */
  mares = $derived(this.tipo === 'rochoso' ? maresDe(this.mundo.raio, this.hoje.corpo.massa, this.#fontesDeMare) : null);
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

  /** Cria a galáxia e já a salva. */
  criarGalaxia(nome: string, galaxia: Galaxia): void {
    this.fecharGalaxia();
    this.#conversor = new Conversor(criarSave(nome, galaxia));
    this.galaxia = this.#conversor.save;
    void this.#gravar();
  }

  /** Abre uma galáxia salva. Os planetas só são lidos quando o usuário os abre. */
  async abrirGalaxia(id: string): Promise<boolean> {
    this.fecharGalaxia();
    this.erro = '';
    try {
      await this.#gravacao;
      const save = await this.#armazenamento.abrir(id);
      this.#conversor = new Conversor(save);
      this.galaxia = save;
      this.salvamento = 'salvo';
      return true;
    } catch {
      this.erro = textos.planeta.naoAbriu;
      return false;
    }
  }

  fecharGalaxia(): void {
    this.fecharSistema();
    this.#conversor = null;
    this.galaxia = null;
    this.salvamento = null;
    // Uma cópia da galáxia pode ter planetas com os mesmos identificadores.
    this.#linhas.clear();
    this.#gerados.clear();
    this.#refazer.clear();
    this.#lendo.clear();
    this.#pendentes = new Map();
  }
  /** Espera tudo o que já foi pedido chegar ao banco. */
  async salvo(): Promise<void> { this.#salvarJa(); await this.#gravacao; }

  /** Começa um sistema. Ele só é salvo, e só aparece na galáxia, depois que a estrela é criada. */
  novoSistema(lugar: Lugar): void {
    if (!this.#conversor) return;
    const { galaxia, sistemas } = this.#conversor.save;
    this.fecharSistema();
    const estrela = ajustarEstrela({ ...SOL, metais: metaisDaEstrela(galaxia, lugar) }, this.soEarthlike);
    this.#mostrarSistema(new LinhaDeAcoes(sistemaInicial({ nome: nomeLivre(sistemas, textos.nomes.sistema), lugar, estrela })));
  }

  abrirSistema(id: string): void {
    if (this.comSistema && this.sistema.id === id) return;
    this.fecharSistema();
    const linha = this.#linhas.get(id), lido = linha ? null : this.#conversor?.deSave(id);
    if (linha) this.#mostrarSistema(linha);
    else if (lido) this.#mostrarSistema(new LinhaDeAcoes(lido));
  }

  #mostrarSistema(linha: LinhaDeAcoes<Sistema>): void {
    const { id } = linha.atual;
    this.#linhas.delete(id);
    this.#linhas.set(id, linha);
    if (this.#linhas.size > SISTEMAS_NA_MEMORIA) this.#linhas.delete(this.#linhas.keys().next().value!);
    this.#linha = linha;
    this.comSistema = true;
    this.#mostrarAtual();
  }

  /** Salva o sistema aberto e para os cálculos dele. O Desfazer dele continua guardado. */
  fecharSistema(): void {
    if (!this.comSistema) return;
    this.#simulando?.abort();
    this.#soltarPlaneta();
    this.#salvarJa();
    if (!this.sistema.estrelaCriada) this.#linhas.delete(this.sistema.id);
    this.comSistema = this.desbloqueada = false;
    this.noticia = this.pergunta = null;
    this.fichas = new Map();
    this.#linha = new LinhaDeAcoes(sistemaInicial());
    this.#mostrarAtual();
  }

  /** Não dá para desfazer: a tela avisa antes. */
  excluirSistema(id: string): void {
    if (this.comSistema && this.sistema.id === id) this.fecharSistema();
    this.#linhas.delete(id);
    this.#conversor?.excluirSistema(id);
    void this.#gravar();
  }

  /**
   * Cópia de um sistema salvo, ao lado dele na galáxia (à mesma distância do centro, com o mesmo parecer), no começo
   * da história. Não dá para desfazer: excluir tira a cópia. Devolve o identificador dela.
   */
  duplicarSistema(id: string): string | null {
    const conversor = this.#conversor;
    if (!conversor) return null;
    if (this.comSistema && this.sistema.id === id) void this.#gravar();
    const original = conversor.save.sistemas.find((s) => s.id === id);
    if (!original) return null;
    const [x, y] = original.lugar, raio = Math.hypot(x, y), angulo = Math.atan2(y, x), ocupados = conversor.save.sistemas.map((s) => s.lugar);
    // Ao lado, no mesmo anel, longe dos que já estão lá.
    let lugar: Lugar = [x, y];
    for (let passo = 1; passo < 40; passo++) {
      const a = angulo + COPIA_AO_LADO * passo, l: Lugar = [Number((raio * Math.cos(a)).toFixed(4)), Number((raio * Math.sin(a)).toFixed(4))];
      lugar = l;
      if (ocupados.every(([u, v]) => Math.hypot(u - l[0], v - l[1]) > COPIA_AO_LADO * raio * 0.9)) break;
    }
    const novo = conversor.duplicarSistema(id, nomeLivre(conversor.save.sistemas, (n) => textos.nomes.copia(original.nome, n)), lugar);
    void this.#gravar();
    return novo;
  }

  /** Vale em todas as versões do Desfazer, que é de dentro do sistema. */
  renomearSistema(id: string, nome: string): void {
    if (!nome) return;
    this.#linhas.get(id)?.mapear((s) => ({ ...s, nome }));
    if (this.comSistema && this.sistema.id === id) this.sistema = this.#linha.atual;
    this.#conversor?.renomearSistema(id, nome);
    void this.#gravar();
  }

  /** Do banco ou, se a gravação ainda não terminou, da memória. */
  async #lerBlocos(ids: readonly string[]): Promise<Blocos> {
    const prontos: Blocos = new Map(), faltam: string[] = [];
    for (const id of ids) { const b = this.#pendentes.get(id); if (b) prontos.set(id, b); else faltam.push(id); }
    const lidos = faltam.length ? await this.#armazenamento.lerBlocos(this.#conversor!.save.id, faltam) : new Map();
    return new Map([...prontos, ...lidos]);
  }

  /** Lê os mapas de um planeta salvo. Todas as versões do desfazer passam a ter o planeta completo. */
  #carregar(e: Escolhas): Promise<Escolhas> {
    if (!e.fechado) return Promise.resolve(e);
    let leitura = this.#lendo.get(e.id);
    if (!leitura) {
      leitura = this.#ler(e).finally(() => this.#lendo.delete(e.id));
      this.#lendo.set(e.id, leitura);
    }
    return leitura;
  }
  async #ler(e: Escolhas): Promise<Escolhas> {
    const { fechado } = e, conversor = this.#conversor!, linha = this.#linha, blocos = await this.#lerBlocos(blocosDoPlaneta(fechado!).map((r) => r.id));
    const lido = conversor.abrir(e, blocos), pronto = lido.momento ? await this.#noMomento(lido.escolhas, lido.momento) : lido.escolhas;
    if (conversor !== this.#conversor) return pronto; // a galáxia foi fechada durante a leitura
    if (lido.gerado) {
      this.#gerados.set(e.id, { ...lido.gerado, escolhas: pronto });
      if (lido.gerado.versao === VERSAO_DOS_CALCULOS) this.#refazer.add(e.id);
    }
    linha.mapear((s) => (s.planetas.some((p) => p.fechado === fechado)
      ? { ...s, planetas: s.planetas.map((p) => (p.fechado === fechado ? { ...pronto, nome: p.nome, orbita: p.orbita } : p)) } : s));
    if (linha === this.#linha) this.sistema = linha.atual;
    return acharPlaneta(linha.atual, e.id) ?? pronto;
  }
  async #carregarTodos(): Promise<void> { for (const e of this.sistema.planetas) await this.#carregar(e); }

  /** Abre um planeta no momento do sistema. Se já tinha sido gerado, é refeito. Devolve se ele tem relevo. */
  async abrirPlaneta(id: string): Promise<boolean> {
    if (id !== this.aberto) this.#soltarPlaneta();
    this.aberto = id;
    this.#busca?.abort();
    this.rascunhoDoCorpo = this.rascunhoDaOrbita = null;
    try {
      let e = await this.#carregar(acharPlaneta(this.sistema, id)!);
      // Mudar o planeta muda a história dos satélites: eles precisam estar abertos.
      for (const l of satelitesDe(this.sistema, id)) this.#carregar(l).catch(() => {});
      const alvo = momentoMaisPerto(e, this.sistema.momento);
      if (this.aberto === id && alvo !== e.momento) {
        const novo = await this.#noMomento(e, alvo);
        if (this.aberto !== id || this.escolhas !== e) return false;
        this.#linha.substituir({ ...this.sistema, planetas: this.sistema.planetas.map((p) => (p === e ? novo : p)) });
        this.#aposMudar();
        e = novo;
      }
      if (this.aberto !== id) return false;
      const gerado = this.#gerados.get(id);
      this.formulasMudaram = !!gerado && gerado.versao < VERSAO_DOS_CALCULOS && mesmoRelevo(gerado.escolhas, e);
      if (!this.#refazer.has(id)) return this.formulasMudaram;
      if (atrasado(this.sistema, e) && paraDesenho(e)) { if (this.avanco === null) void this.avancar(this.sistema.momento - e.momento); }
      else if (!this.relevoAtual && this.progresso === null) void this.gerar();
      return paraDesenho(e) !== null;
    } catch (erro) {
      if (!foiCancelado(erro)) this.erro = textos.planeta.naoLeu;
      return false;
    }
  }

  /** Para os cálculos do planeta aberto e esquece o relevo dele. Os dados continuam no sistema. */
  #soltarPlaneta(): void {
    this.#busca?.abort();
    this.#avancando?.abort();
    this.#sorteio?.abort();
    this.cancelar();
    this.aberto = null;
    this.relevo = this.clima = this.visto = this.estimativa = null;
    this.#origem = null;
    this.#campos = this.#bruto = null;
    this.formulasMudaram = false;
    this.erro = '';
    this.tempoDoAvanco = null;
    this.tempos = { previa: null, relevo: null, completo: null };
  }

  /** Muda o planeta aberto. Se a mudança apaga parte da história, espera a confirmação do usuário. */
  aplicar(acao: string, mudancas: Partial<Escolhas>): void {
    if (!this.aberto || this.escolhas.fechado) return;
    const e = this.escolhas, retoques = retoquesDe(e);
    // As edições do God Mode ficam por cima do relevo: se o desenho de baixo muda, o usuário decide se ficam.
    const mexe = retoques && !this.#manterRetoques.has(e.id) && DEBAIXO_DOS_RETOQUES.some((nome) => nome in mudancas && mudancas[nome] !== e[nome]);
    if (!mexe) { this.#mudarPlaneta(acao, e, mudancas); return; }
    this.perguntaDosRetoques = {
      manter: () => { this.perguntaDosRetoques = null; this.#manterRetoques.add(e.id); this.#mudarPlaneta(acao, e, mudancas); },
      apagar: () => { this.perguntaDosRetoques = null; this.#mudarPlaneta(acao, e, { ...mudancas, ...trocarRetoques(e, SEM_RETOQUES) }); },
    };
  }

  /** No God Mode, diz que o planeta tem água líquida e vida, contra o cálculo. Não muda o clima nem a história. */
  forcarVida(sim: boolean): void { this.aplicar(sim ? textos.acoes.forcarVida : textos.acoes.vidaCalculada, { vidaForcada: sim }); }

  /** Troca as edições do God Mode do momento da tela e refaz o planeta, se ele já tinha sido gerado. */
  retocar(acao: string, retoques: Omit<Retoques, 'momentoMa'>): void {
    const e = this.escolhas;
    if (!this.aberto || e.fechado) return;
    const gerado = this.#refazer.has(e.id);
    this.#mudarPlaneta(acao, e, trocarRetoques(e, retoques));
    if (gerado && this.escolhas !== e) void this.#retocarJa();
  }

  async #retocarJa(): Promise<void> {
    const meu = this.escolhas;
    this.retocando = true;
    try { await this.gerar(); } finally { if (this.escolhas === meu || this.progresso === null) this.retocando = false; }
  }

  #mudarPlaneta(acao: string, e: Escolhas, mudancas: Partial<Escolhas>): void {
    const { novas, perde } = mudarEscolhas(e, mudancas);
    if (perde === 'nada') this.#registrar(acao, novas);
    else this.pergunta = { perde, momento: e.momento, ate: ultimoMomento(e), aceitar: () => { this.pergunta = null; this.#registrar(acao, novas); } };
  }

  /** A mudança não vale: os painéis e o globo voltam ao que estava salvo. */
  recusar(): void {
    this.pergunta = this.perguntaDosRetoques = null;
    this.rascunhoDoCorpo = null;
    if (this.aberto) this.sistema = trocarPlaneta(this.sistema, { ...this.escolhas });
  }

  /** Com vários planetas, o Desfazer diz de qual é a ação. */
  #nomeDaAcao(acao: string, e: Escolhas): string { return this.sistema.planetas.length > 1 ? `${acao} (${e.nome})` : acao; }
  #registrar(acao: string, e: Escolhas): void { this.#registrarSistema(this.#nomeDaAcao(acao, e), trocarPlaneta(this.sistema, e)); }
  #registrarSistema(acao: string, sistema: Sistema): void {
    this.#linha.aplicar(acao, sistema);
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

  /** Mostra os continentes de um momento, sem sair do que está aberto. Só o último pedido aparece. */
  async espiar(momento: number): Promise<void> {
    const alvo = momentoMaisPerto(this.escolhas, momento), pedido = ++this.#pedido;
    try {
      const mapas = await this.#mapasEm(this.escolhas, alvo);
      if (pedido === this.#pedido) this.visto = { ...mapas, momento: alvo };
    } catch (e) {
      if (!foiCancelado(e)) this.erro = textos.tempo.erro;
    }
  }

  /** Vai até um momento que já existe. Se o planeta já tinha sido gerado, ele é refeito lá. */
  async irPara(momento: number): Promise<void> {
    const e = this.escolhas, alvo = momentoMaisPerto(this.escolhas, momento), pedido = ++this.#pedido;
    try {
      if (alvo !== e.momento) {
        const novas = await this.#noMomento(e, alvo);
        if (pedido !== this.#pedido || e !== this.escolhas) return;
        this.#linha.substituir(trocarPlaneta(this.sistema, novas));
        this.#aposMudar();
      }
      this.visto = null;
      if (this.sistema.momento !== alvo) this.irNoSistema(alvo);
      if (this.#refazer.has(e.id) && !this.relevoAtual) void this.gerar();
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
        { corpo, estrela, crostaUnica, terra, ate: alvo, tabelas, centro: e.centro }));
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
      const novo = await this.#noMomento(fim, chegou);
      if (e !== this.escolhas) return;
      // Um planeta que estava atrasado se aproxima do momento do sistema, sem puxá-lo de volta.
      const momento = Math.max(this.sistema.momento, chegou);
      this.#registrarSistema(this.#nomeDaAcao(textos.acoes.avancar, e), { ...trocarPlaneta(this.sistema, novo), momento });
      this.tempoDoAvanco = (performance.now() - antes) / 1000;
      if (this.#refazer.has(e.id)) void this.gerar();
    } catch (erro) {
      if (!foiCancelado(erro)) this.erro = textos.tempo.erro;
    } finally {
      if (this.#avancando === meu) this.avanco = null;
    }
  }

  pararDeAvancar(): void { this.#avancando?.abort(); }

  /** Devolvem o planeta que mudou, quando não é o que está aberto, para a tela poder mostrá-lo. */
  desfazer(): string | null { return this.#voltar(() => this.#linha.desfazer()); }
  refazer(): string | null { return this.#voltar(() => this.#linha.refazer()); }
  #voltar(mover: () => boolean): string | null {
    const antes = this.sistema, aberto = this.escolhas.id;
    if (!mover()) return null;
    this.noticia = null;
    this.#aposMudar();
    // Desfazer ou refazer uma edição do God Mode refaz o planeta, como a própria edição.
    const velho = acharPlaneta(antes, aberto), novo = this.aberto === aberto ? this.escolhas : null;
    if (velho && novo && velho !== novo && velho.retoques !== novo.retoques && this.#refazer.has(aberto)
      && mesmoRelevo({ ...velho, retoques: novo.retoques }, novo)) void this.#retocarJa();
    const mudaram = this.sistema.planetas.filter((p) => acharPlaneta(antes, p.id) !== p);
    return mudaram.length === 1 && mudaram[0]!.id !== aberto ? mudaram[0]!.id : null;
  }

  criarEstrela(): void {
    if (!this.sistema.estrelaCriada) this.#registrarSistema(textos.acoes.criarEstrela, { ...this.sistema, estrelaCriada: true });
  }

  /** Começa um planeta, ou volta ao que ainda não foi confirmado. */
  async novoPlaneta(): Promise<void> {
    const rascunho = this.sistema.planetas.find((p) => !p.corpoCriado && !p.centro);
    if (rascunho) { await this.abrirPlaneta(rascunho.id); return; }
    const { sistema, id } = comPlanetaNovo(this.sistema, nomeLivre(this.sistema.planetas, textos.nomes.numerado));
    this.#soltarPlaneta();
    this.#registrarSistema(textos.acoes.novo, sistema);
    this.aberto = id;
  }

  /** Começa um satélite do planeta, ou volta ao que ainda não foi confirmado. Devolve o identificador dele. */
  async novoSatelite(centro: string): Promise<string | null> {
    const planeta = acharPlaneta(this.sistema, centro);
    if (!planeta?.corpoCriado || planeta.centro) return null;
    const rascunho = this.sistema.planetas.find((p) => !p.corpoCriado && p.centro?.id === centro);
    if (rascunho) { await this.abrirPlaneta(rascunho.id); return rascunho.id; }
    const { sistema, id } = comSateliteNovo(this.sistema, centro, nomeLivre(this.sistema.planetas, (n) => textos.nomes.satelite(planeta.nome, n)));
    this.#soltarPlaneta();
    this.#registrarSistema(textos.acoes.novoSatelite, sistema);
    this.aberto = id;
    return id;
  }

  /** O tipo só muda antes de o corpo ser criado. Massa e giro vão para valores típicos do tipo. */
  mudarTipo(tipo: TipoDeCorpo): void {
    const e = this.escolhas, { distancia, excentricidade } = e.corpo;
    if (e.corpoCriado || tipo === this.tipo) return;
    const corpo: Corpo = tipo === 'gasoso' ? { ...TERRA_DE_HOJE, tipo, massa: 317.8, dia: 9.93, inclinacao: 3.1, oxigenio: 0, argonio: 0, distancia, excentricidade }
      : tipo === 'anao' ? {
        ...TERRA_DE_HOJE, tipo, massa: e.centro ? 0.0123 : 0.0022, gelo: e.centro ? 0 : 0.6, ferro: 0, dia: e.centro ? 24 : 153, inclinacao: e.centro ? 0 : 20,
        pressao: PLANETA.pressaoMinima, oxigenio: 0, argonio: 0, distancia, excentricidade,
      }
      : { ...TERRA_DE_HOJE, distancia, excentricidade };
    void this.mudarCorpo(textos.acoes.tipo, e.corpo.em ? { ...corpo, em: e.corpo.em } : corpo, false);
  }

  /** Nulo tira os anéis. São só aparência: não mudam a história do planeta. */
  mudarAneis(aneis: Aneis | null): void { this.aplicar(textos.acoes.aneis, { aneis }); }

  async excluirPlaneta(id: string): Promise<void> {
    const linha = this.#linha;
    try {
      const e = await this.#carregar(acharPlaneta(this.sistema, id)!);
      if (linha !== this.#linha) return;
      this.#registrarSistema(textos.acoes.excluir(e.nome), acertarSatelites({ ...this.sistema, planetas: this.sistema.planetas.filter((p) => p.id !== id) }));
    } catch { this.erro = textos.planeta.naoLeu; }
  }

  /**
   * Cópia de um planeta ou satélite, no começo da história e numa órbita livre. Se o original já tinha sido gerado,
   * a cópia é gerada ao ser aberta. Devolve o identificador da cópia.
   */
  async duplicarPlaneta(id: string): Promise<string | null> {
    const linha = this.#linha;
    try {
      const e = await this.#carregar(acharPlaneta(this.sistema, id)!);
      if (linha !== this.#linha || !e.corpoCriado) return null;
      const { sistema, id: novo } = comCopia(this.sistema, e, nomeLivre(this.sistema.planetas, (n) => textos.nomes.copia(e.nome, n)));
      if (this.#refazer.has(e.id)) this.#refazer.add(novo);
      this.#registrarSistema(textos.acoes.duplicar(e.nome), sistema);
      return novo;
    } catch { this.erro = textos.planeta.naoLeu; return null; }
  }

  /** Um cinturão novo, num lugar longe dos planetas. Devolve o identificador dele. */
  adicionarCinturao(): string {
    const { sistema, id } = comCinturaoNovo(this.sistema, nomeLivre(this.sistema.cinturoes, textos.nomes.cinturao));
    this.#registrarSistema(textos.acoes.novoCinturao, sistema);
    return id;
  }
  mudarCinturao(id: string, mudancas: Partial<Omit<Cinturao, 'id'>>, acao: string = textos.acoes.cinturao): void {
    const s = this.sistema;
    this.#registrarSistema(acao, { ...s, cinturoes: s.cinturoes.map((c) => (c.id === id ? { ...c, ...mudancas } : c)) });
  }
  /** A parte do cinturão longe dos planetas, para o Corrigir, ou nulo. */
  cinturaoLivre(id: string): [number, number] | null {
    const c = this.sistema.cinturoes.find((q) => q.id === id);
    return c ? cinturaoCorrigido(this.sistema, c) : null;
  }
  corrigirCinturao(id: string): void {
    const livre = this.cinturaoLivre(id);
    if (livre) this.mudarCinturao(id, { interno: livre[0], externo: livre[1] }, textos.acoes.corrigirCinturao);
  }
  excluirCinturao(id: string): void {
    const s = this.sistema, c = s.cinturoes.find((q) => q.id === id);
    if (c) this.#registrarSistema(textos.acoes.excluir(c.nome), { ...s, cinturoes: s.cinturoes.filter((q) => q !== c) });
  }

  /** O primeiro cometa é como o Halley; os outros, sorteados. Devolve o identificador. */
  adicionarCometa(): string {
    const { sistema, id } = comCometaNovo(this.sistema, nomeLivre(this.sistema.cometas, textos.nomes.cometa));
    this.#registrarSistema(textos.acoes.novoCometa, sistema);
    return id;
  }
  mudarCometa(id: string, mudancas: Partial<Omit<Cometa, 'id'>>, acao: string = textos.acoes.cometa): void {
    const s = this.sistema;
    this.#registrarSistema(acao, { ...s, cometas: s.cometas.map((c) => (c.id === id ? { ...c, ...mudancas } : c)) });
  }
  sortearCometa(id: string): void {
    this.mudarCometa(id, sortearCometa(criarSorteio(crypto.randomUUID(), 'cometa'), this.dadosDaEstrela.luminosidade), textos.acoes.sortearCometa);
  }
  excluirCometa(id: string): void {
    const s = this.sistema, c = s.cometas.find((q) => q.id === id);
    if (c) this.#registrarSistema(textos.acoes.excluir(c.nome), { ...s, cometas: s.cometas.filter((q) => q !== c) });
  }

  renomearPlaneta(id: string, nome: string): void {
    const e = acharPlaneta(this.sistema, id);
    if (e && nome && nome !== e.nome) this.#registrarSistema(textos.acoes.renomear, trocarPlaneta(this.sistema, { ...e, nome }));
  }

  /** Muda só o momento. Cada planeta é levado até ele quando for aberto. Como em um planeta, não entra no Desfazer. */
  irNoSistema(momento: number): void {
    this.#linha.substituir({ ...this.sistema, momento });
    this.#aposMudar();
  }

  /** Lugar estável mais próximo para um planeta, ou nulo. O aberto vale com os controles como estão. */
  lugarEstavel(id: string, doPainel = false): number | null {
    const centro = acharPlaneta(this.sistema, id)?.centro?.id;
    if (centro) return distanciaCorrigidaDoSatelite(this.sistema, doPainel ? this.#astros : astrosDosSatelites(this.sistema, centro), id, centro);
    return distanciaCorrigida(this.sistema, doPainel ? this.#astros : astrosDe(this.sistema), id);
  }
  async corrigir(id: string, doPainel = false): Promise<void> {
    const distancia = this.lugarEstavel(id, doPainel), rascunho = doPainel ? this.corpo : null, linha = this.#linha;
    if (distancia === null) return;
    try {
      const e = await this.#carregar(acharPlaneta(this.sistema, id)!);
      if (linha !== this.#linha) return;
      this.#mudarPlaneta(textos.acoes.corrigir, e, { corpo: { ...(rascunho ?? e.corpo), distancia } });
    } catch { this.erro = textos.planeta.naoLeu; }
  }

  /** Calcula a gravidade a partir de como o sistema está na tela. Não muda nada: isso é de `aplicarDesfecho`. */
  async simular(anos: number): Promise<Desfecho | null> {
    this.#simulando?.abort();
    const meu = (this.#simulando = new AbortController());
    this.erro = '';
    this.noticia = null;
    this.simulacao = 0;
    try {
      await this.#carregarTodos();
      const s = this.sistema, todos = astrosDe(s), estrela = estrelaDoMomento(s), emDe = (id: string) => hospedeiroValido(s.estrela, todos.find((a) => a.id === id)?.em);
      // Os planetas primeiro, um grupo de hospedeiro por vez: os satélites seguem o planeta deles. Depois, um planeta de cada vez com os satélites.
      const grave = problemasDe(s, todos).find((p) => p.nivel === 'grave');
      const centro = grave ? undefined : todosOsProblemas(s).find((p) => p.nivel === 'grave' && p.centro)?.centro;
      const em = grave ? emDe(grave.ids[0]) : hospedeiroValido(s.estrela, todos[0]?.em), astros = todos.filter((a) => hospedeiroValido(s.estrela, a.em) === em);
      const p = centro ? planetarioDe(s, centro) : null;
      const [massa, raio] = medidasDoHospedeiro(estrela, em);
      const pedido = p ? {
        massaDaEstrela: p.massa * ORBITA.massaDaTerra, raioDaEstrela: (p.raio * ORBITA.raioDaTerra) / ORBITA.raioDoSol, astros: astrosDosSatelites(s, p.id), anos,
        fugaEm: raioDeHill(p.massa, p.distancia, p.excentricidade, massaEm(s, hospedeiroDoPlaneta(s, acharPlaneta(s, p.id)!))),
      } : { massaDaEstrela: massa, raioDaEstrela: raio, astros, anos, fugaEm: saidaDoHospedeiro(estrela, em), estrelas: { estrela, em } };
      const d = await this.#equipe.proximo().executar('gravidade', pedido, { sinal: meu.signal, aoProgredir: (v) => { this.simulacao = v; } });
      return s === this.sistema ? { ...d, ...(centro ? { centro } : { em }) } : null;
    } catch (e) {
      if (!foiCancelado(e)) this.erro = textos.sistema.erro;
      return null;
    } finally {
      if (this.#simulando === meu) this.simulacao = null;
    }
  }
  pararDeSimular(): void { this.#simulando?.abort(); }

  aplicarDesfecho(d: Desfecho): void {
    const antes = this.sistema, nome = (id: string) => acharPlaneta(antes, id)?.nome ?? '', { sistema, mudaram } = aplicarDesfecho(antes, d);
    if (d.tipo !== 'estavel') this.#registrarSistema(textos.acoes.desfechos[d.tipo], sistema);
    this.noticia = { tipo: d.tipo, anos: d.anos, envolvidos: d.envolvidos.map(nome), mudaram: mudaram.map(nome), centro: d.centro ? nome(d.centro) : null,
      revezam: d.tipo === 'estavel' ? this.problemas.find((p) => p.tipo === 'perto' && p.folga < ORBITA.mesmaOrbita)?.ids.map(nome) ?? [] : [] };
  }

  /** Temperatura e vida de cada planeta, para a tela do sistema. Só refaz as contas do que mudou. */
  async fichar(): Promise<void> {
    const s = this.sistema;
    try {
      const tabelas = await buscarTabelas();
      const prontas = await Promise.all(criados(s).map(async (e): Promise<[string, Ficha]> => {
        const { estrela, corpo, restante } = planetaNoMomento(s, e), mundo = calcularMundo(corpo, estrela, calcularEstrela(estrela), e.centro);
        const dados = dadosDoHospedeiro(estrela, hospedeiroDoPlaneta(s, e));
        const condicoes = condicoesDe(corpo, mundo), chave = JSON.stringify(condicoes);
        let conta = this.#contasDasFichas.get(chave);
        // Sem superfície ou sem ar, vale a temperatura de equilíbrio.
        const equilibrio = mundo.equilibrio - 273.15;
        if (!conta) this.#contasDasFichas.set(chave, (conta = tipoDe(corpo) !== 'rochoso'
          ? Promise.resolve({ media: equilibrio, minima: equilibrio, maxima: equilibrio, agua: equilibrio < 0 ? 'gelo' : 'vapor', faixas: new Float32Array() })
          : this.#ajudante.executar('estimativa', { condicoes, terra: TERRA_SUPOSTA, tabelas })));
        const termometro = await conta;
        const situacao: Situacao = { corpo, estrela, dados, mundo, agua: e.agua * restante, crostaUnica: e.crostaUnica, termometro, centro: e.centro };
        return [e.id, {
          id: e.id, corpo, mundo, media: termometro.media, agua: termometro.agua,
          vida: comVidaForcada(avaliarVida(situacao, avaliarEstrelas(estrela).permite), e.vidaForcada).nivel, humanos: avaliarHumanos(situacao).nivel,
        }];
      }));
      if (s === this.sistema) this.fichas = new Map(prontas);
    } catch (e) {
      if (!foiCancelado(e)) this.erro = textos.mundo.semEstimativa;
    }
  }

  /** Continentes de um planeta no momento do sistema. De um planeta fechado, lê só esse mapa. */
  async continentesDe(e: Escolhas): Promise<Continentes | null> {
    const momento = momentoMaisPerto(e, this.sistema.momento);
    if (!e.fechado) return (await this.#mapasEm(e, momento)).continentes;
    const f = momento ? e.fechado.historico.find((q) => q.momentoMa === momento) : undefined;
    const estado = f?.edicao ? undefined : f?.camadas.estado, ref = f?.edicao?.continentes ?? estado ?? e.fechado.desenho?.continentes;
    if (!ref) return null;
    const bloco = (await this.#lerBlocos([ref.id])).get(ref.id) as Uint8Array<ArrayBuffer>;
    return estado ? (await this.#equipe.proximo().executar('abrirFoto', { estado: bloco })).continentes : bloco;
  }

  /** Chamado a cada mudança nos controles. Uma conta por vez: só a última que esperava é feita. */
  estimar(): void {
    // Gasosos e anões não têm o clima calculado.
    if (this.tipo !== 'rochoso') { this.#proxima = null; this.estimativa = null; return; }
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

  /** Uma estrela a mais, até três. Vale como mudar a estrela. */
  adicionarCompanheira(): void {
    const e = this.sistema.estrela;
    if ((e.companheiras?.length ?? 0) >= 2) return;
    this.mudarEstrela(textos.acoes.novaEstrela, { ...e, companheiras: [...(e.companheiras ?? []), ajustarCompanheira(companheiraNova(e), e.idade)] });
  }
  /** `qual`: 1 é a segunda estrela, 2 é a terceira. Com `soArrastando`, só mostra, como os controles da primeira. */
  mudarCompanheira(qual: 1 | 2, mudancas: Partial<Companheira>, soArrastando = false): void {
    const e = this.rascunhoDaEstrela ?? this.sistema.estrela, lista = e.companheiras ?? [];
    const estrela = { ...e, companheiras: lista.map((c, i) => (i === qual - 1 ? ajustarCompanheira({ ...c, ...mudancas }, e.idade) : c)) };
    if (soArrastando) this.rascunhoDaEstrela = estrela;
    else this.mudarEstrela(textos.acoes.companheira, estrela);
  }
  /** Distância em que a companheira deixa de ter problemas graves, para o Corrigir. */
  distanciaDaCompanheira(qual: 1 | 2): number | null { return distanciaDaCompanheira(this.sistema.estrela, qual); }
  corrigirCompanheira(qual: 1 | 2): void {
    const distancia = this.distanciaDaCompanheira(qual);
    if (distancia !== null) this.mudarCompanheira(qual, { distancia });
  }
  /** Quem gira em volta dela some; quem girava em volta de um par passa a girar em volta de quem sobrou. */
  excluirCompanheira(qual: 1 | 2): void {
    if (this.estrelaBloqueada) return;
    const linha = this.#linha;
    void this.#carregarTodos().then(() => {
      if (linha === this.#linha) this.#registrarSistema(textos.acoes.excluirEstrela, semCompanheira(this.sistema, qual));
    }, () => { this.erro = textos.planeta.naoLeu; });
  }
  /** Muda em volta de quem o planeta aberto gira. A história dele recomeça, como quando a órbita muda. */
  mudarHospedeiro(em: Hospedeiro): void {
    const { em: _, ...corpo } = this.escolhas.corpo;
    void this.mudarCorpo(textos.acoes.hospedeiro, em === 'A' ? corpo : { ...corpo, em }, false);
  }

  /** A estrela é de todos: cada planeta recomeça a própria história. */
  mudarEstrela(acao: string, estrela: Estrela): void {
    this.rascunhoDaEstrela = null;
    if (this.estrelaBloqueada) return;
    this.#busca?.abort();
    const linha = this.#linha;
    const mudar = () => linha === this.#linha && this.#registrarSistema(acao, mudarEstrela(this.sistema, ajustarEstrela(estrela, this.soEarthlike, this.godMode)));
    if (this.sistema.planetas.some((p) => p.fechado)) void this.#carregarTodos().then(mudar, () => { this.erro = textos.planeta.naoLeu; });
    else mudar();
  }

  /** Chamado depois dos dois avisos. */
  async desbloquearEstrela(): Promise<void> {
    const linha = this.#linha;
    try { await this.#carregarTodos(); if (linha === this.#linha) this.desbloqueada = true; } catch { this.erro = textos.planeta.naoLeu; }
  }

  sortearEstrela(): void {
    const s = criarSorteio(novaSemente(), 'estrela'), estrela = sortearEstrela(s, this.soEarthlike), { galaxia } = this;
    // Perto dos metais do lugar, como as estrelas vizinhas.
    const metais = galaxia ? limitar(metaisDaEstrela(galaxia.galaxia, this.sistema.lugar) + s.entre(-GALAXIA.variacao, GALAXIA.variacao), ESTRELA.metalMinimo, ESTRELA.metalMaximo) : estrela.metais;
    const { companheiras } = this.sistema.estrela;
    this.mudarEstrela(textos.acoes.sortearEstrela, { ...estrela, metais, ...(companheiras && { companheiras }) });
  }

  /** Com a opção earthlike, o CO₂ acompanha as outras mudanças. `acharCo2` pede a busca mesmo sem ela. */
  async mudarCorpo(acao: string, corpo: Corpo, acharCo2 = this.soEarthlike, outras: Partial<Escolhas> = {}): Promise<void> {
    const ajustado = this.soEarthlike && !this.godMode ? ajustarCorpo(corpo, this.dadosDoInicio, true, this.faixaDoSatelite) : corpo;
    acharCo2 &&= tipoDe(corpo) === 'rochoso';
    this.#busca?.abort();
    if (!acharCo2) { this.rascunhoDoCorpo = null; this.aplicar(acao, { ...outras, corpo: ajustado }); return; }
    const minha = (this.#busca = new AbortController());
    this.rascunhoDoCorpo = ajustado;
    this.ajustandoCo2 = true;
    try {
      const co2 = await this.#equipe.proximo().executar('co2', {
        corpo: ajustado, estrela: this.escolhas.estrela, terra: this.#terra, tabelas: await buscarTabelas(), centro: this.escolhas.centro,
      }, { sinal: minha.signal });
      if (this.#busca !== minha || minha.signal.aborted) return;
      this.rascunhoDoCorpo = null;
      this.aplicar(acao, { ...outras, corpo: mudarGas(ajustado, 'co2', co2) });
    } catch (e) {
      if (this.#busca === minha) this.rascunhoDoCorpo = null;
      if (!foiCancelado(e)) this.erro = textos.mundo.semEstimativa;
    } finally {
      if (this.#busca === minha) this.ajustandoCo2 = false;
    }
  }

  /** Sorteia até achar uma órbita sem problemas com as vizinhas. Se não houver lugar, o aviso aparece. */
  sortearCorpo(): Promise<void> {
    const s = criarSorteio(novaSemente(), 'corpo'), { id } = this.escolhas, angulo = () => s.inteiro(0, 359), centro = this.centro?.id;
    const orbita: Orbita = { periastro: angulo(), posicao: angulo(), plano: Number((4 * s.proximo() ** 2).toFixed(1)), no: angulo() };
    const troca = (corpo: Corpo) => ({ id, corpo, orbita }), faixa = this.faixaDoSatelite, tipo = this.tipo;
    const astros = (corpo: Corpo) => (centro ? astrosDosSatelites(this.sistema, centro, troca(corpo)) : astrosDe(this.sistema, troca(corpo)));
    const livre = (c: Corpo) => !(centro ? problemasDosSatelites(this.sistema, centro, troca(c), true) : problemasDe(this.sistema, astros(c), true))
      .some((p) => (p.ids as string[]).includes(id));
    const em = this.escolhas.corpo.em, sortear = () => ({ ...sortearCorpo(s, this.dadosDoInicio, this.soEarthlike, tipo, faixa), ...(em && { em }) });
    let corpo = sortear();
    for (let i = 0; i < TENTATIVAS_DO_DADO && !livre(corpo); i++) corpo = sortear();
    if (!livre(corpo)) {
      const distancia = centro ? distanciaCorrigidaDoSatelite(this.sistema, astros(corpo), id, centro)
        : distanciaCorrigida(this.sistema, astros(corpo), id, limitesDoCorpo(corpo, this.dadosDoInicio, this.soEarthlike).distancia);
      if (distancia !== null) corpo = { ...corpo, distancia };
    }
    return this.mudarCorpo(textos.acoes.sortearCorpo, corpo, this.soEarthlike, { orbita });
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

  /** Bordas com jeito de costa real, sem mudar o formato nem a área de terra do desenho. */
  async ajeitarCostas(): Promise<void> {
    const { continentes } = this.escolhas;
    if (!continentes) return;
    const pedido = { continentes, n: GRADE_MEDIA, semente: novaSemente(), raio: this.mundo.raio };
    const novos = await this.#sortear((p, sinal) => p.executar('costas', pedido, { sinal }));
    if (novos && this.escolhas.continentes === continentes) this.aplicar(textos.acoes.costas, { continentes: novos });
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
    if (this.#bruto && this.#bruto.escolhas === this.#origem?.escolhas && this.relevo && this.clima && soOBiomaMudou(this.#bruto.escolhas, escolhas))
      return this.#gerarBiomas(escolhas, this.#bruto.clima, this.relevo);
    const momento = momentoSalvo(instanteDe(escolhas)), { restante } = envelhecidos(escolhas), retoques = retoquesDe(escolhas);
    this.#controle?.abort();
    const meu = (this.#controle = new AbortController());
    this.erro = '';
    this.formulasMudaram = false;
    this.progresso = 0;
    this.tempos = { previa: null, relevo: null, completo: null };
    const inicio = performance.now();
    const passou = () => (performance.now() - inicio) / 1000;
    try {
      const { campos, relevo, clima, bruto } = await gerarPlaneta(this.#equipe, { ...desenho, momento, restante, retoques }, condicoesDasEscolhas(escolhas), {
        sinal: meu.signal,
        aoProgredir: (v) => { if (this.#controle === meu) this.progresso = v; },
        aoTerPrevia: (previa) => {
          this.clima = null;
          this.relevo = previa;
          this.#origem = { escolhas };
          this.#refazer.add(escolhas.id);
          this.tempos = { ...this.tempos, previa: passou() };
        },
        aoTerRelevo: (pronto) => {
          this.relevo = pronto;
          this.tempos = { ...this.tempos, relevo: passou() };
        },
      });
      this.clima = clima;
      this.#campos = campos;
      this.#bruto = { escolhas, clima: bruto };
      this.tempos = { ...this.tempos, completo: passou() };
      const foto: Foto = { altura: relevo.alturaMedia, crosta: desenho.continentes, ...clima.foto };
      if (desenho.placas) { foto.placa = desenho.placas; foto.idadeDaCrosta = campos.idade as Uint8Array<ArrayBuffer>; }
      this.#gerados.set(escolhas.id, { escolhas, foto, versao: VERSAO_DOS_CALCULOS });
      this.#agendarSalvamento();
    } catch (e) {
      if (!foiCancelado(e)) this.erro = textos.relevo.erro;
    } finally {
      if (this.#controle === meu) this.progresso = null;
    }
  }

  /** Só os biomas forçados mudaram: refaz a superfície sobre o relevo e o clima da tela. */
  async #gerarBiomas(escolhas: Escolhas, bruto: ClimaBruto, relevo: RelevoParaTela): Promise<void> {
    this.#controle?.abort();
    const meu = (this.#controle = new AbortController()), inicio = performance.now();
    this.erro = '';
    this.progresso = 0;
    try {
      const clima = await refazerBiomas(this.#equipe, relevo, bruto, condicoesDasEscolhas(escolhas), retoquesDe(escolhas)?.bioma ?? null, {
        sinal: meu.signal, aoProgredir: (v) => { if (this.#controle === meu) this.progresso = v; },
      });
      this.clima = clima;
      this.#origem = { escolhas };
      this.#bruto = { escolhas, clima: bruto };
      this.tempos = { ...this.tempos, completo: (performance.now() - inicio) / 1000 };
      const anterior = this.#gerados.get(escolhas.id);
      if (anterior) this.#gerados.set(escolhas.id, { ...anterior, escolhas, foto: { ...anterior.foto, ...clima.foto } });
      this.#agendarSalvamento();
    } catch (e) {
      if (!foiCancelado(e)) this.erro = textos.relevo.erro;
    } finally {
      if (this.#controle === meu) this.progresso = null;
    }
  }

  cancelar(): void { this.#controle?.abort(); }

  /** Dá para exportar: o planeta aberto tem relevo e clima completos, do que está nos controles. */
  podeExportar = $derived(this.tipo === 'rochoso' && this.climaAtual !== null && this.relevo !== null);

  /**
   * Monta o zip da exportação do planeta aberto, fora da tela principal. As imagens com as cores do
   * globo são tiradas pela tela, uma por vez, e comprimidas em outros processos. Devolve nulo se não deu.
   */
  async exportar(largura: number, fotos: { nome: string; tirar: () => Promise<Uint8Array<ArrayBuffer>> }[], cores: PedidoDeExportacao['cores']): Promise<Baixado | null> {
    const clima = this.climaAtual, relevo = this.relevo, campos = this.#campos, e = this.escolhas;
    if (!this.podeExportar || !clima || !relevo || !campos || !e.continentes || this.exportando !== null) return null;
    this.exportando = 0;
    const PARTE_DAS_FOTOS = 0.4;
    try {
      const altura = largura / 2, imagens: ImagemPronta[] = [];
      let anterior: Promise<void> = Promise.resolve();
      for (const [i, { nome, tirar }] of fotos.entries()) {
        const rgba = await tirar();
        // No máximo duas imagens abertas de cada vez: a de 8192 × 4096 ocupa 134 MB.
        await anterior;
        this.exportando = (PARTE_DAS_FOTOS * (i + 1)) / fotos.length;
        anterior = this.#equipe.proximo().executar('png', { largura, altura, rgba }, { transferir: [rgba.buffer] })
          .then((png) => { imagens.push({ nome, largura, altura, png }); });
        anterior.catch(() => {}); // o erro aparece no próximo await
      }
      await anterior;
      // Se o planeta mudou enquanto as imagens eram tiradas, elas não combinam com os mapas.
      if (this.relevo !== relevo || this.climaAtual !== clima) throw new Error('o planeta mudou durante a exportação');
      const momentos = [0, ...e.fotos.map((f) => f.momentoMa)];
      const historia: FotoParaExportar[] = await Promise.all(momentos.map(async (momentoMa) => {
        const mapas = await this.#mapasEm(e, momentoMa), foto = e.fotos.find((f) => f.momentoMa === momentoMa);
        return { momentoMa, continentes: mapas.continentes!, placas: e.crostaUnica ? null : mapas.placas, resumo: foto?.resumo ?? null, giros: mapas.giros };
      }));
      const geral = fichaDoPlaneta({
        escolhas: e, sistema: this.sistema, estrela: this.hoje.estrela, corpo: this.hoje.corpo, dados: this.dados, em: this.emDoAberto,
        mundo: this.mundo, clima: clima.resumo, agua: e.agua * this.hoje.restante, terra: 1 - parteDeMar(e.continentes, GRADE_MEDIA),
        vida: this.vida, humanos: this.humanos, mares: this.mares, nomeDaGalaxia: this.galaxia?.nome ?? '',
      });
      const base = this.#pedidoDeRecursos()!;
      const bytes = await this.#equipe.principal.executar('exportar', {
        ...base, geral, textos: { descricoes: textos.exportacao.descricoes, leiaMe: textos.exportacao.leiaMe(e.nome) },
        largura, clima: { temperatura: clima.temperatura, chuva: clima.chuva, vento: clima.vento, corrente: clima.corrente },
        mensal: clima.mensal, crosta: { ...base.crosta, placas: e.crostaUnica ? null : e.placas }, rios: relevo.rios,
        momentoMa: e.momento, historia, imagens, cores,
      }, { aoProgredir: (v) => { this.exportando = PARTE_DAS_FOTOS + (1 - PARTE_DAS_FOTOS) * v; }, transferir: imagens.map((i) => i.png.buffer as ArrayBuffer) });
      return { nome: textos.exportacao.arquivo(e.nome || textos.exportacao.semNome, e.momento), bytes };
    } catch (erro) {
      if (!foiCancelado(erro)) this.erro = textos.exportacao.erro;
      return null;
    } finally {
      this.exportando = null;
    }
  }

  /** O que o cálculo dos recursos precisa, do planeta aberto, ou nulo se o clima não está pronto. */
  #pedidoDeRecursos(): PedidoDeRecursos | null {
    const clima = this.climaAtual, relevo = this.relevo, campos = this.#campos, e = this.escolhas;
    if (this.tipo !== 'rochoso' || !clima || !relevo || !campos || !e.continentes) return null;
    return {
      raio: this.mundo.raio, gravidade: this.mundo.gravidade, vida: this.vida.nivel !== 'grave',
      fino: { n: relevo.n, superficie: relevo.superficie, drenagem: relevo.drenagem, climaComMoldura: clima.vida, esteril: clima.esteril },
      clima: { temperatura: clima.temperatura, chuva: clima.chuva },
      crosta: {
        n: campos.campos.n, costa: campos.campos.costa, limite: campos.campos.limite, sobe: campos.campos.sobe, colide: campos.campos.colide, largo: campos.campos.largo,
        abre: campos.campos.abre, historia: campos.campos.historia ?? null, marcos: campos.marcos, idade: campos.idade, continentes: e.continentes,
      },
    };
  }

  /** Os recursos estão calculados para o clima que está na tela. */
  get recursosAtuais(): RecursosParaTela | null {
    return this.recursos && this.#recursosDe === this.climaAtual && this.#vidaDosRecursos === (this.vida.nivel !== 'grave') ? this.recursos : null;
  }
  #vidaDosRecursos = false;

  /** Calcula solo, rocha, minerais e gemas do planeta aberto, fora da tela principal. Não faz nada se já estão prontos. */
  async calcularRecursos(): Promise<void> {
    const pedido = this.#pedidoDeRecursos(), clima = this.climaAtual;
    if (!pedido || this.recursosAtuais || this.calculandoRecursos !== null) return;
    this.calculandoRecursos = 0;
    try {
      const r = await this.#equipe.principal.executar('recursos', pedido, { aoProgredir: (v) => { this.calculandoRecursos = v; } });
      this.#recursosDe = clima;
      this.#vidaDosRecursos = pedido.vida;
      this.recursos = r;
    } catch (erro) {
      if (!foiCancelado(erro)) this.erro = textos.recursos.erro;
    } finally {
      this.calculandoRecursos = null;
    }
    // O clima pode ter mudado durante o cálculo.
    if (this.climaAtual && this.climaAtual !== clima) void this.calcularRecursos();
  }

  encerrar(): void {
    this.#salvarJa();
    this.#busca?.abort();
    this.#avancando?.abort();
    this.#simulando?.abort();
    this.#equipe.encerrar();
    this.#ajudante.encerrar();
  }

  #aposMudar(): void {
    // Um cálculo do desenho antigo não serve mais.
    const antes = this.escolhas;
    this.#busca?.abort();
    this.#simulando?.abort();
    this.visto = null;
    this.#mostrarAtual();
    // O planeta aberto pode ter sumido do sistema.
    if (this.aberto && !acharPlaneta(this.sistema, this.aberto)) this.#soltarPlaneta();
    else if (antes !== this.escolhas) {
      this.#avancando?.abort();
      if (this.progresso !== null && !mesmoRelevo(antes, this.escolhas)) this.cancelar();
      this.formulasMudaram = false;
    }
    this.erro = '';
    this.#agendarSalvamento();
  }

  #mostrarAtual(): void {
    this.rascunhoDaEstrela = this.rascunhoDoCorpo = this.rascunhoDaOrbita = null;
    this.sistema = this.#linha.atual;
    this.paraDesfazer = this.#linha.paraDesfazer;
    this.paraRefazer = this.#linha.paraRefazer;
  }

  #agendarSalvamento(): void {
    if (!this.#conversor || !this.comSistema) return;
    this.salvamento = 'salvando';
    clearTimeout(this.#espera);
    this.#espera = setTimeout(() => void this.#gravar(), ESPERA_PARA_SALVAR_MS);
  }
  /** Grava agora o que esperava para ser gravado. */
  #salvarJa(): void { if (this.#espera !== undefined) void this.#gravar(); }

  /** A cópia do que está na tela é feita na hora. As gravações seguem em fila, para a mais nova ficar por último. */
  #gravar(): Promise<void> {
    clearTimeout(this.#espera);
    this.#espera = undefined;
    const conversor = this.#conversor;
    if (!conversor) return Promise.resolve();
    if (this.comSistema) {
      const { blocos } = conversor.paraSave(this.sistema, (e) => {
        const g = this.#gerados.get(e.id);
        return g && mesmoRelevo(g.escolhas, e) ? g : null;
      });
      for (const [id, bloco] of blocos) this.#pendentes.set(id, bloco);
    }
    const { save } = conversor, pendentes = this.#pendentes, blocos: Blocos = new Map(pendentes);
    this.galaxia = save;
    this.salvamento = 'salvando';
    const avisar = (como: 'salvo' | 'falhou') => { if (conversor === this.#conversor && this.#espera === undefined) this.salvamento = como; };
    return (this.#gravacao = this.#gravacao.then(async () => {
      try {
        await this.#armazenamento.gravar(save, blocos);
        for (const id of blocos.keys()) pendentes.delete(id);
        avisar('salvo');
      } catch {
        avisar('falhou');
      }
    }));
  }
}
