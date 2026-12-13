import * as THREE from 'three';
import { criarSorteio } from '../nucleo/sorteio';

/** Estrelas do fundo. */
export function criarCeu(): THREE.Points {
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
