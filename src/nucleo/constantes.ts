/**
 * Números usados no relevo. Todos ficam aqui, com a origem, para serem fáceis
 * de conferir e trocar. "Escolha" marca valores sem fonte, ajustados pelo
 * resultado. Detalhes na nota da etapa 2, seção 6.
 */

export const RAIO_DA_TERRA_KM = 6371;
/** 1 cm/ano equivale a 10 km por milhão de anos. */
export const KM_POR_MA = 10;

export const PLACAS = {
  /** Faixa do sorteio. Escolha; a Terra tem 14 grandes e 38 pequenas (Bird, 2003). */
  minimo: 7, maximo: 20,
  /** Limite ao desenhar. Escolha. */
  limite: 40,
  /** cm/ano (Zahirovic, 2015). */
  velocidadeMediana: 4, maximaContinental: 10, maximaOceanica: 20,
  /** Menor placa aceita, em células da grade média. Escolha. */
  menorPedaco: 20,
} as const;

export const MAR = {
  /** Profundidade em m pela idade: √t até 20 Ma e curva de placa depois (Parsons e Sclater, 1977). */
  profundidade: (idadeMa: number): number =>
    idadeMa < 20 ? 2500 + 350 * Math.sqrt(idadeMa) : 6400 - 3200 * Math.exp(-idadeMa / 62.8),
  /** Idade máxima da crosta oceânica, em Ma. Escolha, perto da mais velha da Terra. */
  idadeMaxima: 180,
  /** Idade média do fundo em placas sem dorsal, em Ma. Escolha, perto da média da Terra. */
  idadeSemDorsal: 85,
  /** Abaixo desta abertura (cm/ano) o limite não forma dorsal. Escolha. */
  aberturaMinima: 0.4,
  /** Plataforma continental média da Terra: 80 km de largura e 140 m na borda. */
  plataformaKm: 80, plataformaM: 140,
  /** Distância em que o talude desce até o fundo, perto de 3° de inclinação. */
  taludeKm: 110,
  /** Fossa mais funda (Cortial, 2019). */
  fossaM: 10_000,
} as const;

export const MONTANHAS = {
  /** Elevação por subducção, em m por Ma, a 10 cm/ano (Cortial, 2019). */
  elevacaoPorMa: 600,
  /** Maior altitude continental, em m, com a gravidade da Terra (Cortial, 2019). */
  maxima: 10_000,
  /** Altura média que a faixa inteira pode atingir, antes dos picos. Escolha. */
  mediaColisao: 4600, mediaSubduccao: 3600,
  /** Há quanto tempo um limite de placas existe, em Ma. Escolha. */
  tempoMinimo: 20, tempoMaximo: 120,
  /** Altura das cordilheiras antigas e gastas, como os Apalaches. Escolha. */
  antigas: 1500,
} as const;

/** Placas em movimento. Detalhes na nota da etapa 2, seção 6. */
export const TECTONICA = {
  /** Passo do movimento, em Ma (Cortial, 2019), e tempo entre duas fotos do histórico. */
  passo: 2, ciclo: 10,
  /** Erosão dos continentes, em m por Ma no ponto mais alto possível (Cortial, 2019). */
  erosao: 30,
  /** Sobreposição, em km, a partir da qual o continente menor gruda na outra placa (Cortial, 2019). */
  sobreposicao: 300,
  /** Colisão: alcance em km, e altura em km por km² do bloco (Cortial, 2019). */
  alcance: 4200, coeficiente: 1.3e-5,
  /** Escolha: limites do alcance, em km, para as colisões pequenas aparecerem e as enormes não erguerem tudo. */
  alcanceMinimo: 350, alcanceMaximo: 2200,
  /** Escolha: área de uma placa média, em parte da superfície. Cortial usa a média das placas do começo. */
  placaMedia: 1 / 12,
  /**
   * Escolha: chance de uma placa média se partir em um ciclo, toda de continente, e a parte dela que vale para uma
   * toda de mar. Um supercontinente dura perto dos 100 a 300 Ma da Terra (Mitchell et al., 2021, lido em resumo).
   */
  separacao: 0.04, separacaoNoMar: 0.15,
  /** Escolha: velocidade, em cm/ano, com que cada pedaço se afasta. */
  afastamento: [1.5, 3.5],
  /** Escolha: puxão da placa que afunda, em cm/ano por ciclo, e parte da velocidade que se perde. Cortial não dá os números. */
  puxao: 0.6, freio: 0.03,
  /** Escolha: encontro ou abertura, em cm/ano, que conta como movimento de fato. */
  movimentoMinimo: 0.15,
  /** Escolha: tempo, em Ma, em que os picos de uma cordilheira parada ficam arredondados. */
  arredonda: 150,
  /** Escolha: parte da superfície a partir da qual um pedaço solto vira outra placa, e uma colisão é contada ao usuário. */
  pedacoGrande: 0.008, colisaoNotavel: 0.002,
} as const;

/** Envelhecimento do planeta. Detalhes na nota da etapa 2, seção 8. */
export const IDADE = {
  /** Desgaste das rochas: W = (pCO₂/p₀)^0,5 · e^(0,09·ΔT) · (1 + 0,045·ΔT)^0,65. */
  expoenteDoCo2: 0.5, porGrau: 0.09, chuvaPorGrau: 0.045, expoenteDaChuva: 0.65,
  /** Escolha: bilhões de anos em que o vulcanismo cai a 37%, com placas móveis e com crosta única. Cresce com a massa. */
  vulcanismo: 4, vulcanismoCrostaUnica: 2, expoenteDaMassa: 1 / 3,
  /** Faixa do CO₂, em parte do ar. O maior valor é o limite das tabelas de radiação. */
  co2Minimo: 1e-6, co2Maximo: 0.5,
  /**
   * Oceanos da Terra perdidos por bilhão de anos, com o alto do ar úmido: critério comum para a borda quente da zona
   * habitável. Escolha: a perda começa aos 47 °C de média e chega a esse ritmo em `PLANETA.marSePerde`.
   */
  oceanosPorGa: 1, comecaAPerder: 47,
} as const;

/**
 * Botão "Ajeitar as costas": bordas irregulares nos continentes desenhados, sem mudar o formato nem a área de terra.
 * As costas reais são fractais: medidas com réguas cada vez menores, ficam cada vez mais longas, com dimensão
 * de 1,02 (África do Sul) a 1,25 (oeste da Grã-Bretanha) (Mandelbrot, 1967, com os dados de Richardson).
 * Num relevo fractal, as curvas de nível têm dimensão D = 2 − H, e cada oitava do ruído tem a força
 * multiplicada por 2^−H (Mandelbrot, 1975).
 */
