import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ORBITA } from '../nucleo/constantes';
import type { Continentes } from '../nucleo/continentes';
import { corDaEstrela, type DadosDaEstrela } from '../nucleo/estrela';
import { celulaDaDirecao, GRADE_MEDIA } from '../nucleo/grade';
import { NUMEROS_POR_ASTRO, type Desfecho, type Trecho } from '../nucleo/gravidade';
import type { EstadoDaAgua } from '../nucleo/mundo';
import { anoDe, anomalia, GM_DO_SOL, pontoDaOrbita, trajetoDe, type Astro, type Ponto, type Trajeto } from '../nucleo/orbitas';
import { criarCeu } from './ceu';
import { fragmentoDaCoroa, fragmentoDaEstrela, fragmentoDaOrbita, fragmentoDoAstro, verticeDaEstrela, verticeDaOrbita, verticeDoAstro, verticeDoHalo } from './sombreadores';

/** Raio do desenho na tela, e distância mínima da primeira órbita na escala ajustada. */
const RAIO_DA_CENA = 10, PRIMEIRA_ORBITA = 2.1;
/** Na escala ajustada, as distâncias crescem no máximo com esta potência, para os de fora não espremerem os de dentro. */
const POTENCIA_MAXIMA = 0.75;
const PONTOS_DA_ORBITA = 360, ALCANCE_DA_COROA = 2.4;
/** Acima disto, em voltas por segundo, o olho não acompanha: o planeta aparece mais lento do que é. */
export const VOLTAS_VISIVEIS = 1.2;
/** Giro mais rápido em torno do eixo, em voltas por segundo. */
const GIRO_VISIVEL = 0.4;
const FOLGA_DO_CLIQUE = 5, ALVO_DO_CLIQUE = 16;
const DURACAO = { resumo: 5, final: 9, clarao: 0.9 };
const LARGURA_DO_MAPA = 128;

export interface AstroNaTela extends Astro {
  agua: EstadoDaAgua;
  /** Temperatura média, em °C. */
  media: number;
  /** Em horas. */
  giro: number;
  eixo: number;
  travado: boolean;
}

export interface SistemaNaTela { estrela: DadosDaEstrela; massaDaEstrela: number; astros: readonly AstroNaTela[] }
export interface Etiqueta { id: string; x: number; y: number; visivel: boolean }

interface Corpo3D {
  astro: AstroNaTela;
  bola: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  linha: THREE.LineLoop<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Volta mostrada, de 0 a 1 a partir do periastro. Só difere da real quando ela é rápida demais. */
  fase: number;
  lugar: Ponto;
}

interface Filme { desfecho: Desfecho; corpos: (Corpo3D | undefined)[]; inicio: number; pulou: boolean; terminar(): void }

/** A estrela e as órbitas. Só lê o que recebe: quem muda o sistema é a `Sessao`. */
export class VistaDoSistema {
  /** Tempo das órbitas, em anos. */
  anos = 0;
  /** Em dias por segundo. */
  velocidade = 10;
  andando = true;
  aoEscolher: ((id: string | null) => void) | undefined;
  /** Chamado a cada quadro que muda. */
  aoPosicionar: ((etiquetas: readonly Etiqueta[]) => void) | undefined;
  /** Anos passados desde o começo do filme. */
  aoPassarFilme: ((anos: number) => void) | undefined;

  #desenho: THREE.WebGLRenderer;
  #cena = new THREE.Scene();
  /** Tudo, menos o céu. Anda ao contrário do astro seguido, para ele ficar no centro sem perder precisão. */
  #tudo = new THREE.Group();
  #camera = new THREE.PerspectiveCamera(36, 1, 0.05, 600);
  #controles: OrbitControls;
  #ceu = criarCeu();
  #estrela: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  #coroa: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  #clarao: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  #zona = new THREE.Group();
  #comZona = true;
  #esfera = new THREE.SphereGeometry(1, 48, 32);
  #corpos = new Map<string, Corpo3D>();
  #mapas = new Map<string, THREE.DataTexture>();
  #semMapa = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat);
  #sistema: SistemaNaTela | null = null;
  #real = false;
  #escala = { maior: 1, potencia: 1 };
  #escolhido: string | null = null;
  #filme: Filme | null = null;
  #margemDireita = 0;
  #observador: ResizeObserver;
  #encerrar = new AbortController();
  #mudou = true;
  #ultimo = 0;

