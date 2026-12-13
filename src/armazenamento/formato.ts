import { SOL, type Estrela } from '../nucleo/estrela';
import { TERRA_DE_HOJE, type Corpo } from '../nucleo/mundo';
import type { Giro } from '../nucleo/placas';
import type { Evento } from '../nucleo/tectonica';

/**
 * Formato dos dados salvos. 1 save = 1 galáxia.
 *
 * O texto (JSON) guarda escolhas e sementes. Mapas e histórico são "blocos":
 * listas de números guardadas à parte e citadas pelo identificador. Um bloco
 * nunca é alterado depois de criado; uma mudança cria outro bloco.
 *
 * Os tipos de galáxia, estrela e planeta crescem nas próximas partes do plano.
 */

/** Muda quando a estrutura abaixo muda. Saves antigos passam por `migrar`. */
export const VERSAO_DO_FORMATO = 4;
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
  sistemas: Sistema[];
}

export interface Sistema {
  id: string;
  nome: string;
  /** `criada`: o usuário confirmou a estrela. Antes disso, é só a prévia. */
  estrela: Estrela & { criada: boolean };
  planetas: Planeta[];
}

export interface Planeta {
  id: string;
  nome: string;
  semente: string;
  versaoDosCalculos: number;
  /** Tamanho, órbita e ar. `criado`: o usuário confirmou essas escolhas. */
  corpo: Corpo & { criado: boolean };
  /** Momento mostrado na tela, em milhões de anos desde o desenho dos continentes. */
  momentoMa: number;
  /** O relevo e o clima deste momento já tinham sido gerados: são refeitos ao abrir. */
  gerado: boolean;
  /** Último momento que existia antes de o usuário mudar o passado, para oferecer o recálculo. */
  refazerAte: number | null;
  /** Fotos em ordem de tempo. As do momento 0 só têm os mapas prontos; as outras têm `giros` e `resumo`. */
  historico: FotoDoPlaneta[];
  /** O que o usuário desenhou e escolheu no momento 0. Nulo em saves da versão 1. */
  desenho: DesenhoSalvo | null;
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

export function blocosCitados(save: Save): RefBloco[] {
  return save.sistemas.flatMap((s) => s.planetas.flatMap((p) => [
    p.desenho?.placas, p.desenho?.continentes,
    ...p.historico.flatMap((f) => [...Object.values(f.camadas), f.edicao?.placas, f.edicao?.continentes]),
  ])).filter((r) => r != null);
}

export function criarSave(nome: string, agora = new Date()): Save {
  const data = agora.toISOString();
  return {
    versaoDoFormato: VERSAO_DO_FORMATO, id: crypto.randomUUID(), nome,
    criadoEm: data, alteradoEm: data, sistemas: [],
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
  return save as Save;
}
