/**
 * Sistemas com 2 ou 3 estrelas: onde cada uma está, a luz que chega a um planeta e as órbitas estáveis.
 * A segunda estrela (B) gira em volta da primeira (A), e a terceira (C), em volta do par. Um planeta gira em volta
 * de uma estrela, do par ou das três. Distâncias em UA, massas em massas do Sol, tempo em anos.
 */
import { ESTRELAS as X, ORBITA as O, ZONA } from './constantes';
import { limitar } from './esfera';
import { calcularEstrela, estrelasDe, limiteDeLuz, type Companheira, type DadosDaEstrela, type Estrela } from './estrela';
import { avaliarOrbitas, girar, posicaoEm, type Astro, type Ponto, type Problema } from './orbitas';

/** Em volta de quem um astro gira. Sem nada, é a primeira estrela. */
export type Hospedeiro = 'A' | 'B' | 'C' | 'AB' | 'ABC';
export const LETRAS = ['A', 'B', 'C'] as const;

export const hospedeiroDe = (q: { readonly em?: Hospedeiro }): Hospedeiro => q.em ?? 'A';
/** Números das estrelas de um hospedeiro: 0 é a primeira. */
export const estrelasDoHospedeiro = (em: Hospedeiro): number[] => [...em].map((l) => 'ABC'.indexOf(l));
export const quantasEstrelas = (e: Estrela): number => 1 + (e.companheiras?.length ?? 0);

/** Hospedeiros que existem com as estrelas do sistema, na ordem da lista. */
export function hospedeiros(e: Estrela): Hospedeiro[] {
  const n = quantasEstrelas(e);
  return n === 1 ? ['A'] : n === 2 ? ['A', 'B', 'AB'] : ['A', 'B', 'AB', 'C', 'ABC'];
}
/** O hospedeiro vale neste sistema? */
export const existe = (e: Estrela, em: Hospedeiro): boolean => hospedeiros(e).includes(em);

/** Cada estrela com os dados dela. */
export interface Membro { estrela: Estrela; dados: DadosDaEstrela }
export function membrosDe(e: Estrela, primeira?: DadosDaEstrela): Membro[] {
  return estrelasDe(e).map((estrela, i) => ({ estrela, dados: i === 0 && primeira ? primeira : calcularEstrela(estrela) }));
}

export const massaDoHospedeiro = (e: Estrela, em: Hospedeiro): number => {
  const m = estrelasDe(e).map((q) => q.massa);
  return estrelasDoHospedeiro(em).reduce((s, i) => s + (m[i] ?? 0), 0);
};

/** Posição de cada estrela em volta do centro de massa do sistema. */
export function lugaresDasEstrelas(e: Estrela, anos: number): Ponto[] {
  const [b, c] = e.companheiras ?? [];
  if (!b) return [[0, 0, 0]];
  const [mA, mB, mC] = estrelasDe(e).map((q) => q.massa) as [number, number, number?];
  const par = mA + mB, r = posicaoEm(b, par, anos);
  const A = r.map((v) => (-mB / par) * v) as Ponto, B = r.map((v) => (mA / par) * v) as Ponto;
  if (!c) return [A, B];
  const total = par + mC!, fora = posicaoEm(c, total, anos), recuo = fora.map((v) => (-mC! / total) * v) as Ponto;
  const somar = (p: Ponto): Ponto => [p[0] + recuo[0], p[1] + recuo[1], p[2] + recuo[2]];
  return [somar(A), somar(B), fora.map((v) => (par / total) * v) as Ponto];
}

/** Centro de massa das estrelas de um hospedeiro, em volta do centro do sistema. */
export function centroDoHospedeiro(e: Estrela, em: Hospedeiro, anos: number, lugares = lugaresDasEstrelas(e, anos)): Ponto {
  const m = estrelasDe(e).map((q) => q.massa), quem = estrelasDoHospedeiro(em), total = quem.reduce((s, i) => s + m[i]!, 0);
  const p: Ponto = [0, 0, 0];
  for (const i of quem) for (let k = 0; k < 3; k++) p[k]! += (m[i]! * lugares[i]![k]!) / total;
  return p;
}

/** Os dois lados de cada par: o de dentro (A e B) e o de fora (o par e C). */
interface Nivel { orbita: Companheira; dentro: number[]; fora: number[] }
function niveis(e: Estrela): Nivel[] {
  const [b, c] = e.companheiras ?? [];
  return [...(b ? [{ orbita: b, dentro: [0], fora: [1] }] : []), ...(c ? [{ orbita: c, dentro: [0, 1], fora: [2] }] : [])];
}