export const COSTAS = {
  /** Escolha: dimensão fractal das costas, perto do meio da faixa medida na Terra. */
  dimensao: 1.2,
  /** Escolha: quanto a costa pode entrar ou sair do desenho, em km. Mais longe que isso, nada muda. */
  alcanceKm: 320,
  /** Escolha: as maiores baías e penínsulas criadas têm cerca deste tamanho, em km. */
  maiorKm: 1500,
  /** Escolha: torção do ruído, em partes do alcance, para as baías e os cabos ficarem curvos. */
  torcao: 0.6,
  /** Escolha: em faixas estreitas, a costa anda no máximo esta parte da meia largura da faixa. */
  estreito: 0.6,
} as const;

export const AGUA = {
  /** Volume dos oceanos da Terra espalhado por igual na superfície, em km. */
  camadaDaTerraKm: 2.62,
  /** Profundidade média dos oceanos da Terra, em km. */
  baciaDaTerraKm: 3.7,
  /**
   * Profundidade média que as bacias podem ter, em km: fundo quase todo jovem
   * ou quase todo velho. Escolha, a partir da curva de profundidade.
   */
  baciaRasaKm: 3, baciaFundaKm: 5.4,
  /** Opções do slider, em oceanos da Terra. Perto de 10, as placas deixam de expor terra (Cowan e Abbot, 2014). */
  minima: 0.1, maxima: 10,
} as const;

export const RIOS = {
  /** K · tempo, para E = K · √área · inclinação (Braun e Willett, 2013). Escolha, pela aparência dos vales. */
  forca: 0.03,
  voltas: 3,
  /** Água que escorre em terra, em mm por ano: média da Terra, perto de 40 mil km³ por ano. */
  escoamentoDaTerra: 270,
  /** Escoamento mínimo para cavar vales, em mm por ano. Escolha. */
  escoamentoDaErosao: 20,
  /** Área drenada a partir da qual o rio aparece, em km². Escolha. */
  areaVisivel: 25_000,
  /** Depressão mais rasa que isto, em m, é coberta por sedimento. Escolha. */
  lagoMinimo: 25,
  /** Parte da profundidade do lago que o sedimento preenche a cada volta. Escolha. */
  sedimento: 0.3,
} as const;

/** O que o clima precisa saber do planeta. Sai das escolhas do usuário em `mundo.ts`. */
export interface CondicoesDoPlaneta {
  /** Luz que chega ao alto da atmosfera, na média do ano, em W/m². */
  luz: number;
  /** Temperatura da superfície da estrela, em K. Muda quanta luz o ar e o gelo refletem. */
  corDaEstrela: number;
  /** Duração do ano, em anos da Terra. */
  ano: number;
  excentricidade: number;
  /** Inclinação do eixo, em graus. */
  inclinacao: number;
  /** Voltas em torno do eixo, em relação à Terra. 2 é um dia de 12 horas. */
  rotacao: number;
  /** A mesma face fica sempre voltada para a estrela, que está a pino em 0° N, 0° L. */
  travada: boolean;
  /** Pressão do ar, em bar. */
  pressao: number;
  /** Parte do ar que é CO₂, de 0 a 1. */
  co2: number;
  /** Calor a mais que o metano segura, em relação à Terra de hoje, em W/m². */
  metano: number;
  /** Neblina de metano, de 0 (ar limpo) a 1 (espessa). */
  nevoa: number;
  /** Calor de maré que sai do chão, em W/m². Só em satélites. */
  mare: number;
  /** Em relação à Terra. */
  gravidade: number;
  raio: number;
}

export const TERRA: CondicoesDoPlaneta = {
  luz: 1361, corDaEstrela: 5772, ano: 1, excentricidade: 0, inclinacao: 23.44, rotacao: 1, travada: false,
  pressao: 1, co2: 4.2e-4, metano: 0, nevoa: 0, mare: 0, gravidade: 1, raio: 1,
};

/** Órbitas e estabilidade. Detalhes na nota da etapa 2, seção 4. */
export const ORBITA = {
  /** Massa e raio da Terra em relação ao Sol e a 1 UA, e raio do Sol em UA. */
  massaDaTerra: 3.0035e-6, raioDaTerra: 4.2587e-5, raioDoSol: 0.0046505,
  /** Densidade do Sol em relação à da Terra. */
  densidadeDoSol: 0.2553,
  /** Menor folga entre dois planetas, em raios de Hill mútuos: 2√3 (Gladman, 1993). */
  folgaMinima: 2 * Math.sqrt(3),
  /** Com três ou mais planetas, há risco a longo prazo abaixo disto (Chambers et al., 1996). */
  folgaComTres: 10,
  /** Escolha: com menos raios de Hill que isto, dois planetas que não colidem estão se revezando na mesma órbita, em ferradura. */
  mesmaOrbita: 2,
  /** Distância em que a estrela despedaça o planeta: 2,44 · R · (ρ da estrela / ρ do planeta)^(1/3) (Roche). */
  roche: 2.44,
  /** Escolhas da simulação: passos por volta no ponto mais próximo da estrela, e passos e voltas em que ela desiste. */
  passosPorVolta: 30, passosMaximos: 20_000_000, voltasMaximas: 1_000_000,
  /**
   * Região de encontro entre dois planetas: em raios de Hill, e em parte da distância da estrela. Chambers (1999) pede pelo menos
   * 0,4 · passo · velocidade, que aqui dá 0,084. Escolha: 0,12, porque o erro de energia medido cai para perto de 1e-5.
   */
  encontro: 3, encontroMinimo: 0.12,
  /** Escolha: um planeta solto foge quando passa de tantas vezes o tamanho do sistema. */
  fuga: 20,
  /** Escolha: mudança de distância (em parte) ou de alongamento a partir da qual a órbita de quem sobra é trocada. */
  mudancaNotavel: 0.02,
} as const;

