import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ORBITA } from '../nucleo/constantes';
import { detalhe, nitidez } from './qualidade';
import type { Continentes } from '../nucleo/continentes';
import { calcularEstrela, corDaEstrela, estrelasDe, type DadosDaEstrela, type Estrela } from '../nucleo/estrela';
import {
  centroDoHospedeiro, dadosDoHospedeiro, estrelasDoHospedeiro, faixaDoHospedeiro, hospedeiroValido, lugaresDasEstrelas, medidasDoHospedeiro, type Hospedeiro,
} from '../nucleo/estrelas';
import { celulaDaDirecao, GRADE_MEDIA } from '../nucleo/grade';
import { NUMEROS_POR_ASTRO, type Desfecho, type Trecho } from '../nucleo/gravidade';
import type { EstadoDaAgua } from '../nucleo/mundo';
import { anoDe, anomalia, GM_DO_SOL, pontoDaOrbita, trajetoDe, type Astro, type Ponto, type Trajeto } from '../nucleo/orbitas';
import type { Aneis } from '../nucleo/astros';
import { inicioDaCauda, trajetoDoCometa, type Cinturao, type Cometa } from '../nucleo/pequenos';
import { criarSorteio } from '../nucleo/sorteio';
import { criarCeu, imagemDeDentro, medirCeu } from './ceu';
import { medirAnel, uniformesDaAparencia, uniformesDoAnel, vestir, type Aparencia } from './corpos';
import {
  fragmentoDaCauda, fragmentoDaCoroa, fragmentoDoCinturao, fragmentoDaEstrela, verticeDaCauda, verticeDoCinturao, fragmentoDaOrbita, fragmentoDoAnel, fragmentoDoAstro, verticeDaEstrela, verticeDaOrbita, verticeDoAnel, verticeDoAstro, verticeDoHalo,
} from './sombreadores';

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
  /** Nulo nos rochosos, que usam o mapa dos continentes. */
  aparencia: Aparencia | null;
  /** Num satélite, o planeta dele: a distância conta a partir dele. */
  centro: string | null;
  aneis: Aneis | null;
}

export interface SistemaNaTela {
  /** A estrela no momento mostrado, com as companheiras. */
  estrela: Estrela; astros: readonly AstroNaTela[];
  cinturoes: readonly Cinturao[]; cometas: readonly Cometa[];
}

/**
 * Um hospedeiro na tela: o que gira em volta dele tem a própria escala, como os satélites em volta do planeta. Com uma
 * estrela só, há um quadro, no centro. Com mais, o de cima tem todas as estrelas, e cada par ou estrela é um quadro dentro dele.
 */
/** Escolha: na escala ajustada, o raio de fora dos anéis vai até esta parte do raio da estrela. */
const ANEL_NA_TELA = 0.7;

interface Quadro3D {
  em: Hospedeiro; pai: Quadro3D | null;
  /** A distância `r` aparece na tela como `raio · (r / maior)^potencia`. */
  maior: number; potencia: number; raio: number;
  /** Lugar real, em UA, em volta do centro de massa das estrelas, e lugar na tela. */
  lugar: Ponto; centro: THREE.Vector3;
  zona: THREE.Group; faixaDaZona: [number, number] | null;
  /** Cor da luz que chega aos planetas dele. */
  cor: { value: THREE.Vector3 };
  massa: number; dados: DadosDaEstrela;
  /** Algo gira em volta dele: planeta, cinturão, cometa ou zona habitável. */
  cheio: boolean;
}
interface Estrela3D {
  bola: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>; coroa: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  cor: { value: THREE.Vector3 }; dados: DadosDaEstrela;
}
/** Quem está dentro de quem, de cima para baixo. */
const ARVORES: Record<number, readonly (readonly [Hospedeiro, Hospedeiro | null])[]> = {
  1: [['A', null]],
  2: [['AB', null], ['A', 'AB'], ['B', 'AB']],
  3: [['ABC', null], ['AB', 'ABC'], ['C', 'ABC'], ['A', 'AB'], ['B', 'AB']],
};
const TIPOS_NA_TELA = { estrela: 0, anaBranca: 1, neutrons: 2, buracoNegro: 3 } as const;
/** Escolha: tamanho dos restos na escala ajustada, que não segue o raio de verdade. */
const TAMANHO_DO_RESTO = { anaBranca: 0.22, neutrons: 0.12, buracoMinimo: 0.25, buracoPorDecada: 0.12, buracoMaximo: 0.6 };
/** Raio da sombra do buraco negro em raios de Schwarzschild (constante `RESTO.sombra`). */
const SOMBRA_EM_RAIOS = 2.598;

interface Cinturao3D { pontos: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>; chave: string; dado: Cinturao }
interface Cometa3D {
  dado: Cometa; nucleo: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  linha: THREE.LineLoop<THREE.BufferGeometry, THREE.ShaderMaterial>; cauda: THREE.Mesh<THREE.ConeGeometry, THREE.ShaderMaterial>; fase: number;
}
/** Escolha: asteroides desenhados, de um cinturão ralo a um muito cheio. */
const PONTOS_DO_CINTURAO = { minimo: 600, porDecada: 700, maximo: 6000 };
const KM_POR_UA = 1.496e8;
export interface Etiqueta { id: string; x: number; y: number; visivel: boolean }

