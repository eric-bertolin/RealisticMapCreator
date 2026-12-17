import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Continentes } from '../nucleo/continentes';
import { FAIXAS_DA_ESTIMATIVA, GRADE_DO_CLIMA } from '../nucleo/clima';
import { CLIMA, ESTRELA, type CondicoesDoPlaneta } from '../nucleo/constantes';
import { corDaEstrela, type DadosDaEstrela } from '../nucleo/estrela';
import type { Campo } from '../nucleo/mundo';
import { GRADE_MEDIA, tabelas, totalDeCelulas, type Vetor } from '../nucleo/grade';
import type { Giro, Placas } from '../nucleo/placas';
import { CAMADAS_POR_FACE, type ClimaParaTela, type RelevoParaTela } from '../processos/tarefas';
import { criarCeu } from './ceu';
import { Fitas } from './fitas';
import { tracarLinhas } from './linhas';
import { CAMADAS, LARGURA_DA_PALETA, LINHAS_DA_PALETA, montarPaleta, type Camada } from './paletas';
import { radianosPorPixelNoGlobo } from './escala';
import { Setas } from './setas';
import { detalhe, nitidez } from './qualidade';
import type { Aneis } from '../nucleo/astros';
import { medirAnel, uniformesDaAparencia, uniformesDoAnel, vestir, type Aparencia } from './corpos';
import {
  fragmentoDaCoroa, fragmentoDaEstrela, fragmentoDoAnel, fragmentoDoAstro, fragmentoDoGlobo, fragmentoDoHalo, fragmentoDoMapa,
  verticeDaEstrela, verticeDoAnel, verticeDoAstro, verticeDoGlobo, verticeDoHalo, verticeDoMapa,
} from './sombreadores';

const RAIO_DA_TERRA_M = 6_371_000;
const RAIO_DO_HALO = 1.06;
/** Uma volta por minuto, só para a apresentação. */
const GIRO_POR_SEGUNDO = (2 * Math.PI) / 60;
const SOL = new THREE.Vector3(-0.75, 0.45, 0.9).normalize();
/** Camadas que cobrem rios e linhas, para a cor poder ser lida. */
const SEM_RIOS: readonly Camada[] = ['temperatura', 'chuva', 'ventos', 'correntes', 'furacoes', 'recurso'];
type NomeDaTextura = 'altura' | 'desenho' | 'vida' | 'esteril' | 'mensal' | 'recurso';
/** Posição da média do ano entre as camadas mensais. */
export const MEDIA_DO_ANO = CAMADAS_POR_FACE - 1;
/** Pontos desenhados e lidos por quadro, ao fotografar o mapa. */
const PIXELS_POR_FAIXA = 2 ** 18;
const TROCA_DE_MES_MS = 350;
const ZOOM_MAXIMO_DO_MAPA = 12;
/** Um toque que anda menos que isto, em pixels, é um clique. */
const FOLGA_DO_CLIQUE = 5;
const COR_DA_SETA = { desenho: 0x10202c, relevo: 0xffffff };

export interface DesenhoNaTela {
  n: number;
  placas: Placas | null;
  giros: readonly Giro[];
  continentes: Continentes | null;
}

/** `corpo`: gasoso ou anão, que não têm relevo nem desenho. */
export type Cena = 'estrela' | 'previa' | 'desenho' | 'relevo' | 'corpo';

/** Um satélite em volta do planeta aberto. Na tela, a distância e o tamanho são ajustados para caber. */
export interface LuaNaTela { id: string; raio: number; distancia: number; excentricidade: number; posicao: number; aparencia: Aparencia }
export interface Arredores {
  /** Raio do planeta, em relação à Terra, e a semente da aparência dos anéis. */
  raio: number;
  semente: number;
  aneis: Aneis | null;
  luas: readonly LuaNaTela[];
}
/** Uma volta do satélite mais próximo, em segundos, enquanto o globo gira. */
const VOLTA_DA_PRIMEIRA_LUA = 20;

/** O que os dados do planeta mudam na aparência dele. */
export interface MundoNaTela extends CondicoesDoPlaneta {
  campo: Campo;
  /** Sem água líquida, por causa do calor. */
  seco: boolean;
  /** Temperaturas da estimativa. Nulo até ficar pronta. */
  faixas: Float32Array | null;
}

const AZUL_DO_CEU = new THREE.Color(0.16, 0.4, 0.85), COR_DA_NEVOA = new THREE.Color(0.8, 0.38, 0.1);
/** Quanto a luz da estrela tinge o planeta. Menor que 1, porque o olho se acostuma com a cor. */
const TINTA_DA_LUZ = 0.6;
/** Até onde o brilho em volta da estrela vai, em raios dela. */
const ALCANCE_DA_COROA = 2.4;

/** Fases de um toque do lápis ou do pincel. A direção é nula fora do planeta. */
export type Toque = (fase: 'inicio' | 'meio' | 'fim' | 'cancelado', direcao: Vetor | null) => void;

/** Globo giratório e mapa plano, com os mesmos dados. Só lê os dados que recebe; nunca calcula nem altera o planeta. */
export class Globo {
  girando = true;
  /** Recebe os quadros por segundo, uma vez por segundo. */
  aoMedir: ((quadros: number) => void) | undefined;
  /**
   * Ângulo do planeta que cabe em um pixel no centro da vista, para a barra de escala.
   * No mapa plano vem com a latitude do centro, porque lá a escala leste-oeste muda com ela.
   */
  aoMudarEscala: ((radianosPorPixel: number, latitude: number | null) => void) | undefined;
  #escalaAvisada = '';
  /** Quando definido, arrastar sobre o planeta desenha em vez de girar. */
  aoTocar: Toque | undefined;
  /** Recebe o ponto clicado, quando não há desenho em andamento. */
  aoConsultar: ((direcao: Vetor) => void) | undefined;