/** Holman e Wiegert (1999): até onde um planeta fica em volta de uma estrela do par, em parte da distância entre elas. */
export function limiteEmUma(mu: number, e: number): number {
  const [a, b, c, d, f, g] = X.emUma;
  return Math.max(0, a + b * mu + c * e + d * mu * e + f * e * e + g * mu * e * e);
}
/** A partir de onde um planeta fica em volta do par, em parte da distância entre as duas. */
export function limiteEmVolta(mu: number, e: number): number {
  const [a, b, c, d, f, g, h] = X.emVolta;
  return a + b * e + c * e * e + d * mu + f * e * mu + g * mu * mu + h * e * e * mu * mu;
}

/**
 * Faixa de distâncias estáveis em volta de um hospedeiro: fora do par que ele forma e dentro do alcance das estrelas
 * de fora. Sem companheiras, é de 0 ao infinito.
 */
export function faixaDoHospedeiro(e: Estrela, em: Hospedeiro): [number, number] {
  const m = estrelasDe(e).map((q) => q.massa), soma = (l: number[]) => l.reduce((s, i) => s + m[i]!, 0), quem = estrelasDoHospedeiro(em);
  let menor = 0, maior = Infinity;
  for (const { orbita: o, dentro, fora } of niveis(e)) {
    const todos = [...dentro, ...fora], dele = quem.filter((i) => todos.includes(i));
    if (!dele.length) continue;
    if (dele.length === todos.length) {
      // Em volta do par inteiro.
      const mu = Math.min(soma(dentro), soma(fora)) / soma(todos);
      menor = Math.max(menor, limiteEmVolta(mu, o.excentricidade) * o.distancia);
    } else {
      // Em volta de um lado: o outro lado atrapalha.
      const lado = dentro.some((i) => dele.includes(i)) ? dentro : fora, outro = lado === dentro ? fora : dentro;
      maior = Math.min(maior, limiteEmUma(soma(outro) / soma(todos), o.excentricidade) * o.distancia);
    }
  }
  return [menor, maior];
}

/** A luz de uma estrela que chega ao planeta, em relação à que a Terra recebe, e os dados dela. */
export interface Luz { dados: DadosDaEstrela; luz: number }

/** Distância média de uma estrela de fora até o hospedeiro, e o alongamento da órbita que os separa. */
function separacao(e: Estrela, em: Hospedeiro, estrela: number): { distancia: number; excentricidade: number } {
  const quem = estrelasDoHospedeiro(em);
  for (const { orbita, dentro, fora } of niveis(e).reverse()) {
    const lado = (l: number[]) => l.includes(estrela) !== quem.some((i) => l.includes(i));
    if (lado(dentro) || lado(fora)) return orbita;
  }
  return { distancia: Infinity, excentricidade: 0 };
}

/**
 * Luz de cada estrela num planeta, na média do ano. As do hospedeiro ficam à distância do planeta; as de fora, à
 * distância do par. Sem companheiras, é a conta de sempre.
 */
export function luzesEm(e: Estrela, em: Hospedeiro, distancia: number, excentricidade: number, membros = membrosDe(e)): Luz[] {
  const quem = estrelasDoHospedeiro(em);
  return membros.map(({ dados }, i) => {
    const longe = quem.includes(i) ? { distancia, excentricidade } : separacao(e, em, i);
    return { dados, luz: dados.luminosidade / longe.distancia ** 2 / Math.sqrt(1 - longe.excentricidade ** 2) };
  });
}

/** Temperatura que representa a luz somada: a média pesada pela luz de cada estrela. Escolha. */
export function corDaLuz(luzes: readonly Luz[]): number {
  const acesas = luzes.filter((l) => l.luz > 0);
  if (acesas.length <= 1) return acesas[0]?.dados.temperatura ?? luzes[0]!.dados.temperatura;
  return acesas.reduce((s, l) => s + l.luz * l.dados.temperatura, 0) / acesas.reduce((s, l) => s + l.luz, 0);
}

type Coeficientes = readonly [number, number, number, number, number];
/**
 * Zona habitável em volta de um hospedeiro: onde a soma das luzes, cada uma dividida pelo limite da cor dela, chega a 1
 * (Kaltenegger e Haghighipour, 2013, eq. 2). As estrelas de fora somam uma luz fixa.
 */
export function zonaDoHospedeiro(e: Estrela, em: Hospedeiro, membros = membrosDe(e)): DadosDaEstrela['zona'] {
  const quem = estrelasDoHospedeiro(em);
  const limite = (c: Coeficientes) => {
    let dentro = 0, fora = 0;
    membros.forEach(({ dados }, i) => {
      if (!dados.luminosidade) return;
      const peso = dados.luminosidade / limiteDeLuz(c, dados.temperatura);
      if (quem.includes(i)) dentro += peso;
      else { const s = separacao(e, em, i); fora += peso / s.distancia ** 2 / Math.sqrt(1 - s.excentricidade ** 2); }
    });
    return fora >= 1 ? 0 : Math.sqrt(dentro / (1 - fora));
  };
  return { otimistaInterna: limite(ZONA.venus), interna: limite(ZONA.estufa), externa: limite(ZONA.maxima), otimistaExterna: limite(ZONA.marte) };
}

