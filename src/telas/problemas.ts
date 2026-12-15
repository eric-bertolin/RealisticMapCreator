import type { Problema } from '../nucleo/orbitas';
import { textos } from '../textos';

/** Texto de um problema de órbita, entre planetas ou entre os satélites de um planeta. */
export function explicarProblema(p: Problema, nome: (id: string) => string): string {
  const t = textos.sistema, [a = '', b = ''] = p.ids as readonly string[];
  if (p.tipo === 'longe' || p.tipo === 'anel' || (p.tipo === 'estrela' && p.centro)) return t.problemasDeSatelite[p.tipo](nome(a), nome(p.centro ?? ''));
  if (p.tipo === 'estrela') return t.problemas.estrela(nome(a));
  if (p.tipo === 'estrelas') return t.problemas[p.lado === 'dentro' ? 'estrelasDentro' : 'estrelasFora'](nome(a));
  return t.problemas[p.tipo](nome(a), nome(b));
}