  #desenho: THREE.WebGLRenderer;
  #cena = new THREE.Scene();
  #camera = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
  #controles: OrbitControls;
  #planeta = new THREE.Group();
  #faces: THREE.ShaderMaterial[];
  #mapa: THREE.ShaderMaterial;
  #cenaPlana = new THREE.Scene();
  #rios: Fitas;
  #ventos: Fitas;
  #correntes: Fitas;
  #traco: Fitas;
  #setas: Setas;

  #luz = {
    relevo: { value: 0 }, sol: { value: SOL.clone() }, luzTotal: { value: true }, queda: { value: CLIMA.quedaPorKm / 1000 },
  };
  #mundo = {
    corDaLuz: { value: new THREE.Vector3(1, 1, 1) }, ceu: { value: new THREE.Vector4(...AZUL_DO_CEU, 1) }, aurora: { value: 0 },
    seco: { value: false }, porDia: { value: false }, faixas: { value: new Float32Array(FAIXAS_DA_ESTIMATIVA) },
  };
  #raioDoPlaneta = 1;
  /** Gasoso ou anão, no lugar das faces do globo. */
  #corpo: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  #comCorpo = false;
  /** Anéis e satélites, que ficam no plano do equador, sem girar com o planeta. */
  #arredores = new THREE.Group();
  #anel: THREE.Mesh<THREE.RingGeometry, THREE.ShaderMaterial>;
  #luas: { bola: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>; lua: LuaNaTela; raio: number; periodo: number; fase: number }[] = [];
  #esferaDaLua = new THREE.SphereGeometry(1, 48, 24);
  #cenaDaEstrela = new THREE.Scene();
  #estrela: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  #coroa: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  #modo = {
    escolhida: { value: -1 }, pincel: { value: new THREE.Vector4() }, marca: { value: new THREE.Vector4() },
    celulasDoDesenho: { value: 1 }, celulas: { value: 1 }, retocando: { value: false },
    camada: { value: 0 }, comVida: { value: 1 }, mes: { value: new THREE.Vector3(MEDIA_DO_ANO, MEDIA_DO_ANO, 1) },
    ladoDoRecurso: { value: 1 }, linhaDoRecurso: { value: 0 }, recursoCategoria: { value: false }, recursoNoMar: { value: true },
  };
  #texturas: Record<NomeDaTextura, { value: THREE.DataArrayTexture | null }> = {
    altura: { value: null }, desenho: { value: null }, vida: { value: null }, esteril: { value: null }, mensal: { value: null }, recurso: { value: null },
  };
  /** Dados do mapa de recurso que está na placa de vídeo. */
  #recursoDe: Uint8Array | null = null;
  #paleta: THREE.DataTexture;
  /** `vista`: longitude e latitude do centro, e tela por radiano. */
  #vista = { plano: { value: false }, vista: { value: new THREE.Vector4(0, 0, 1, 1) }, desvioDaTela: { value: 0 } };
  #centro = { lon: 0, lat: 0, zoom: 1 };
  #emMapa = false;
  #clima: ClimaParaTela | null = null;
  /** Clima das linhas de corrente já traçadas. */
  #correntesDe: ClimaParaTela | null = null;
  #camada: Camada = 'natural';
  #mes = MEDIA_DO_ANO;
  #trocaDoMes = 0;
  #tamanhoDaTela = { value: new THREE.Vector2(1, 1) };
  #qual: Cena = 'estrela';
  #comPlacas = false;
  #exagero = 1;
  #iluminarTudo = false;
  #raioDoPincel = 0;

  #desenhoAtual: DesenhoNaTela | undefined;
  #desenhoMudou = false;
  /** Rastro da pincelada do God Mode, de 0 a 1, na grade do desenho. */
  #rastro: Float32Array | null = null;

  #mira = new THREE.Raycaster();
  #encerrar = new AbortController();
  #filtro: THREE.MagnificationTextureFilter;
  #observador: ResizeObserver;
  #margemDireita = 0;
  /** Algo mudou desde o último quadro. Sem mudança, nada é redesenhado, e o processador fica para os cálculos. */
  #mudou = true;
  #ultimo = 0;
  #quadros = 0;
  #desde = 0;

  constructor(tela: HTMLCanvasElement) {
    this.#desenho = new THREE.WebGLRenderer({
      canvas: tela, antialias: true, powerPreference: 'high-performance',
    });
    this.#desenho.setPixelRatio(nitidez());
    this.#filtro = this.#desenho.extensions.has('OES_texture_float_linear')
      ? THREE.LinearFilter : THREE.NearestFilter;
    this.#camera.position.set(0.6, 1.1, 4.2);

    const malha = new THREE.PlaneGeometry(1, 1, detalhe.divisoes, detalhe.divisoes);
    this.#paleta = new THREE.DataTexture(montarPaleta(), LARGURA_DA_PALETA, LINHAS_DA_PALETA);
    this.#paleta.needsUpdate = true;
    const comuns = { ...this.#texturas, paleta: { value: this.#paleta }, ...this.#luz, ...this.#modo, ...this.#mundo };
    this.#faces = Array.from({ length: 6 }, (_, face) => new THREE.ShaderMaterial({
      vertexShader: verticeDoGlobo, fragmentShader: fragmentoDoGlobo,
      uniforms: { ...comuns, faceAtual: { value: face } },
    }));
    this.#mapa = new THREE.ShaderMaterial({
      vertexShader: verticeDoMapa, fragmentShader: fragmentoDoMapa,
      uniforms: { ...comuns, ...this.#vista }, depthTest: false, depthWrite: false,
    });
    const folha = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.#mapa);
    folha.frustumCulled = false;
    this.#cenaPlana.add(folha);
    for (const material of this.#faces) {
      const face = new THREE.Mesh(malha, material);
      face.frustumCulled = false; // a forma final só existe na placa de vídeo
      this.#planeta.add(face);
    }
    this.#planeta.rotation.order = 'ZYX';
    const corDaEstrelaNaTela = { value: new THREE.Vector3(1, 1, 1) };
    this.#estrela = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), new THREE.ShaderMaterial({
      vertexShader: verticeDaEstrela, fragmentShader: fragmentoDaEstrela, uniforms: { cor: corDaEstrelaNaTela },
    }));
    this.#coroa = new THREE.Mesh(new THREE.SphereGeometry(ALCANCE_DA_COROA, 64, 32), new THREE.ShaderMaterial({
      vertexShader: verticeDoHalo, fragmentShader: fragmentoDaCoroa,
      uniforms: { cor: corDaEstrelaNaTela, raio: { value: 1 }, alcance: { value: ALCANCE_DA_COROA } },
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.#cenaDaEstrela.add(this.#estrela, this.#coroa, criarCeu());

    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(RAIO_DO_HALO, 96, 48),
      new THREE.ShaderMaterial({
        vertexShader: verticeDoHalo, fragmentShader: fragmentoDoHalo,
        uniforms: { sol: this.#luz.sol, ceu: this.#mundo.ceu, raio: { value: RAIO_DO_HALO } },
        side: THREE.BackSide, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const fitas = (cor: [number, number, number], outra = cor, opacidade = 1) => new Fitas(
      new THREE.Vector3(...cor), this.#luz, { ...this.#vista, mensal: this.#texturas.mensal, mes: this.#modo.mes }, this.#tamanhoDaTela, new THREE.Vector3(...outra), opacidade);
    this.#rios = fitas([0.05, 0.2, 0.36]);
    this.#traco = fitas([0.75, 0.08, 0.03]);
    this.#ventos = fitas([0.95, 0.97, 1], undefined, 0.8);
    this.#correntes = fitas([0.95, 0.22, 0.08], [0.1, 0.5, 1], 0.9); // quente e fria
    this.#setas = new Setas(this.#vista);
    this.#planeta.add(halo, this.#traco.malha, this.#setas.malha);
    this.#corpo = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), this.#materialDoAstro());
    this.#corpo.visible = false;
    this.#planeta.add(this.#corpo);
    this.#anel = new THREE.Mesh(new THREE.RingGeometry(1, 2, 192, 1), new THREE.ShaderMaterial({
      vertexShader: verticeDoAnel, fragmentShader: fragmentoDoAnel, uniforms: { ...uniformesDoAnel(), cor: this.#mundo.corDaLuz },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.#anel.rotation.x = -Math.PI / 2;
    this.#anel.visible = false;
    this.#arredores.add(this.#anel);
    this.#arredores.rotation.order = 'ZYX';
    this.#cena.add(this.#planeta, this.#arredores, criarCeu());

    this.#ouvir(tela); // antes do controle da câmera, para decidir quem recebe o toque
    this.#controles = new OrbitControls(this.#camera, tela);
    this.#controles.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
    this.#controles.enableDamping = true;
    this.#controles.enablePan = false;
    this.#controles.minDistance = 1.35;
    this.#controles.maxDistance = 12;
    this.#controles.addEventListener('change', () => { this.#mudou = true; });

    this.#observador = new ResizeObserver(() => this.#ajustar(tela));
    this.#observador.observe(tela);
    this.#ajustar(tela);
    this.#atualizarModo();
    this.#prepararProgramas();
    this.#desenho.setAnimationLoop((t) => this.#quadro(t));
  }

  mostrarRelevo(r: RelevoParaTela): void {
    this.#modo.celulas.value = r.n;
    this.#trocar('altura', r.superficie, r.n + 2, 6, THREE.RGFormat, THREE.FloatType, this.#filtro);
    // A largura cresce com a raiz da água que passa, como nos rios reais.
    this.#rios.definir(r.rios, (area) => Math.min(3.2, 0.35 + 1.5 * Math.sqrt(area / 1e6)));
    this.#atualizarModo();
  }

  /** Nulo enquanto o clima deste relevo não está pronto. */
  mostrarClima(c: ClimaParaTela | null): void {
    this.#clima = c;
    if (c) {
      this.#trocar('vida', c.vida, c.n + 2, 6);
      this.#trocar('esteril', c.esteril, c.n + 2, 6);
      this.#trocar('mensal', c.mensal, GRADE_MEDIA + 2, 6 * CAMADAS_POR_FACE, THREE.RGBAFormat, THREE.HalfFloatType);
      this.#correntesDe = null;
      this.#tracarFluxo();
    }
    this.#atualizarModo();
  }

  #trocar(
    nome: NomeDaTextura, dados: Float32Array<ArrayBuffer> | Uint8Array<ArrayBuffer> | Uint16Array<ArrayBuffer>, lado: number, camadas: number,
    formato: THREE.PixelFormat = THREE.RGBAFormat, tipo: THREE.TextureDataType = THREE.UnsignedByteType,
    filtro: THREE.MagnificationTextureFilter = THREE.LinearFilter,
  ): void {
    const textura = new THREE.DataArrayTexture(dados, lado, lado, camadas);
    textura.format = formato;
    textura.type = tipo;
    textura.magFilter = textura.minFilter = filtro;
    textura.unpackAlignment = 1;
    textura.needsUpdate = true;
    this.#texturas[nome].value?.dispose();
    this.#texturas[nome].value = textura;
  }

  /** Linhas das correntes, ou do vento do mês escolhido. Só traça o que está na tela. */
  #tracarFluxo(): void {
    if (this.#clima && this.#camada === 'correntes' && this.#correntesDe !== this.#clima) {
      this.#correntesDe = this.#clima;
      this.#correntes.definir(
        tracarLinhas(this.#clima.corrente, GRADE_DO_CLIMA, { quantidade: 5000, cheia: 0.5, minima: 0.015, comprimento: 0.16 }),
        (v) => 2.4 * Math.abs(v), (v) => (v < 0 ? 1 : 0));
    }
    if (!this.#clima || this.#camada !== 'ventos') return;
    const { vento } = this.#clima, total = 3 * totalDeCelulas(GRADE_DO_CLIMA);
    let campo = vento.subarray(this.#mes * total, (this.#mes + 1) * total);
    if (this.#mes === MEDIA_DO_ANO) {
      campo = new Float32Array(total);
      for (let k = 0; k < vento.length; k++) campo[k % total]! += vento[k]! / 12;
    }
    this.#ventos.definir(
      tracarLinhas(campo, GRADE_DO_CLIMA, { quantidade: 3500, cheia: 9, minima: 0.4, comprimento: 0.16 }),
      (v) => 2 * Math.abs(v));
  }

  /** Pode ser chamado a cada movimento do mouse: só o último vai para a tela. */
  mostrarDesenho(mapa: DesenhoNaTela): void {
    this.#desenhoAtual = mapa;
    this.#mudou = true;
    this.#desenhoMudou = true;
  }

  /**
   * Rastro da pincelada do God Mode sobre o relevo, na mesma grade do desenho (de 0 a 1). Nulo esconde. Pode ser
   * chamado a cada movimento do mouse.
   */
  mostrarRastro(rastro: Float32Array | null): void {
    this.#rastro = rastro;
    this.#modo.retocando.value = rastro !== null;
    this.#mudou = true;
    this.#desenhoMudou = this.#desenhoAtual !== undefined;
  }

  /** O que aparece: a estrela, a prévia do planeta, o desenho em uma esfera lisa, o relevo ou um gasoso ou anão. */
  set cena(qual: Cena) { this.#qual = qual; this.#atualizarModo(); }
  get #desenhando(): boolean { return this.#qual !== 'relevo' && this.#qual !== 'corpo'; }

  #materialDoAstro(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: verticeDoAstro, fragmentShader: fragmentoDoAstro,
      uniforms: {
        ...uniformesDaAparencia(), cor: this.#mundo.corDaLuz, estrela: { value: SOL.clone().multiplyScalar(1000) }, estado: { value: 0 }, media: { value: 15 },
        mapa: { value: null }, comMapa: { value: false },
      },
    });
  }

  /** Aparência de um gasoso ou anão, mostrada na cena `corpo`. */
  mostrarCorpo(a: Aparencia | null): void {
    this.#comCorpo = a !== null;
    vestir(this.#corpo.material.uniforms as unknown as ReturnType<typeof uniformesDaAparencia>, a);
    this.#atualizarModo();
  }

  /** Anéis e satélites do planeta aberto. */
  mostrarArredores(a: Arredores | null): void {
    const aneis = a?.aneis;
    this.#anel.visible = !!aneis;
    if (aneis) {
      this.#anel.geometry.dispose();
      this.#anel.geometry = new THREE.RingGeometry(aneis.interno, aneis.externo, 192, 1);
      medirAnel(this.#anel.material.uniforms as unknown as ReturnType<typeof uniformesDoAnel>, aneis, a.semente);
    }
    for (const l of this.#luas) { this.#arredores.remove(l.bola); l.bola.material.dispose(); }
    const luas = [...(a?.luas ?? [])].sort((x, y) => x.distancia - y.distancia), primeiro = Math.max(2, (aneis?.externo ?? 0) + 0.5);
    this.#luas = luas.map((lua, i) => {
      const bola = new THREE.Mesh(this.#esferaDaLua, this.#materialDoAstro());
      vestir(bola.material.uniforms as unknown as ReturnType<typeof uniformesDaAparencia>, lua.aparencia);
      bola.scale.setScalar(THREE.MathUtils.clamp(lua.raio / (a!.raio || 1), 0.03, 0.3));
      this.#arredores.add(bola);
      const periodo = VOLTA_DA_PRIMEIRA_LUA * (lua.distancia / luas[0]!.distancia) ** 1.5;
      return { bola, lua, raio: primeiro + 0.9 * i, periodo, fase: lua.posicao / 360 };
    });
    this.#colocarLuas(0);
    this.#atualizarModo();
  }

  #colocarLuas(passou: number): void {
    for (const l of this.#luas) {
      l.fase = (l.fase + passou / l.periodo) % 1;
      const e = Math.min(0.6, l.lua.excentricidade), E = anomaliaSimples(2 * Math.PI * l.fase, e);
      const x = l.raio * (Math.cos(E) - e), y = l.raio * Math.sqrt(1 - e * e) * Math.sin(E);
      l.bola.position.set(x, 0, -y);
      (l.bola.material.uniforms.estrela!.value as THREE.Vector3).copy(this.#luz.sol.value).multiplyScalar(1000);
    }
    (this.#anel.material.uniforms.estrela!.value as THREE.Vector3).copy(this.#luz.sol.value).multiplyScalar(1000);
    this.#anel.material.uniforms.raioDoPlaneta!.value = 1;
  }

  mostrarEstrela(e: DadosDaEstrela): void {
    // Escala reduzida, para a menor e a maior estrela caberem na tela.
    const raio = THREE.MathUtils.clamp(0.8 * e.raio ** 0.3, 0.4, 1.05);
    this.#estrela.scale.setScalar(raio);
    this.#coroa.scale.setScalar(raio);
    this.#coroa.material.uniforms.raio!.value = raio;
    this.#coroa.material.uniforms.alcance!.value = raio * ALCANCE_DA_COROA;
    (this.#estrela.material.uniforms.cor!.value as THREE.Vector3).set(...corDaEstrela(e.temperatura));
    this.#mudou = true;
  }

  mostrarMundo(m: MundoNaTela): void {
    const u = this.#mundo, cor = corDaEstrela(m.corDaEstrela), doSol = corDaEstrela(ESTRELA.temperaturaDoSol);
    const tinta = cor.map((c, i) => 1 + TINTA_DA_LUZ * (c / doSol[i]! - 1)), maior = Math.max(...tinta);
    u.corDaLuz.value.set(tinta[0]! / maior, tinta[1]! / maior, tinta[2]! / maior);
    const ceu = AZUL_DO_CEU.clone().lerp(COR_DA_NEVOA, m.nevoa);
    u.ceu.value.set(ceu.r, ceu.g, ceu.b, Math.min(1.8, m.pressao ** 0.4) * (1 + m.nevoa));
    u.aurora.value = m.campo === 'forte' ? 1 : m.campo === 'fraco' ? 0.35 : 0;
    u.seco.value = m.seco;
    u.porDia.value = m.travada;
    if (m.faixas) u.faixas.value = m.faixas as Float32Array<ArrayBuffer>;
    this.#luz.queda.value = (CLIMA.quedaPorKm * m.gravidade) / 1000;
    this.#raioDoPlaneta = m.raio;
    this.#planeta.rotation.z = THREE.MathUtils.degToRad(-m.inclinacao);
    this.#arredores.rotation.z = this.#planeta.rotation.z;
    this.#atualizarModo();
  }
  set comPlacas(sim: boolean) { this.#comPlacas = sim; this.#atualizarModo(); }
  set comSetas(sim: boolean) { this.#setas.malha.visible = sim; this.#mudou = true; }
  /** Mapa plano no lugar do globo, no relevo e no desenho das placas e dos continentes (não na prévia). */
  set emMapa(sim: boolean) { this.#emMapa = sim; this.#atualizarModo(); }
  set camada(nome: Camada) {
    this.#camada = nome;
    this.#modo.camada.value = CAMADAS.indexOf(nome);
    this.#tracarFluxo();
    this.#atualizarModo();
  }
  /**
   * Mapa da aba Recursos, para a camada 'recurso': um byte por célula, com moldura, nas 6 faces de `lado` + 2.
   * `linha` é a linha da paleta; `categoria`, se o byte é um número da legenda (rocha, solo) e não um valor de 0 a 255.
   * `noMar`: o mapa vale também no fundo do mar.
   */
  mostrarRecurso(dados: Uint8Array, lado: number, linha: number, categoria: boolean, noMar: boolean): void {
    if (dados !== this.#recursoDe) {
      this.#recursoDe = dados;
      const copia = dados.byteOffset || dados.byteLength !== dados.buffer.byteLength ? dados.slice() : dados;
      this.#trocar('recurso', copia as Uint8Array<ArrayBuffer>, lado + 2, 6, THREE.RedFormat, THREE.UnsignedByteType, categoria ? THREE.NearestFilter : THREE.LinearFilter);
    }
    this.#modo.ladoDoRecurso.value = lado; this.#modo.linhaDoRecurso.value = linha;
    this.#modo.recursoCategoria.value = categoria; this.#modo.recursoNoMar.value = noMar;
    this.#mudou = true;
  }
  /** Com a vegetação que o clima permite, ou só rocha e solo. */
  set comVida(sim: boolean) { this.#modo.comVida.value = sim ? 1 : 0; this.#mudou = true; }
  /** De 0 a 11, ou MEDIA_DO_ANO. */
  set mes(novo: number) {
    if (novo === this.#mes) return;
    const { value: mes } = this.#modo.mes;
    mes.set(this.#mes, novo, 0);
    this.#mes = novo;
    this.#trocaDoMes = performance.now();
    this.#tracarFluxo();
    this.#mudou = true;
  }
  /** Círculo no ponto consultado. */
  set marca(d: Vetor | null) { this.#modo.marca.value.set(...(d ?? ([0, 0, 0] as const)), d ? 1 : 0); this.#mudou = true; }
  set placaEscolhida(numero: number | null) { this.#modo.escolhida.value = numero ?? -1; this.#mudou = true; }
  set iluminarTudo(sim: boolean) { this.#iluminarTudo = sim; this.#atualizarModo(); }
  /** Quantas vezes o relevo aparece mais alto do que é. */
  set exagero(vezes: number) { this.#exagero = vezes; this.#atualizarModo(); }
  /** Círculo que acompanha o mouse, em radianos. Zero esconde. */
  set raioDoPincel(raio: number) {
    this.#raioDoPincel = raio;
    if (!raio) this.#modo.pincel.value.w = 0;
    this.#mudou = true;
  }

  /** Linha que o lápis está fazendo. */
  mostrarTraco(pontos: readonly Vetor[]): void {
    const trechos = new Float32Array(Math.max(0, pontos.length - 1) * 9);
    for (let i = 1; i < pontos.length; i++)
      trechos.set([...pontos[i - 1]!, 0, ...pontos[i]!, 0, 1], 9 * (i - 1));
    this.#traco.definir(trechos, () => 2.5);
    this.#mudou = true;
  }

  /** Largura coberta por um painel à direita. O planeta fica no centro do que sobra. */
  set margemDireita(pixels: number) {
    this.#margemDireita = pixels;
    this.#ajustar(this.#desenho.domElement);
  }

  /**
   * O planeta inteiro no mapa plano, de −180° a 180° de longitude e de 90° N a 90° S, com as mesmas cores da tela.
   * Devolve RGBA, linha a linha, de cima para baixo. Só funciona com o relevo e o clima já mostrados.
   * Desenha uma faixa por quadro: ler a imagem inteira de uma vez para a tela por uns 0,3 s.
   */
  async fotografarMapa(largura: number, altura: number, camada: Camada, comVida: boolean): Promise<Uint8Array<ArrayBuffer>> {
    const saida = new Uint8Array(4 * largura * altura), linha = 4 * largura;
    const faixa = Math.max(1, Math.min(altura, Math.floor(PIXELS_POR_FAIXA / largura)));
    const alvo = new THREE.WebGLRenderTarget(largura, faixa, { colorSpace: THREE.SRGBColorSpace }), pixels = new Uint8Array(linha * faixa);
    try {
      for (let y0 = 0; y0 < altura; y0 += faixa) {
        await new Promise((pronto) => requestAnimationFrame(pronto));
        const h = Math.min(faixa, altura - y0);
        this.#fotografarFaixa(alvo, largura, altura, y0, camada, comVida, pixels);
        // A placa de vídeo começa por baixo.
        for (let y = 0; y < h; y++) saida.set(pixels.subarray((faixa - 1 - y) * linha, (faixa - y) * linha), (y0 + y) * linha);
      }
      return saida;
    } finally {
      alvo.dispose();
    }
  }

  /** A faixa da imagem que começa na linha `y0` e tem a altura do alvo. */
  #fotografarFaixa(
    alvo: THREE.WebGLRenderTarget, largura: number, altura: number, y0: number, camada: Camada, comVida: boolean, pixels: Uint8Array,
  ): void {
    const faixa = alvo.height;
    const antes = {
      emMapa: this.#emMapa, camada: this.#camada, comVida: this.#modo.comVida.value, iluminarTudo: this.#iluminarTudo,
      tela: this.#tamanhoDaTela.value.clone(), vista: this.#vista.vista.value.clone(), desvio: this.#vista.desvioDaTela.value,
      marca: this.#modo.marca.value.w, pincel: this.#modo.pincel.value.w, mes: this.#modo.mes.value.clone(), rios: this.#rios.escala,
    };
    try {
      this.#emMapa = true; this.#camada = camada; this.#iluminarTudo = true;
      this.#modo.camada.value = CAMADAS.indexOf(camada);
      this.#modo.comVida.value = comVida ? 1 : 0;
      this.#modo.mes.value.set(MEDIA_DO_ANO, MEDIA_DO_ANO, 1);
      this.#modo.marca.value.w = 0; this.#modo.pincel.value.w = 0;
      this.#atualizarModo();
      // O alvo tem `faixa` linhas; o centro dele fica no meio dessas linhas, contadas a partir de y0.
      const radianosPorLinha = Math.PI / altura, centro = Math.PI / 2 - (y0 + faixa / 2) * radianosPorLinha;
      this.#tamanhoDaTela.value.set(largura, faixa);
      this.#vista.vista.value.set(0, centro, 1 / Math.PI, 2 / (faixa * radianosPorLinha));
      this.#vista.desvioDaTela.value = 0;
      this.#rios.escala = THREE.MathUtils.clamp(largura / (2 * Math.PI) / 900, 0.3, 2);
      this.#desenho.setRenderTarget(alvo);
      this.#desenho.render(this.#cenaPlana, this.#camera);
      this.#desenho.readRenderTargetPixels(alvo, 0, 0, largura, faixa, pixels);
    } finally {
      this.#desenho.setRenderTarget(null);
      this.#emMapa = antes.emMapa; this.#camada = antes.camada; this.#iluminarTudo = antes.iluminarTudo;
      this.#modo.camada.value = CAMADAS.indexOf(antes.camada);
      this.#modo.comVida.value = antes.comVida;
      this.#modo.mes.value.copy(antes.mes);
      this.#modo.marca.value.w = antes.marca; this.#modo.pincel.value.w = antes.pincel;
      this.#tamanhoDaTela.value.copy(antes.tela);
      this.#vista.vista.value.copy(antes.vista);
      this.#vista.desvioDaTela.value = antes.desvio;
      this.#rios.escala = antes.rios;
      this.#atualizarModo();
    }
  }

  /** Nome da placa de vídeo em uso, se o navegador informar. */
  get placaDeVideo(): string {
    const gl = this.#desenho.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  }

  destruir(): void {
    this.#desenho.setAnimationLoop(null);
    this.#observador.disconnect();
    this.#encerrar.abort();
    this.#controles.dispose();
    for (const cena of [this.#cena, this.#cenaPlana, this.#cenaDaEstrela]) cena.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    for (const { value } of Object.values(this.#texturas)) value?.dispose();
    this.#paleta.dispose();
    this.#desenho.dispose();
  }

  #ajustar(tela: HTMLCanvasElement): void {
    const { clientWidth: largura, clientHeight: altura } = tela;
    if (!largura || !altura) return;
    if (this.#desenho.getPixelRatio() !== nitidez()) this.#desenho.setPixelRatio(nitidez());
    this.#desenho.setSize(largura, altura, false);
    this.#tamanhoDaTela.value.set(largura, altura);
    this.#camera.aspect = largura / altura;
    this.#camera.setViewOffset(largura, altura, this.#margemDireita / 2, 0, largura, altura);
    this.#ajustarMapa();
  }

  /** Pixels por radiano no mapa plano. No zoom 1, o planeta inteiro cabe na tela. */
  get #pixelsPorRadiano(): number {
    const { x, y } = this.#tamanhoDaTela.value;
    return this.#centro.zoom * Math.min((x - this.#margemDireita - 32) / (2 * Math.PI), (y - 140) / Math.PI);
  }

  #ajustarMapa(): void {
    const c = this.#centro, { x, y } = this.#tamanhoDaTela.value, escala = this.#pixelsPorRadiano;
    const folga = Math.max(0, Math.PI / 2 - (y / 2 - 70) / escala); // até onde dá para subir sem passar do polo
    c.lat = THREE.MathUtils.clamp(c.lat, -folga, folga);
    c.lon = THREE.MathUtils.euclideanModulo(c.lon + Math.PI, 2 * Math.PI) - Math.PI;
    this.#vista.vista.value.set(c.lon, c.lat, (2 * escala) / x, (2 * escala) / y);
    this.#vista.desvioDaTela.value = -this.#margemDireita / x;
    this.#mudou = true;
  }

  /** Compila todas as versões já na abertura, para não travar na primeira troca. */
  #prepararProgramas(): void {
    const cena = new THREE.Scene(), forma = new THREE.PlaneGeometry();
    for (const { vertexShader, fragmentShader, uniforms } of [this.#faces[0]!, this.#mapa])
      for (const defines of [
        {}, { COM_PLACAS: '' }, { COM_CLIMA: '' }, { COM_PLACAS: '', COM_CLIMA: '' }, { DESENHANDO: '' }, { DESENHANDO: '', COM_PLACAS: '' }, { PREVIA: '' },
      ] as Record<string, string>[]) {
        if (('DESENHANDO' in defines || 'PREVIA' in defines) && vertexShader === verticeDoMapa) continue;
        cena.add(new THREE.Mesh(forma, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, defines })));
      }
    void Promise.all([cena, this.#cena, this.#cenaDaEstrela].map((c) => this.#desenho.compileAsync(c, this.#camera)));
    // Fotografar o mapa desenha fora da tela, o que pede outra versão de cada programa.
    const foto = new THREE.Scene(), alvo = new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.SRGBColorSpace });
    for (const fitas of [this.#rios, this.#ventos, this.#correntes]) foto.add(fitas.malha.clone());
    this.#desenho.setRenderTarget(alvo);
    const pronto = Promise.all([cena, foto].map((c) => this.#desenho.compileAsync(c, this.#camera)));
    this.#desenho.setRenderTarget(null);
    void pronto.finally(() => alvo.dispose());
  }

  #atualizarModo(): void {
    this.#mudou = true;
    const desenhando = this.#desenhando, previa = this.#qual === 'previa', corpo = this.#qual === 'corpo' && this.#comCorpo;
    // O gasoso ou anão aparece no lugar das faces; anéis e satélites ficam fora do desenho e do mapa plano.
    this.#corpo.visible = corpo;
    for (const face of this.#planeta.children.slice(0, 6)) face.visible = !corpo;
    this.#arredores.visible = !(this.#emMapa && this.#qual === 'relevo') && (this.#qual === 'previa' || this.#qual === 'relevo' || this.#qual === 'corpo');
    this.#planeta.children[6]!.visible = !corpo; // o halo do ar
    for (const material of [...this.#faces, this.#mapa]) {
      const defines: Record<string, string> = {};
      if (desenhando) defines[previa ? 'PREVIA' : 'DESENHANDO'] = '';
      if (this.#comPlacas && !previa) defines.COM_PLACAS = '';
      if (this.#clima && !desenhando) defines.COM_CLIMA = '';
      if (Object.keys(defines).join() === Object.keys(material.defines).join()) continue;
      material.defines = defines;
      material.needsUpdate = true;
    }
    this.#luz.relevo.value = desenhando ? 0 : this.#exagero / (RAIO_DA_TERRA_M * this.#raioDoPlaneta);
    this.#luz.luzTotal.value = !previa && (desenhando || this.#iluminarTudo);
    const plano = (this.#vista.plano.value = this.#emMapa && (this.#qual === 'relevo' || this.#qual === 'desenho')), clima = this.#clima && !desenhando ? this.#camada : null;
    this.#controles.enabled = !plano;
    const mostrar = (fitas: Fitas, sim: boolean) => {
      (plano ? this.#cenaPlana : this.#planeta).add(fitas.malha);
      fitas.malha.visible = sim && fitas.malha.geometry.instanceCount > 0;
    };
    mostrar(this.#rios, !desenhando && !this.#mundo.seco.value && !(clima && SEM_RIOS.includes(clima)));
    this.#rios.congela = clima !== null && clima !== 'altitude';
    for (const malha of [this.#traco.malha, this.#setas.malha]) (plano ? this.#cenaPlana : this.#planeta).add(malha);
    mostrar(this.#ventos, clima === 'ventos');
    mostrar(this.#correntes, clima === 'correntes');
    this.#setas.cor = desenhando ? COR_DA_SETA.desenho : COR_DA_SETA.relevo;
  }

  /** Leva placas e continentes para a placa de vídeo. */
  #enviarDesenho({ n, placas, giros, continentes }: DesenhoNaTela): void {
    const origem = tabelas.origemComMoldura(n);
    if (this.#modo.celulasDoDesenho.value !== n) {
      this.#modo.celulasDoDesenho.value = n;
      this.#trocar('desenho', new Uint8Array(4 * origem.length), n + 2, 6, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.NearestFilter);
    }
    const textura = this.#texturas.desenho.value!, dados = textura.image.data as Uint8Array;
    const rastro = this.#rastro?.length === totalDeCelulas(n) ? this.#rastro : null;
    for (let k = 0; k < origem.length; k++) {
      const c = origem[k]!;
      dados[4 * k] = placas ? placas[c]! : 0;
      dados[4 * k + 1] = continentes?.[c] ? 255 : 0;
      dados[4 * k + 2] = rastro ? Math.round(255 * rastro[c]!) : 0;
    }
    textura.needsUpdate = true;
    if (placas) this.#setas.definir(placas, giros, n);
  }

  /** Direção, no planeta, do ponto da tela que está sob o mouse. */
  #apontar(e: MouseEvent): Vetor | null {
    const r = this.#desenho.domElement.getBoundingClientRect();
    if (this.#vista.plano.value) {
      const escala = this.#pixelsPorRadiano;
      const longe = (e.clientX - r.left - (r.width - this.#margemDireita) / 2) / escala;
      const lon = this.#centro.lon + longe, lat = this.#centro.lat + (r.top + r.height / 2 - e.clientY) / escala;
      if (Math.abs(lat) > Math.PI / 2 || Math.abs(longe) > Math.PI) return null;
      return [Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon)];
    }
    this.#mira.setFromCamera(new THREE.Vector2(
      ((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.#camera);
    const p = this.#mira.ray.intersectSphere(new THREE.Sphere(undefined, 1), new THREE.Vector3());
    if (!p) return null;
    this.#planeta.worldToLocal(p).normalize();
    return [p.x, p.y, p.z];
  }

  #ouvir(tela: HTMLCanvasElement): void {
    const opcoes = { signal: this.#encerrar.signal };
    let toque: number | null = null;
    /** Início de um toque que pode virar clique ou arrastar o mapa. */
    let solto: { id: number; x: number; y: number; andou: boolean } | null = null;
    tela.addEventListener('contextmenu', (e) => e.preventDefault(), opcoes);
    tela.addEventListener('pointerdown', (e) => {
      if (toque !== null) return;
      const p = this.aoTocar && e.button === 0 ? this.#apontar(e) : null;
      if (!p) {
        // Fora do planeta, ou sem pincel, o arrasto gira a câmera ou move o mapa plano.
        solto = { id: e.pointerId, x: e.clientX, y: e.clientY, andou: false };
        if (this.#vista.plano.value) tela.setPointerCapture(e.pointerId);
        return;
      }
      solto = null;
      toque = e.pointerId;
      tela.setPointerCapture(e.pointerId);
      this.#controles.enabled = false;
      this.aoTocar!('inicio', p);
    }, opcoes);
    tela.addEventListener('pointermove', (e) => {
      if (solto?.id === e.pointerId) {
        const x = e.clientX - solto.x, y = e.clientY - solto.y;
        solto.andou ||= Math.hypot(x, y) > FOLGA_DO_CLIQUE;
        if (this.#vista.plano.value && solto.andou) {
          this.#centro.lon -= x / this.#pixelsPorRadiano;
          this.#centro.lat += y / this.#pixelsPorRadiano;
          solto.x = e.clientX; solto.y = e.clientY;
          this.#ajustarMapa();
        }
      }
      const p = this.#raioDoPincel || toque === e.pointerId ? this.#apontar(e) : null;
      this.#modo.pincel.value.set(...(p ?? ([0, 0, 0] as const)), p ? this.#raioDoPincel : 0);
      if (this.#raioDoPincel) this.#mudou = true;
      if (toque === e.pointerId) this.aoTocar?.('meio', p);
    }, opcoes);
    tela.addEventListener('wheel', (e) => {
      if (!this.#vista.plano.value) return;
      e.preventDefault();
      // O ponto sob o mouse fica no lugar.
      const r = tela.getBoundingClientRect(), c = this.#centro, antes = this.#pixelsPorRadiano;
      c.zoom = THREE.MathUtils.clamp(c.zoom * Math.exp(-e.deltaY / 700), 1, ZOOM_MAXIMO_DO_MAPA);
      const muda = 1 / antes - 1 / this.#pixelsPorRadiano;
      c.lon += (e.clientX - r.left - (r.width - this.#margemDireita) / 2) * muda;
      c.lat -= (e.clientY - r.top - r.height / 2) * muda;
      this.#ajustarMapa();
    }, { ...opcoes, passive: false });
    const soltar = (fase: 'fim' | 'cancelado') => (e: PointerEvent) => {
      if (solto?.id === e.pointerId) {
        const clique = fase === 'fim' && !solto.andou && toque === null && e.button === 0 && this.#apontar(e);
        solto = null;
        if (clique && !this.#desenhando) this.aoConsultar?.(clique);
      }
      if (toque !== e.pointerId) return;
      toque = null;
      this.#controles.enabled = !this.#vista.plano.value;
      this.aoTocar?.(fase, this.#apontar(e));
    };
    tela.addEventListener('pointerup', soltar('fim'), opcoes);
    tela.addEventListener('pointercancel', soltar('cancelado'), opcoes);
    tela.addEventListener('pointerleave', () => { this.#modo.pincel.value.w = 0; this.#mudou = true; }, opcoes);
  }

  #quadro(agora: number): void {
    const passou = Math.min(0.1, (agora - this.#ultimo) / 1000);
    this.#ultimo = agora;
    if (this.girando && !this.#vista.plano.value) {
      this.#planeta.rotation.y += passou * GIRO_POR_SEGUNDO;
      if (this.#luas.length && this.#arredores.visible) this.#colocarLuas(passou);
      this.#mudou = true;
    }
    this.#controles.update();
    this.#medir(agora);
    const { value: mes } = this.#modo.mes;
    if (mes.z < 1) { mes.z = Math.min(1, (performance.now() - this.#trocaDoMes) / TROCA_DE_MES_MS); this.#mudou = true; }
    if (!this.#mudou) return;
    this.#mudou = false;
    if (this.#desenhoMudou) { this.#enviarDesenho(this.#desenhoAtual!); this.#desenhoMudou = false; }
    // Com tudo iluminado, a luz vem de cima do ombro de quem olha, para o relevo aparecer.
    const sol = this.#luz.sol.value;
    if (this.#luz.luzTotal.value) sol.set(-0.55, 0.6, 1).normalize().applyQuaternion(this.#camera.quaternion);
    else if (this.#mundo.porDia.value) sol.set(1, 0, 0).applyEuler(this.#planeta.rotation); // a pino em 0° N, 0° L
    else sol.copy(SOL);
    (this.#corpo.material.uniforms.estrela!.value as THREE.Vector3).copy(sol).multiplyScalar(1000);
    if (this.#arredores.visible) this.#colocarLuas(0);
    const plano = this.#vista.plano.value;
    // De longe os rios afinam; de perto, engrossam.
    this.#rios.escala = plano ? THREE.MathUtils.clamp(this.#pixelsPorRadiano / 900, 0.3, 2)
      : THREE.MathUtils.clamp(1.7 / (this.#camera.position.length() - 1), 0.3, 2);
    this.#desenho.render(this.#qual === 'estrela' ? this.#cenaDaEstrela : plano ? this.#cenaPlana : this.#cena, this.#camera);
    if (this.#qual !== 'estrela') this.#avisarEscala(plano);
  }

  #avisarEscala(plano: boolean): void {
    const radianos = plano ? 1 / this.#pixelsPorRadiano
      : radianosPorPixelNoGlobo(this.#camera.position.length(), this.#camera.fov, this.#tamanhoDaTela.value.y);
    const latitude = plano ? this.#centro.lat : null, chave = `${radianos}|${latitude}`;
    if (chave === this.#escalaAvisada) return;
    this.#escalaAvisada = chave;
    this.aoMudarEscala?.(radianos, latitude);
  }

  #medir(agora: number): void {
    this.#quadros++;
    if (agora - this.#desde >= 1000) {
      if (this.#desde) this.aoMedir?.((this.#quadros * 1000) / (agora - this.#desde));
      this.#desde = agora;
      this.#quadros = 0;
    }
  }
}

/** Equação de Kepler, poucas voltas: só para a tela. */
function anomaliaSimples(m: number, e: number): number {
  let E = m;
  for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
  return E;
}
