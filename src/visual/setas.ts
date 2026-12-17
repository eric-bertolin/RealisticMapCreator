import * as THREE from 'three';
import { tamanho, unitario } from '../nucleo/esfera';
import { celulaDaDirecao, type Vetor } from '../nucleo/grade';
import { velocidadeEm, type Giro, type Placas } from '../nucleo/placas';
import { fragmentoDaSeta, verticeDaSeta } from './sombreadores';

/** Posição do mapa plano na tela, a mesma do globo. */
export interface VistaDasSetas {
  plano: { value: boolean };
  vista: { value: THREE.Vector4 };
  desvioDaTela: { value: number };
}

const TOTAL = 320;
const ALTURA = 1.02;

/** Setas espalhadas pelo globo, ou pelo mapa plano, com o rumo e a velocidade de cada placa. */
export class Setas {
  readonly malha: THREE.InstancedMesh<THREE.ShapeGeometry, THREE.ShaderMaterial>;
  readonly #lugares: Vetor[];

  constructor(vista: VistaDasSetas) {
    const s = new THREE.Shape();
    s.moveTo(-0.09, -0.5); s.lineTo(0.09, -0.5); s.lineTo(0.09, 0.1); s.lineTo(0.26, 0.1);
    s.lineTo(0, 0.5); s.lineTo(-0.26, 0.1); s.lineTo(-0.09, 0.1); s.closePath();
    this.malha = new THREE.InstancedMesh(new THREE.ShapeGeometry(s), new THREE.ShaderMaterial({
      vertexShader: verticeDaSeta, fragmentShader: fragmentoDaSeta,
      uniforms: { ...vista, cor: { value: new THREE.Color() }, opacidade: { value: 0.85 } },
      transparent: true, side: THREE.DoubleSide, depthWrite: false,
    }), TOTAL);
    this.malha.frustumCulled = false;
    this.malha.visible = false;
    this.malha.renderOrder = 3;
    // Espiral de Fibonacci: pontos quase igualmente espaçados na esfera.
    this.#lugares = Array.from({ length: TOTAL }, (_, i) => {
      const y = 1 - (2 * i + 1) / TOTAL, r = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5));
      return [r * Math.cos(a), y, r * Math.sin(a)];
    });
  }

  set cor(valor: number) { (this.malha.material.uniforms.cor!.value as THREE.Color).setHex(valor); }

  definir(placas: Placas, giros: readonly Giro[], n: number): void {
    const matriz = new THREE.Matrix4(), lado = new THREE.Vector3(), rumo = new THREE.Vector3(), cima = new THREE.Vector3();
    this.#lugares.forEach((p, i) => {
      const v = velocidadeEm(giros[placas[celulaDaDirecao(n, ...p)]!] ?? [0, 0, 0], p);
      const comprimento = tamanho(v) < 0.05 ? 0 : 0.035 + 0.075 * Math.min(1, tamanho(v) / 10);
      cima.set(...p);
      rumo.set(...unitario(v));
      lado.crossVectors(rumo, cima);
      matriz.makeBasis(
        lado.multiplyScalar(comprimento ? 0.07 : 0), rumo.multiplyScalar(comprimento), cima,
      ).setPosition(p[0] * ALTURA, p[1] * ALTURA, p[2] * ALTURA);
      this.malha.setMatrixAt(i, matriz);
    });
    this.malha.instanceMatrix.needsUpdate = true;
  }
}
