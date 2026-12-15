import * as THREE from 'three';
import { criarSorteio } from '../nucleo/sorteio';
import { fragmentoDoCeu, verticeDoCeu } from './sombreadores';

export type Ceu = THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
/** Tamanho dos pontos, em pixels da tela. */
const TAMANHO = 1.6;

/**
 * Estrelas do fundo. Com `lente`, o céu passa a ter também a segunda imagem de cada estrela, desenhada por `imagemDeDentro`.
 */
export function criarCeu(): Ceu {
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
  return new THREE.Points(forma, new THREE.ShaderMaterial({
    vertexShader: verticeDoCeu, fragmentShader: fragmentoDoCeu, depthWrite: false,
    uniforms: { lente: { value: new THREE.Vector3() }, sombra: { value: 0 }, aspecto: { value: 1 }, imagem: { value: 1 }, tamanho: { value: TAMANHO * Math.min(globalThis.devicePixelRatio ?? 1, 2) } },
  }));
}

/** As imagens de dentro do anel de Einstein: os mesmos pontos, com os mesmos números, do outro lado da lente. */
export function imagemDeDentro(ceu: Ceu): Ceu {
  const u = ceu.material.uniforms, outra = new THREE.Points(ceu.geometry, ceu.material.clone());
  outra.material.uniforms = { ...u, imagem: { value: -1 } };
  outra.visible = false;
  return outra;
}

/** Tamanho dos pontos e proporção da tela. */
export function medirCeu(ceu: Ceu, aspecto: number, pixels: number): void {
  ceu.material.uniforms.aspecto!.value = aspecto;
  ceu.material.uniforms.tamanho!.value = TAMANHO * pixels;
}