interface Corpo3D {
  astro: AstroNaTela;
  bola: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  linha: THREE.LineLoop<THREE.BufferGeometry, THREE.ShaderMaterial>;
  anel: THREE.Mesh<THREE.RingGeometry, THREE.ShaderMaterial> | null;
  /** Num satélite, quantas vezes a distância real aparece na tela. */
  vezes: number;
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
  #ceuDeDentro = imagemDeDentro(this.#ceu);
  #estrelas: Estrela3D[] = [];
  #coroaGeometria = new THREE.SphereGeometry(ALCANCE_DA_COROA, 64, 32);
  #clarao: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  #zona = new THREE.Group();
  #quadros = new Map<Hospedeiro, Quadro3D>();
  #arvore: readonly (readonly [Hospedeiro, Hospedeiro | null])[] = ARVORES[1]!;
  /** Tempo das estrelas, em anos. Fica mais lento que o das órbitas quando elas girariam rápido demais para ver. */
  #anosDasEstrelas = 0;
  #voltaMaisCurta = Infinity;
  #comZona = true;
  #esfera = new THREE.SphereGeometry(1, 48, 32);
  #corpos = new Map<string, Corpo3D>();
  #cinturoes = new Map<string, Cinturao3D>();
  #cometas = new Map<string, Cometa3D>();
  /** A cauda é um cone aberto com a ponta no núcleo, apontando para baixo. */
  #cone = new THREE.ConeGeometry(1, 1, 24, 1, true).translate(0, -0.5, 0).rotateX(Math.PI);
  #mapas = new Map<string, THREE.DataTexture>();
  #semMapa = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat);
  #sistema: SistemaNaTela | null = null;
  #real = false;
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
    this.#desenho.setPixelRatio(nitidez());
    this.#clarao = new THREE.Mesh(this.#coroaGeometria, coroa({ value: new THREE.Vector3(1, 0.75, 0.45) }, 0.2));
    this.#clarao.material.depthTest = false;
    this.#clarao.visible = false;
    this.#semMapa.needsUpdate = true;
    this.#tudo.add(this.#zona, this.#clarao);
    this.#ceu.renderOrder = this.#ceuDeDentro.renderOrder = -1;
    this.#cena.add(this.#ceu, this.#ceuDeDentro, this.#tudo);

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
      this.#tirarAnel(c);
      this.#corpos.delete(id);
    }
    this.#mostrarEstrelas(s.estrela);
    for (const astro of s.astros) {
      let c = this.#corpos.get(astro.id);
      if (!c) this.#corpos.set(astro.id, (c = this.#criarCorpo(astro)));
      c.astro = astro;
    }
    for (const c of this.#corpos.values()) {
      const astro = c.astro, u = c.bola.material.uniforms;
      u.cor = this.#quadroDe(c).cor;
      u.estado!.value = ['liquida', 'gelo', 'vapor'].indexOf(astro.agua);
      u.media!.value = astro.media;
      vestir(u as unknown as ReturnType<typeof uniformesDaAparencia>, astro.aparencia);
      if (astro.aneis) {
        if (!c.anel) {
          c.anel = new THREE.Mesh(new THREE.RingGeometry(1, 2, 160, 1), new THREE.ShaderMaterial({
            vertexShader: verticeDoAnel, fragmentShader: fragmentoDoAnel, uniforms: { ...uniformesDoAnel(), cor: u.cor },
            transparent: true, depthWrite: false, side: THREE.DoubleSide,
          }));
          c.anel.frustumCulled = false;
          this.#tudo.add(c.anel);
        }
        c.anel.material.uniforms.cor = u.cor;
        c.anel.geometry.dispose();
        c.anel.geometry = new THREE.RingGeometry(astro.aneis.interno, astro.aneis.externo, 160, 1);
        medirAnel(c.anel.material.uniforms as unknown as ReturnType<typeof uniformesDoAnel>, astro.aneis, astro.aparencia?.semente ?? 0);
      } else this.#tirarAnel(c);
    }
    this.#mostrarCinturoes(s.cinturoes);
    this.#mostrarCometas(s.cometas);
    this.#medir();
  }

  /** Uma esfera e uma coroa por estrela, e os quadros dos hospedeiros. */
  #mostrarEstrelas(e: Estrela): void {
    const lista = estrelasDe(e);
    while (this.#estrelas.length > lista.length) {
      const q = this.#estrelas.pop()!;
      this.#tudo.remove(q.bola, q.coroa);
      q.bola.material.dispose(); q.coroa.material.dispose();
    }
    while (this.#estrelas.length < lista.length) {
      const cor = { value: new THREE.Vector3(1, 1, 1) };
      const bola = new THREE.Mesh(this.#esfera, new THREE.ShaderMaterial({ vertexShader: verticeDaEstrela, fragmentShader: fragmentoDaEstrela, uniforms: { cor, tipo: { value: 0 } } }));
      const nova: Estrela3D = { bola, coroa: new THREE.Mesh(this.#coroaGeometria, coroa(cor, 1)), cor, dados: calcularEstrela(lista[this.#estrelas.length]!) };
      this.#tudo.add(bola, nova.coroa);
      this.#estrelas.push(nova);
    }
    lista.forEach((q, i) => {
      const est = this.#estrelas[i]!, d = (est.dados = calcularEstrela(q));
      est.cor.value.set(...corDaEstrela(d.temperatura));
      est.bola.material.uniforms.tipo!.value = TIPOS_NA_TELA[d.tipo];
      // A coroa de um buraco negro é só o anel de luz em volta da sombra.
      est.coroa.material.uniforms.cor = d.tipo === 'buracoNegro' ? { value: new THREE.Vector3(0.45, 0.5, 0.6) } : est.cor;
    });
    this.#arvore = ARVORES[lista.length]!;
    for (const [em, q] of this.#quadros) if (!this.#arvore.some(([h]) => h === em)) {
      this.#zona.remove(q.zona);
      this.#limparZona(q);
      this.#quadros.delete(em);
    }
    for (const [em, pai] of this.#arvore) {
      let q = this.#quadros.get(em);
      if (!q) {
        q = {
          em, pai: null, maior: 1, potencia: 1, raio: RAIO_DA_CENA, lugar: [0, 0, 0], centro: new THREE.Vector3(), zona: new THREE.Group(), faixaDaZona: null,
          cor: { value: new THREE.Vector3(1, 1, 1) }, massa: 1, dados: est0(), cheio: false,
        };
        this.#zona.add(q.zona);
        this.#quadros.set(em, q);
      }
      q.pai = pai ? this.#quadros.get(pai)! : null;
      q.dados = dadosDoHospedeiro(e, em);
      q.massa = medidasDoHospedeiro(e, em)[0];
      // Sem luz (nêutrons e buraco negro), os planetas aparecem com a luz azulada do fundo.
      q.cor.value.set(...corDaEstrela(q.dados.temperatura));
    }
    const voltas = (e.companheiras ?? []).map((c, i) => anoDe(c.distancia, lista.slice(0, i + 2).reduce((soma, q) => soma + q.massa, 0)));
    this.#voltaMaisCurta = Math.min(Infinity, ...voltas);
    this.#moverQuadros();
    function est0(): DadosDaEstrela { return calcularEstrela(lista[0]!); }
  }

  /** O quadro em que um astro aparece: o do hospedeiro dele, ou o do planeta dele. */
  #quadroDe(c: { astro: AstroNaTela }): Quadro3D {
    const a = c.astro.centro ? this.#corpos.get(c.astro.centro)?.astro ?? c.astro : c.astro;
    return this.#quadroEm(a.em);
  }
  #quadroEm(em: Hospedeiro | undefined): Quadro3D {
    return this.#quadros.get(hospedeiroValido(this.#sistema!.estrela, em))!;
  }

  #limparZona(q: Quadro3D): void {
    for (const anel of q.zona.children as THREE.Mesh[]) { anel.geometry.dispose(); (anel.material as THREE.Material).dispose(); }
    q.zona.clear();
  }

  /** Põe os centros dos quadros e as estrelas no lugar, no tempo das estrelas. */
  #moverQuadros(): void {
    const s = this.#sistema;
    if (!s) return;
    const e = s.estrela, sozinha = !e.companheiras?.length, lugares = sozinha ? [] : lugaresDasEstrelas(e, this.#anosDasEstrelas);
    for (const [em] of this.#arvore) {
      const q = this.#quadros.get(em)!;
      q.lugar = sozinha ? [0, 0, 0] : centroDoHospedeiro(e, em, this.#anosDasEstrelas, lugares);
      if (!q.pai) q.centro.set(0, 0, 0);
      else q.centro.copy(q.pai.centro).add(new THREE.Vector3(...this.#pontoEm(q.pai, [q.lugar[0] - q.pai.lugar[0], q.lugar[1] - q.pai.lugar[1], q.lugar[2] - q.pai.lugar[2]])));
      q.zona.position.copy(q.centro);
    }
    this.#estrelas.forEach((est, i) => {
      const q = this.#quadros.get('ABC'[i] as Hospedeiro) ?? this.#quadros.get('A')!;
      est.bola.position.copy(q.centro);
      est.coroa.position.copy(q.centro);
    });
  }

  #mostrarCinturoes(lista: readonly Cinturao[]): void {
    for (const [id, c] of this.#cinturoes) if (!lista.some((q) => q.id === id)) {
      this.#tudo.remove(c.pontos);
      c.pontos.geometry.dispose(); c.pontos.material.dispose();
      this.#cinturoes.delete(id);
    }
    for (const dado of lista) {
      const chave = JSON.stringify(dado);
      let c = this.#cinturoes.get(dado.id);
      if (c?.chave === chave) continue;
      if (!c) {
        const material = new THREE.ShaderMaterial({
          vertexShader: verticeDoCinturao, fragmentShader: fragmentoDoCinturao, transparent: true, depthWrite: false,
          uniforms: {
            anos: { value: 0 }, massaDaEstrela: { value: 1 }, maior: { value: 1 }, potencia: { value: 1 }, raioDaCena: { value: RAIO_DA_CENA },
            tamanho: { value: 40 }, destaque: { value: 0 }, brilho: { value: 0.8 },
          },
        });
        c = { pontos: new THREE.Points(new THREE.BufferGeometry(), material), chave: '', dado };
        c.pontos.frustumCulled = false;
        this.#tudo.add(c.pontos);
        this.#cinturoes.set(dado.id, c);
      }
      c.pontos.geometry.dispose();
      c.pontos.geometry = geometriaDoCinturao(dado);
      c.pontos.material.uniforms.brilho!.value = THREE.MathUtils.clamp(0.45 + 0.12 * Math.log10(dado.massa / 1e-5), 0.3, 0.95);
      c.chave = chave;
      c.dado = dado;
    }
  }

  #mostrarCometas(lista: readonly Cometa[]): void {
    for (const [id, c] of this.#cometas) if (!lista.some((q) => q.id === id)) {
      this.#tudo.remove(c.nucleo, c.linha, c.cauda);
      c.nucleo.material.dispose(); c.linha.geometry.dispose(); c.linha.material.dispose(); c.cauda.material.dispose();
      this.#cometas.delete(id);
    }
    for (const dado of lista) {
      let c = this.#cometas.get(dado.id);
      if (!c) {
        const forma = new THREE.BufferGeometry();
        forma.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * PONTOS_DA_ORBITA), 3));
        forma.setAttribute('parte', new THREE.BufferAttribute(Float32Array.from({ length: PONTOS_DA_ORBITA }, (_, k) => k / PONTOS_DA_ORBITA), 1));
        c = {
          dado, fase: 0,
          nucleo: new THREE.Mesh(this.#esfera, new THREE.MeshBasicMaterial({ color: 0xb9c2cc })),
          linha: new THREE.LineLoop(forma, new THREE.ShaderMaterial({
            vertexShader: verticeDaOrbita, fragmentShader: fragmentoDaOrbita, uniforms: { atual: { value: 0 }, destaque: { value: 0 } }, transparent: true, depthWrite: false,
          })),
          cauda: new THREE.Mesh(this.#cone, new THREE.ShaderMaterial({
            vertexShader: verticeDaCauda, fragmentShader: fragmentoDaCauda, uniforms: { forca: { value: 0 }, cor: { value: new THREE.Vector3(0.75, 0.88, 1) } },
            transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
          })),
        };
        c.linha.material.uniforms.destaque!.value = 0;
        c.nucleo.frustumCulled = c.linha.frustumCulled = c.cauda.frustumCulled = false;
        this.#tudo.add(c.linha, c.cauda, c.nucleo);
        this.#cometas.set(dado.id, c);
      }
      c.dado = dado;
    }
  }

  #tirarAnel(c: Corpo3D): void {
    if (!c.anel) return;
    this.#tudo.remove(c.anel);
    c.anel.geometry.dispose(); c.anel.material.dispose();
    c.anel = null;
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
    return !!this.#sistema?.astros.some((a) => !a.centro && this.velocidade / 365.25 / anoDe(a.distancia, this.#quadroEm(a.em).massa) > VOLTAS_VISIVEIS);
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
        cor: { value: new THREE.Vector3(1, 1, 1) }, estrela: { value: new THREE.Vector3() }, estado: { value: 0 }, media: { value: 15 },
        mapa: { value: this.#semMapa }, comMapa: { value: false }, ...uniformesDaAparencia(),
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
    const c: Corpo3D = { astro, bola, linha, anel: null, vezes: 1, fase: 0, lugar: [0, 0, 0] };
    this.#tudo.add(bola, linha);
    this.#vestir(c);
    return c;
  }
  #vestir(c: Corpo3D): void {
    const mapa = this.#mapas.get(c.astro.id), u = c.bola.material.uniforms;
    u.mapa!.value = mapa ?? this.#semMapa;
    u.comMapa!.value = !!mapa;
  }

  /** Distância do centro do quadro na tela. Na escala ajustada, quem está longe se aproxima, mas a ordem e as folgas continuam. */
  #naTelaEm(q: Quadro3D, r: number): number { return q.raio * (r / q.maior) ** q.potencia; }
  /** Ponto em volta do centro do quadro, na tela, sem somar o centro. */
  #pontoEm(q: Quadro3D, [x, y, z]: Ponto): Ponto {
    const r = Math.hypot(x, y, z), f = r ? this.#naTelaEm(q, r) / r : 0;
    return [x * f, z * f, -y * f]; // no 3D, o alto é o eixo y
  }
  /** Ponto em volta do hospedeiro, já no lugar dele na tela. */
  #noQuadro(q: Quadro3D, p: Ponto): THREE.Vector3 { return new THREE.Vector3(...this.#pontoEm(q, p)).add(q.centro); }

  /** Distâncias, mais perto e mais longe, de um quadro filho em volta do centro do pai. */
  #alcanceDoFilho(em: Hospedeiro): [number, number] {
    const e = this.#sistema!.estrela, [b, c] = e.companheiras!, m = estrelasDe(e).map((q) => q.massa);
    const o = em === 'A' || em === 'B' ? b! : c!;
    const parte = em === 'A' ? m[1]! / (m[0]! + m[1]!) : em === 'B' ? m[0]! / (m[0]! + m[1]!)
      : em === 'C' ? (m[0]! + m[1]!) / (m[0]! + m[1]! + m[2]!) : m[2]! / (m[0]! + m[1]! + m[2]!);
    return [o.distancia * parte * (1 - o.excentricidade), o.distancia * parte * (1 + o.excentricidade)];
  }

  /** Escala de cada quadro, de cima para baixo. Com uma estrela, é a escala de antes. */
  #medirQuadros(s: SistemaNaTela): void {
    const e = s.estrela, planetas = s.astros.filter((a) => !a.centro), cinturoes = [...this.#cinturoes.values()].map((c) => c.dado);
    for (const [em, pai] of this.#arvore) {
      const q = this.#quadros.get(em)!, deste = <T extends { em?: Hospedeiro }>(l: readonly T[]) => l.filter((a) => hospedeiroValido(e, a.em) === em);
      const meus = deste(planetas), cints = deste(cinturoes), faixa = faixaDoHospedeiro(e, em), z = q.dados.zona;
      // A zona habitável só aparece onde um planeta poderia ficar.
      const comZona = q.dados.luminosidade > 0 && z.otimistaExterna > faixa[0] && z.otimistaInterna < faixa[1];
      q.faixaDaZona = comZona ? [Math.max(z.otimistaInterna, faixa[0]), Math.min(z.otimistaExterna, faixa[1])] : null;
      const filhos = this.#arvore.filter(([, p]) => p === em).map(([f]) => this.#alcanceDoFilho(f));
      const longes = [...meus.map((a) => a.distancia * (1 + a.excentricidade)), ...cints.map((c) => c.externo), ...filhos.map((f) => f[1]), ...(q.faixaDaZona ? [q.faixaDaZona[1]] : [])];
      const pertos = [...meus.map((a) => a.distancia * (1 - a.excentricidade)), ...cints.map((c) => c.interno), ...filhos.map((f) => f[0]), ...(q.faixaDaZona ? [q.faixaDaZona[0]] : [])];
      q.cheio = meus.length + cints.length > 0 || !!q.faixaDaZona || deste(s.cometas).length > 0;
      q.raio = RAIO_DA_CENA;
      if (q.pai) {
        // Cabe entre a estrela e a vizinha: 40% do caminho até ela, no ponto mais perto.
        const irmao = this.#arvore.find(([h, p]) => p === pai && h !== em)![0];
        q.raio = 0.4 * (this.#naTelaEm(q.pai, this.#alcanceDoFilho(em)[0]) + this.#naTelaEm(q.pai, this.#alcanceDoFilho(irmao)[0]));
      }
      if (this.#real && q.pai) { const topo = this.#quadros.get(this.#arvore[0]![0])!; q.maior = topo.maior; q.potencia = 1; q.raio = RAIO_DA_CENA; continue; }
      if (!longes.length) { q.maior = 1; q.potencia = 1; continue; }
      const maior = Math.max(...longes), menor = Math.max(1e-12, Math.min(...pertos));
      q.maior = maior;
      q.potencia = this.#real ? 1 : Math.min(POTENCIA_MAXIMA, Math.log(RAIO_DA_CENA / PRIMEIRA_ORBITA) / Math.log(maior / menor));
    }
  }

  /** Tamanho de cada estrela. Num quadro de dentro, menor que a distância até a vizinha e que a primeira órbita. */
  #medirEstrelas(): void {
    const topo = this.#quadros.get(this.#arvore[0]![0])!;
    this.#estrelas.forEach((est, i) => {
      const d = est.dados, q = this.#quadros.get('ABC'[i] as Hospedeiro) ?? topo;
      let raio = d.tipo === 'estrela' ? 0.85 * THREE.MathUtils.clamp(0.8 * d.raio ** 0.3, 0.4, 1.05)
        : d.tipo === 'anaBranca' ? TAMANHO_DO_RESTO.anaBranca : d.tipo === 'neutrons' ? TAMANHO_DO_RESTO.neutrons
        : THREE.MathUtils.clamp(TAMANHO_DO_RESTO.buracoMinimo + TAMANHO_DO_RESTO.buracoPorDecada * Math.log10(estrelasDe(this.#sistema!.estrela)[i]!.massa / 3),
          TAMANHO_DO_RESTO.buracoMinimo, TAMANHO_DO_RESTO.buracoMaximo);
      if (q.pai && !this.#real) raio = Math.min(raio, q.cheio ? 0.4 * (PRIMEIRA_ORBITA / RAIO_DA_CENA) * q.raio : 1.1 * q.raio);
      // Na escala real, a sombra do buraco negro tem 2,6 vezes o raio de Schwarzschild.
      if (this.#real) raio = this.#naTelaEm(topo, ORBITA.raioDoSol * (d.tipo === 'buracoNegro' ? d.raio * SOMBRA_EM_RAIOS : d.raio));
      est.bola.scale.setScalar(raio);
      est.coroa.scale.setScalar(raio);
      const u = est.coroa.material.uniforms, alcance = d.tipo === 'buracoNegro' ? 1.25 : d.tipo === 'neutrons' ? 4 : ALCANCE_DA_COROA;
      u.raio!.value = raio;
      u.alcance!.value = raio * alcance;
    });
  }

  /** Refaz a escala, os tamanhos, as linhas e a zona habitável. */
  #medir(): void {
    const s = this.#sistema;
    if (!s) return;
    this.#mudou = true;
    this.#medirQuadros(s);
    this.#moverQuadros();
    this.#medirEstrelas();
    const topo = this.#quadros.get(this.#arvore[0]![0])!, maior = topo.maior;
    const tamanho = (a: AstroNaTela) => (this.#real ? (RAIO_DA_CENA / maior) * ORBITA.raioDaTerra * a.raio
      : a.centro ? THREE.MathUtils.clamp(0.06 * a.raio ** 0.5, 0.025, 0.11) : THREE.MathUtils.clamp(0.17 * a.raio ** 0.7, 0.09, 0.42));
    for (const c of this.#corpos.values()) {
      c.bola.scale.setScalar(tamanho(c.astro));
      // Num quadro de dentro, o planeta não pode ficar maior que o espaço dele.
      const q = this.#quadroDe(c);
      if (q.pai && !this.#real && !c.astro.centro) c.bola.scale.setScalar(Math.min(c.bola.scale.x, 0.25 * (PRIMEIRA_ORBITA / RAIO_DA_CENA) * q.raio));
      // Na escala ajustada, o planeta com anéis encolhe até os anéis ficarem menores que a estrela dele, como na escala real.
      if (c.astro.aneis && !this.#real && !c.astro.centro) {
        const estrela = Math.max(...[...q.em].map((letra) => this.#estrelas['ABC'.indexOf(letra)]?.bola.scale.x ?? 0));
        if (estrela > 0) c.bola.scale.setScalar(Math.min(c.bola.scale.x, (ANEL_NA_TELA * estrela) / c.astro.aneis.externo));
      }
    }
    for (const c of this.#corpos.values()) {
      const pai = c.astro.centro ? this.#corpos.get(c.astro.centro) : undefined;
      if (pai) {
        // Na escala ajustada, cada satélite fica um degrau mais longe que o anterior, fora dos anéis.
        const irmaos = s.astros.filter((a) => a.centro === c.astro.centro).sort((a, b) => a.distancia - b.distancia);
        const raio = pai.bola.scale.x, primeiro = Math.max(2.2, (pai.astro.aneis?.externo ?? 0) + 0.6);
        c.vezes = this.#real ? RAIO_DA_CENA / maior : (raio * (primeiro + 1.1 * irmaos.indexOf(c.astro))) / c.astro.distancia;
        c.bola.scale.setScalar(Math.min(c.bola.scale.x, 0.6 * raio));
      }
      if (c.anel) c.anel.scale.setScalar(c.bola.scale.x);
      this.#tracar(c, c.astro);
    }
    for (const c of this.#cinturoes.values()) {
      const u = c.pontos.material.uniforms, q = this.#quadroEm(c.dado.em);
      u.maior!.value = q.maior; u.potencia!.value = q.potencia; u.massaDaEstrela!.value = q.massa; u.raioDaCena!.value = q.raio;
    }
    for (const c of this.#cometas.values()) {
      const q = this.#quadroEm(c.dado.em);
      c.nucleo.scale.setScalar(this.#real ? (RAIO_DA_CENA / maior) * c.dado.raio / KM_POR_UA : q.pai ? Math.min(0.05, 0.1 * (PRIMEIRA_ORBITA / RAIO_DA_CENA) * q.raio) : 0.05);
      this.#tracarLinha(c.linha, trajetoDoCometa(c.dado), (p) => this.#pontoEm(q, p));
    }
    for (const q of this.#quadros.values()) {
      this.#limparZona(q);
      const f = q.faixaDaZona, z = q.dados.zona;
      if (!f) continue;
      const corte = (a: number, b: number): [number, number] | null => (Math.min(b, f[1]) > Math.max(a, f[0]) ? [Math.max(a, f[0]), Math.min(b, f[1])] : null);
      for (const [a, b, cor, opacidade] of [
        [z.otimistaInterna, z.interna, 0xe5b454, 0.07], [z.interna, z.externa, 0x4fc97a, 0.1], [z.externa, z.otimistaExterna, 0xe5b454, 0.07],
      ] as const) {
        const parte = corte(a, b);
        if (!parte) continue;
        const anel = new THREE.Mesh(new THREE.RingGeometry(this.#naTelaEm(q, parte[0]), this.#naTelaEm(q, parte[1]), 160),
          new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: opacidade, side: THREE.DoubleSide, depthWrite: false }));
        anel.rotation.x = -Math.PI / 2;
        anel.renderOrder = -1;
        q.zona.add(anel);
      }
    }
    this.#limitarCamera();
  }

  #tracar(c: Corpo3D, t: Trajeto): void {
    const q = this.#quadroDe(c);
    this.#tracarLinha(c.linha, t, (p) => (c.astro.centro ? this.#perto(c, p) : this.#pontoEm(q, p)));
  }
  #tracarLinha(linha: THREE.LineLoop<THREE.BufferGeometry, THREE.ShaderMaterial>, t: Trajeto, naTela: (p: Ponto) => Ponto): void {
    linha.visible = t.distancia > 0 && t.excentricidade < 1;
    if (!linha.visible) return;
    const pontos = linha.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < PONTOS_DA_ORBITA; k++) pontos.setXYZ(k, ...naTela(pontoDaOrbita(t, (2 * Math.PI * k) / PONTOS_DA_ORBITA)));
    pontos.needsUpdate = true;
  }
  /** Ponto da órbita de um satélite, a partir do planeta, na tela. */
  #perto(c: Corpo3D, [x, y, z]: Ponto): Ponto { return [x * c.vezes, z * c.vezes, -y * c.vezes]; }

  /** O astro que fica no centro. */
  get #seguido(): Corpo3D | undefined { return this.#real && this.#escolhido && !this.#filme ? this.#corpos.get(this.#escolhido) : undefined; }

  #limitarCamera(): void {
    const c = this.#seguido, raio = c ? c.bola.scale.x : Math.max(0.1, ...this.#estrelas.map((e) => e.bola.scale.x));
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
    if (this.#desenho.getPixelRatio() !== nitidez()) this.#desenho.setPixelRatio(nitidez());
    this.#desenho.setSize(largura, altura, false);
    this.#camera.aspect = largura / altura;
    this.#camera.setViewOffset(largura, altura, this.#margemDireita / 2, 0, largura, altura);
    medirCeu(this.#ceu, largura / altura, this.#desenho.getPixelRatio());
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
    // Estrelas que girariam rápido demais para ver giram mais devagar, sem mudar as órbitas dos planetas.
    if (this.andando && !this.#filme && this.velocidade / 365.25 / this.#voltaMaisCurta > VOLTAS_VISIVEIS) this.#anosDasEstrelas += passou * VOLTAS_VISIVEIS * this.#voltaMaisCurta;
    else if (!this.#filme) this.#anosDasEstrelas = this.anos;
    this.#moverQuadros();
    const andar = (c: Corpo3D, massa: number) => {
      const ano = anoDe(c.astro.distancia, massa);
      c.fase = this.andando && this.velocidade / 365.25 / ano > VOLTAS_VISIVEIS ? (c.fase + passou * VOLTAS_VISIVEIS) % 1 : (c.astro.posicao / 360 + this.anos / ano) % 1;
      return anomalia(2 * Math.PI * c.fase, c.astro.excentricidade);
    };
    // Quem está no filme é posto por ele.
    const noFilme = new Set(this.#filme?.corpos);
    for (const c of this.#corpos.values()) {
      if (c.astro.centro) continue;
      const q = this.#quadroDe(c);
      c.linha.position.copy(q.centro);
      if (noFilme.has(c)) continue;
      const E = andar(c, q.massa);
      this.#colocar(c, pontoDaOrbita(c.astro, E), E);
      this.#girar(c, passou, this.andando);
    }
    // Os satélites acompanham o planeta, também durante o filme dos planetas.
    for (const c of this.#corpos.values()) {
      const pai = c.astro.centro ? this.#corpos.get(c.astro.centro) : undefined;
      if (!pai) continue;
      c.linha.position.copy(pai.bola.position);
      if (noFilme.has(c)) continue;
      const E = andar(c, pai.astro.massa * ORBITA.massaDaTerra);
      this.#colocarSatelite(c, pai, pontoDaOrbita(c.astro, E), E);
      this.#girar(c, passou, this.andando);
    }
    for (const c of this.#corpos.values()) if (c.anel) {
      c.anel.position.copy(c.bola.position);
      c.anel.rotation.set(-Math.PI / 2, 0, 0);
      c.anel.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(-c.astro.eixo));
      const u = c.anel.material.uniforms;
      (u.centro!.value as THREE.Vector3).copy(c.bola.position).add(this.#tudo.position);
      u.raioDoPlaneta!.value = c.bola.scale.x;
    }
    for (const c of this.#cinturoes.values()) {
      const u = c.pontos.material.uniforms;
      u.anos!.value = this.anos;
      u.destaque!.value = c.dado.id === this.#escolhido ? 1 : 0;
      u.tamanho!.value = 0.045 * this.#desenho.domElement.clientHeight * this.#desenho.getPixelRatio();
    }
    for (const c of this.#cinturoes.values()) c.pontos.position.copy(this.#quadroEm(c.dado.em).centro);
    for (const c of this.#cometas.values()) {
      const q = this.#quadroEm(c.dado.em), L = q.dados.luminosidade;
      const t = trajetoDoCometa(c.dado), ano = anoDe(t.distancia, q.massa);
      c.fase = this.andando && this.velocidade / 365.25 / ano > VOLTAS_VISIVEIS ? (c.fase + passou * VOLTAS_VISIVEIS) % 1 : (t.posicao / 360 + this.anos / ano) % 1;
      const E = anomalia(2 * Math.PI * c.fase, t.excentricidade), p = pontoDaOrbita(t, E), r = Math.hypot(...p);
      c.linha.position.copy(q.centro);
      c.nucleo.position.copy(this.#noQuadro(q, p));
      c.linha.material.uniforms.atual!.value = THREE.MathUtils.euclideanModulo(E / (2 * Math.PI), 1);
      c.linha.material.uniforms.destaque!.value = c.dado.id === this.#escolhido ? 1 : 0;
      // A cauda cresce perto da estrela e aponta para longe dela.
      const forca = L > 0 ? THREE.MathUtils.clamp(1 - r / inicioDaCauda(L), 0, 1) ** 0.6 : 0;
      c.cauda.visible = forca > 0;
      if (forca > 0) {
        const longe = c.nucleo.position.clone().sub(q.centro).normalize(), comprimento = 0.6 + 3.6 * forca;
        c.cauda.position.copy(c.nucleo.position);
        c.cauda.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), longe);
        c.cauda.scale.set(0.12 * comprimento, comprimento, 0.12 * comprimento);
        c.cauda.material.uniforms.forca!.value = 0.35 + 0.65 * forca;
      }
    }
    this.#desenhar();
  }

  /** Põe um planeta no ponto `p` da órbita, em volta do hospedeiro dele. */
  #colocar(c: Corpo3D, p: Ponto, E: number): void {
    const q = this.#quadroDe(c);
    c.lugar = [q.lugar[0] + p[0], q.lugar[1] + p[1], q.lugar[2] + p[2]];
    c.bola.position.copy(this.#noQuadro(q, p));
    this.#marcar(c, E);
  }
  /** Põe um satélite no ponto `p` da órbita em volta do planeta dele. */
  #colocarSatelite(c: Corpo3D, pai: Corpo3D, p: Ponto, E: number): void {
    c.lugar = [pai.lugar[0] + p[0], pai.lugar[1] + p[1], pai.lugar[2] + p[2]];
    c.bola.position.copy(pai.bola.position).add(new THREE.Vector3(...this.#perto(c, p)));
    this.#marcar(c, E);
  }
  #marcar(c: Corpo3D, E: number): void {
    c.linha.material.uniforms.atual!.value = THREE.MathUtils.euclideanModulo(E / (2 * Math.PI), 1);
    c.linha.material.uniforms.destaque!.value = c.astro.id === this.#escolhido ? 1 : 0;
  }

  #girar(c: Corpo3D, passou: number, anda: boolean): void {
    const { rotation, position } = c.bola;
    if (c.astro.travado) { // o lado 0° olha para a estrela
      const de = this.#quadroDe(c).centro;
      rotation.set(0, Math.atan2(position.z - de.z, -(position.x - de.x)), 0);
      return;
    }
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
    this.#ceuDeDentro.position.copy(camera.position);
    this.#lente();
    for (const c of this.#corpos.values()) {
      const luz = this.#quadroDe(c).centro;
      (c.bola.material.uniforms.estrela!.value as THREE.Vector3).copy(this.#tudo.position).add(luz);
      if (c.anel) {
        const u = c.anel.material.uniforms;
        (u.estrela!.value as THREE.Vector3).copy(this.#tudo.position).add(luz);
        (u.centro!.value as THREE.Vector3).copy(c.bola.position).add(this.#tudo.position);
      }
    }
    this.#desenho.render(this.#cena, camera);
    // O nome de um satélite só aparece com ele ou o planeta dele escolhido.
    const perto = (a: AstroNaTela) => !a.centro || this.#escolhido === a.id || this.#escolhido === a.centro;
    this.aoPosicionar?.([...[...this.#corpos.values()].map((c) => {
      const p = this.#projetar(c.bola);
      return { id: c.astro.id, ...p, visivel: p.visivel && perto(c.astro) };
    }), ...[...this.#cometas.values()].map((c) => {
      // O nome de um cometa só aparece com ele escolhido.
      const p = this.#projetar(c.nucleo);
      return { id: c.dado.id, ...p, visivel: p.visivel && this.#escolhido === c.dado.id };
    })]);
  }

  /**
   * Lente do buraco negro sobre o céu. O anel de Einstein de uma estrela muito longe tem o ângulo √(2·Rs/D), com Rs o
   * raio de Schwarzschild desenhado (a sombra dividida por 2,6) e D a distância até a câmera.
   */
  #lente(): void {
    const u = this.#ceu.material.uniforms, lente = u.lente!.value as THREE.Vector3;
    const buraco = this.#estrelas.find((e) => e.dados.tipo === 'buracoNegro');
    lente.set(0, 0, 0);
    this.#ceuDeDentro.visible = false;
    if (!buraco) return;
    const p = buraco.bola.getWorldPosition(new THREE.Vector3()), D = p.distanceTo(this.#camera.position), v = p.clone().project(this.#camera);
    if (v.z >= 1 || D <= buraco.bola.scale.x) return;
    const meio = Math.tan(THREE.MathUtils.degToRad(this.#camera.fov / 2)), rs = buraco.bola.scale.x / SOMBRA_EM_RAIOS;
    lente.set(v.x, v.y, Math.sqrt((2 * rs) / D) / meio);
    u.sombra!.value = Math.atan(buraco.bola.scale.x / D) / meio;
    this.#ceuDeDentro.visible = true;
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
      const alvos: [string, THREE.Mesh][] = [...[...this.#corpos.values()].map((c): [string, THREE.Mesh] => [c.astro.id, c.bola]),
        ...[...this.#cometas.values()].map((c): [string, THREE.Mesh] => [c.dado.id, c.nucleo])];
      for (const [id, bola] of alvos) {
        const p = bola.getWorldPosition(new THREE.Vector3()), longe = p.distanceTo(this.#camera.position);
        const porPixel = (2 * longe * Math.tan(THREE.MathUtils.degToRad(this.#camera.fov / 2))) / r.height;
        const d = (mira.ray.distanceToPoint(p) - bola.scale.x) / porPixel;
        if (d < ALVO_DO_CLIQUE && d < menor) { menor = d; achado = id; }
      }
      this.aoEscolher?.(achado);
    }, opcoes);
  }

  #passarFilme(agora: number): void {
    const f = this.#filme!, t = (agora - f.inicio) / 1000, { resumo, final, tipo } = f.desfecho;
    // Num filme de satélites, o centro é o planeta; num de planetas, o hospedeiro deles.
    const pai = f.desfecho.centro ? this.#corpos.get(f.desfecho.centro) : undefined, q = this.#quadroEm(f.desfecho.em);
    const massa = pai ? pai.astro.massa * ORBITA.massaDaTerra : q.massa;
    const colocar = (c: Corpo3D, p: Ponto, E: number) => (pai ? this.#colocarSatelite(c, pai, p, E) : this.#colocar(c, p, E));
    // Sem acontecimento, não há últimos momentos para mostrar. Uma história curta cabe inteira no final.
    const curto = resumo.anos.at(-1)! <= final.anos.at(-1)! - final.anos[0]!, abertura = curto ? 0 : DURACAO.resumo;
    const duraFinal = tipo === 'estavel' ? 0 : DURACAO.final;
    if (t < abertura) {
      const x = (t / abertura) * (resumo.anos.length - 1), q = Math.floor(x);
      f.corpos.forEach((c, i) => {
        if (!c) return;
        const m = lerQuadro(resumo, q, i, f.corpos.length), orbita = trajetoDe(m, GM_DO_SOL * massa);
        this.#tracar(c, orbita);
        if (!c.linha.visible) { colocar(c, m.p, 0); return; }
        c.fase = (c.fase + VOLTAS_VISIVEIS / 60) % 1;
        const E = anomalia(2 * Math.PI * c.fase, orbita.excentricidade);
        colocar(c, pontoDaOrbita(orbita, E), E);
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
        colocar(c, m.p, anomalia((orbita.posicao * Math.PI) / 180, Math.min(0.99, orbita.excentricidade)));
      });
      this.aoPassarFilme?.(anos);
      return;
    }
    const quem = f.corpos[f.desfecho.ids.indexOf(f.desfecho.envolvidos[0]!)], v = (t - abertura - duraFinal) / DURACAO.clarao;
    if (!quem || tipo === 'fuga' || tipo === 'estavel' || v >= 1) { this.#acabarFilme(); return; }
    const estrela = this.#estrelas[estrelasDoHospedeiro(q.em)[0]!] ?? this.#estrelas[0]!;
    const raio = (tipo === 'colisao' ? 5 * quem.bola.scale.x : 1.6 * estrela.bola.scale.x) * (0.3 + v);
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

function coroa(cor: { value: THREE.Vector3 }, raio: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: verticeDoHalo, fragmentShader: fragmentoDaCoroa, uniforms: { cor, raio: { value: raio }, alcance: { value: ALCANCE_DA_COROA } },
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

/** Pontos de um cinturão, sempre os mesmos para o mesmo cinturão. Massa maior, mais pontos. */
function geometriaDoCinturao(c: Cinturao): THREE.BufferGeometry {
  const P = PONTOS_DO_CINTURAO, n = Math.round(detalhe.pontos * THREE.MathUtils.clamp(P.minimo + P.porDecada * Math.log10(c.massa / 1e-6), P.minimo, P.maximo));
  const s = criarSorteio(c.id, 'cinturao'), elementos = new Float32Array(3 * n), angulos = new Float32Array(3 * n), gelado = new Float32Array(n);
  const grau = Math.PI / 180;
  for (let k = 0; k < n; k++) {
    // Mais asteroides no meio da faixa que nas bordas.
    const u = (s.proximo() + s.proximo()) / 2;
    elementos.set([c.interno + (c.externo - c.interno) * u, 0.15 * s.proximo() ** 2, 2 * Math.PI * s.proximo()], 3 * k);
    const desvio = Math.abs(c.espessura * grau * Math.sqrt(-2 * Math.log(1 - s.proximo())) * Math.cos(2 * Math.PI * s.proximo()));
    angulos.set([desvio, 2 * Math.PI * s.proximo(), 2 * Math.PI * s.proximo()], 3 * k);
    gelado[k] = s.proximo() < c.gelo ? 1 : 0;
  }
  const g = new THREE.BufferGeometry();
  // As posições saem do sombreador; o atributo só diz quantos pontos há.
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * n), 3));
  g.setAttribute('elementos', new THREE.BufferAttribute(elementos, 3));
  g.setAttribute('angulos', new THREE.BufferAttribute(angulos, 3));
  g.setAttribute('gelado', new THREE.BufferAttribute(gelado, 1));
  return g;
}
