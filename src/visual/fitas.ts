import * as THREE from 'three';
import { NUMEROS_POR_TRECHO } from '../nucleo/rios';
import { fragmentoDaFita, verticeDaFita } from './sombreadores';

/** Luz e relevo são os mesmos do globo, por isso vêm de fora. */
export interface LuzComum {
  queda: { value: number };
  relevo: { value: number };
  sol: { value: THREE.Vector3 };
  luzTotal: { value: boolean };
}
/** Temperatura de cada mês e posição do mapa plano na tela. */
export interface Vista {
  mensal: { value: THREE.DataArrayTexture | null };
  mes: { value: THREE.Vector3 };
  plano: { value: boolean };
  vista: { value: THREE.Vector4 };
  desvioDaTela: { value: number };
}

/** Linhas com largura sobre a superfície do planeta. */
export class Fitas {
  readonly malha: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  /** Cada trecho mistura `cor` e `outraCor` conforme o tom dele. */
  constructor(
    cor: THREE.Vector3, luz: LuzComum, vista: Vista, tela: { value: THREE.Vector2 }, outraCor = cor, opacidade = 1,
  ) {
    this.malha = new THREE.Mesh(this.#forma(new Float32Array(0), () => 0), new THREE.ShaderMaterial({
      vertexShader: verticeDaFita, fragmentShader: fragmentoDaFita,
      uniforms: {
        ...luz, ...vista, tela, escala: { value: 1 }, cor: { value: cor }, outraCor: { value: outraCor }, opacidade: { value: opacidade },
        congela: { value: false },
      },
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.malha.frustumCulled = false;
    this.malha.renderOrder = 2;
    this.malha.visible = false;
  }

  /** Some onde a água congela no mês escolhido. */
  set congela(sim: boolean) { this.malha.material.uniforms.congela!.value = sim; }
  set escala(vezes: number) { this.malha.material.uniforms.escala!.value = vezes; }

  /** Trechos no formato de `trechosDeRio`. `largura` e `tom` recebem o último número de cada um. */
  definir(trechos: Float32Array, largura: (valor: number) => number, tom: (valor: number) => number = () => 0): void {
    this.malha.geometry.dispose();
    this.malha.geometry = this.#forma(trechos, largura, tom);
    this.malha.visible = trechos.length > 0;
  }

  #forma(trechos: Float32Array, largura: (valor: number) => number, tom: (valor: number) => number = () => 0): THREE.InstancedBufferGeometry {
    const total = trechos.length / NUMEROS_POR_TRECHO;
    const forma = new THREE.InstancedBufferGeometry();
    forma.setAttribute('position', new THREE.BufferAttribute(
      new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    forma.setIndex([0, 1, 2, 0, 2, 3]);
    const dados = new THREE.InstancedInterleavedBuffer(trechos, NUMEROS_POR_TRECHO);
    forma.setAttribute('inicio', new THREE.InterleavedBufferAttribute(dados, 4, 0));
    forma.setAttribute('fim', new THREE.InterleavedBufferAttribute(dados, 4, 4));
    for (const [nome, valor] of [['largura', largura], ['tom', tom]] as const)
      forma.setAttribute(nome, new THREE.InstancedBufferAttribute(
        Float32Array.from({ length: total }, (_, k) => valor(trechos[NUMEROS_POR_TRECHO * k + 8]!)), 1));
    forma.instanceCount = total;
    return forma;
  }
}
