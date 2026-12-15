import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GALAXIA } from '../nucleo/constantes';
import { avaliarLugar, longeDoCentro, type Galaxia, type Lugar } from '../nucleo/galaxia';
import { criarSorteio, type Sorteio } from '../nucleo/sorteio';
import { criarCeu } from './ceu';
import { detalhe as qualidade, nitidez } from './qualidade';
import { fragmentoDaGalaxia, fragmentoDaRegiao, fragmentoDaRevelacao, verticeDaGalaxia, verticeDaRegiao, verticeDaRevelacao } from './sombreadores';
import type { Etiqueta } from './sistema';

/** Raio do desenho de uma galáxia do tamanho da Via Láctea. */
const RAIO_DA_CENA = 10;
const ESTRELAS = 70_000, NUVENS = 2200, POEIRA = 1500;
const FOLGA_DO_CLIQUE = 5, GIRO_POR_SEGUNDO = 0.02;

/** As muito grandes crescem menos na tela, para caber. */
const tamanhoNaTela = (g: Galaxia): number => RAIO_DA_CENA * THREE.MathUtils.clamp((g.raio / GALAXIA.raioDaViaLactea) ** 0.22, 0.6, 1.3);

type Ponto = [number, number, number];
/** Onde fica uma estrela, e de 0 (velha, do centro) a 1 (jovem, dos braços). */
interface Colocada { p: Ponto; jovem: number; luz: number }

/** Número de uma curva em sino, entre −3 e 3. */
const sino = (s: Sorteio): number => Math.sqrt(-2 * Math.log(1 - s.proximo())) * Math.cos(2 * Math.PI * s.proximo());
const limitado = (s: Sorteio): number => Math.max(-3, Math.min(3, sino(s)));

/** Raio sorteado em um disco cuja luz cai para a borda, até 1. */
function raioDoDisco(s: Sorteio, escala: number): number {
  for (;;) { const r = -escala * Math.log((1 - s.proximo()) * (1 - s.proximo())); if (r < 1) return r; }
}

function bojo(s: Sorteio, tamanho: number, achatado: number): Colocada {
  const r = tamanho * Math.abs(limitado(s)) ** 1.6 * 0.42, y = s.entre(-1, 1), a = s.entre(0, 2 * Math.PI), q = Math.sqrt(1 - y * y);
  return { p: [r * q * Math.cos(a), r * y * achatado, r * q * Math.sin(a)], jovem: 0, luz: 1 };
}