/** Raio do lóbulo de Roche da estrela de massa `m` diante da outra, em parte da distância entre elas (Eggleton, 1983). */
export function lobulo(m: number, outra: number): number {
  const q = m / outra, [a, b] = X.lobulo, q3 = Math.cbrt(q);
  return (a * q3 * q3) / (b * q3 * q3 + Math.log(1 + q3));
}

/** Inclinação entre duas órbitas, em graus. */
function entreOrbitas(a: Companheira, b: Companheira): number {
  const normal = (t: Companheira) => {
    const u = girar(t, 1, 0), v = girar(t, 0, 1);
    return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  };
  const p = normal(a), q = normal(b);
  return (Math.acos(limitar(p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!, -1, 1)) * 180) / Math.PI;
}

/** Menor razão entre a órbita de fora e a de dentro para três estrelas ficarem juntas (Mardling e Aarseth, 2001). */
export function razaoDaTripla(e: Estrela): number {
  const [b, c] = e.companheiras ?? [];
  if (!b || !c) return 0;
  const [mA, mB, mC] = estrelasDe(e).map((q) => q.massa) as [number, number, number], ef = c.excentricidade, q = mC / (mA + mB);
  return (X.tripla / (1 - ef)) * (((1 + q) * (1 + ef)) / Math.sqrt(1 - ef)) ** 0.4 * (1 - (X.triplaPorInclinacao * entreOrbitas(b, c)) / 180);
}

/**
 * Problemas entre as estrelas. `tocam`: no ponto mais próximo, uma encosta na outra e elas se juntariam. `tripla`: a
 * terceira está perto demais do par, e uma delas seria expulsa. `trocam` é só aviso: uma estrela passa matéria para a
 * outra, e isso não é calculado. `estrela` é a companheira envolvida: 1 é a segunda, 2 é a terceira.
 */
export type ProblemaDasEstrelas = { tipo: 'tocam' | 'tripla'; nivel: 'grave'; estrela: 1 | 2 } | { tipo: 'trocam'; nivel: 'aviso'; estrela: 1 | 2 };

export function avaliarEstrelas(e: Estrela, membros = membrosDe(e)): ProblemaDasEstrelas[] {
  const saida: ProblemaDasEstrelas[] = [], [b, c] = e.companheiras ?? [];
  if (b) {
    const [A, B] = membros as [Membro, Membro], perto = b.distancia * (1 - b.excentricidade), raio = (m: Membro) => m.dados.raio * O.raioDoSol;
    if (perto < raio(A) + raio(B)) saida.push({ tipo: 'tocam', nivel: 'grave', estrela: 1 });
    else if (raio(A) > lobulo(A.estrela.massa, B.estrela.massa) * perto || raio(B) > lobulo(B.estrela.massa, A.estrela.massa) * perto)
      saida.push({ tipo: 'trocam', nivel: 'aviso', estrela: 1 });
  }
  if (b && c && c.distancia / b.distancia < razaoDaTripla(e)) saida.push({ tipo: 'tripla', nivel: 'grave', estrela: 2 });
  if (b && c && !saida.some((p) => p.estrela === 2)) {
    // Sem o par, a terceira ainda pode encostar em quem está mais perto.
    const C = membros[2]!, maior = Math.max(membros[0]!.dados.raio, membros[1]!.dados.raio) * O.raioDoSol;
    if (c.distancia * (1 - c.excentricidade) - b.distancia * (1 + b.excentricidade) < maior + C.dados.raio * O.raioDoSol)
      saida.push({ tipo: 'tocam', nivel: 'grave', estrela: 2 });
  }
  return saida;
}

/** Menor distância, a partir da atual, em que a companheira deixa de ter problemas graves. Nulo se não houver. */
export function distanciaDaCompanheira(e: Estrela, qual: 1 | 2): number | null {
  const lista = e.companheiras ?? [], c = lista[qual - 1];
  if (!c) return null;
  const com = (distancia: number): Estrela => ({ ...e, companheiras: lista.map((q, i) => (i === qual - 1 ? { ...q, distancia } : q)) });
  const membros = membrosDe(e), grave = (d: number) => avaliarEstrelas(com(d), membros).some((p) => p.nivel === 'grave' && p.estrela === qual);
  for (let d = c.distancia, passo = 0; d <= X.distanciaMaxima; d = c.distancia * 1.01 ** ++passo) {
    const redonda = Number(d.toPrecision(3));
    if (!grave(redonda)) return redonda;
  }
  return null;
}