/** Detalhes na nota da etapa 2, seções 2, 3 e 10. */
export const ESTRELA = {
  /** Temperatura do Sol, em K, e idade dele, em bilhões de anos. */
  temperaturaDoSol: 5772, idadeDoSol: 4.57,
  /** log L = a · log M + b: [até esta massa, a, b] (Eker et al., 2018, tabela 4). */
  luminosidade: [
    [0.45, 2.028, -0.976], [0.72, 4.572, -0.102], [1.05, 5.743, -0.007],
    [2.4, 4.329, 0.01], [7, 3.967, 0.093], [31, 2.865, 1.105],
  ],
  /** Raio até 1,5 massa solar e log T acima disso, coeficientes de grau 2, 1 e 0 (Eker et al., 2018, tabela 5). */
  raio: [0.438, 0.479, 0.075], temperatura: [-0.17, 0.888, 3.671], trocaDeFormula: 1.5,
  /** Escolha: metade da faixa, em log da massa, em que uma fórmula passa para a outra sem degrau. */
  emenda: 0.04,
  /** Vida em bilhões de anos: 10 · M / L. Aproximação comum em livros. */
  vidaDoSol: 10,
  /** Brilho com a idade (Gough, 1981). Em outras estrelas, a curva é esticada pela vida delas. Escolha. */
  clareia: 0.4,
  /** Escolha: parte do aumento de brilho que vem do raio, para repetir a evolução do Sol. */
  raioComBrilho: 0.39,
  /** Limites dos controles. A relação de Eker vale de 0,179 a 31. */
  massaMinima: 0.18, massaMaxima: 30, idadeMinima: 0.05, idadeDoUniverso: 13.8,
  metalMinimo: -1, metalMaximo: 0.5,
  /** Faixa da opção earthlike (decisão do usuário) e parte da vida que ela deixa usar. Escolha. */
  earthlikeMinima: 0.18, earthlikeMaxima: 1.5, parteDaVida: 0.9, idadeMinimaParaVida: 0.5,
  /** Metade dos metais do Sol (Gonzalez et al., 2001). Abaixo disso, só aviso. */
  metalParaRochosos: -0.3,
  /** Raios X no começo, em parte da luz total: 10^-3,05 (Wright et al., em Pass et al., 2025). */
  raiosXNoInicio: 10 ** -3.05, quedaDosRaiosX: 1.23,
  /**
   * Duração dessa fase: [massa, bilhões de anos]. Até 0,3: Pass et al. (2025), eq. 7. Em 0,5: Engle (2023).
   * De 0,8 em diante: 0,1, como em Luger et al. (2015).
   */
  faseAtiva: [[0.18, 3.1], [0.3, 1.3], [0.5, 0.5], [0.8, 0.1]],
  /** Escolha: partes da luz em raios X acima das quais as erupções são médias e fortes. */
  erupcoesMedias: 3e-5, erupcoesFortes: 3e-4,
} as const;

/** Restos de estrelas. Detalhes em "Valores usados na entrega (c) da parte 8", na nota da etapa 2. */
export const RESTO = {
  /** Massa da anã branca pela da estrela que a formou: [até esta massa, a, b], M = a·M₀ + b (Cummings et al., 2018, eq. 4 a 6, com MIST). */
  anaBranca: [[2.85, 0.08, 0.489], [3.6, 0.187, 0.184], [7.2, 0.107, 0.471]],
  /** Menor estrela da faixa medida. */
  origemMinima: 0.83,
  /** R = 0,0112 R☉ · √((M/Mch)^(−2/3) − (M/Mch)^(2/3)) (Nauenberg, 1972, com μe = 2). */
  raioDaAnaBranca: 0.0112, chandrasekhar: 1.44,
  /**
   * Resfriamento: tempo ∝ M^(5/7) · L^(−5/7) (lei de Mestel, em Winget e Kepler, 2008). A constante sai de Sirius B:
   * 1,018 M☉, 0,008098 R☉ e 25 369 K (Bond et al., 2017), esfriando há 124 Ma (Liebert et al., 2005).
   */
  siriusB: { massa: 1.018, raio: 0.008098, temperatura: 25_369, resfriamento: 0.124 },
  /** Escolha: antes disso a lei de Mestel não vale, porque o núcleo ainda perde calor por neutrinos. Em bilhões de anos. */
  resfriamentoMinimo: 0.01,
  /** Estrela de nêutrons: raio de 12 km, e a mais pesada fica entre 2,2 e 2,3 M☉ (nota da etapa 2). Escolha: a mais leve, 1,1. */
  neutrons: { raio: 12 / 695_700, minima: 1.1, maxima: 2.2 },
  /**
   * Buraco negro: raio de Schwarzschild, 2GM/c², de 2,953 km por massa solar; última órbita estável em 3 desses raios;
   * sombra em 3√3/2 deles. Escolha: de 3 a 100 massas solares.
   */
  raioPorMassa: 2.953 / 695_700, ultimaOrbita: 3, sombra: 2.598, buracoMinimo: 3, buracoMaximo: 100,
  /** Escolha: menor idade de um sistema com um resto, em bilhões de anos. A estrela de 7,2 M☉ vive 0,02. */
  idadeMinima: 0.05,
} as const;

/** Sistemas com 2 ou 3 estrelas. A segunda gira em volta da primeira, e a terceira, em volta do par. */
export const ESTRELAS = {
  /** Planeta em volta de uma estrela do par: a < a_par · (0,464 − 0,380μ − 0,631e + 0,586μe + 0,150e² − 0,198μe²) (Holman e Wiegert, 1999). */
  emUma: [0.464, -0.38, -0.631, 0.586, 0.15, -0.198],
  /** Em volta do par: a > a_par · (1,60 + 5,10e − 2,22e² + 4,12μ − 4,27eμ − 5,09μ² + 4,61e²μ²). */
  emVolta: [1.6, 5.1, -2.22, 4.12, -4.27, -5.09, 4.61],
  /**
   * Três estrelas: a_fora / a_dentro > 2,8/(1 − e) · [(1 + q)(1 + e)/√(1 − e)]^(2/5) · (1 − 0,3 · i/180°), com q = m₃/(m₁ + m₂)
   * (Mardling e Aarseth, 2001, como em Toonen et al., 2016, eq. 23).
   */
  tripla: 2.8, triplaPorInclinacao: 0.3,
  /** Lóbulo de Roche: r/a = 0,49q^(2/3) / (0,6q^(2/3) + ln(1 + q^(1/3))) (Eggleton, 1983). */
  lobulo: [0.49, 0.6],
  /** Escolhas: limites da órbita de uma companheira, em UA, e onde a segunda e a terceira nascem. */
  distanciaMinima: 0.02, distanciaMaxima: 20_000, excentricidadeMaxima: 0.9, segunda: 30, terceira: 600,
} as const;

/**
 * Zona habitável (Kopparapu et al., 2014, tabela 1): luz em relação à da Terra,
 * S = s + a·T + b·T² + c·T³ + d·T⁴, com T = temperatura da estrela − 5780. Vale de 2600 a 7200 K.
 */