  /** `miniatura`: imagem pequena, que anda mas não recebe cliques. */
  constructor(tela: HTMLCanvasElement, miniatura = false) {

    this.#desenho = new THREE.WebGLRenderer({ canvas: tela, antialias: true, powerPreference: 'high-performance' });
    this.#desenho.setPixelRatio(Math.min(devicePixelRatio, 2));
    const cor = { value: new THREE.Vector3(1, 1, 1) };
    const coroa = (raio: number) => new THREE.ShaderMaterial({
      vertexShader: verticeDoHalo, fragmentShader: fragmentoDaCoroa, uniforms: { cor, raio: { value: raio }, alcance: { value: ALCANCE_DA_COROA } },
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.#estrela = new THREE.Mesh(this.#esfera, new THREE.ShaderMaterial({ vertexShader: verticeDaEstrela, fragmentShader: fragmentoDaEstrela, uniforms: { cor } }));
    this.#coroa = new THREE.Mesh(new THREE.SphereGeometry(ALCANCE_DA_COROA, 64, 32), coroa(1));
    this.#clarao = new THREE.Mesh(this.#coroa.geometry, coroa(0.2));
    this.#clarao.material.uniforms.cor = { value: new THREE.Vector3(1, 0.75, 0.45) };
    this.#clarao.material.depthTest = false;
    this.#clarao.visible = false;
    this.#semMapa.needsUpdate = true;
    this.#tudo.add(this.#zona, this.#estrela, this.#coroa, this.#clarao);
    this.#ceu.renderOrder = -1;
    this.#cena.add(this.#ceu, this.#tudo);

    this.#camera.position.set(0, 13, 21);
    this.#controles = new OrbitControls(this.#camera, tela);
    this.#controles.enableDamping = true;
    this.#controles.enablePan = false;
    this.#controles.enabled = !miniatura;
    this.#controles.addEventListener('change', () => { this.#mudou = true; });
    this.#limitarCamera();
    if (!miniatura) this.#ouvir(tela);
    this.#observador = new ResizeObserver(() => this.#ajustar());
    this.#observador.observe(tela);
    this.#ajustar();
    this.#desenho.setAnimationLoop((t) => this.#quadro(t));
  }

  mostrar(s: SistemaNaTela): void {
    this.#sistema = s;
    for (const [id, c] of this.#corpos) if (!s.astros.some((a) => a.id === id)) {
      this.#tudo.remove(c.bola, c.linha);
      c.bola.material.dispose(); c.linha.geometry.dispose(); c.linha.material.dispose();
      this.#corpos.delete(id);
    }
    (this.#estrela.material.uniforms.cor!.value as THREE.Vector3).set(...corDaEstrela(s.estrela.temperatura));
    for (const astro of s.astros) {
      let c = this.#corpos.get(astro.id);
      if (!c) this.#corpos.set(astro.id, (c = this.#criarCorpo(astro)));
      c.astro = astro;
      const u = c.bola.material.uniforms;
      u.estado!.value = ['liquida', 'gelo', 'vapor'].indexOf(astro.agua);
      u.media!.value = astro.media;
    }
    this.#medir();
  }

  /** Nulo mostra só mar, gelo ou rocha. */
  mostrarContinentes(id: string, continentes: Continentes | null): void {
    this.#mapas.get(id)?.dispose();
    this.#mapas.delete(id);
    if (continentes) {
      const L = LARGURA_DO_MAPA, A = L / 2, dados = new Uint8Array(L * A);
      for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) {
        const lat = ((y + 0.5) / A - 0.5) * Math.PI, lon = ((x + 0.5) / L) * 2 * Math.PI - Math.PI;
        dados[y * L + x] = continentes[celulaDaDirecao(GRADE_MEDIA, Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon))] ? 255 : 0;
      }
      const mapa = new THREE.DataTexture(dados, L, A, THREE.RedFormat);
      mapa.wrapS = THREE.RepeatWrapping;
      mapa.magFilter = mapa.minFilter = THREE.LinearFilter;
      mapa.needsUpdate = true;
      this.#mapas.set(id, mapa);
    }
    const c = this.#corpos.get(id);
    if (c) this.#vestir(c);
    this.#mudou = true;
  }

  set real(sim: boolean) {
    if (sim === this.#real) return;
    this.#real = sim;
    this.#medir();
    this.#enquadrar();
  }
  set comZona(sim: boolean) { this.#comZona = sim; this.#mudou = true; }
  /** Na escala real, a câmera vai até o planeta escolhido e o acompanha. */
  set escolhido(id: string | null) {
    if (id === this.#escolhido) return;
    this.#escolhido = id;
    this.#mudou = true;
    if (this.#real) this.#enquadrar();
  }
  /** Largura coberta por um painel à direita. O sistema fica no centro do que sobra. */
  set margemDireita(pixels: number) { this.#margemDireita = pixels; this.#ajustar(); }
  /** Algum planeta dá voltas rápidas demais para ver. */
  get rapidoDemais(): boolean {
    return !!this.#sistema?.astros.some((a) => this.velocidade / 365.25 / anoDe(a.distancia, this.#sistema!.massaDaEstrela) > VOLTAS_VISIVEIS);
  }

  /** Mostra o que a gravidade fez: a história toda, acelerada, e depois os últimos momentos. Termina sozinho ou com `pular`. */
  passar(desfecho: Desfecho): Promise<void> {
    this.pular();
    return new Promise((terminar) => {
      this.#filme = { desfecho, corpos: desfecho.ids.map((id) => this.#corpos.get(id)), inicio: performance.now(), pulou: false, terminar };
    });
  }
  pular(): void { if (this.#filme) { this.#filme.pulou = true; this.#acabarFilme(); } }

  destruir(): void {
    this.pular();
    this.#desenho.setAnimationLoop(null);
    this.#observador.disconnect();
    this.#encerrar.abort();
    this.#controles.dispose();
    this.#cena.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    for (const m of [...this.#mapas.values(), this.#semMapa]) m.dispose();
    this.#desenho.dispose();
    // O navegador limita quantas telas 3D existem ao mesmo tempo.
    this.#desenho.forceContextLoss();
  }

  #criarCorpo(astro: AstroNaTela): Corpo3D {
    const bola = new THREE.Mesh(this.#esfera, new THREE.ShaderMaterial({
      vertexShader: verticeDoAstro, fragmentShader: fragmentoDoAstro,
      uniforms: {
        cor: this.#estrela.material.uniforms.cor!, estrela: { value: new THREE.Vector3() }, estado: { value: 0 }, media: { value: 15 },
        mapa: { value: this.#semMapa }, comMapa: { value: false },
      },
    }));
    bola.rotation.order = 'ZYX';
    const forma = new THREE.BufferGeometry();
    forma.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * PONTOS_DA_ORBITA), 3));
    forma.setAttribute('parte', new THREE.BufferAttribute(Float32Array.from({ length: PONTOS_DA_ORBITA }, (_, k) => k / PONTOS_DA_ORBITA), 1));
    const linha = new THREE.LineLoop(forma, new THREE.ShaderMaterial({
      vertexShader: verticeDaOrbita, fragmentShader: fragmentoDaOrbita, uniforms: { atual: { value: 0 }, destaque: { value: 0 } }, transparent: true, depthWrite: false,
    }));
    bola.frustumCulled = linha.frustumCulled = false;
    const c: Corpo3D = { astro, bola, linha, fase: 0, lugar: [0, 0, 0] };
    this.#tudo.add(bola, linha);
    this.#vestir(c);
    return c;
  }
  #vestir(c: Corpo3D): void {
    const mapa = this.#mapas.get(c.astro.id), u = c.bola.material.uniforms;
    u.mapa!.value = mapa ?? this.#semMapa;
    u.comMapa!.value = !!mapa;
  }

  /** Distância da estrela na tela. Na escala ajustada, quem está longe se aproxima, mas a ordem e as folgas continuam. */
  #naTela(r: number): number {
    const { maior, potencia } = this.#escala;
    return RAIO_DA_CENA * (r / maior) ** potencia;
  }
  #ponto([x, y, z]: Ponto): Ponto {
    const r = Math.hypot(x, y, z), f = r ? this.#naTela(r) / r : 0;
    return [x * f, z * f, -y * f]; // no 3D, o alto é o eixo y
  }

