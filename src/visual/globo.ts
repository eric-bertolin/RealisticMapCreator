import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Continentes } from '../nucleo/continentes';
import { FACES, tabelas, type Vetor } from '../nucleo/grade';
import type { Giro, Placas } from '../nucleo/placas';
import { criarSorteio } from '../nucleo/sorteio';
import type { RelevoParaTela } from '../processos/tarefas';
import { Fitas } from './fitas';
import { Setas } from './setas';
import {
  fragmentoDoGlobo, fragmentoDoHalo, verticeDoGlobo, verticeDoHalo,
} from './sombreadores';

const RAIO_DA_TERRA_M = 6_371_000;
const RAIO_DO_HALO = 1.06;
const DIVISOES_DA_FACE = 160;
/** Uma volta por minuto, só para a apresentação. */
const GIRO_POR_SEGUNDO = (2 * Math.PI) / 60;
const SOL = new THREE.Vector3(-0.75, 0.45, 0.9).normalize();
const COR_DA_SETA = { desenho: 0x10202c, relevo: 0xffffff };

export interface DesenhoNaTela {
  n: number;
  placas: Placas | null;
  giros: readonly Giro[];
  continentes: Continentes | null;
}

/** Fases de um toque do lápis ou do pincel. A direção é nula fora do planeta. */
export type Toque = (fase: 'inicio' | 'meio' | 'fim' | 'cancelado', direcao: Vetor | null) => void;

/** Globo giratório. Só lê os dados que recebe; nunca calcula nem altera o planeta. */
export class Globo {
  girando = true;
  /** Recebe os quadros por segundo, uma vez por segundo. */
  aoMedir: ((quadros: number) => void) | undefined;
  /** Quando definido, arrastar sobre o planeta desenha em vez de girar. */
  aoTocar: Toque | undefined;

  #desenho: THREE.WebGLRenderer;
  #cena = new THREE.Scene();
  #camera = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
  #controles: OrbitControls;
  #planeta = new THREE.Group();
  #faces: THREE.ShaderMaterial[];
  #rios: Fitas;
  #traco: Fitas;
  #setas = new Setas();

