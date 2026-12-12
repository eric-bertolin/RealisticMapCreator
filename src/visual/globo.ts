import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FACES } from '../nucleo/grade';
import { criarSorteio } from '../nucleo/sorteio';
import {
  fragmentoDoGlobo, fragmentoDoHalo, verticeDoGlobo, verticeDoHalo,
} from './sombreadores';

const RAIO_DA_TERRA_M = 6_371_000;
const RAIO_DO_HALO = 1.06;
const DIVISOES_DA_FACE = 160;
/** Uma volta por minuto, só para a apresentação. */
const GIRO_POR_SEGUNDO = (2 * Math.PI) / 60;

/** Globo giratório. Só lê os dados que recebe; nunca calcula nem altera o planeta. */
export class Globo {
  girando = true;
  /** Recebe os quadros por segundo, uma vez por segundo. */
  aoMedir: ((quadros: number) => void) | undefined;

  #desenho: THREE.WebGLRenderer;
  #cena = new THREE.Scene();
  #camera = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
  #controles: OrbitControls;
  #planeta = new THREE.Group();
  #faces: THREE.ShaderMaterial[];
  #relevo = { value: 0 };
  #celulas = { value: 1 };
  #filtro: THREE.MagnificationTextureFilter;
  #observador: ResizeObserver;
  #margemEsquerda = 0;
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

    const sol = { value: new THREE.Vector3(-0.75, 0.45, 0.9).normalize() };
    const malha = new THREE.PlaneGeometry(1, 1, DIVISOES_DA_FACE, DIVISOES_DA_FACE);
    this.#faces = FACES.map(({ n, u, v }) => new THREE.ShaderMaterial({
      vertexShader: verticeDoGlobo,
      fragmentShader: fragmentoDoGlobo,
      uniforms: {
        altura: { value: null }, celulas: this.#celulas, relevo: this.#relevo, sol,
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
    this.#planeta.visible = false;

    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(RAIO_DO_HALO, 96, 48),
      new THREE.ShaderMaterial({
        vertexShader: verticeDoHalo, fragmentShader: fragmentoDoHalo,
        uniforms: { sol, raio: { value: RAIO_DO_HALO } },
        side: THREE.BackSide, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.#planeta.add(halo);
    this.#cena.add(this.#planeta, criarCeu());

    this.#controles = new OrbitControls(this.#camera, tela);
    this.#controles.enableDamping = true;
    this.#controles.enablePan = false;
    this.#controles.minDistance = 1.35;
    this.#controles.maxDistance = 12;

    this.#observador = new ResizeObserver(() => this.#ajustar(tela));
    this.#observador.observe(tela);
    this.#ajustar(tela);
    // Prepara os programas da placa de vídeo já na abertura, para não travar no primeiro planeta.
    void this.#desenho.compileAsync(this.#cena, this.#camera);
    this.#desenho.setAnimationLoop((t) => this.#quadro(t));
  }

  /** Recebe as 6 faces em sequência, cada uma com (n + 2)² alturas em metros. */
  mostrarRelevo(n: number, alturaComMoldura: Float32Array<ArrayBuffer>): void {
    const m = n + 2;
    this.#celulas.value = n;
    this.#faces.forEach((material, face) => {
      const dados = alturaComMoldura.subarray(face * m * m, (face + 1) * m * m);
      const textura = new THREE.DataTexture(dados, m, m, THREE.RedFormat, THREE.FloatType);
      textura.magFilter = this.#filtro;
      textura.minFilter = this.#filtro;
      textura.needsUpdate = true;
      (material.uniforms.altura!.value as THREE.Texture | null)?.dispose();
      material.uniforms.altura!.value = textura;
    });
    this.#planeta.visible = true;
  }

  /** Quantas vezes o relevo aparece mais alto do que é. */
  set exagero(vezes: number) { this.#relevo.value = vezes / RAIO_DA_TERRA_M; }

  /** Largura coberta por um painel à esquerda. O planeta fica no centro do que sobra. */
  set margemEsquerda(pixels: number) {
    this.#margemEsquerda = pixels;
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
    this.#controles.dispose();
    this.#cena.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    for (const m of this.#faces) (m.uniforms.altura!.value as THREE.Texture | null)?.dispose();
    this.#desenho.dispose();
  }

  #ajustar(tela: HTMLCanvasElement): void {
    const { clientWidth: largura, clientHeight: altura } = tela;
    if (!largura || !altura) return;
    this.#desenho.setSize(largura, altura, false);
    this.#camera.aspect = largura / altura;
    this.#camera.setViewOffset(largura, altura, -this.#margemEsquerda / 2, 0, largura, altura);
  }

  #quadro(agora: number): void {
    const passou = Math.min(0.1, (agora - this.#ultimo) / 1000);
    this.#ultimo = agora;
    if (this.girando) this.#planeta.rotation.y += passou * GIRO_POR_SEGUNDO;
    this.#controles.update();
    this.#desenho.render(this.#cena, this.#camera);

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