export const ZONA = {
  venus: [1.776, 2.136e-4, 2.533e-8, -1.332e-11, -3.097e-15],
  estufa: [1.107, 1.332e-4, 1.58e-8, -8.308e-12, -1.931e-15],
  estufaPesado: [1.188, 1.433e-4, 1.707e-8, -8.968e-12, -2.084e-15],
  estufaLeve: [0.99, 1.209e-4, 1.404e-8, -7.418e-12, -1.713e-15],
  maxima: [0.356, 6.171e-5, 1.698e-9, -3.198e-12, -5.575e-16],
  marte: [0.32, 5.547e-5, 1.526e-9, -2.874e-12, -5.011e-16],
  temperaturaMinima: 2600, temperaturaMaxima: 7200,
} as const;

export const PLANETA = {
  /** R = (1,07 − 0,21 · núcleo) · M^(1/3,7) (Zeng et al., 2016), de 1 a 8 M⊕. Chen e Kipping (2017) dão M^0,279 até 2 M⊕. */
  raioSemFerro: 1.07, raioPorFerro: 0.21, expoente: 1 / 3.7, ferroDaTerra: 0.33,
  /** Parte de ferro em que a fórmula vale. */
  ferroMaximo: 0.4,
  /** Velocidade de escape da Terra, em km/s. */
  escapeDaTerra: 11.186,
  massaMinima: 0.05, massaMaxima: 8,
  /** Faixa da zona habitável calculada, e massa a partir da qual muitos planetas retêm gás (Chen e Kipping, 2017). */
  massaParaVida: 0.1, massaMaximaParaVida: 5, massaDosGasosos: 2,
  distanciaMinima: 0.01, distanciaMaxima: 500, excentricidadeMaxima: 0.8,
  diaMinimo: 4, diaMaximo: 720, pressaoMinima: 0.01, pressaoMaxima: 20,
  co2Minimo: 1e-6, co2Maximo: 0.96, metanoMinimo: 1e-7, metanoMaximo: 0.05, oxigenioMaximo: 0.6, argonioMaximo: 0.3,
  /**
   * Face travada: t = ω·a⁶·I·Q / (3·G·M²·k₂·R⁵) (Gladman et al., 1996, lida em Thirouin et al., 2014). Q e o dia
   * inicial são os de Kasting et al. (1993), citados em Barnes (2017); I = 0,4·m·R²; k₂ = 0,3.
   */
  Q: 100, k2: 0.3, inercia: 0.4, diaInicialH: 13.5,
  /** Segura o ar: a luz máxima cresce com a 4ª potência do escape (Zahnle e Catling, 2017). Escolha: Marte fica no limite. */
  luzDeMarte: 0.43, escapeDeMarte: 5.03,
  /** Os raios X acumulados crescem menos que a luz da estrela: I · L^-0,6 (Zahnle e Catling, 2017, eq. 27). */
  raiosXPelaLuz: -0.6,
  /** Campo magnético. Escolha: duração em bilhões de anos por massa da Terra, e dia a partir do qual o campo é fraco. */
  vidaDoCampo: 10, ferroParaCampo: 0.05, diaDoCampoFraco: 240,
  /** Média, em °C, em que o mar começa a se perder para o espaço (340 K, citado em Yang et al., 2013). */
  marSePerde: 67,
  /** Menor pressão em que existe água líquida, em bar: ponto triplo da água. */
  pressaoMinimaDaAgua: 0.0061,
} as const;

/** Calor que o metano segura, em W/m², já descontada a luz que ele absorve (Byrne e Goldblatt, 2014, seção 3.2). */
export const METANO = {
  /** Parte do ar da Terra de hoje, já incluída na calibração do clima. */
  daTerra: 1.9e-6,
  pressao: [0.5, 1, 2],
  partes: [1e-7, 1.9e-6, 1e-4, 7.5e-4, 1e-2],
  /**
   * Uma linha por pressão. Em 0,0001 e no pico, valores do artigo. Escolha: o começo, pela regra comum
   * 0,036·√ppb, e o fim, porque o artigo só mostra a queda em gráfico.
   */
  calor: [[0.3, 1.4, 6.2, 10.3, 5], [0.3, 1.6, 7.2, 9, 3], [0.3, 1.7, 7.6, 8.3, 2]],
  /** Razão CH₄/CO₂ em que a neblina começa e em que fica espessa (Arney et al., 2016). Só em ar quase sem oxigênio. */
  nevoaComeca: 0.1, nevoaEspessa: 0.21, oxigenioMaximo: 1e-3,
  /** Escolha: parte da luz que a neblina tira, para esfriar perto dos 20 °C de Arney et al. (2016). */
  nevoaTira: 0.14,
} as const;

/** Limites para pessoas sem proteção: Dole (1964), tabela 4, página 21, lida no original. 1 mmHg = 1,333 mbar. */
export const HUMANOS = {
  /** Pressão no ar respirado, em bar. O pulmão soma 47 mmHg de vapor, descontados da pressão total. */
  vaporNoPulmao: 0.0627, oxigenioMinimo: 0.08, oxigenioMaximo: 0.533, co2Maximo: 0.0093,
  nitrogenioMaximo: 3.1, argonioMaximo: 1.63,
  gravidadeMaxima: 1.5, mediaMinima: 0, mediaMaxima: 30,
  /** Escolha: limites em que nem equipamento resolve. */
  gravidadeImpossivel: 3, pressaoImpossivel: 60, quenteImpossivel: 80, frioImpossivel: -100,
} as const;