  /** Refaz a escala, os tamanhos, as linhas e a zona habitável. */
  #medir(): void {
    const s = this.#sistema;
    if (!s) return;
    this.#mudou = true;
    const { zona } = s.estrela, pertos = s.astros.map((a) => a.distancia * (1 - a.excentricidade)), longes = s.astros.map((a) => a.distancia * (1 + a.excentricidade));
    const maior = Math.max(zona.otimistaExterna, ...longes), menor = Math.min(zona.otimistaInterna, ...pertos);
    this.#escala = { maior, potencia: this.#real ? 1 : Math.min(POTENCIA_MAXIMA, Math.log(RAIO_DA_CENA / PRIMEIRA_ORBITA) / Math.log(maior / menor)) };
    const raio = this.#real ? this.#naTela(ORBITA.raioDoSol * s.estrela.raio) : 0.85 * THREE.MathUtils.clamp(0.8 * s.estrela.raio ** 0.3, 0.4, 1.05);
    this.#estrela.scale.setScalar(raio);
    this.#coroa.scale.setScalar(raio);
    this.#coroa.material.uniforms.raio!.value = raio;
    this.#coroa.material.uniforms.alcance!.value = raio * ALCANCE_DA_COROA;
    for (const c of this.#corpos.values()) {
      c.bola.scale.setScalar(this.#real ? this.#naTela(ORBITA.raioDaTerra * c.astro.raio) : THREE.MathUtils.clamp(0.17 * c.astro.raio ** 0.7, 0.09, 0.42));
      this.#tracar(c, c.astro);
    }
    for (const anel of this.#zona.children as THREE.Mesh[]) { anel.geometry.dispose(); (anel.material as THREE.Material).dispose(); }
    this.#zona.clear();
    for (const [a, b, cor, opacidade] of [
      [zona.otimistaInterna, zona.interna, 0xe5b454, 0.07], [zona.interna, zona.externa, 0x4fc97a, 0.1], [zona.externa, zona.otimistaExterna, 0xe5b454, 0.07],
    ] as const) {
      const anel = new THREE.Mesh(new THREE.RingGeometry(this.#naTela(a), this.#naTela(b), 160),
        new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: opacidade, side: THREE.DoubleSide, depthWrite: false }));
      anel.rotation.x = -Math.PI / 2;
      anel.renderOrder = -1;
      this.#zona.add(anel);
    }
    this.#limitarCamera();
  }

