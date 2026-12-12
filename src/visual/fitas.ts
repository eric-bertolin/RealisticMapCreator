import * as THREE from 'three';
import { NUMEROS_POR_TRECHO } from '../nucleo/rios';
import { fragmentoDaFita, verticeDaFita } from './sombreadores';

/** Luz e relevo são os mesmos do globo, por isso vêm de fora. */
export interface LuzComum {
  relevo: { value: number };
  sol: { value: THREE.Vector3 };
  luzTotal: { value: boolean };
}

/** Linhas com largura sobre a superfície do planeta. */
export class Fitas {
  readonly malha: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor(cor: THREE.Vector3, luz: LuzComum, tela: { value: THREE.Vector2 }) {
    this.malha = new THREE.Mesh(this.#forma(new Float32Array(0), () => 0), new THREE.ShaderMaterial({
      vertexShader: verticeDaFita, fragmentShader: fragmentoDaFita,
      uniforms: { ...luz, tela, escala: { value: 1 }, cor: { value: cor } },
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.malha.frustumCulled = false;
    this.malha.renderOrder = 2;
    this.malha.visible = false;
  }

  set escala(vezes: number) { this.malha.material.uniforms.escala!.value = vezes; }

  /** Trechos no formato de `trechosDeRio`. `largura` recebe o último número de cada um. */
  definir(trechos: Float32Array, largura: (valor: number) => number): void {
    this.malha.geometry.dispose();
    this.malha.geometry = this.#forma(trechos, largura);
    this.malha.visible = trechos.length > 0;
  }

  #forma(trechos: Float32Array, largura: (valor: number) => number): THREE.InstancedBufferGeometry {
    const total = trechos.length / NUMEROS_POR_TRECHO;
    const forma = new THREE.InstancedBufferGeometry();
    forma.setAttribute('position', new THREE.BufferAttribute(
      new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    forma.setIndex([0, 1, 2, 0, 2, 3]);
    const dados = new THREE.InstancedInterleavedBuffer(trechos, NUMEROS_POR_TRECHO);
    forma.setAttribute('inicio', new THREE.InterleavedBufferAttribute(dados, 4, 0));
    forma.setAttribute('fim', new THREE.InterleavedBufferAttribute(dados, 4, 4));
    forma.setAttribute('largura', new THREE.InstancedBufferAttribute(
      Float32Array.from({ length: total }, (_, k) => largura(trechos[NUMEROS_POR_TRECHO * k + 8]!)), 1));
    forma.instanceCount = total;
    return forma;
  }
}
