import type { Aneis } from '../nucleo/astros';
import type { Cinturao, Cometa } from '../nucleo/pequenos';
import { galaxiaValida, LUGAR_DO_SOL, VIA_LACTEA, type Galaxia, type Lugar } from '../nucleo/galaxia';
import { SOL, type Estrela } from '../nucleo/estrela';
import { TERRA_DE_HOJE, type Corpo } from '../nucleo/mundo';
import { ORBITA_PLANA, type Orbita } from '../nucleo/orbitas';
import type { Giro } from '../nucleo/placas';
import type { Evento } from '../nucleo/tectonica';

/**
 * Formato dos dados salvos. 1 save = 1 galáxia.
 *
 * O texto (JSON) guarda escolhas e sementes. Mapas e histórico são "blocos":
 * listas de números guardadas à parte e citadas pelo identificador. Um bloco
 * nunca é alterado depois de criado; uma mudança cria outro bloco.
 */

/** Muda quando a estrutura abaixo muda. Saves antigos passam por `migrar`. */
export const VERSAO_DO_FORMATO = 11;
/** Muda quando uma fórmula passa a dar outro resultado. O planeta antigo não muda sozinho. */
export const VERSAO_DOS_CALCULOS = 2;

export interface RefBloco {
  id: string;
  tipo: TipoDeBloco;
  /** Quantidade de números. */
  tamanho: number;
}

export interface Save {
  versaoDoFormato: number;
  id: string;
  nome: string;
  criadoEm: string;
  alteradoEm: string;
  galaxia: Galaxia;
  /** Só os que já têm estrela criada. */
  sistemas: Sistema[];
}

export interface Sistema {
  id: string;
  nome: string;
  /** Na galáxia, em raios dela. */
  lugar: Lugar;
  /** `criada`: o usuário confirmou a estrela. Antes disso, é só a prévia. */
  estrela: Estrela & { criada: boolean };
  /** Momento do sistema inteiro, em milhões de anos desde o começo. Um planeta pode ainda não ter sido calculado até ele. */
  momentoMa: number;
  planetas: Planeta[];
  cinturoes: Cinturao[];
  cometas: Cometa[];
}

export interface Planeta {
  id: string;
  nome: string;
  semente: string;
  versaoDosCalculos: number;
  /** Tamanho, órbita e ar. `criado`: o usuário confirmou essas escolhas. */
  corpo: Corpo & { criado: boolean };
  /** Posição inicial e direção da órbita. */
  orbita: Orbita;
  /** Num satélite, o identificador do planeta em volta do qual ele gira. A distância em `corpo` conta a partir dele. */
  centro: string | null;
  aneis: Aneis | null;
  /** Último momento em que este planeta foi visto, em milhões de anos desde o desenho dos continentes. */
  momentoMa: number;
  /** O relevo e o clima deste momento já tinham sido gerados: são refeitos ao abrir. */
  gerado: boolean;
  /** Último momento que existia antes de o usuário mudar o passado, para oferecer o recálculo. */
  refazerAte: number | null;
  /** Fotos em ordem de tempo. As do momento 0 só têm os mapas prontos; as outras têm `giros` e `resumo`. */
  historico: FotoDoPlaneta[];
  /** O que o usuário desenhou e escolheu no momento 0. Nulo em saves da versão 1. */
  desenho: DesenhoSalvo | null;
  /** Edições do God Mode, uma por momento, por cima do relevo e dos biomas calculados. */
  retoques: RetoquesSalvos[];
  /** No God Mode, o usuário diz que o planeta tem água líquida e vida, mesmo que o cálculo diga que não. */
  vidaForcada: boolean;
}

export interface RetoquesSalvos {
  momentoMa: number;
  /** Na grade média: metros somados à altura (i16) e bioma forçado (u8; 0 é o calculado, b + 1 é o bioma b de `LISTA_DE_BIOMAS`). */
  altura: RefBloco | null;
  bioma: RefBloco | null;
  /** Um bloco por rio desenhado (f32): direções x, y, z da nascente à foz. */
  rios: RefBloco[];
}

export interface DesenhoSalvo {
  /** Células por lado de cada face, nos mapas abaixo. */
  n: number;
  /** Planeta sem placas móveis. */
  crostaUnica: boolean;
  /** Quantidade pedida ao sortear placas. */
  quantidadeDePlacas: number;
  placas: RefBloco | null;
  /** Um por placa: eixo de giro com a velocidade em cm/ano como tamanho. */
  giros: (readonly [number, number, number])[];
  continentes: RefBloco | null;
  /** Água do planeta, em oceanos da Terra. */
  agua: number;
  ilhas: boolean;
}

