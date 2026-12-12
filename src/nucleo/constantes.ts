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

/** O que o planeta recebe da estrela e do próprio ar. A parte 4 liga os controles a estes valores. */
export interface CondicoesDoPlaneta {
  /** Luz que chega ao alto da atmosfera, em W/m². */
  luz: number;
  /** Inclinação do eixo, em graus. */
  inclinacao: number;
  /** Voltas em torno do eixo, em relação à Terra. 2 é um dia de 12 horas. */
  rotacao: number;
  /** Pressão do ar, em bar. */
  pressao: number;
  /** Parte do ar que é CO₂, de 0 a 1. */
  co2: number;
  /** Em relação à Terra. */
  gravidade: number;
  raio: number;
}

export const TERRA: CondicoesDoPlaneta = {
  luz: 1361, inclinacao: 23.44, rotacao: 1, pressao: 1, co2: 4.2e-4, gravidade: 1, raio: 1,
};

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