  #luz = { relevo: { value: 0 }, sol: { value: SOL.clone() }, luzTotal: { value: true } };
  #modo = {
    escolhida: { value: -1 },
    pincel: { value: new THREE.Vector4() }, celulasDoDesenho: { value: 1 }, celulas: { value: 1 },
  };
  #tamanhoDaTela = { value: new THREE.Vector2(1, 1) };
  #desenhando = true;
  #comPlacas = false;
  #exagero = 1;
  #iluminarTudo = false;
  #raioDoPincel = 0;

  #mapa: DesenhoNaTela | undefined;
  #mapaMudou = false;
  #texturasDoMapa: THREE.DataTexture[] = [];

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
    this.#desenho.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.#filtro = this.#desenho.extensions.has('OES_texture_float_linear')
      ? THREE.LinearFilter : THREE.NearestFilter;
    this.#camera.position.set(0.6, 1.1, 4.2);

    const malha = new THREE.PlaneGeometry(1, 1, DIVISOES_DA_FACE, DIVISOES_DA_FACE);
    this.#faces = FACES.map(({ n, u, v }) => new THREE.ShaderMaterial({
      vertexShader: verticeDoGlobo,
      fragmentShader: fragmentoDoGlobo,
      uniforms: {
        altura: { value: null }, desenho: { value: null }, ...this.#luz, ...this.#modo,
        eixoN: { value: new THREE.Vector3(...n) },
        eixoU: { value: new THREE.Vector3(...u) },
        eixoV: { value: new THREE.Vector3(...v) },
      },
    }));
    for (const material of this.#faces) {
      const face = new THREE.Mesh(malha, material);
      face.frustumCulled = false; // a forma final só existe na placa de vídeo
      this.#planeta.add(face);
    }
    this.#planeta.rotation.order = 'ZYX';
    this.#planeta.rotation.z = THREE.MathUtils.degToRad(-23.4);

    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(RAIO_DO_HALO, 96, 48),
      new THREE.ShaderMaterial({
        vertexShader: verticeDoHalo, fragmentShader: fragmentoDoHalo,
        uniforms: { sol: this.#luz.sol, raio: { value: RAIO_DO_HALO } },
        side: THREE.BackSide, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.#rios = new Fitas(new THREE.Vector3(0.05, 0.2, 0.36), this.#luz, this.#tamanhoDaTela);
    this.#traco = new Fitas(new THREE.Vector3(0.75, 0.08, 0.03), this.#luz, this.#tamanhoDaTela);
    this.#planeta.add(halo, this.#rios.malha, this.#traco.malha, this.#setas.malha);
    this.#cena.add(this.#planeta, criarCeu());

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
    const m = r.n + 2, porFace = 2 * m * m;
    this.#modo.celulas.value = r.n;
    this.#faces.forEach((material, face) => {
      const dados = r.superficie.subarray(face * porFace, (face + 1) * porFace);
      const textura = new THREE.DataTexture(dados, m, m, THREE.RGFormat, THREE.FloatType);
      textura.magFilter = this.#filtro;
      textura.minFilter = this.#filtro;
      textura.needsUpdate = true;
      (material.uniforms.altura!.value as THREE.Texture | null)?.dispose();
      material.uniforms.altura!.value = textura;
    });
    // A largura cresce com a raiz da água que passa, como nos rios reais.
    this.#rios.definir(r.rios, (area) => Math.min(3.2, 0.35 + 1.5 * Math.sqrt(area / 1e6)));
    this.#atualizarModo();
  }

  /** Pode ser chamado a cada movimento do mouse: só o último vai para a tela. */
  mostrarDesenho(mapa: DesenhoNaTela): void {
    this.#mapa = mapa;
    this.#mudou = true;
    this.#mapaMudou = true;
  }

  /** Alterna entre o desenho (esfera lisa) e o relevo. */
  set desenhando(sim: boolean) { this.#desenhando = sim; this.#atualizarModo(); }
  set comPlacas(sim: boolean) { this.#comPlacas = sim; this.#atualizarModo(); }
  set comSetas(sim: boolean) { this.#setas.malha.visible = sim; this.#mudou = true; }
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
    this.#cena.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    for (const m of this.#faces) (m.uniforms.altura!.value as THREE.Texture | null)?.dispose();
    for (const textura of this.#texturasDoMapa) textura.dispose();
    this.#desenho.dispose();
  }

  #ajustar(tela: HTMLCanvasElement): void {
    const { clientWidth: largura, clientHeight: altura } = tela;
    if (!largura || !altura) return;
    this.#desenho.setSize(largura, altura, false);
    this.#tamanhoDaTela.value.set(largura, altura);
    this.#camera.aspect = largura / altura;
    this.#camera.setViewOffset(largura, altura, this.#margemDireita / 2, 0, largura, altura);
    this.#mudou = true;
  }

  /** Compila todas as versões já na abertura, para não travar na primeira troca. */
  #prepararProgramas(): void {
    const { vertexShader, fragmentShader, uniforms } = this.#faces[0]!;
    const cena = new THREE.Scene(), forma = new THREE.PlaneGeometry();
    for (const defines of [{ DESENHANDO: '' }, { COM_PLACAS: '' }, { DESENHANDO: '', COM_PLACAS: '' }, {}])
      cena.add(new THREE.Mesh(forma, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, defines })));
    void Promise.all([cena, this.#cena].map((c) => this.#desenho.compileAsync(c, this.#camera)));
  }

  #atualizarModo(): void {
    this.#mudou = true;
    const desenhando = this.#desenhando;
    for (const material of this.#faces) {
      const defines: Record<string, string> = {};
      if (desenhando) defines.DESENHANDO = '';
      if (this.#comPlacas) defines.COM_PLACAS = '';
      if (Object.keys(defines).join() === Object.keys(material.defines).join()) continue;
      material.defines = defines;
      material.needsUpdate = true;
    }
    this.#luz.relevo.value = desenhando ? 0 : this.#exagero / RAIO_DA_TERRA_M;
    this.#luz.luzTotal.value = desenhando || this.#iluminarTudo;
    this.#rios.malha.visible = !desenhando && this.#rios.malha.geometry.instanceCount > 0;
    this.#setas.cor = desenhando ? COR_DA_SETA.desenho : COR_DA_SETA.relevo;
  }

  /** Leva placas e continentes para a placa de vídeo. */
  #enviarMapa({ n, placas, giros, continentes }: DesenhoNaTela): void {
    const origem = tabelas.origemComMoldura(n), m = n + 2;
    if (this.#modo.celulasDoDesenho.value !== n) {
      this.#modo.celulasDoDesenho.value = n;
      this.#texturasDoMapa = this.#faces.map((material) =>
        (material.uniforms.desenho!.value = new THREE.DataTexture(new Uint8Array(4 * m * m), m, m)));
    }
    this.#texturasDoMapa.forEach((textura, face) => {
      const dados = textura.image.data as Uint8Array, base = face * m * m;
      for (let k = 0; k < m * m; k++) {
        const c = origem[base + k]!;
        dados[4 * k] = placas ? placas[c]! : 0;
        dados[4 * k + 1] = continentes?.[c] ? 255 : 0;
      }
      textura.needsUpdate = true;
    });
    if (placas) this.#setas.definir(placas, giros, n);
  }

  /** Direção, no planeta, do ponto da tela que está sob o mouse. */
  #apontar(e: PointerEvent): Vetor | null {
    const r = this.#desenho.domElement.getBoundingClientRect();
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
    tela.addEventListener('contextmenu', (e) => e.preventDefault(), opcoes);
    tela.addEventListener('pointerdown', (e) => {
      if (toque !== null) return;
      const p = this.aoTocar && e.button === 0 ? this.#apontar(e) : null;
      if (!p) return; // fora do planeta, o arrasto gira a câmera
      toque = e.pointerId;
      tela.setPointerCapture(e.pointerId);
      this.#controles.enabled = false;
      this.aoTocar!('inicio', p);
    }, opcoes);
    tela.addEventListener('pointermove', (e) => {
      const p = this.#raioDoPincel || toque === e.pointerId ? this.#apontar(e) : null;
      this.#modo.pincel.value.set(...(p ?? ([0, 0, 0] as const)), p ? this.#raioDoPincel : 0);
      if (this.#raioDoPincel) this.#mudou = true;
      if (toque === e.pointerId) this.aoTocar?.('meio', p);
    }, opcoes);
    const soltar = (fase: 'fim' | 'cancelado') => (e: PointerEvent) => {
      if (toque !== e.pointerId) return;
      toque = null;
      this.#controles.enabled = true;
      this.aoTocar?.(fase, this.#apontar(e));
    };
    tela.addEventListener('pointerup', soltar('fim'), opcoes);
    tela.addEventListener('pointercancel', soltar('cancelado'), opcoes);
    tela.addEventListener('pointerleave', () => { this.#modo.pincel.value.w = 0; this.#mudou = true; }, opcoes);
  }

  #quadro(agora: number): void {
    const passou = Math.min(0.1, (agora - this.#ultimo) / 1000);
    this.#ultimo = agora;
    if (this.girando) { this.#planeta.rotation.y += passou * GIRO_POR_SEGUNDO; this.#mudou = true; }
    this.#controles.update();
    this.#medir(agora);
    if (!this.#mudou) return;
    this.#mudou = false;
    if (this.#mapaMudou) { this.#enviarMapa(this.#mapa!); this.#mapaMudou = false; }
    // Com tudo iluminado, a luz vem de cima do ombro de quem olha, para o relevo aparecer.
    const sol = this.#luz.sol.value;
    if (this.#luz.luzTotal.value) sol.set(-0.55, 0.6, 1).normalize().applyQuaternion(this.#camera.quaternion);
    else sol.copy(SOL);
    // De longe os rios afinam; de perto, engrossam.
    this.#rios.escala = THREE.MathUtils.clamp(1.7 / (this.#camera.position.length() - 1), 0.3, 2);
    this.#desenho.render(this.#cena, this.#camera);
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

function criarCeu(): THREE.Points {
  const s = criarSorteio('ceu', 'estrelas');
  const total = 2500;
  const lugar = new Float32Array(total * 3), cor = new Float32Array(total * 3);
  for (let k = 0; k < total; k++) {
    const y = s.entre(-1, 1), a = s.entre(0, 2 * Math.PI), r = Math.sqrt(1 - y * y);
    lugar.set([100 * r * Math.cos(a), 100 * y, 100 * r * Math.sin(a)], 3 * k);
    const brilho = 0.12 + 0.88 * s.proximo() ** 5, calor = s.proximo();
    cor.set([brilho * (0.8 + 0.2 * calor), brilho * 0.9, brilho * (1 - 0.2 * calor)], 3 * k);
  }
  const forma = new THREE.BufferGeometry();
  forma.setAttribute('position', new THREE.BufferAttribute(lugar, 3));
  forma.setAttribute('color', new THREE.BufferAttribute(cor, 3));
  return new THREE.Points(forma, new THREE.PointsMaterial({
    size: 1.6, sizeAttenuation: false, vertexColors: true, depthWrite: false,
  }));
}