/** Retrato do planeta em um momento, na grade média. É a base da linha do tempo e da exportação. */
export interface FotoDoPlaneta {
  momentoMa: number;
  /** Células por lado de cada face. */
  n: number;
  camadas: Partial<Record<CamadaDaFoto, RefBloco>>;
  /** Um por placa, neste momento. */
  giros?: Giro[];
  resumo?: ResumoDoMomento;
  /** O que o usuário redesenhou neste momento, por cima do calculado. */
  edicao?: { placas: RefBloco | null; giros: Giro[]; continentes: RefBloco };
}

export interface ResumoDoMomento {
  /** CO₂, em parte do ar, e temperatura média estimada, em °C. */
  co2: number;
  temperatura: number;
  /** Água perdida para o espaço desde o começo, em oceanos da Terra. */
  perdida: number;
  /** Parte continental da superfície. */
  terra: number;
  placas: number;
  /** O que aconteceu desde a foto anterior. */
  eventos: Evento[];
}

export type CamadaDaFoto =
  | 'altura' // metros
  | 'placa' // número da placa
  | 'crosta' // 0 oceânica, 1 continental
  | 'idadeDaCrosta' // milhões de anos
  | 'temperaturaMedia' // décimos de °C
  | 'chuvaAnual' // mm
  | 'clima' // código de Köppen-Geiger
  | 'estado'; // placas e crosta, compactadas por `nucleo/empacotar.ts`

export const TIPOS_DE_BLOCO = {
  i8: Int8Array, u8: Uint8Array, i16: Int16Array, u16: Uint16Array,
  i32: Int32Array, u32: Uint32Array, f32: Float32Array,
} as const;
export type TipoDeBloco = keyof typeof TIPOS_DE_BLOCO;
export type Bloco = InstanceType<(typeof TIPOS_DE_BLOCO)[TipoDeBloco]>;
export type Blocos = Map<string, Bloco>;

export function tipoDoBloco(bloco: Bloco): TipoDeBloco {
  for (const [tipo, Classe] of Object.entries(TIPOS_DE_BLOCO))
    if (bloco instanceof Classe) return tipo as TipoDeBloco;
  throw new Error('Tipo de bloco desconhecido');
}

export function adicionarBloco(blocos: Blocos, bloco: Bloco): RefBloco {
  const id = crypto.randomUUID();
  blocos.set(id, bloco);
  return { id, tipo: tipoDoBloco(bloco), tamanho: bloco.length };
}

export const blocosDoPlaneta = (p: Planeta): RefBloco[] => [
  p.desenho?.placas, p.desenho?.continentes,
  ...p.historico.flatMap((f) => [...Object.values(f.camadas), f.edicao?.placas, f.edicao?.continentes]),
  ...(p.retoques ?? []).flatMap((r) => [r.altura, r.bioma, ...r.rios]),
].filter((r) => r != null);

export const blocosCitados = (save: Save): RefBloco[] => save.sistemas.flatMap((s) => s.planetas.flatMap(blocosDoPlaneta));

export function criarSave(nome: string, galaxia: Galaxia = VIA_LACTEA, agora = new Date()): Save {
  const data = agora.toISOString();
  return {
    versaoDoFormato: VERSAO_DO_FORMATO, id: crypto.randomUUID(), nome,
    criadoEm: data, alteradoEm: data, galaxia, sistemas: [],
  };
}

export type MotivoDoErro = 'invalido' | 'versaoNova' | 'incompleto';

/** Erro ao abrir um save. A tela traduz o motivo para um texto. */
export class ErroDeSave extends Error {
  readonly motivo: MotivoDoErro;
  constructor(motivo: MotivoDoErro, detalhe = '') {
    super(`${motivo}${detalhe && `: ${detalhe}`}`);
    this.name = 'ErroDeSave';
    this.motivo = motivo;
  }
}