  #tracar(c: Corpo3D, t: Trajeto): void {
    c.linha.visible = t.distancia > 0 && t.excentricidade < 1;
    if (!c.linha.visible) return;
    const pontos = c.linha.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < PONTOS_DA_ORBITA; k++) pontos.setXYZ(k, ...this.#ponto(pontoDaOrbita(t, (2 * Math.PI * k) / PONTOS_DA_ORBITA)));
    pontos.needsUpdate = true;
  }

  /** O astro que fica no centro. */
  get #seguido(): Corpo3D | undefined { return this.#real && this.#escolhido && !this.#filme ? this.#corpos.get(this.#escolhido) : undefined; }

  #limitarCamera(): void {
    const c = this.#seguido, raio = c ? c.bola.scale.x : this.#estrela.scale.x;
    this.#controles.minDistance = 3.5 * raio;
    this.#controles.maxDistance = 60;
  }
  /** Volta a ver o sistema inteiro, ou chega perto do planeta escolhido na escala real. */
  #enquadrar(): void {
    this.#limitarCamera();
    const c = this.#seguido, longe = c ? 9 * c.bola.scale.x : 25;
    this.#camera.position.setLength(1).multiplyScalar(longe);
    this.#controles.update();
    this.#mudou = true;
  }

  #ajustar(): void {
    const { clientWidth: largura, clientHeight: altura } = this.#desenho.domElement;
    if (!largura || !altura) return;
    this.#desenho.setSize(largura, altura, false);
    this.#camera.aspect = largura / altura;
    this.#camera.setViewOffset(largura, altura, this.#margemDireita / 2, 0, largura, altura);
    this.#mudou = true;
  }

  #quadro(agora: number): void {
    const passou = Math.min(0.1, (agora - this.#ultimo) / 1000);
    this.#ultimo = agora;
    this.#controles.update();
    if (this.#filme) { this.#passarFilme(performance.now()); this.#mudou = true; }
    else if (this.andando && this.#sistema) { this.anos += (passou * this.velocidade) / 365.25; this.#mudou = true; }
    if (!this.#mudou || !this.#sistema) return;
    this.#mudou = false;
    const { massaDaEstrela } = this.#sistema;
    if (!this.#filme) for (const c of this.#corpos.values()) {
      const ano = anoDe(c.astro.distancia, massaDaEstrela);
      c.fase = this.andando && this.velocidade / 365.25 / ano > VOLTAS_VISIVEIS ? (c.fase + passou * VOLTAS_VISIVEIS) % 1 : (c.astro.posicao / 360 + this.anos / ano) % 1;
      const E = anomalia(2 * Math.PI * c.fase, c.astro.excentricidade);
      this.#colocar(c, pontoDaOrbita(c.astro, E), E);
      this.#girar(c, passou, this.andando);
    }
    this.#desenhar();
  }

  #colocar(c: Corpo3D, p: Ponto, E: number): void {
    c.lugar = p;
    c.bola.position.set(...this.#ponto(p));
    c.linha.material.uniforms.atual!.value = THREE.MathUtils.euclideanModulo(E / (2 * Math.PI), 1);
    c.linha.material.uniforms.destaque!.value = c.astro.id === this.#escolhido ? 1 : 0;
  }

  #girar(c: Corpo3D, passou: number, anda: boolean): void {
    const { rotation, position } = c.bola;
    if (c.astro.travado) { rotation.set(0, Math.atan2(position.z, -position.x), 0); return; } // o lado 0° olha para a estrela
    rotation.z = THREE.MathUtils.degToRad(-c.astro.eixo);
    if (anda) rotation.y += passou * 2 * Math.PI * Math.min(GIRO_VISIVEL, (this.velocidade * 24) / c.astro.giro);
  }

  #desenhar(): void {
    const camera = this.#camera, seguido = this.#seguido;
    // De perto, o plano da zona cortaria o planeta.
    this.#zona.visible = this.#comZona && !seguido;
    this.#tudo.position.set(0, 0, 0);
    if (seguido) this.#tudo.position.copy(seguido.bola.position).negate();
    const longe = camera.position.length();
    camera.near = Math.max(1e-9, longe * 0.01);
    camera.far = 600;
    camera.updateProjectionMatrix();
    this.#ceu.position.copy(camera.position);
    for (const c of this.#corpos.values()) (c.bola.material.uniforms.estrela!.value as THREE.Vector3).copy(this.#tudo.position);
    this.#desenho.render(this.#cena, camera);
    this.aoPosicionar?.([...this.#corpos.values()].map((c) => ({ id: c.astro.id, ...this.#projetar(c.bola) })));
  }

  /** Onde o astro aparece, em pixels. */
  #projetar(bola: THREE.Mesh): { x: number; y: number; visivel: boolean } {
    const { clientWidth: L, clientHeight: A } = this.#desenho.domElement, p = bola.getWorldPosition(new THREE.Vector3()), v = p.clone().project(this.#camera);
    const raio = (bola.scale.x / Math.max(1e-12, p.distanceTo(this.#camera.position))) * (A / 2 / Math.tan(THREE.MathUtils.degToRad(this.#camera.fov / 2)));
    return { x: ((v.x + 1) / 2) * L, y: ((1 - v.y) / 2) * A + raio + 4, visivel: bola.visible && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 };
  }

  #ouvir(tela: HTMLCanvasElement): void {
    const opcoes = { signal: this.#encerrar.signal };
    let de: { x: number; y: number } | null = null;
    tela.addEventListener('pointerdown', (e) => { de = e.button === 0 ? { x: e.clientX, y: e.clientY } : null; }, opcoes);
    tela.addEventListener('pointerup', (e) => {
      if (!de || this.#filme || Math.hypot(e.clientX - de.x, e.clientY - de.y) > FOLGA_DO_CLIQUE) return;
      const r = tela.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 2 - 1, y = 1 - ((e.clientY - r.top) / r.height) * 2;
      const mira = new THREE.Raycaster();
      mira.setFromCamera(new THREE.Vector2(x, y), this.#camera);
      let achado: string | null = null, menor = Infinity;
      for (const c of this.#corpos.values()) {
        const p = c.bola.getWorldPosition(new THREE.Vector3()), longe = p.distanceTo(this.#camera.position);
        const porPixel = (2 * longe * Math.tan(THREE.MathUtils.degToRad(this.#camera.fov / 2))) / r.height;
        const d = (mira.ray.distanceToPoint(p) - c.bola.scale.x) / porPixel;
        if (d < ALVO_DO_CLIQUE && d < menor) { menor = d; achado = c.astro.id; }
      }
      this.aoEscolher?.(achado);
    }, opcoes);
  }

  #passarFilme(agora: number): void {
    const f = this.#filme!, t = (agora - f.inicio) / 1000, { resumo, final, tipo } = f.desfecho, massa = this.#sistema!.massaDaEstrela;
    // Sem acontecimento, não há últimos momentos para mostrar. Uma história curta cabe inteira no final.
    const curto = resumo.anos.at(-1)! <= final.anos.at(-1)! - final.anos[0]!, abertura = curto ? 0 : DURACAO.resumo;
    const duraFinal = tipo === 'estavel' ? 0 : DURACAO.final;
    if (t < abertura) {
      const x = (t / abertura) * (resumo.anos.length - 1), q = Math.floor(x);
      f.corpos.forEach((c, i) => {
        if (!c) return;
        const m = lerQuadro(resumo, q, i, f.corpos.length), orbita = trajetoDe(m, GM_DO_SOL * massa);
        this.#tracar(c, orbita);
        if (!c.linha.visible) { this.#colocar(c, m.p, 0); return; }
        c.fase = (c.fase + VOLTAS_VISIVEIS / 60) % 1;
        const E = anomalia(2 * Math.PI * c.fase, orbita.excentricidade);
        this.#colocar(c, pontoDaOrbita(orbita, E), E);
      });
      this.aoPassarFilme?.(resumo.anos[q]!);
      return;
    }
    const u = duraFinal ? (t - abertura) / duraFinal : 2;
    if (u < 1) {
      // Vai ficando mais lento perto do fim.
      const a = final.anos[0]!, b = final.anos.at(-1)!, anos = b - (b - a) * (1 - u) ** 1.6;
      let q = final.anos.findIndex((v) => v > anos) - 1;
      if (q < 0) q = final.anos.length - 2;
      f.corpos.forEach((c, i) => {
        if (!c) return;
        const m = entreQuadros(final, q, i, f.corpos.length, anos), orbita = trajetoDe(m, GM_DO_SOL * massa);
        this.#tracar(c, orbita);
        this.#colocar(c, m.p, anomalia((orbita.posicao * Math.PI) / 180, Math.min(0.99, orbita.excentricidade)));
      });
      this.aoPassarFilme?.(anos);
      return;
    }
    const quem = f.corpos[f.desfecho.ids.indexOf(f.desfecho.envolvidos[0]!)], v = (t - abertura - duraFinal) / DURACAO.clarao;
    if (!quem || tipo === 'fuga' || tipo === 'estavel' || v >= 1) { this.#acabarFilme(); return; }
    const raio = (tipo === 'colisao' ? 5 * quem.bola.scale.x : 1.6 * this.#estrela.scale.x) * (0.3 + v);
    this.#clarao.visible = true;
    this.#clarao.position.copy(quem.bola.position);
    this.#clarao.scale.setScalar(raio);
    this.#clarao.material.uniforms.raio!.value = raio * 0.25 * (1 - v);
    this.#clarao.material.uniforms.alcance!.value = raio * ALCANCE_DA_COROA;
    (this.#clarao.material.uniforms.cor!.value as THREE.Vector3).set(1, 0.75, 0.45).multiplyScalar(1.3 * (1 - v) ** 0.7);
  }

  #acabarFilme(): void {
    const f = this.#filme;
    if (!f) return;
    this.#filme = null;
    this.#clarao.visible = false;
    for (const c of this.#corpos.values()) this.#tracar(c, c.astro);
    this.#mudou = true;
    f.terminar();
  }
}

function lerQuadro({ estados }: Trecho, quadro: number, astro: number, total: number): { p: Ponto; v: Ponto } {
  const k = (quadro * total + astro) * NUMEROS_POR_ASTRO;
  return { p: [estados[k]!, estados[k + 1]!, estados[k + 2]!], v: [estados[k + 3]!, estados[k + 4]!, estados[k + 5]!] };
}

/** Posição e velocidade entre dois quadros, por uma curva que respeita a velocidade nos dois. */
function entreQuadros(t: Trecho, quadro: number, astro: number, total: number, anos: number): { p: Ponto; v: Ponto } {
  const a = lerQuadro(t, quadro, astro, total), b = lerQuadro(t, quadro + 1, astro, total), h = t.anos[quadro + 1]! - t.anos[quadro]!;
  const u = h ? THREE.MathUtils.clamp((anos - t.anos[quadro]!) / h, 0, 1) : 0, w = 1 - u;
  const p = a.p.map((x, k) => (1 + 2 * u) * w * w * x + u * w * w * h * a.v[k]! + u * u * (3 - 2 * u) * b.p[k]! - u * u * w * h * b.v[k]!) as Ponto;
  return { p, v: a.v.map((x, k) => x + (b.v[k]! - x) * u) as Ponto };
}