/** Cada tipo é uma receita para sortear uma estrela, uma nuvem de gás ou uma mancha de poeira. */
function receita(g: Galaxia, s: Sorteio): (o: 'estrela' | 'nuvem' | 'poeira') => Colocada {
  const nucleo = 0.1 + 0.28 * g.nucleo, giro = s.entre(0, 2 * Math.PI);
  if (g.tipo === 'eliptica') return () => {
    const r = 0.03 + (-Math.log(1 - s.proximo() * 0.985) / 4.2) ** (1.5 + 0.8 * g.nucleo), y = s.entre(-1, 1), a = s.entre(0, 2 * Math.PI), q = Math.sqrt(1 - y * y);
    // Alongada no plano e baixa na altura: de bola a disco de futebol americano.
    return { p: [r * q * Math.cos(a), r * y * (1 - 0.65 * g.achatamento), r * q * Math.sin(a) * (1 - 0.35 * g.achatamento)], jovem: Math.min(1, r * 1.4), luz: 1 };
  };
  if (g.tipo === 'irregular') {
    // Grumos de tamanhos diferentes, fora do centro.
    const total = 5 + Math.round(9 * g.desordem);
    const grumos = Array.from({ length: total }, () => {
      const r = Math.sqrt(s.proximo()) * (0.25 + 0.5 * g.desordem), a = s.entre(0, 2 * Math.PI);
      return { x: r * Math.cos(a), z: r * Math.sin(a) * 0.75, raio: s.entre(0.07, 0.26), jovem: s.entre(0.4, 1) };
    });
    const [dx, dz] = [s.entre(-0.18, 0.18) * g.desordem, s.entre(-0.18, 0.18) * g.desordem];
    return (o) => {
      for (;;) {
        const v = s.proximo();
        let c: Colocada;
        if (o === 'estrela' && v < 0.1 + 0.25 * g.nucleo) { c = bojo(s, nucleo * 1.6, 0.5); c.p[0] = c.p[0] * 2 + dx; c.p[2] += dz; }
        else if (v < 0.5 && o === 'estrela') { const r = raioDoDisco(s, 0.24), a = s.entre(0, 2 * Math.PI); c = { p: [r * Math.cos(a), limitado(s) * 0.04, r * Math.sin(a) * 0.75], jovem: 0.55, luz: 0.7 }; }
        else {
          const q = grumos[s.inteiro(0, total - 1)]!;
          c = { p: [q.x + limitado(s) * q.raio * 0.5, limitado(s) * 0.035, q.z + limitado(s) * q.raio * 0.4], jovem: q.jovem, luz: 1 };
        }
        if (Math.hypot(c.p[0], c.p[2]) < 1) return c;
      }
    };
  }
  const espiral = g.tipo === 'espiral', barra = g.barra > 0.05 ? 0.12 + 0.28 * g.barra : 0, comeco = Math.max(barra, nucleo * 0.45);
  const passo = Math.tan(THREE.MathUtils.degToRad(7 + 25 * g.abertura)), bracos = Math.round(g.bracos);
  // Cada braço tem a própria força, e ondula um pouco: braços iguais parecem desenho.
  const manias = Array.from({ length: bracos }, (_, i) => ({ fase: s.entre(-0.16, 0.16), onda: s.entre(0, 6.3), forca: bracos > 2 && i % 2 ? s.entre(0.45, 0.8) : 1 }));
  const noBraco = (r: number, i: number): number => {
    const m = manias[i]!;
    return giro + (2 * Math.PI * i) / bracos + m.fase + Math.log(Math.max(r, comeco) / comeco) / passo + 0.12 * Math.sin(m.onda + 9 * r);
  };
  return (o) => {
    const v = s.proximo();
    if (o === 'estrela') {
      if (v < 0.1 + 0.3 * g.nucleo * (espiral ? 0.7 : 1)) return bojo(s, nucleo, 0.65);
      if (barra && v > 0.9 - 0.06 * g.barra) {
        const x = barra * limitado(s) * 0.5, z = barra * 0.16 * limitado(s) * 0.5;
        return { p: [x * Math.cos(giro) - z * Math.sin(giro), limitado(s) * 0.015, x * Math.sin(giro) + z * Math.cos(giro)], jovem: 0.1, luz: 1 };
      }
    }
    const altura = limitado(s) * (espiral ? 0.011 : 0.022);
    if (!espiral) {
      // Disco liso. A poeira, quando há, fica em anéis finos.
      const r = o === 'estrela' ? raioDoDisco(s, 0.16) : 0.3 + 0.14 * s.inteiro(0, 2) + limitado(s) * 0.012, a = s.entre(0, 2 * Math.PI);
      return { p: [r * Math.cos(a), altura, r * Math.sin(a)], jovem: Math.min(1, 0.3 + r), luz: o === 'nuvem' ? 0.3 : 0.8 };
    }
    if (o === 'estrela' && v < 0.5) {
      const r = raioDoDisco(s, 0.19), a = s.entre(0, 2 * Math.PI);
      return { p: [r * Math.cos(a), altura * 1.6, r * Math.sin(a)], jovem: Math.min(0.75, 0.15 + r), luz: 0.6 };
    }
    for (;;) {
      const i = s.inteiro(0, bracos - 1);
      if (s.proximo() > manias[i]!.forca) continue;
      const r = comeco + (1 - comeco) * (o === 'estrela' ? raioDoDisco(s, 0.23) : s.proximo() ** 1.3 * 0.88);
      // O braço se espalha e se apaga na ponta.
      if (s.proximo() < ((r - 0.6) / 0.4) ** 3) continue;
      const largo = (o === 'estrela' ? 0.014 + 0.036 * r : 0.01 + 0.022 * r) * (s.proximo() < 0.3 ? 2 : 1);
      // A poeira fica no lado de dentro do braço.
      const a = noBraco(r, i), dentro = r - (o === 'poeira' ? 0.015 + 0.025 * r : 0);
      return {
        p: [dentro * Math.cos(a) + largo * limitado(s), altura * (o === 'poeira' ? 0.5 : 1), dentro * Math.sin(a) + largo * limitado(s)],
        jovem: o === 'nuvem' ? 1 : Math.min(1, 0.6 + 0.4 * r), luz: 1,
      };
    }
  };
}