/** Detalhes na nota da etapa 2, seção 7. "Escolha" foi calibrada com o clima real da Terra. */
export const CLIMA = {
  /** Calor guardado por m² e grau, em J (Vladilo, 2013, tabela 1 e seção A.1). */
  calorDoMar: 210e6, calorDaTerra: 1e6, calorDoAr: 10.1e6,
  /** Escolha: troca de calor entre vizinhas, em W/m²K. Vladilo (2015, tabela 1) usa 0,66. */
  troca: 0.8,
  /** Escolha: variação da troca do equador ao polo, e sobre a terra. Em Vladilo (2015), a razão é 2,2. */
  trocaNoEquador: 1.5, trocaNoPolo: 0.49, trocaNaTerra: 0.79,
  /** Escolha: luz refletida por mar gelado e terra com neve. Menores que o 0,7 do gelo limpo, por causa das nuvens e das matas. */
  reflexoDoGelo: 0.45, reflexoDaNeve: 0.3,
  /**
   * Face travada: parte do lado do dia coberta por nuvens espessas, quanto ela cresce com a luz (em relação à Terra) e
   * quanto essas nuvens refletem. Escolha, entre a luz refletida de Yang et al. (2013, tabela 1), de 0,42 a 0,53, e o
   * que falta para os planetas menos iluminados do THAI não congelarem demais.
   */
  nuvensNoDia: 0.25, nuvensPelaLuz: 0.42, nuvensNoMaximo: 0.95, nuvemEspessa: 0.55,
  /** Escolha: quanto a troca de calor aumenta com a face travada, para ficar perto dos modelos 3D (THAI: Sergeev et al., 2022). */
  trocaTravada: 6,
  /**
   * Espessura do ar limpo para a luz do Sol a 1 bar. Cresce com a 4ª potência da cor (lei de Rayleigh). Escolha, para
   * mais nitrogênio esquentar um pouco até uns 3 bar e esfriar acima disso.
   */
  espessuraDoAr: 0.05,
  /** Escolha: rotação mínima usada na troca de calor, porque a fórmula exagera em planetas lentos. */
  rotacaoMinimaDaTroca: 0.25,
  /** Maior temperatura das tabelas de radiação, em °C. O cálculo para nela. */
  temperaturaMaxima: 97, temperaturaMinima: -150,
  /** Parte da luz refletida e cobertura de nuvens (Vladilo, 2015, tabela 1). */
  reflexoDaTerra: 0.18, nuvemBase: -0.11, nuvemPorGrau: 0.00798,
  nuvensNoMar: 0.7, nuvensNaTerra: 0.6, nuvensMedias: 0.67,
  /** Calor que as nuvens seguram, em W/m² (Stephens et al., 2012, em Vladilo, 2015). */
  calorPresoPorNuvens: 26.4,
  /** Escolha: acerto do calor emitido, em W/m², porque as tabelas supõem ar totalmente úmido. */
  ajusteDoCalor: 20.7, ajustePorGrau: 0.22,
  /** Queda de temperatura com a altitude, em °C por km, e congelamento da água salgada. */
  quedaPorKm: 6.5, congelamentoDoMar: -1.8,
  /** Escolha: aquecimento da terra seca com sol forte e frio do interior sem sol, em °C. */
  calorDaSeca: 12.1, chuvaQueRefresca: 3.52, frioDoInverno: 17.5, alcanceDoInterior: 10.1,
  /**
   * Condições para furacões: °C da água, graus de latitude e m/s entre a superfície e o alto. A NOAA/AOML
   * dá 26,5, 5 e 10. Escolha: 24,5 e 20, porque o mar tropical calculado é uns 2 °C mais frio que o real, e
   * a diferença de vento, umas duas vezes maior. Assim as zonas caem perto das reais.
   */
  mornoParaFuracao: 24.5, latitudeDoFuracao: 5, cisalhamentoDoFuracao: 20,
} as const;

/** Quase tudo aqui é "Escolha", calibrada com os ventos, a temperatura e a chuva da Terra. */
export const VENTO = {
  /** Onde o ar tropical desce na Terra, em graus. Diminui com a rotação (Held e Hou, 1980). */
  hadley: 30,
  /** Quanto a faixa de subida segue a latitude mais quente. */
  acompanhaEstacao: 0.535,
  /** Pressão: meia diferença entre as faixas e efeito de 1 °C acima da média da latitude, em hPa. */
  pressaoDasFaixas: 8, pressaoPorGrau: 0.462,
  /** Reforço da alta subtropical no lado leste dos oceanos, em hPa. */
  pressaoDaBacia: 0.368,
  /** O mesmo efeito no movimento vertical do ar, sobre terra e mar (Rodwell e Hoskins, 2001). */
  descidaDaBacia: 1.66,
  /** Atrito, por segundo. */
  atritoNoMar: 1.5e-5, atritoNaTerra: 5e-5, atritoNoEquador: 0.00015,
  /** Correntes: atrito por segundo e camada de água movida, em m. */
  atritoDoFundo: 6e-6, fundoDaCorrente: 60,
  /** Vento das rajadas, em m/s. */
  rajadas: 5,
  /** Calor que a água entrega ao ar, em W/m² por grau de diferença. */
  calorPorGrau: 17.1,
  /** Camada do mar misturada pelo vento, em m, e quanto a água logo abaixo é mais fria, em °C. */
  camadaMisturada: 50, fundoMaisFrio: 8.07,
} as const;

export const CHUVA = {
  /** Vapor que cabe em uma coluna de ar a 0 °C, em mm, e quanto cresce por grau (Clausius-Clapeyron). */
  vaporA0: 12, vaporPorGrau: 0.065,
  /** A cada tantos metros, o vapor que cabe cai a cerca de um terço. */
  alturaDoVapor: 3000,
  /** Evaporação do mar a 0 °C, em mm por dia. */
  evaporacaoA0: 1.15,
  /** Parte do vento da superfície que leva o vapor. */
  transporte: 0.506,
  /** Mistura do ar, em m²/s: sempre, e pelos ciclones. */
  misturaCalma: 200000, misturaDosCiclones: 100000,
  /** °C por 1.000 km que dão ciclones com força total. */
  contrasteDosCiclones: 4.62,
  /** Chuva = forca · e^(subida · (saturação − inicio)). */
  forca: 4.52, subida: 5, inicio: 0.42, alivioDosCiclones: 0.0548,
  /** Quanto o ar que desce (cada 10 hPa acima da média) adia a chuva. */
  adiaNaAlta: 0.222,
  /** Parte da chuva que evapora de novo na terra. */
  reciclagem: 0.52,
  /** Limite de repetições até a chuva estabilizar. */
  passadas: 120,
} as const;

/**
 * Detalhes na nota da etapa 2, seção 1. As distâncias valem para uma galáxia do tamanho da Via Láctea; nas
 * outras, são esticadas junto com ela, porque a queda de metais é parecida quando a distância é medida em
 * tamanhos da galáxia (Sánchez et al., 2014).
 */
