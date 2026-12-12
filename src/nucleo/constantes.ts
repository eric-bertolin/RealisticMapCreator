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
  /** Área drenada a partir da qual o rio aparece, em km². Escolha. */
  areaVisivel: 25_000,
  /** Depressão mais rasa que isto, em m, é coberta por sedimento. Escolha. */
  lagoMinimo: 25,
  /** Parte da profundidade do lago que o sedimento preenche a cada volta. Escolha. */
  sedimento: 0.3,
} as const;