/** Uma camada de pontos. A poeira escurece o que está atrás; as outras somam luz. */
function camada(total: number, escurece: boolean, fazer: () => { p: Ponto; cor: THREE.Color; forca: number; tamanho: number }): THREE.Points {
  const lugar = new Float32Array(3 * total), cor = new Float32Array(4 * total), tamanho = new Float32Array(total);
  for (let k = 0; k < total; k++) {
    const q = fazer();
    lugar.set(q.p, 3 * k);
    cor.set([q.cor.r, q.cor.g, q.cor.b, q.forca], 4 * k);
    tamanho[k] = q.tamanho;
  }
  const forma = new THREE.BufferGeometry();
  forma.setAttribute('position', new THREE.BufferAttribute(lugar, 3));
  forma.setAttribute('cor', new THREE.BufferAttribute(cor, 4));
  forma.setAttribute('tamanho', new THREE.BufferAttribute(tamanho, 1));
  const pontos = new THREE.Points(forma, new THREE.ShaderMaterial({
    vertexShader: verticeDaGalaxia, fragmentShader: fragmentoDaGalaxia, uniforms: { altura: { value: 1000 } }, transparent: true, depthWrite: false, depthTest: false,
    blending: escurece ? THREE.NormalBlending : THREE.AdditiveBlending,
  }));
  pontos.frustumCulled = false;
  return pontos;
}

const ROSA = new THREE.Color('#ff6f91'), BRANCO = new THREE.Color('#ffffff');