export const GALAXIA = {
  /** Raio visível da Via Láctea e distância do Sol ao centro (a mesma de Lineweaver et al., 2004), em kpc. */
  raioDaViaLactea: 15, lugarDoSol: 8.5,
  anosLuzPorKpc: 3261.6,
  /** Metais por kpc no disco. Espiral: valores publicados de −0,01 a −0,09. Irregular: Pilyugin et al. (2015) acham de nenhuma queda a queda forte. Escolha. */
  quedaDoDisco: { espiral: -0.06, irregular: -0.03 },
  /** Metais a cada 10 vezes mais longe do centro, em elípticas e lenticulares (Kuntschner et al., 2010: −0,28 ± 0,12). */
  quedaSemDisco: -0.28, centro: 0.05,
  /** Escolha: metais no lugar equivalente ao do Sol, ao criar cada tipo. Galáxias pequenas e irregulares têm menos. */
  metais: { espiral: 0, eliptica: 0.1, lenticular: 0, irregular: -0.5 },
  /** Escolha: supernovas em relação à Via Láctea. Elípticas e lenticulares quase não formam estrelas. */
  supernovas: { espiral: 1, eliptica: 0.15, lenticular: 0.3, irregular: 0.6 },
  /** As supernovas seguem a densidade do disco, que cai a um terço a cada tantos kpc (Licquia e Newman, 2016: 2,64). */
  escalaDoDisco: 2.64,
  /** Perigo, em relação ao da Terra, com chance de 100%, 50% e 0% de a vida resistir (Lineweaver et al., 2004). */
  perigoBaixo: 0.5, perigoMedio: 2, perigoAlto: 4,
  /** Abaixo disto, quase não há super-Terras (Boley et al., 2024: o corte fica entre −0,75 e −0,5). */
  semRochosos: -0.75,
  /** Com muitos metais, gigantes que migram destroem planetas pequenos (Lineweaver et al., 2004). Os números são escolha. */
  muitosMetais: 0.2, metaisDemais: 0.5, perdaPorMetais: 0.5,
  /** Escolha: chance a partir da qual um lugar é favorável, e abaixo da qual é desfavorável. */
  favoravel: 0.6, desfavoravel: 0.25,
  /** Escolha: o programa aceita um sistema até um pouco além da borda, em raios da galáxia. */
  alcance: 1.15,
  /** Escolha: diferença entre os metais da estrela e os do lugar que gera aviso, e variação do dado. */
  diferencaNotavel: 0.3, variacao: 0.15,
  /** Escolha: limites dos controles. Raio em kpc. */
  raio: [2, 60], faixaDeMetais: [-1.5, 0.4],
} as const;

/** Gigantes gasosos, planetas anões, satélites e anéis. Detalhes na nota da etapa 4, parte 8. */
export const GASOSO = {
  /** Massas, em massas da Terra: de um mini-Netuno até 13 de Júpiter, onde começam as anãs marrons (queima de deutério). */
  massaMinima: 2, massaMaxima: 4000,
  /**
   * Raio em raios da Terra. Escolha: passa por Netuno, Saturno e Júpiter, ligados em linha reta no gráfico em escala log;
   * abaixo de Netuno e acima de Júpiter, as inclinações de Chen e Kipping (2017, tabela 1): 0,589 e −0,044.
   * A fórmula média deles daria a Júpiter 13,7 raios da Terra, porque mistura gigantes quentes e inchados.
   */
  pontos: [[17.15, 3.883], [95.16, 9.449], [317.8, 11.21]] as readonly (readonly [number, number])[],
  inclinacaoAbaixo: 0.589, inclinacaoAcima: -0.044,
  /** Albedo de Bond de Júpiter (Hanel et al., 1981). Escolha: usado em todos, para a temperatura não depender da cor. */
  albedo: 0.343,
  /**
   * Cor pela temperatura de equilíbrio, em K (Sudarsky et al., 2000): até 150 nuvens de amônia; perto de 250, de água;
   * acima de 350, sem nuvens; de 900 a 1500, escuro; acima de 1500, nuvens de silicato. Escolha: a divisa entre amônia e água.
   */
  classes: { amonia: 200, agua: 350, limpo: 900, escuro: 1500 },
  /** Escolha: frios e pequenos ficam azuis pelo metano, como Urano e Netuno. */
  gigantesDeGeloAbaixoDe: { massa: 50, temperatura: 90 },
  /**
   * Faixas: largura pela escala de Rhines, π·√(2U/β), com β = 2Ω/R no equador, o que dá cerca de √(RΩ/U) faixas de polo a
   * polo. A forma vem de Rhines (1975), com fatores que mudam entre autores. Escolha: o vento U, de 30 m/s em Júpiter, cresce
   * no frio (Saturno e Netuno têm ventos mais fortes) e nos muito quentes, que têm ventos de km/s (Showman et al., 2010).
   */
  ventoDeJupiter: 30, temperaturaDeJupiter: 110, ventoMinimo: 10, ventoMaximo: 3000,
  /** Maré: k₂/Q de Júpiter (Lainey et al., 2009). */
  k2PorQ: 1.1e-5,
} as const;

export const ANAO = {
  /** Massas, em massas da Terra: de uma lua pequena como Fobos até perto de Mercúrio. */
  massaMinima: 1e-9, massaMaxima: 0.05,
  /** Densidade, em g/cm³. Escolha: rocha como a crosta e gelo de água. Plutão (1,85) fica perto de 60% de gelo. */
  densidadeDaRocha: 3, densidadeDoGelo: 0.94, densidadeDaTerra: 5.514,
  /** Raio a partir do qual o astro fica redondo, em km (Lineweaver e Norman, 2010). */
  redondoDeRocha: 300, redondoDeGelo: 200,
} as const;

export const SATELITE = {
  /** Satélite estável até 0,4895 · r_Hill · (1 − 1,0305e_planeta − 0,2738e_satélite) (Domingos et al., 2006, órbita no sentido do giro). */
  limite: 0.4895, porPlaneta: 1.0305, porSatelite: 0.2738,
  /** Escolha: alongamento máximo. A fórmula do calor de maré vale até cerca de 0,1 (Heller e Barnes, 2013). */
  excentricidadeMaxima: 0.5,
  /** Calor de maré com o fluxo de Io, em W/m²: vulcões no planeta inteiro (Barnes et al., 2009). */
  fluxoDeIo: 2,
  /** Escolha: acima disto, o calor de maré aparece como aviso. A Terra perde cerca de 0,09 W/m² de calor interno. */
  fluxoNotavel: 0.2,
  /**
   * k₂/Q de Io (Lainey et al., 2009), o único medido em um satélite aquecido por maré. Escolha: vale para todo satélite
   * de rocha ou gelo, então o calor dos mais frios sai maior que o real (o da Lua seria cerca de 20 vezes menor).
   */
  k2PorQ: 0.015,
} as const;

export const ANEL = {
  /** Densidade das partículas, em g/cm³. Escolha: gelo de água e rocha. */
  densidadeDoGelo: 0.92, densidadeDaRocha: 3,
  /** Escolha: o anel começa um pouco acima das nuvens ou do chão, em raios do planeta. */
  internoMinimo: 1.05, externoMaximo: 4,
} as const;