/** Uma companheira nova: a segunda fica a 30 UA da primeira, e a terceira, bem longe do par. */
export function companheiraNova(e: Estrela): Companheira {
  const n = e.companheiras?.length ?? 0;
  return { tipo: 'estrela', massa: 0.5, distancia: n ? X.terceira : X.segunda, excentricidade: n ? 0.1 : 0.2, periastro: 0, posicao: n ? 200 : 90, plano: 0, no: 0 };
}

/** Novo hospedeiro de um astro depois que uma companheira sai, ou nulo se ele ficou sem estrela. */
export function hospedeiroSemCompanheira(em: Hospedeiro, qual: 1 | 2): Hospedeiro | null {
  const sai = LETRAS[qual]!;
  if (em === sai) return null;
  const resto = [...em].filter((l) => l !== sai).map((l) => (qual === 1 && l === 'C' ? 'B' : l)).join('');
  return (resto || null) as Hospedeiro | null;
}

/** Posição de um astro em volta do hospedeiro, somada à do hospedeiro, em volta do centro do sistema. */
export const somar = (a: Ponto, b: Ponto): Ponto => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** O hospedeiro, se existir no sistema; senão, a primeira estrela. */
export const hospedeiroValido = (e: Estrela, em: Hospedeiro | undefined): Hospedeiro => (em && existe(e, em) ? em : 'A');

const ORDEM_DAS_ERUPCOES = ['fracas', 'medias', 'fortes'] as const;

/**
 * A estrela como um planeta em volta do hospedeiro a vê: brilho somado, cor média pesada pela luz e a zona habitável
 * que conta as estrelas de fora. Sem companheiras, são os dados da primeira estrela.
 */
export function dadosDoHospedeiro(e: Estrela, em: Hospedeiro, membros = membrosDe(e)): DadosDaEstrela {
  const quem = estrelasDoHospedeiro(hospedeiroValido(e, em)).map((i) => membros[i]!.dados);
  if (!e.companheiras?.length) return quem[0]!;
  const luminosidade = quem.reduce((s, d) => s + d.luminosidade, 0), pesar = (f: (d: DadosDaEstrela) => number) =>
    luminosidade ? quem.reduce((s, d) => s + d.luminosidade * f(d), 0) / luminosidade : f(quem[0]!);
  return {
    ...quem[0]!, luminosidade, temperatura: pesar((d) => d.temperatura), raiosX: pesar((d) => d.raiosX),
    raio: Math.max(...quem.map((d) => d.raio)), borda: Math.max(...quem.map((d) => d.borda)), vida: Math.min(...quem.map((d) => d.vida)),
    erupcoes: ORDEM_DAS_ERUPCOES[Math.max(...quem.map((d) => ORDEM_DAS_ERUPCOES.indexOf(d.erupcoes)))]!,
    zona: zonaDoHospedeiro(e, hospedeiroValido(e, em), membros),
  };
}

/** Massa e raio do hospedeiro como a gravidade o vê: as massas somadas e a maior borda, em raios do Sol. */
export function medidasDoHospedeiro(e: Estrela, em: Hospedeiro, membros = membrosDe(e)): [massa: number, raio: number] {
  const quem = estrelasDoHospedeiro(hospedeiroValido(e, em));
  return [quem.reduce((s, i) => s + membros[i]!.estrela.massa, 0), Math.max(...quem.map((i) => membros[i]!.dados.borda))];
}

/**
 * As regras de órbita em cada grupo de planetas com o mesmo hospedeiro, mais a faixa estável dele. Grupos diferentes
 * não se cruzam: a faixa os separa.
 */
export function avaliarComEstrelas(astros: readonly Astro[], e: Estrela, folgado?: boolean, membros = membrosDe(e)): Problema[] {
  const grupos = new Map<Hospedeiro, Astro[]>();
  for (const a of astros) {
    const em = hospedeiroValido(e, a.em);
    grupos.set(em, [...(grupos.get(em) ?? []), a]);
  }
  const saida: Problema[] = [];
  for (const [em, grupo] of grupos) {
    saida.push(...avaliarOrbitas(grupo, ...medidasDoHospedeiro(e, em, membros), folgado ?? grupo.length > 2));
    const [menor, maior] = faixaDoHospedeiro(e, em);
    for (const a of grupo) {
      if (a.distancia * (1 - a.excentricidade) < menor) saida.push({ tipo: 'estrelas', nivel: 'grave', ids: [a.id], lado: 'dentro' });
      else if (a.distancia * (1 + a.excentricidade) > maior) saida.push({ tipo: 'estrelas', nivel: 'grave', ids: [a.id], lado: 'fora' });
    }
  }
  return saida.sort((a, b) => Number(b.nivel === 'grave') - Number(a.nivel === 'grave'));
}