/** `detalhe` menor serve para imagens pequenas. */
function montar(g: Galaxia, detalhe = qualidade.pontos): THREE.Group {
  const grupo = new THREE.Group(), s = criarSorteio(g.semente, 'forma'), sortear = receita(g, s);
  const centro = new THREE.Color(g.corDoCentro), disco = new THREE.Color(g.corDoDisco), brilho = 1 / detalhe ** 0.8;
  const pintar = (jovem: number) => centro.clone().lerp(disco, THREE.MathUtils.smoothstep(jovem, 0, 0.85));
  const estrela = () => {
    const { p, jovem, luz } = sortear('estrela'), rara = s.proximo() ** 40;
    return { p, cor: pintar(jovem + 0.25 * (s.proximo() - 0.5)).lerp(BRANCO, 0.15 + 0.4 * rara), forca: brilho * luz * (0.55 + 4 * rara), tamanho: 0.0034 + 0.007 * rara };
  };
  const nuvens = camada(Math.round(NUVENS * detalhe ** 0.5), false, () => {
    const { p, jovem, luz } = s.proximo() < 0.35 ? sortear('estrela') : sortear('nuvem');
    return { p, cor: pintar(jovem), forca: 0.034 * luz * Math.max(0, 1 - Math.hypot(...p)) ** (g.tipo === 'espiral' ? 0.3 : g.tipo === 'eliptica' ? 4 : 1.2), tamanho: s.entre(0.08, 0.22) };
  });
  const brilhoDoCentro = camada(3, false, () => ({ p: [0, 0, 0], cor: centro.clone().lerp(BRANCO, 0.25), forca: g.tipo === 'irregular' ? 0.04 : 0.2 + 0.5 * g.nucleo, tamanho: s.entre(0.15, 0.5) * (0.5 + g.nucleo) }));
  const poeira = camada(g.tipo === 'eliptica' ? 0 : Math.round(POEIRA * g.poeira * detalhe ** 0.5 * (g.tipo === 'lenticular' ? 0.5 : 1)), true, () => {
    const { p } = sortear('poeira');
    return { p, cor: new THREE.Color(0.035, 0.018, 0.012), forca: s.entre(0.12, 0.4), tamanho: s.entre(0.02, 0.07) };
  });
  grupo.add(nuvens, brilhoDoCentro, camada(Math.round(ESTRELAS * detalhe * 0.6), false, estrela), poeira, camada(Math.round(ESTRELAS * detalhe * 0.4), false, estrela));
  // Regiões de gás em que nascem estrelas.
  if (g.tipo === 'espiral' || g.tipo === 'irregular') grupo.add(camada(Math.round(260 * detalhe ** 0.5), false, () => {
    const { p } = sortear('nuvem');
    return { p, cor: ROSA, forca: s.entre(0.3, 1.2), tamanho: s.entre(0.005, 0.016) };
  }));
  grupo.children.forEach((c, i) => { c.renderOrder = i; });
  grupo.scale.setScalar(tamanhoNaTela(g));
  return grupo;
}
function desmontar(grupo: THREE.Object3D): void {
  grupo.traverse((o) => { if (o instanceof THREE.Points || o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
}
const ajustarPontos = (grupo: THREE.Object3D, camera: THREE.PerspectiveCamera, alturaEmPixels: number): void => {
  const altura = alturaEmPixels / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  for (const c of grupo.children as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>[]) c.material.uniforms.altura!.value = altura * grupo.scale.x;
};

/** Soma a luz das partículas com folga e depois a traz para o que a tela mostra, como a revelação de uma foto. Sem isso, o centro vira uma mancha branca. */
class Revelador {
  #alvo = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  #folha = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: verticeDaRevelacao, fragmentShader: fragmentoDaRevelacao, uniforms: { luz: { value: this.#alvo.texture } },
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  #cena = new THREE.Scene();
  constructor() { this.#folha.frustumCulled = false; this.#cena.add(this.#folha); }

  /** Desenha `fundo`, a galáxia por cima e, no fim, `frente`. */
  desenhar(d: THREE.WebGLRenderer, galaxia: THREE.Object3D, camera: THREE.Camera, fundo: THREE.Scene, frente?: THREE.Scene): void {
    const { width, height } = d.domElement;
    if (this.#alvo.width !== width || this.#alvo.height !== height) this.#alvo.setSize(width, height);
    d.autoClear = true;
    d.setRenderTarget(this.#alvo);
    d.render(galaxia, camera);
    d.setRenderTarget(null);
    d.render(fundo, camera);
    d.autoClear = false;
    d.render(this.#cena, camera);
    if (frente) d.render(frente, camera);
  }
  destruir(): void { this.#alvo.dispose(); this.#folha.geometry.dispose(); this.#folha.material.dispose(); }
}

const retratos = new Map<string, string>();
/** Imagens pequenas de galáxias, uma por vez para a tela não travar. Chama `pronto` com cada uma. */
export async function retratar(galaxias: readonly Galaxia[], pronto: (i: number, imagem: string) => void, sinal: AbortSignal): Promise<void> {
  const chaves = galaxias.map((g) => JSON.stringify(g));
  let desenho: THREE.WebGLRenderer | undefined;
  const revelador = new Revelador();
  try {
    for (const [i, g] of galaxias.entries()) {
      let imagem = retratos.get(chaves[i]!);
      if (!imagem) {
        await new Promise((r) => setTimeout(r));
        if (sinal.aborted) return;
        if (!desenho) { desenho = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); desenho.setSize(480, 320, false); }
        const cena = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 1.5, 0.1, 400), grupo = montar(g, 0.5);
        cena.background = new THREE.Color('#04060b');
        camera.position.set(0, 21, 19);
        camera.lookAt(0, 0, 0);
        ajustarPontos(grupo, camera, 320);
        revelador.desenhar(desenho, grupo, camera, cena);
        imagem = desenho.domElement.toDataURL('image/webp', 0.85);
        desmontar(grupo);
        if (retratos.size > 60) retratos.clear();
        retratos.set(chaves[i]!, imagem);
      }
      pronto(i, imagem);
    }
  } finally {
    revelador.destruir();
    desenho?.dispose();
    desenho?.forceContextLoss();
  }
}

export interface Apontado { lugar: Lugar; x: number; y: number }
export interface Marcador { id: string; lugar: Lugar }

/** A galáxia em partículas, com a região habitável e os marcadores. Só lê o que recebe. */
export class VistaDaGalaxia {
  /** Giro lento, só na tela inicial. */
  girando = false;
  aoApontar: ((onde: Apontado | null) => void) | undefined;
  /** Nulo quando o clique cai fora da galáxia. */
  aoEscolher: ((lugar: Lugar | null) => void) | undefined;
  aoPosicionar: ((etiquetas: readonly Etiqueta[]) => void) | undefined;

  #desenho: THREE.WebGLRenderer;
  #fundo = new THREE.Scene();
  #frente = new THREE.Scene();
  #revelador = new Revelador();
  #camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
  #controles: OrbitControls;
  #ceu = criarCeu();
  #grupo: THREE.Group | null = null;
  #galaxia: Galaxia | null = null;
  #regiao: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>;
  #marcadores: readonly Marcador[] = [];
  #margem = 0;
  #observador: ResizeObserver;
  #encerrar = new AbortController();
  #refazer = false;
  #mudou = true;
  #ultimo = 0;

  constructor(tela: HTMLCanvasElement, fixa = false) {
    this.#desenho = new THREE.WebGLRenderer({ canvas: tela, antialias: true, powerPreference: 'high-performance' });
    this.#desenho.setPixelRatio(nitidez());
    const chances = new THREE.DataTexture(new Uint8Array(256), 256, 1, THREE.RedFormat);
    chances.magFilter = chances.minFilter = THREE.LinearFilter;
    this.#regiao = new THREE.Mesh(new THREE.CircleGeometry(GALAXIA.alcance, 128), new THREE.ShaderMaterial({
      vertexShader: verticeDaRegiao, fragmentShader: fragmentoDaRegiao, uniforms: { chances: { value: chances }, alcance: { value: GALAXIA.alcance } },
      transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    }));
    this.#regiao.rotation.x = -Math.PI / 2;
    this.#regiao.visible = false;
    this.#fundo.add(this.#ceu);
    this.#frente.add(this.#regiao);
    this.#camera.position.set(0, 24, 21);
    this.#controles = new OrbitControls(this.#camera, tela);
    Object.assign(this.#controles, { enableDamping: true, enablePan: false, enabled: !fixa, minDistance: 8, maxDistance: 60, maxPolarAngle: 1.45 });
    this.#controles.addEventListener('change', () => { this.#mudou = true; });
    this.#ouvir(tela);
    this.#observador = new ResizeObserver(() => this.#ajustar());
    this.#observador.observe(tela);
    this.#ajustar();
    this.#desenho.setAnimationLoop((t) => this.#quadro(t));
  }

  /** Vários pedidos no mesmo quadro montam a galáxia uma vez só. */
  mostrar(g: Galaxia): void { this.#galaxia = g; this.#refazer = true; }
  set comRegiao(sim: boolean) { this.#regiao.visible = sim; this.#mudou = true; }
  set marcadores(lista: readonly Marcador[]) { this.#marcadores = lista; this.#mudou = true; }
  /** Largura coberta por um painel à direita. A galáxia fica no centro do que sobra. */
  set margem(m: number) { this.#margem = m; this.#ajustar(); }

  destruir(): void {
    this.#desenho.setAnimationLoop(null);
    this.#observador.disconnect();
    this.#encerrar.abort();
    this.#controles.dispose();
    (this.#regiao.material.uniforms.chances!.value as THREE.DataTexture).dispose();
    for (const o of [this.#fundo, this.#frente, this.#grupo]) if (o) desmontar(o);
    this.#revelador.destruir();
    this.#desenho.dispose();
    this.#desenho.forceContextLoss();
  }

  #montar(): void {
    const g = this.#galaxia!;
    const giro = this.#grupo?.rotation.y ?? 0;
    if (this.#grupo) desmontar(this.#grupo);
    this.#grupo = montar(g);
    this.#grupo.rotation.y = giro;
    this.#regiao.scale.setScalar(tamanhoNaTela(g));
    const mapa = this.#regiao.material.uniforms.chances!.value as THREE.DataTexture, dados = mapa.image.data as Uint8Array;
    for (let i = 0; i < 256; i++) dados[i] = Math.round(255 * avaliarLugar(g, (GALAXIA.alcance * (i + 0.5)) / 256).chance);
    mapa.needsUpdate = true;
    this.#ajustar();
  }

  #ajustar(): void {
    const { clientWidth: L, clientHeight: A } = this.#desenho.domElement;
    if (!L || !A) return;
    if (this.#desenho.getPixelRatio() !== nitidez()) this.#desenho.setPixelRatio(nitidez());
    this.#desenho.setSize(L, A, false);
    this.#camera.aspect = L / A;
    this.#camera.setViewOffset(L, A, this.#margem / 2, 0, L, A);
    if (this.#grupo) ajustarPontos(this.#grupo, this.#camera, A * this.#desenho.getPixelRatio());
    this.#mudou = true;
  }

  #quadro(agora: number): void {
    const passou = Math.min(0.1, (agora - this.#ultimo) / 1000);
    this.#ultimo = agora;
    this.#controles.update();
    if (this.#refazer) { this.#refazer = false; this.#montar(); }
    if (this.girando && this.#grupo) { this.#grupo.rotation.y += passou * GIRO_POR_SEGUNDO; this.#mudou = true; }
    if (!this.#mudou || !this.#grupo) return;
    this.#mudou = false;
    this.#ceu.position.copy(this.#camera.position);
    this.#revelador.desenhar(this.#desenho, this.#grupo, this.#camera, this.#fundo, this.#frente);
    const { clientWidth: L, clientHeight: A } = this.#desenho.domElement, t = this.#regiao.scale.x;
    this.aoPosicionar?.(this.#marcadores.map(({ id, lugar }) => {
      const v = new THREE.Vector3(lugar[0] * t, 0, lugar[1] * t).project(this.#camera);
      return { id, x: ((v.x + 1) / 2) * L, y: ((1 - v.y) / 2) * A, visivel: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 };
    }));
  }

  #lugarEm(e: PointerEvent): Lugar | null {
    const r = this.#desenho.domElement.getBoundingClientRect(), mira = new THREE.Raycaster();
    mira.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.#camera);
    const p = mira.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (!p) return null;
    const t = this.#regiao.scale.x, lugar: Lugar = [Number((p.x / t).toFixed(4)), Number((p.z / t).toFixed(4))];
    return longeDoCentro(lugar) <= GALAXIA.alcance ? lugar : null;
  }

  #ouvir(tela: HTMLCanvasElement): void {
    const opcoes = { signal: this.#encerrar.signal };
    let de: { x: number; y: number } | null = null;
    tela.addEventListener('pointerdown', (e) => { de = e.button === 0 ? { x: e.clientX, y: e.clientY } : null; }, opcoes);
    tela.addEventListener('pointermove', (e) => {
      if (!this.aoApontar) return;
      const lugar = e.buttons ? null : this.#lugarEm(e);
      this.aoApontar(lugar && { lugar, x: e.clientX, y: e.clientY });
    }, opcoes);
    tela.addEventListener('pointerleave', () => this.aoApontar?.(null), opcoes);
    tela.addEventListener('pointerup', (e) => {
      if (de && Math.hypot(e.clientX - de.x, e.clientY - de.y) <= FOLGA_DO_CLIQUE) this.aoEscolher?.(this.#lugarEm(e));
      de = null;
    }, opcoes);
  }
}