export const CINTURAO = {
  /** Faixa limpa por um planeta: de a·(1 − 1,17μ^0,28) até a·(1 + 1,76μ^0,31), com μ = massa do planeta / da estrela (Morrison e Malhotra, 2015). */
  limpaDentro: 1.17, expoenteDentro: 0.28, limpaFora: 1.76, expoenteFora: 0.31,
  /** Cinturão principal do Sol, em UA. Escolha: em outras estrelas, × √L, para ficar na mesma temperatura. */
  principal: [2.2, 3.3],
  /** Massa do cinturão principal, cerca de 3% da Lua, em massas da Terra. Escolha: de um cinturão ralo até uma massa da Terra. */
  massaPrincipal: 4e-4, massaMinima: 1e-6, massaMaxima: 1,
  /** Escolha: inclinação típica dos asteroides, em graus, que dá a espessura do cinturão. */
  espessuraInicial: 8, espessuraMaxima: 30,
  /** Escolha: Corrigir só encolhe o cinturão se sobrar ao menos esta parte da distância. */
  larguraMinima: 0.05,
  /** Escolha: um cinturão novo que não cabe no lugar do principal vai para fora do último planeta, nestas vezes a borda da faixa dele. */
  depoisDoUltimo: [1.2, 1.8],
  /** Escolha: distâncias possíveis das bordas, em UA. */
  distanciaMinima: 0.03, distanciaMaxima: 500,
} as const;

export const COMETA = {
  /** A água do cometa começa a evaporar a cerca de 2,8 UA do Sol; em outras estrelas, × √L (Etapa 2, seção 5). */
  agua: 2.8,
  /** Halley: periélio 0,586 UA, afélio 35,1 UA, inclinação 162° (retrógrado). Escolha: raio do núcleo de 5,5 km. */
  halley: { periastro: 0.586, afastamento: 35.1, plano: 162, raio: 5.5 },
  /** Escolha: raio do núcleo, em km, e maior afélio, em UA. */
  raioMinimo: 0.5, raioMaximo: 50, afastamentoMaximo: 1000,
  /** Escolha: densidade do núcleo em relação à da Terra (cerca de 0,5 g/cm³, como o cometa 67P), para o limite de Roche da estrela. */
  densidade: 0.09,
} as const;

export const MARE = {
  /**
   * A altura em mar aberto é (m/M) · (R/d)³ · R: 0,36 m para a Lua e 0,16 m para o Sol (Etapa 2, seção 10). Escolha: em quem tem a face
   * travada na fonte, a maré fica parada, e só varia com o alongamento da órbita, cerca de 3e vezes a altura.
   */
  travada: 3,
} as const;

/**
 * Produtividade da vegetação pelo modelo de Miami (Lieth, 1975): o menor entre
 * máximo / (1 + e^(a − b·T)) e máximo · (1 − e^(−c·P)), em g de matéria seca por m² e ano,
 * com T em °C (média do ano) e P em mm por ano. Conferido no código de `NPPmodel`,
 * do pacote soilassessment (CRAN). Feito com dados da Terra: em outros planetas, é estimativa.
 */
export const PRODUTIVIDADE = { maxima: 3000, a: 1.315, b: 0.119, c: 0.000664 } as const;

/**
 * Solo potencial: o que o clima, o relevo, a rocha e o tempo formariam com vegetação (Jenny, 1941).
 * As ordens e onde se formam: Keys to Soil Taxonomy (USDA) e páginas das ordens da Universidade de
 * Idaho. Os limites numéricos são "Escolha", calibrados para a proporção de cada solo na Terra.
 */
export const SOLO = {
  /** Escolha: abaixo desta média do ano, em °C, há gelo permanente no chão (gelissolo). */
  permafrost: -6,
  /** Escolha: sem esta chuva no ano, em mm, sobra só rocha. */
  chuvaMinima: 5,
  /** Escolha: chuva dividida pela evaporação possível abaixo da qual a vegetação natural é campo, e o solo, molissolo. */
  umidadeDoCampo: 0.6,
  /** Escolha: na estepe (BS), abaixo desta umidade o solo é aridissolo; acima, molissolo. Na savana (Aw), abaixo de `umidadeDaSavana`, alfissolo. */
  umidadeDaEstepe: 0.35, umidadeDaSavana: 0.9,
  /** Escolha: força do arco de vulcões, de 0 a 1, e distância até um vulcão, em raios dele, em que o solo é andissolo. */
  arcoVulcanico: 0.55, pertoDoVulcao: 1.6,
  /** Escolha: acima desta altitude, em m, ou deste desnível entre vizinhas da grade média, em m por km, o solo é raso e novo (inceptissolo). */
  altitudeDeMontanha: 1800, desnivel: 8,
  /** Escolha: área drenada, em km², acima da qual a planície do rio tem solo novo de aluvião (entissolo), até esta altitude, em m. */
  drenagemDaVarzea: 30_000, altitudeDaVarzea: 400,
  /**
   * Fertilidade natural, de 0 a 100. Escolha, na ordem que as fontes dão: molissolo "entre os mais produtivos",
   * alfissolo "fertilidade natural relativamente alta", ultissolo "relativamente baixa", oxissolo "extremamente baixa",
   * espodossolo "naturalmente infértil", aridissolo só com irrigação (Universidade de Idaho).
   */
  fertilidade: {
    rocha: 0, gelissolo: 5, andissolo: 75, aridissolo: 15, oxissolo: 12, ultissolo: 30,
    alfissolo: 70, molissolo: 90, espodossolo: 18, inceptissolo: 40, entissolo: 60,
  },
} as const;

/**
 * Rocha, minerais e gemas, com chance de 0 a 1, pela história das placas e pelo clima. Seções 10 e 11 da nota da etapa 2.
 * As regras dizem onde cada coisa se forma (fontes na nota); os pesos de cada chance são escolha.
 */