/** Confere o texto lido e o atualiza para a versão atual do formato. */
export function migrar(lido: unknown): Save {
  try {
    const save = converter(lido), texto = (v: unknown) => typeof v === 'string';
    const certo = texto(save.nome) && texto(save.alteradoEm) && Number.isFinite(Date.parse(save.alteradoEm)) && galaxiaValida(save.galaxia) && save.sistemas.every((s) =>
      texto(s.id) && texto(s.nome) && s.lugar.length === 2 && s.lugar.every(Number.isFinite) && s.planetas.every((p) => texto(p.id) && texto(p.nome)));
    if (certo) return save;
  } catch (e) {
    if (e instanceof ErroDeSave) throw e;
    // Faltava alguma parte do texto.
  }
  throw new ErroDeSave('invalido');
}

function converter(lido: unknown): Save {
  const save = lido as Partial<Save> | null;
  if (!save || typeof save !== 'object' || !Number.isInteger(save.versaoDoFormato)
    || typeof save.id !== 'string' || !Array.isArray(save.sistemas))
    throw new ErroDeSave('invalido');
  if (save.versaoDoFormato! > VERSAO_DO_FORMATO) throw new ErroDeSave('versaoNova');
  // As conversões de versões antigas entram aqui, uma por versão.
  if (save.versaoDoFormato! < 2) {
    for (const s of save.sistemas) for (const p of s.planetas) p.desenho = null;
    save.versaoDoFormato = 2;
  }
  // Até a versão 2, todo planeta era a Terra em volta do Sol.
  if (save.versaoDoFormato! < 3) {
    for (const s of save.sistemas) {
      s.estrela = { ...SOL, criada: true };
      for (const p of s.planetas) p.corpo = { ...TERRA_DE_HOJE, criado: true };
    }
    save.versaoDoFormato = 3;
  }
  // Até a versão 3, só existia o momento do desenho, e ter uma foto queria dizer que o planeta foi gerado.
  if (save.versaoDoFormato! < 4) {
    for (const s of save.sistemas) for (const p of s.planetas) {
      p.gerado = p.historico.length > 0;
      p.refazerAte = null;
    }
    save.versaoDoFormato = 4;
  }
  // Até a versão 4, havia um só planeta, com o próprio momento, e dava para desenhar antes de confirmar a estrela e o planeta.
  if (save.versaoDoFormato! < 5) {
    for (const s of save.sistemas) {
      for (const p of s.planetas) {
        p.corpo.criado ||= p.gerado || p.historico.length > 0 || !!p.desenho?.placas || !!p.desenho?.continentes;
        p.orbita = ORBITA_PLANA;
      }
      s.planetas = s.planetas.filter((p) => p.corpo.criado);
      s.estrela.criada ||= s.planetas.length > 0;
      s.momentoMa = s.planetas[0]?.momentoMa ?? 0;
    }
    save.versaoDoFormato = 5;
  }
  // Até a versão 5, a galáxia não tinha tipo nem forma, havia um só sistema, sem lugar, e a estrela era salva antes de ser criada.
  if (save.versaoDoFormato! < 6) {
    save.galaxia = VIA_LACTEA;
    save.sistemas = save.sistemas.filter((s) => s.estrela.criada);
    for (const s of save.sistemas) s.lugar = LUGAR_DO_SOL;
    save.versaoDoFormato = 6;
  }
  // Até a versão 6, todo astro girava em volta da estrela, e não havia anéis. O tipo do corpo ausente quer dizer rochoso.
  if (save.versaoDoFormato! < 7) {
    for (const s of save.sistemas) for (const p of s.planetas) { p.centro = null; p.aneis = null; }
    save.versaoDoFormato = 7;
  }
  // Até a versão 7, não havia cinturões nem cometas.
  if (save.versaoDoFormato! < 8) {
    for (const s of save.sistemas) { s.cinturoes = []; s.cometas = []; }
    save.versaoDoFormato = 8;
  }
  // A versão 9 acrescenta campos que podem faltar: tipo e companheiras da estrela, e em volta de quem cada astro gira.
  // Sem eles, vale uma estrela comum e sozinha, como antes.
  if (save.versaoDoFormato! < 9) save.versaoDoFormato = 9;
  // Até a versão 9, não havia edições do God Mode.
  if (save.versaoDoFormato! < 10) {
    for (const s of save.sistemas) for (const p of s.planetas) p.retoques ??= [];
    save.versaoDoFormato = 10;
  }
  // Até a versão 10, não havia vida forçada.
  if (save.versaoDoFormato! < 11) {
    for (const s of save.sistemas) for (const p of s.planetas) p.vidaForcada ??= false;
    save.versaoDoFormato = 11;
  }
  return save as Save;
}