export const MINERIOS = {
  /** Escolha: força mínima, de 0 a 1, para a rocha ser do arco de vulcões ou da cordilheira de choque. */
  vulcanica: 0.3, metamorfica: 0.3,
  /**
   * Escolha: grau do metamorfismo pela força do choque. O meio da cordilheira, mais fundo e quente, tem gnaisse; para fora,
   * xisto e ardósia, na ordem da série de Barrow (ardósia → xisto → gnaisse com a profundidade; Open Textbook BC, Physical Geology, 7.3).
   */
  xisto: 0.5, gnaisse: 0.75,
  /** Escolha: ofiolito (peridotito e serpentinito) na sutura, até esta distância do limite, em km, com esta força. Ofiolitos marcam suturas de colisão (Dilek e Furnes, 2014). */
  suturaKm: 90, sutura: 0.55,
  /**
   * Escolha: o escudo antigo (cráton) fica no meio do continente, a esta distância de limites de placas e da costa, em km.
   * Diamantes vêm de crostas assim, com mais de 2,5 bilhões de anos (regra de Clifford).
   */
  escudoLimite: 900, escudoCosta: 350,
  /** Escolha: bacias e plataformas, onde se acumula sedimento, entre estas altitudes, em m, e até esta distância da costa, em km. */
  baciaBaixa: -250, baciaAlta: 350, baciaCosta: 500,
  /**
   * Escolha: chuva dividida pela evaporação possível abaixo da qual a água rasa evapora e deixa sal (e gipsita), abaixo da qual
   * chega ao potássio, o último a precipitar (Warren, 2010), e acima da qual há pântanos que viram carvão. Abaixo de `deserto`, areia (arenito).
   */
  secaDoSal: 0.5, secaDoPotassio: 0.25, umidadeDoCarvao: 1.1, deserto: 0.2,
  /**
   * Calcário de mar raso: as plataformas tropicais ficam onde a água do inverno passa de 18 a 20 °C (Michel et al., 2019).
   * Escolha: 22 °C de média do ano, que dá cerca de 20 °C no inverno. Sem vida, quase não há calcário.
   */
  marQuente: 22,
  /**
   * Fundo do mar: a vasa calcária fica acima da profundidade de compensação do carbonato, que varia de 3,5 a 5 km; abaixo, argila vermelha,
   * e vasa silicosa onde há muita vida no mar, como perto dos polos. Escolha: 4500 m e acima de 55° de latitude. O basalto aparece nu
   * perto da dorsal (força acima de `dorsalNua`) e no fundo com menos de `fundoNovo` milhões de anos.
   */
  ccd: 4500, latitudeSilicosa: 55, dorsalNua: 0.5, fundoNovo: 5,
  /**
   * Bauxita (alumínio) e níquel de laterita: clima quente e úmido, por milhões de anos, sem muita erosão (laterita: Bárdossy e Aleva, 1990;
   * no Darling Range, na Austrália, a bauxita some abaixo de cerca de 600 mm de chuva, com uns 16 °C de média). Escolha: a chance sobe
   * de 16 a 24 °C de média e de 600 a 1400 mm de chuva, e cai acima de 1500 m de altitude, onde a erosão é maior.
   */
  tropicalDe: 16, tropicalAte: 24, chuvaTropicalDe: 600, chuvaTropicalAte: 1400, bauxitaAltura: 1500,
  /**
   * Nódulos de manganês: planícies abissais de 3500 a 6000 m, onde quase não chega sedimento; cobrem cerca de 38 milhões de km²,
   * uns 7% da Terra (USGS; Petersen et al., 2016). Escolha: fundo com mais de 30 milhões de anos, a mais de 1200 km da costa,
   * para a área ficar perto dessa parte.
   */
  nodulosDe: 3500, nodulosAte: 6000, nodulosIdade: 30, nodulosCosta: 1200,
  /** Escolha: areias de minerais pesados (titânio, zircão, monazita) nas praias, até esta distância da costa, em km (USGS SIR 2010-5070-L). */
  praia: 60,
  /** Escolha: argilas de terras raras se formam onde o granito apodrece em clima úmido (sul da China; Van Gosen et al., 2017), acima desta média, em °C. */
  argilaIonica: 15,
  /** Fosfato de mar raso: quase todo entre as latitudes de 40° (modelo descritivo do USGS, boletim 1693). */
  fosfatoLatitude: 40,
  /** Escolha: âmbar em deltas e costas úmidas com florestas (âmbar do Báltico em sedimentos de delta), até esta distância da costa, em km, e acima desta umidade. */
  costaDoAmbar: 300, umidadeDoAmbar: 0.8,
  /** Escolha: chance máxima de cada minério, para ninguém ter certeza só pelo mapa. */
  maxima: 0.9,
} as const;

/**
 * Gelo e neve dos mapas mensais. Os mesmos números do globo, em `visual/sombreadores.ts`: o mar e os lagos
 * congelam entre −2 e −7 °C; a neve cobre o chão entre 0,5 e −5 °C, se cair alguma água (0,3 a 2 mm por mês).
 */
export const GELO = { marDe: -2, marAte: -7, neveDe: 0.5, neveAte: -5, chuvaDe: 0.3, chuvaAte: 2 } as const;

/**
 * Limites dos controles no God Mode, mais largos que os físicos. Escolha: os maiores em que nenhum cálculo dá valor
 * inválido (`src/nucleo/deus.test.ts`). Fora das faixas medidas, as fórmulas são estendidas e perdem a confiança.
 */
export const DEUS = {
  /** Planeta rochoso, em massas da Terra, e parte de ferro. */
  massaMinima: 0.01, massaMaxima: 20, ferroMaximo: 0.8,
  /** Em UA. */
  distanciaMinima: 0.003, distanciaMaxima: 2000, excentricidadeMaxima: 0.95,
  /** Em horas. */
  diaMinimo: 1, diaMaximo: 20_000,
  /** Em bar, e partes do ar. */
  pressaoMinima: 0.001, pressaoMaxima: 100, oxigenioMaximo: 0.95, argonioMaximo: 0.9,
  co2Minimo: 1e-8, co2Maximo: 0.99, metanoMinimo: 1e-9, metanoMaximo: 0.2,
  /** Num satélite, quanto a faixa de distâncias estáveis pode ser passada para dentro e para fora. */
  sateliteDentro: 0.5, sateliteFora: 2,
  /** Estrela comum: massa em massas do Sol, metais em potências de 10 e idade mínima em bilhões de anos. */
  estrelaMinima: 0.08, estrelaMaxima: 150, metalMinimo: -3, metalMaximo: 1, idadeMinima: 0.001,
  /** Luz e temperatura livres: quantas vezes a calculada, para menos e para mais. */
  luzLivre: 1000, temperaturaLivre: 4,
} as const;

/** Edições do God Mode: pincel de altura, rios desenhados e biomas forçados. Escolha. */
export const RETOQUE = {
  /** Maior altura somada ou tirada, em m, e força padrão de uma pincelada. */
  alturaMaxima: 12_000, forca: 1000,
  /** O leito do rio desenhado fica pelo menos isto abaixo das células vizinhas, em m, e desce isto a cada célula. */
  profundidade: 20, descida: 0.05,
  /**
   * Água que nasce no começo do rio desenhado, em km² de terra com o escoamento médio da Terra: um pouco acima de
   * `RIOS.areaVisivel`, para o rio aparecer desde a nascente. A água total do planeta deixa de se conservar.
   */
  nascente: 30_000,
  /** Distância entre os pontos guardados do rio, em células da grade média. */
  passoDoRio: 0.5,
} as const;
