/** Programas da placa de vídeo (GLSL) usados no globo. */

import { GELO } from '../nucleo/constantes';
import { FACES } from '../nucleo/grade';
import { INICIO_DOS_FORCADOS, LINHAS_DA_PALETA } from './paletas';

/** Número para o GLSL, sempre com ponto decimal. */
const f = (x: number): string => (Number.isInteger(x) ? x.toFixed(1) : String(x));

const eixos = (nome: string, eixo: 'n' | 'u' | 'v') =>
  `const vec3 ${nome}[6] = vec3[6](${FACES.map((f) => `vec3(${f[eixo].map((x) => x.toFixed(1)).join()})`).join()});`;

const eixosDasFaces = [eixos('EIXO_N', 'n'), eixos('EIXO_U', 'u'), eixos('EIXO_V', 'v')].join('\n');

const projecao = /* glsl */ `
  uniform highp sampler2DArray altura; // uma camada por face: altura e profundidade do lago em metros, com moldura de 1 célula
  uniform float celulas;      // células por lado da face
  uniform float relevo;       // exagero ÷ raio do planeta em metros; 0 durante o desenho
  uniform bool seco;          // sem mares: o fundo aparece
  ${eixosDasFaces}

  vec3 direcao(int face, vec2 p) {
    vec2 a = tan((p * 2.0 - 1.0) * 0.7853981633974483);
    return normalize(EIXO_N[face] + a.x * EIXO_U[face] + a.y * EIXO_V[face]);
  }
  vec2 dadosEm(int face, vec2 p) {
    return texture(altura, vec3((p * celulas + 1.0) / (celulas + 2.0), float(face))).rg;
  }
  vec3 superficie(int face, vec2 p) {
    vec2 d = dadosEm(face, p);
    return direcao(face, p) * (1.0 + max(d.r + d.g, seco ? -20000.0 : 0.0) * relevo);
  }
`;

export const verticeDoGlobo = /* glsl */ `
  ${projecao}
  uniform int faceAtual;
  varying vec2 vFace;
  varying vec3 vMundo;
  void main() {
    vFace = uv;
    vec4 mundo = modelMatrix * vec4(superficie(faceAtual, uv), 1.0);
    vMundo = mundo.xyz;
    gl_Position = projectionMatrix * viewMatrix * mundo;
  }
`;

const ruido = /* glsl */ `
  float sorte(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float ruido(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(sorte(i), sorte(i + vec3(1, 0, 0)), f.x), mix(sorte(i + vec3(0, 1, 0)), sorte(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(sorte(i + vec3(0, 0, 1)), sorte(i + vec3(1, 0, 1)), f.x), mix(sorte(i + vec3(0, 1, 1)), sorte(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float nuvemDeRuido(vec3 p) { return 0.55 * ruido(p) + 0.3 * ruido(p * 2.1) + 0.15 * ruido(p * 4.3); }
`;

const meses = /* glsl */ `
  uniform highp sampler2DArray mensal; // temperatura ao nível do mar, chuva em mm por mês e zona de furacão
  uniform vec3 mes;                    // mês anterior, mês atual e a passagem entre eles; 12 é a média do ano
  vec3 doMes(int face, vec2 p, float qual) {
    return texture(mensal, vec3((p * 128.0 + 1.0) / 130.0, float(face) * 13.0 + qual)).rgb;
  }
`;

/** Face e posição nela (0 a 1) de uma direção. */
const localizacao = /* glsl */ `
  int faceDe(vec3 d) {
    vec3 a = abs(d);
    return a.x >= a.y && a.x >= a.z ? (d.x > 0.0 ? 0 : 1) : a.y >= a.z ? (d.y > 0.0 ? 2 : 3) : (d.z > 0.0 ? 4 : 5);
  }
  vec2 lugarNaFace(int face, vec3 d) {
    return atan(vec2(dot(d, EIXO_U[face]), dot(d, EIXO_V[face])) / dot(d, EIXO_N[face])) / 0.7853981633974483 * 0.5 + 0.5;
  }
`;

/**
 * Cor de um ponto do planeta, igual no globo e no mapa plano. Tem versões:
 * DESENHANDO mostra o desenho em vez do relevo, PREVIA mostra só a temperatura
 * estimada, antes de haver continentes, COM_PLACAS acrescenta as
 * placas e COM_CLIMA usa os dados do clima. Assim, o vídeo só faz as contas do
 * que aparece.
 */
const pintura = /* glsl */ `
  ${projecao}
  uniform highp sampler2DArray desenho; // vermelho: número da placa; verde: terra (1) ou mar (0)
  uniform float celulasDoDesenho;
  uniform float escolhida;        // placa em destaque, ou −1
  uniform bool luzTotal;
  uniform vec4 pincel;            // direção e raio em radianos; raio 0 esconde
  uniform bool retocando;         // o azul do desenho guarda o rastro da pincelada do God Mode
  uniform vec4 marca;             // ponto consultado; o quarto número diz se aparece
  uniform float queda;            // °C a menos por metro de altitude
  #ifdef PREVIA
    uniform float faixas[12];     // °C, do polo sul ao norte ou, com a face travada, da noite ao dia
    uniform bool porDia;
    ${ruido}
  #endif

  #ifdef COM_CLIMA
    const float CLAREZA = 0.64;   // a neve ao sol chega perto do branco sem perder o relevo
    uniform highp sampler2DArray vida, esteril;
    ${meses}
    uniform sampler2D paleta;
    uniform int camada;           // na ordem de CAMADAS
    uniform float comVida;
    // Mapa da aba Recursos: um número por célula, com moldura. Por categoria (rocha, solo) ou contínuo (chance, fertilidade).
    uniform highp sampler2DArray recurso;
    uniform float ladoDoRecurso, linhaDoRecurso;
    uniform bool recursoCategoria, recursoNoMar;
    vec3 daPaleta(float linha, float x) {
      vec3 c = texture(paleta, vec2((clamp(x, 0.0, 1.0) * 255.0 + 0.5) / 256.0, (linha + 0.5) / ${LINHAS_DA_PALETA}.0)).rgb;
      return pow(c, vec3(2.2));
    }
  #endif

  vec3 corDaAltura(float h) {
    vec3 c = mix(vec3(0.10, 0.21, 0.07), vec3(0.21, 0.27, 0.09), smoothstep(0.0, 500.0, h));
    c = mix(c, vec3(0.36, 0.29, 0.15), smoothstep(400.0, 1500.0, h));
    c = mix(c, vec3(0.27, 0.21, 0.16), smoothstep(1500.0, 3200.0, h));
    return mix(c, vec3(0.58, 0.61, 0.66), smoothstep(4200.0, 5600.0, h));
  }
  vec3 corDoMar(float h) {
    vec3 c = mix(vec3(0.045, 0.22, 0.27), vec3(0.012, 0.07, 0.15), smoothstep(0.0, -1200.0, h));
    c = mix(c, vec3(0.007, 0.035, 0.095), smoothstep(-1200.0, -4200.0, h));
    return mix(c, vec3(0.001, 0.006, 0.024), smoothstep(-4200.0, -7500.0, h));
  }
  vec3 corDaPlaca(float numero) {
    vec3 c = 0.5 + 0.5 * cos(6.2831853 * (numero * 0.61803399 + vec3(0.0, 0.33, 0.67)));
    return mix(vec3(0.45), c, 0.75);
  }

  #if defined(DESENHANDO) || defined(COM_PLACAS)
  // Lê as 9 células em volta com pesos suaves. A placa do ponto é a de maior
  // peso, o que arredonda as bordas sem misturar os números. Só podem ganhar a
  // célula do ponto e as três do mesmo canto.
  void lerDesenho(int face, vec2 ponto, out float placa, out float terra, out float folga) {
    vec2 p = ponto * celulasDoDesenho, c = min(floor(p), celulasDoDesenho - 1.0), t = p - c - 0.5;
    vec3 px = vec3(0.5 * (0.5 - t.x) * (0.5 - t.x), 0.75 - t.x * t.x, 0.5 * (0.5 + t.x) * (0.5 + t.x));
    vec3 py = vec3(0.5 * (0.5 - t.y) * (0.5 - t.y), 0.75 - t.y * t.y, 0.5 * (0.5 + t.y) * (0.5 + t.y));
    ivec2 q = ivec2(c);
    #define LER(i, j) texelFetch(desenho, ivec3(q + ivec2(i, j), face), 0).rg
    vec2 a0 = LER(0, 0), a1 = LER(1, 0), a2 = LER(2, 0);
    vec2 b0 = LER(0, 1), b1 = LER(1, 1), b2 = LER(2, 1);
    vec2 c0 = LER(0, 2), c1 = LER(1, 2), c2 = LER(2, 2);
    terra = dot(py, vec3(
      dot(px, vec3(a0.g, a1.g, a2.g)), dot(px, vec3(b0.g, b1.g, b2.g)), dot(px, vec3(c0.g, c1.g, c2.g))));
    vec3 l0 = vec3(a0.r, a1.r, a2.r), l1 = vec3(b0.r, b1.r, b2.r), l2 = vec3(c0.r, c1.r, c2.r);
    float lado = t.x < 0.0 ? b0.r : b2.r, frente = t.y < 0.0 ? a1.r : c1.r;
    float canto = t.x < 0.0 ? (t.y < 0.0 ? a0.r : c0.r) : (t.y < 0.0 ? a2.r : c2.r);
    #define PESO(n) dot(py, vec3(dot(px, vec3(equal(l0, vec3(n)))), dot(px, vec3(equal(l1, vec3(n)))), dot(px, vec3(equal(l2, vec3(n))))))
    float maior = PESO(b1.r), segundo = 0.0;
    placa = b1.r;
    #define TENTAR(n) if (n != placa) { float s = PESO(n); if (s > maior) { segundo = maior; maior = s; placa = n; } else segundo = max(segundo, s); }
    TENTAR(lado)
    TENTAR(frente)
    TENTAR(canto)
    folga = maior - segundo;
    placa = floor(placa * 255.0 + 0.5);
  }
  #endif
  #ifdef COM_CLIMA
  // Número da legenda no mapa de recurso, com as bordas arredondadas como em lerDesenho: pesa as 9 células em volta
  // e fica com o número de maior peso, sem misturar números.
  float lerCategoria(int face, vec2 ponto) {
    vec2 p = ponto * ladoDoRecurso, c = min(floor(p), ladoDoRecurso - 1.0), t = p - c - 0.5;
    vec3 px = vec3(0.5 * (0.5 - t.x) * (0.5 - t.x), 0.75 - t.x * t.x, 0.5 * (0.5 + t.x) * (0.5 + t.x));
    vec3 py = vec3(0.5 * (0.5 - t.y) * (0.5 - t.y), 0.75 - t.y * t.y, 0.5 * (0.5 + t.y) * (0.5 + t.y));
    ivec2 q = ivec2(c);
    #define CAT(i, j) texelFetch(recurso, ivec3(q + ivec2(i, j), face), 0).r
    vec3 l0 = vec3(CAT(0, 0), CAT(1, 0), CAT(2, 0)), l1 = vec3(CAT(0, 1), CAT(1, 1), CAT(2, 1)), l2 = vec3(CAT(0, 2), CAT(1, 2), CAT(2, 2));
    #define PESO_CAT(n) dot(py, vec3(dot(px, vec3(equal(l0, vec3(n)))), dot(px, vec3(equal(l1, vec3(n)))), dot(px, vec3(equal(l2, vec3(n))))))
    float lado = t.x < 0.0 ? l1.x : l1.z, frente = t.y < 0.0 ? l0.y : l2.y;
    float canto = t.x < 0.0 ? (t.y < 0.0 ? l0.x : l2.x) : (t.y < 0.0 ? l0.z : l2.z);
    float numero = l1.y, maior = PESO_CAT(numero);
    #define TENTAR_CAT(n) if (n != numero) { float s = PESO_CAT(n); if (s > maior) { maior = s; numero = n; } }
    TENTAR_CAT(lado)
    TENTAR_CAT(frente)
    TENTAR_CAT(canto)
    return floor(numero * 255.0 + 0.5);
  }
  // Rastro da pincelada, lido com mistura linear entre as 4 células mais perto.
  float lerRastro(int face, vec2 ponto) {
    vec2 b = ponto * celulasDoDesenho + 0.5, i = floor(b), f = b - i;
    ivec2 q = ivec2(i);
    #define RASTRO(x, y) texelFetch(desenho, ivec3(q + ivec2(x, y), face), 0).b
    return mix(mix(RASTRO(0, 0), RASTRO(1, 0), f.x), mix(RASTRO(0, 1), RASTRO(1, 1), f.x), f.y);
  }
  #endif
  /** Pinta o ponto. A normal sai no espaço do planeta. */
  vec3 pintar(int face, vec2 p, out vec3 normal, out float agua) {
    vec3 local = direcao(face, p), cor;
    normal = local;
    agua = 0.0;

    #if defined(DESENHANDO) || defined(COM_PLACAS)
      float placa, terraDesenhada, folga;
      lerDesenho(face, p, placa, terraDesenhada, folga);
    #endif

    #ifdef DESENHANDO
      cor = vec3(0.60, 0.64, 0.68);
      #ifdef COM_PLACAS
        cor = mix(cor, corDaPlaca(placa), 0.5);
      #endif
      float costa = max(fwidth(terraDesenhada), 0.02);
      cor = mix(cor, mix(vec3(0.10, 0.33, 0.09), cor, 0.18), smoothstep(0.5 - costa, 0.5 + costa, terraDesenhada));
      cor *= 0.75;
    #elif defined(PREVIA)
      float x = clamp((asin(clamp(porDia ? local.x : local.y, -1.0, 1.0)) / 3.1415927 + 0.5) * 12.0 - 0.5, 0.0, 10.999);
      float manchas = nuvemDeRuido(local * 5.0);
      float graus = mix(faixas[int(x)], faixas[int(x) + 1], fract(x)) + 8.0 * (manchas - 0.5);
      float gelo = smoothstep(-1.0, -4.0, graus);
      if (seco) cor = mix(vec3(0.34, 0.21, 0.12), vec3(0.15, 0.10, 0.07), smoothstep(0.3, 0.7, manchas));
      else {
        cor = mix(mix(vec3(0.010, 0.060, 0.130), vec3(0.020, 0.110, 0.180), manchas), vec3(0.50, 0.57, 0.63), gelo);
        agua = 1.0 - gelo;
      }
    #else
      vec2 dados = dadosEm(face, p);
      float h = dados.r, d = 0.5 / celulas;
      vec3 tu = superficie(face, p + vec2(d, 0.0)) - superficie(face, p - vec2(d, 0.0));
      vec3 tv = superficie(face, p + vec2(0.0, d)) - superficie(face, p - vec2(0.0, d));
      float margem = max(fwidth(h), 1.0);
      float terra = smoothstep(-0.5 * margem, 0.5 * margem, h);
      float lago = smoothstep(4.0, 30.0, dados.g) * terra;
      normal = normalize(mix(local, normalize(cross(tu, tv)), terra));
      agua = max(1.0 - terra, lago);
      vec3 corDaAgua = mix(corDoMar(h), vec3(0.03, 0.15, 0.24), lago);
      if (seco) {
        // Fundo do mar sem água: rocha escura, mais clara nas partes rasas.
        normal = normalize(cross(tu, tv));
        corDaAgua = mix(vec3(0.25, 0.18, 0.12), vec3(0.09, 0.07, 0.06), smoothstep(-200.0, -5000.0, h));
      }
      #ifdef COM_CLIMA
        vec3 tempo = mix(doMes(face, p, mes.x), doMes(face, p, mes.y), mes.z);
        float noChao = tempo.r - queda * max(h + dados.g, 0.0);
        vec3 lugar = vec3((p * celulas + 1.0) / (celulas + 2.0), float(face));
        if (camada == 1) cor = mix(corDaAltura(h), corDaAgua, agua);
        else if (camada == 2) cor = daPaleta(0.0, noChao / 100.0 + 0.5);
        else if (camada == 3) cor = daPaleta(1.0, sqrt(tempo.g / 500.0));
        else if (camada == 6 || camada == 7) {
          ivec2 q = ivec2(p * celulas) + 1;
          float clima = floor(texelFetch(vida, ivec3(q, face), 0).a * 255.0 + 0.5);
          // O bioma forçado no God Mode fica depois dos climas, na linha dos biomas da paleta.
          float forcado = floor(texelFetch(esteril, ivec3(q, face), 0).a * 255.0 + 0.5);
          if (camada == 7 && forcado < 254.5) clima = ${INICIO_DOS_FORCADOS}.0 + forcado;
          cor = mix(daPaleta(float(camada) - 4.0, clima / 255.0), corDaAgua, agua);
        } else if (camada == 9) {
          if (recursoCategoria) {
            cor = daPaleta(linhaDoRecurso, lerCategoria(face, p) / 255.0);
          } else cor = daPaleta(linhaDoRecurso, texture(recurso, vec3((p * ladoDoRecurso + 1.0) / (ladoDoRecurso + 2.0), float(face))).r);
          // No mar, o fundo fica um pouco mais escuro, para a costa aparecer; sem dado no mar, vale a cor da água.
          cor = recursoNoMar ? cor * mix(0.62, 1.0, terra) : mix(cor, corDaAgua, agua);
        } else {
          vec3 chao = mix(texture(esteril, lugar).rgb, texture(vida, lugar).rgb, comVida);
          cor = chao * chao * CLAREZA;
          // Neve onde faz frio e cai alguma água no ano. A margem dos lagos e do mar congela depois.
          float neve = smoothstep(${f(GELO.neveDe)}, ${f(GELO.neveAte)}, noChao) * smoothstep(${f(GELO.chuvaDe)}, ${f(GELO.chuvaAte)}, doMes(face, p, 12.0).g);
          cor = mix(cor, vec3(0.74, 0.80, 0.87) * CLAREZA, 0.92 * neve);
          cor = mix(cor, corDaAgua, agua);
          float gelo = seco ? 0.0 : smoothstep(${f(GELO.marDe)}, ${f(GELO.marAte)}, noChao) * agua;
          cor = mix(cor, vec3(0.62, 0.71, 0.79) * CLAREZA, 0.9 * gelo);
          agua *= 1.0 - gelo;
          if (camada == 4 || camada == 5) cor = mix(cor, vec3(dot(cor, vec3(0.3, 0.6, 0.1))), 0.55) * 0.55;
          if (camada == 8) cor = mix(cor * 0.7, vec3(0.85, 0.10, 0.22), 0.75 * smoothstep(0.02, mes.y > 11.5 ? 0.5 : 0.9, tempo.b) * (1.0 - terra));
        }
        // Nas camadas que cobrem o mar, uma linha escura marca a costa.
        if (camada == 2 || camada == 3 || (camada == 9 && recursoNoMar)) {
          cor *= 1.0 - 0.65 * (1.0 - smoothstep(0.6, 1.6, abs(h) / margem)) * (1.0 - smoothstep(50.0, 110.0, abs(h)));
          agua = 0.0;
        }
      #else
        cor = mix(corDaAltura(h), corDaAgua, agua);
      #endif
      if (seco) agua = 0.0;
      #ifdef COM_PLACAS
        cor = mix(cor, corDaPlaca(placa) * 0.5, 0.22);
      #endif
    #endif

    #ifdef COM_PLACAS
      if (escolhida >= 0.0) cor *= placa == escolhida ? 1.2 : 0.6;
      float linha = 1.0 - smoothstep(0.0, 1.8 * fwidth(folga) + 0.015, folga);
      #ifdef DESENHANDO
        cor = mix(cor, vec3(0.02, 0.03, 0.05), linha * 0.9);
      #else
        cor = mix(cor, vec3(0.9, 0.25, 0.12), linha * 0.9);
      #endif
    #endif
    #ifdef DESENHANDO
      float ate = acos(clamp(dot(local, pincel.xyz), -1.0, 1.0)) - pincel.w;
      cor = mix(cor, vec3(1.0), step(1e-4, pincel.w) * 0.9 * (1.0 - smoothstep(0.0, 1.6 * fwidth(ate), abs(ate))));
    #elif defined(COM_CLIMA)
      if (retocando) cor = mix(cor, vec3(1.0, 0.78, 0.25), 0.55 * lerRastro(face, p));
      float ate = acos(clamp(dot(local, pincel.xyz), -1.0, 1.0)) - pincel.w;
      cor = mix(cor, vec3(1.0), step(1e-4, pincel.w) * 0.9 * (1.0 - smoothstep(0.0, 1.6 * fwidth(ate), abs(ate))));
      if (marca.w > 0.0) {
        float longe = length(local - marca.xyz);
        float pixels = longe / max(length(vec2(dFdx(longe), dFdy(longe))), 1e-6);
        cor = mix(cor, vec3(0.0), 0.7 * (1.0 - smoothstep(2.0, 3.0, abs(pixels - 9.0))));
        cor = mix(cor, vec3(1.0), 1.0 - smoothstep(1.0, 2.0, abs(pixels - 9.0)));
      }
    #endif
    return cor;
  }
`;

export const fragmentoDoGlobo = /* glsl */ `
  ${pintura}
  uniform int faceAtual;
  uniform vec3 sol, corDaLuz;
  uniform vec4 ceu;               // cor e força do véu do ar
  uniform float aurora;
  uniform mat4 modelMatrix;
  varying vec2 vFace;
  varying vec3 vMundo;
  void main() {
    vec3 normal;
    float agua;
    vec3 cor = pintar(faceAtual, vFace, normal, agua);
    normal = normalize(mat3(modelMatrix) * normal);
    vec3 centro = normalize(mat3(modelMatrix) * direcao(faceAtual, vFace));
    vec3 olho = normalize(cameraPosition - vMundo);

    float dia = luzTotal ? 1.0 : smoothstep(-0.12, 0.2, dot(centro, sol));
    float luz = max(dot(normal, sol), 0.0) * dia;
    if (luzTotal) luz = 0.25 + 0.75 * luz;
    vec3 saida = cor * (vec3(0.012, 0.016, 0.028) + 1.9 * luz * vec3(1.0, 0.97, 0.92) * corDaLuz);
    #ifdef COM_CLIMA
      // Camadas com legenda precisam da cor certa: a luz só sugere o relevo.
      if (camada == 2 || camada == 3 || camada == 6 || camada == 7 || camada == 9) saida = cor * (0.45 + 0.6 * luz);
    #endif

    if (!luzTotal) {
      float brilho = pow(max(dot(normal, normalize(sol + olho)), 0.0), 220.0);
      saida += agua * dia * brilho * 0.16 * vec3(1.0, 0.93, 0.82) * corDaLuz;
      // Auroras em um anel em volta dos polos, só no lado escuro.
      vec3 aqui = direcao(faceAtual, vFace);
      float lon = atan(aqui.z, aqui.x), onda = 0.025 * sin(lon * 7.0 + 2.0 * sin(lon * 3.0));
      float anel = (abs(asin(clamp(aqui.y, -1.0, 1.0))) - 1.16 - onda) / 0.045;
      float noite = 1.0 - smoothstep(-0.3, 0.0, dot(centro, sol));
      saida += aurora * noite * exp(-anel * anel) * (0.7 + 0.3 * sin(lon * 60.0 + 9.0 * sin(lon * 5.0))) * vec3(0.04, 0.42, 0.18);
    }
    // Véu da atmosfera, mais forte na borda do disco.
    float borda = pow(1.0 - max(dot(centro, olho), 0.0), 3.0);
    #ifdef DESENHANDO
      borda *= 0.5;
    #endif
    saida += (luzTotal ? 0.3 : 0.55) * borda * dia * ceu.rgb * ceu.a;

    gl_FragColor = vec4(saida, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Cobre a tela inteira; o fragmento descobre a latitude e a longitude. */
export const verticeDoMapa = /* glsl */ `
  varying vec2 vTela;
  void main() { vTela = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Posição no mapa plano: centro (longitude, latitude) e radianos até a borda da tela, mais o deslocamento do painel. */
const vistaDoMapa = /* glsl */ `
  uniform vec4 vista;             // centro em radianos; tela por radiano, na horizontal e na vertical
  uniform float desvioDaTela;
`;

export const fragmentoDoMapa = /* glsl */ `
  ${pintura}
  ${localizacao}
  ${vistaDoMapa}
  varying vec2 vTela;
  void main() {
    vec2 longe = vec2(vTela.x - desvioDaTela, vTela.y) / vista.zw;
    float lon = vista.x + longe.x, lat = vista.y + longe.y;
    vec3 d = vec3(cos(lat) * cos(lon), sin(lat), -cos(lat) * sin(lon));
    int face = faceDe(d);
    vec2 p = lugarNaFace(face, d);
    vec3 normal;
    float agua;
    vec3 cor = pintar(face, p, normal, agua);
    if (abs(lat) > 1.5707963 || abs(longe.x) > 3.1415927) discard;
    // Luz vinda do noroeste, o costume dos mapas de relevo.
    vec3 leste = vec3(-sin(lon), 0.0, -cos(lon)), norte = cross(d, leste);
    float luz = max(dot(normal, normalize(1.1 * d - 0.7 * leste + 0.7 * norte)), 0.0);
    #if defined(COM_CLIMA) && !defined(DESENHANDO)
      if (camada == 2 || camada == 3 || camada == 6 || camada == 7 || camada == 9) gl_FragColor = vec4(cor * (0.5 + 0.65 * luz), 1.0);
      else gl_FragColor = vec4(cor * (0.3 + 2.0 * luz), 1.0);
    #else
      gl_FragColor = vec4(cor * (0.3 + 2.0 * luz), 1.0);
    #endif
    #include <colorspace_fragment>
  }
`;

/**
 * Fitas sobre a superfície: rios e o traço do lápis. Cada trecho é um
 * retângulo que a placa de vídeo estica entre duas pontas, sempre de frente.
 */
export const verticeDaFita = /* glsl */ `
  ${vistaDoMapa}
  ${eixosDasFaces}
  ${localizacao}
  ${meses}
  uniform bool plano, congela;   // congela: some onde o mês é frio, para os rios
  uniform float queda;
  attribute vec4 inicio, fim;     // direção e altura em metros
  attribute float largura;        // pixels
  attribute float tom;            // mistura entre as duas cores
  varying float vTom;
  uniform float relevo, escala;   // escala multiplica a largura
  uniform vec2 tela;              // pixels
  varying vec3 vCentro;
  varying float vForca;
  void main() {
    vec4 ponta = mix(inicio, fim, position.x);
    vCentro = normalize(mat3(modelMatrix) * ponta.xyz);
    vec4 a = projectionMatrix * viewMatrix * modelMatrix * vec4(inicio.xyz * (1.0 + inicio.w * relevo), 1.0);
    vec4 b = projectionMatrix * viewMatrix * modelMatrix * vec4(fim.xyz * (1.0 + fim.w * relevo), 1.0);
    gl_Position = mix(a, b, position.x);
    float pixels = largura * escala;
    vForca = min(1.0, pixels);
    vTom = tom;
    if (congela) {
      vec3 d = normalize(inicio.xyz + fim.xyz);
      int face = faceDe(d);
      vec2 p = lugarNaFace(face, d);
      float noChao = mix(doMes(face, p, mes.x).r, doMes(face, p, mes.y).r, mes.z) - queda * max(inicio.w, 0.0);
      vForca *= smoothstep(-6.0, 0.0, noChao);
    }
    if (plano) {
      vec2 p = vec2(atan(-inicio.z, inicio.x), asin(clamp(inicio.y, -1.0, 1.0)));
      vec2 q = vec2(atan(-fim.z, fim.x), asin(clamp(fim.y, -1.0, 1.0)));
      // As duas pontas ficam do mesmo lado da emenda do mapa.
      q.x = p.x + mod(q.x - p.x + 3.1415927, 6.2831853) - 3.1415927;
      float volta = floor(((p.x + q.x) * 0.5 - vista.x + 3.1415927) / 6.2831853) * 6.2831853;
      p.x -= volta; q.x -= volta;
      a = vec4((p - vista.xy) * vista.zw + vec2(desvioDaTela, 0.0), 0.0, 1.0);
      b = vec4((q - vista.xy) * vista.zw + vec2(desvioDaTela, 0.0), 0.0, 1.0);
      if (pixels < 0.15 || max(abs(p.y), abs(q.y)) > 1.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
      gl_Position = mix(a, b, position.x);
    } else {
    // Só aparece antes do horizonte. O teste usa o meio do trecho, igual para os quatro cantos.
    vec3 meio = normalize(mat3(modelMatrix) * (inicio.xyz + fim.xyz));
    if (dot(meio, cameraPosition) < 1.0 || pixels < 0.15) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    }
    vec2 rumo = (b.xy / b.w - a.xy / a.w) * tela;
    float t = length(rumo);
    rumo = t > 1e-4 ? rumo / t : vec2(1.0, 0.0);
    // Avança um pouco nas pontas, para as curvas não mostrarem falhas.
    vec2 passo = vec2(-rumo.y, rumo.x) * position.y + rumo * (position.x * 2.0 - 1.0) * 0.5;
    gl_Position.xy += passo * max(1.0, pixels) / tela * gl_Position.w;
  }
`;

/**
 * Setas do movimento das placas. No globo, ficam deitadas sobre a superfície; no mapa plano, vão para a
 * longitude e a latitude do centro delas, com o mesmo rumo em relação ao leste e ao norte.
 */
export const verticeDaSeta = /* glsl */ `
  ${vistaDoMapa}
  uniform bool plano;
  void main() {
    if (!plano) { gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); return; }
    vec3 c = normalize(instanceMatrix[3].xyz);
    float lon = atan(-c.z, c.x), lat = asin(clamp(c.y, -1.0, 1.0));
    vec3 leste = vec3(-sin(lon), 0.0, -cos(lon)), norte = cross(c, leste);
    vec3 desvio = mat3(instanceMatrix) * position;
    vec2 aqui = vec2(mod(lon - vista.x + 3.1415927, 6.2831853) - 3.1415927, lat - vista.y) + vec2(dot(desvio, leste), dot(desvio, norte));
    gl_Position = vec4(aqui * vista.zw + vec2(desvioDaTela, 0.0), -0.5, 1.0);
  }
`;

export const fragmentoDaSeta = /* glsl */ `
  uniform vec3 cor;
  uniform float opacidade;
  void main() {
    gl_FragColor = vec4(cor, opacidade);
    #include <colorspace_fragment>
  }
`;

export const fragmentoDaFita = /* glsl */ `
  uniform vec3 cor, outraCor, sol;
  uniform bool luzTotal, plano;
  uniform float opacidade;
  varying float vTom;
  varying vec3 vCentro;
  varying float vForca;
  void main() {
    float dia = luzTotal || plano ? 1.0 : 0.06 + 0.94 * smoothstep(-0.12, 0.3, dot(vCentro, sol));
    gl_FragColor = vec4(mix(cor, outraCor, vTom) * dia, vForca * opacidade);
    #include <colorspace_fragment>
  }
`;

export const verticeDoHalo = /* glsl */ `
  varying vec3 vMundo, vCentro;
  void main() {
    vec4 mundo = modelMatrix * vec4(position, 1.0);
    vMundo = mundo.xyz;
    vCentro = modelMatrix[3].xyz;
    gl_Position = projectionMatrix * viewMatrix * mundo;
  }
`;

/** Brilho da atmosfera fora do disco, pela distância entre o olhar e o planeta. */
export const fragmentoDoHalo = /* glsl */ `
  uniform vec3 sol;
  uniform vec4 ceu;
  uniform float raio;
  varying vec3 vMundo;
  void main() {
    vec3 olhar = normalize(vMundo - cameraPosition);
    vec3 perto = cameraPosition - dot(cameraPosition, olhar) * olhar;
    float altura = clamp((length(perto) - 1.0) / (raio - 1.0), 0.0, 1.0);
    float dia = smoothstep(-0.35, 0.5, dot(normalize(perto), sol));
    float forca = pow(1.0 - altura, 3.0) * dia * 0.75 * ceu.a;
    gl_FragColor = vec4(ceu.rgb * 1.18 * forca, forca);
    #include <colorspace_fragment>
  }
`;

export const verticeDaEstrela = /* glsl */ `
  varying vec3 vLocal, vMundo, vNormal;
  void main() {
    vLocal = normalize(position);
    vec4 mundo = modelMatrix * vec4(position, 1.0);
    vMundo = mundo.xyz;
    vNormal = normalize(mat3(modelMatrix) * position);
    gl_Position = projectionMatrix * viewMatrix * mundo;
  }
`;

/**
 * Disco mais claro no centro e mais escuro e avermelhado na borda, com a textura de bolhas de gás. `tipo`: 0 estrela,
 * 1 anã branca e 2 estrela de nêutrons (lisas, sem bolhas), 3 buraco negro (a sombra, preta).
 */
export const fragmentoDaEstrela = /* glsl */ `
  uniform vec3 cor;
  uniform float tipo;
  varying vec3 vLocal, vMundo, vNormal;
  ${ruido}
  void main() {
    float frente = max(dot(normalize(vNormal), normalize(cameraPosition - vMundo)), 0.0);
    if (tipo > 2.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
    if (tipo > 0.5) {
      gl_FragColor = vec4(mix(pow(cor, vec3(1.3)) * (0.75 + 0.3 * frente), vec3(1.0), 0.35 * frente), 1.0);
      #include <colorspace_fragment>
      return;
    }
    float bolhas = 0.6 * ruido(vLocal * 34.0) + 0.4 * ruido(vLocal * 15.0), manchas = nuvemDeRuido(vLocal * 5.0);
    vec3 c = pow(cor, vec3(1.6)) * (0.34 + 0.64 * pow(frente, 0.55)) * (0.66 + 0.45 * bolhas + 0.25 * manchas);
    c *= mix(vec3(1.0, 0.80, 0.62), vec3(1.0), smoothstep(0.0, 0.7, frente));
    gl_FragColor = vec4(mix(c, vec3(1.0), 0.10 * frente * frente), 1.0);
    #include <colorspace_fragment>
  }
`;

export const fragmentoDaCoroa = /* glsl */ `
  uniform vec3 cor;
  uniform float raio, alcance;    // da estrela e da coroa
  varying vec3 vMundo, vCentro;
  void main() {
    vec3 olhar = normalize(vMundo - cameraPosition);
    vec3 de = cameraPosition - vCentro;
    float perto = length(de - dot(de, olhar) * olhar);
    float longe = clamp((perto - raio) / (alcance - raio), 0.0, 1.0);
    float forca = 0.75 * pow(1.0 - longe, 5.0) + 0.10 * pow(1.0 - longe, 2.0);
    gl_FragColor = vec4(cor * forca, forca);
    #include <colorspace_fragment>
  }
`;

/**
 * Cor de gigantes gasosos e de corpos de rocha e gelo, a partir dos dados. `corA` e `corB` são as faixas claras e escuras
 * (no anão, rocha e gelo), e `corC`, as tempestades. As faixas seguem a escala de Rhines, calculada fora daqui.
 */
const aparencia = /* glsl */ `
  uniform int tipo;               // 0 rochoso, 1 gasoso, 2 anão
  uniform vec3 corA, corB, corC;
  uniform float faixas, tempestades, gelo, semente, brilho;
  float sorteio(float x) { return fract(sin(x * 12.9898 + semente * 78.233) * 43758.5453); }
  vec3 corDoGasoso(vec3 d) {
    float lat = asin(clamp(d.y, -1.0, 1.0)), lon = atan(-d.z, d.x);
    float torto = nuvemDeRuido(vec3(d.x * 2.5, d.y * 9.0, d.z * 2.5) + semente) - 0.5;
    float onda = sin((lat + 0.07 * torto) * faixas + semente);
    vec3 c = mix(corB, corA, smoothstep(-0.35, 0.35, onda));
    c *= 0.9 + 0.2 * ruido(vec3(cos(lon) * 3.0, lat * 38.0, sin(lon) * 3.0) + semente);
    float t = 0.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= tempestades) break;
      float la = (sorteio(float(i)) - 0.5) * 2.2, lo = sorteio(float(i) + 7.0) * 6.2832 - 3.1416;
      float tam = (0.05 + 0.08 * sorteio(float(i) + 3.0)) * clamp(8.0 / faixas, 0.6, 2.2);
      float dl = lon - lo; dl -= 6.2832 * floor((dl + 3.1416) / 6.2832);
      float e = length(vec2(dl * cos(la) / 1.9, lat - la)) / tam;
      t = max(t, smoothstep(1.0, 0.55, e));
    }
    return mix(c, corC, 0.85 * t);
  }
  vec3 corDoAnao(vec3 d) {
    float n = nuvemDeRuido(d * 3.5 + semente);
    vec3 c = mix(corA, corB, smoothstep(0.25, 0.75, mix(n, 1.0 - n * 0.4, gelo)));
    float cratera = ruido(d * 13.0 + semente), miuda = ruido(d * 31.0 - semente);
    c *= 0.9 + 0.1 * smoothstep(0.6, 0.72, cratera) - 0.28 * smoothstep(0.72, 0.9, cratera) + 0.14 * (miuda - 0.5);
    return c;
  }
`;

/** Planeta, satélite ou anão na tela do sistema e em volta do globo. `forma` deforma os pequenos demais para ser redondos. */
export const verticeDoAstro = /* glsl */ `
  uniform float forma, semente;
  varying vec3 vLocal, vMundo, vNormal;
  ${ruido}
  void main() {
    vLocal = normalize(position);
    vec3 p = position * (1.0 + forma * (nuvemDeRuido(vLocal * 1.6 + semente) - 0.5));
    vec4 mundo = modelMatrix * vec4(p, 1.0);
    vMundo = mundo.xyz;
    vNormal = normalize(mat3(modelMatrix) * position);
    gl_Position = projectionMatrix * viewMatrix * mundo;
  }
`;

export const fragmentoDoAstro = /* glsl */ `
  uniform vec3 cor, estrela;
  uniform float media, forma;
  uniform int estado;             // 0 mar, 1 gelo, 2 sem água
  uniform sampler2D mapa;
  uniform bool comMapa;
  varying vec3 vLocal, vMundo, vNormal;
  ${ruido}
  ${aparencia}
  void main() {
    vec3 d = normalize(vLocal), n = normalize(vNormal);
    if (forma > 0.0) n = normalize(cross(dFdx(vMundo), dFdy(vMundo)));
    float luz = max(dot(n, normalize(estrela - vMundo)), 0.0);
    float borda = pow(1.0 - max(dot(n, normalize(cameraPosition - vMundo)), 0.0), 3.0);
    if (tipo != 0) {
      vec3 c = tipo == 1 ? corDoGasoso(d) : corDoAnao(d);
      c = c * (0.03 + 1.9 * luz * mix(vec3(1.0), cor, 0.5));
      if (tipo == 1) c += corA * 0.25 * borda * luz + brilho * vec3(0.55, 0.13, 0.04) * (1.0 - 0.6 * luz);
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
      return;
    }
    vec2 uv = vec2(atan(-d.z, d.x) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.1415927 + 0.5);
    float terra = comMapa ? smoothstep(0.4, 0.6, textureLod(mapa, uv, 0.0).r) : 0.0;
    // Do equador aos polos, a Terra perde cerca de 45 graus.
    float graus = media + 14.0 - 45.0 * d.y * d.y, variado = nuvemDeRuido(d * 6.0);
    vec3 mar = vec3(0.025, 0.09, 0.2), chao = mix(vec3(0.1, 0.15, 0.05), vec3(0.3, 0.22, 0.11), smoothstep(14.0, 30.0, graus + 14.0 * (variado - 0.5)));
    if (estado == 2) { mar = mix(vec3(0.24, 0.14, 0.08), vec3(0.34, 0.22, 0.13), variado); chao = vec3(0.42, 0.28, 0.17); }
    vec3 c = mix(mar, chao, terra);
    float neve = estado == 2 ? 0.0 : estado == 1 ? 0.92 : smoothstep(-2.0, -10.0, graus + 8.0 * (variado - 0.5));
    c = mix(c, vec3(0.72, 0.8, 0.86), neve);
    c = c * (0.05 + 2.1 * luz * mix(vec3(1.0), cor, 0.5)) + (estado == 2 ? vec3(0.2, 0.12, 0.06) : vec3(0.08, 0.2, 0.42)) * borda * luz;
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`;

export const verticeDaOrbita = /* glsl */ `
  attribute float parte;
  varying float vParte;
  void main() {
    vParte = parte;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** Mais clara no trecho por onde o planeta acabou de passar. */
export const fragmentoDaOrbita = /* glsl */ `
  uniform float atual, destaque;
  varying float vParte;
  void main() {
    float rastro = 1.0 - fract(atual - vParte);
    vec3 c = mix(vec3(0.36, 0.5, 0.68), vec3(0.3, 0.76, 0.9), destaque);
    gl_FragColor = vec4(c, mix(0.32, 0.6, destaque) + 0.55 * rastro * rastro * rastro * rastro);
    #include <colorspace_fragment>
  }
`;

/** Estrelas, gás e poeira da galáxia. O tamanho é em raios dela, e cada ponto tem no mínimo um pixel. */
export const verticeDaGalaxia = /* glsl */ `
  attribute vec4 cor;
  attribute float tamanho;
  uniform float altura;
  varying vec4 vCor;
  void main() {
    vec4 lugar = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * lugar;
    float pixels = tamanho * altura / -lugar.z;
    gl_PointSize = clamp(pixels, 1.5, 512.0);
    // Um ponto que não pode diminuir mais perde brilho.
    vCor = vec4(cor.rgb, cor.a * min(1.0, pixels * pixels / 2.25));
  }
`;
export const fragmentoDaGalaxia = /* glsl */ `
  varying vec4 vCor;
  void main() {
    float r = 2.0 * length(gl_PointCoord - 0.5);
    float forca = vCor.a * pow(max(0.0, 1.0 - r), 2.0);
    if (forca < 0.00005) discard;
    gl_FragColor = vec4(vCor.rgb, forca); // a cor da tela só é acertada na revelação
  }
`;

/** Traz qualquer soma de luz para a faixa da tela, sem mudar o tom. Só o que brilha muito fica mais claro. */
export const verticeDaRevelacao = /* glsl */ `
  varying vec2 vOnde;
  void main() { vOnde = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
export const fragmentoDaRevelacao = /* glsl */ `
  uniform sampler2D luz;
  varying vec2 vOnde;
  void main() {
    vec3 soma = texture2D(luz, vOnde).rgb;
    float total = max(max(soma.r, soma.g), max(soma.b, 1e-6));
    float claro = 1.0 - exp(-0.85 * total);
    vec3 cor = mix(soma / total, vec3(1.0), 0.55 * smoothstep(1.2, 9.0, total)) * claro;
    gl_FragColor = vec4(cor, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Chance de vida em cada distância do centro: vermelho, amarelo e verde, com bordas suaves. */
export const verticeDaRegiao = /* glsl */ `
  varying vec2 vLugar;
  void main() {
    vLugar = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
export const fragmentoDaRegiao = /* glsl */ `
  uniform sampler2D chances;
  uniform float alcance;
  varying vec2 vLugar;
  void main() {
    float r = length(vLugar) / alcance;
    float chance = texture2D(chances, vec2(r, 0.5)).r;
    vec3 ruim = vec3(0.86, 0.25, 0.20), medio = vec3(0.93, 0.72, 0.25), bom = vec3(0.25, 0.85, 0.48);
    vec3 cor = chance < 0.5 ? mix(ruim, medio, chance * 2.0) : mix(medio, bom, chance * 2.0 - 1.0);
    gl_FragColor = vec4(cor, 0.36 * (1.0 - smoothstep(0.86, 1.0, r)));
  }
`;

export const verticeDoAnel = /* glsl */ `
  varying vec3 vLocal, vMundo, vNormal;
  void main() {
    vLocal = position;
    vec4 mundo = modelMatrix * vec4(position, 1.0);
    vMundo = mundo.xyz;
    vNormal = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * viewMatrix * mundo;
  }
`;

/**
 * Anéis: um anel interno fraco, um largo e denso, uma divisão, um externo menos denso com uma falha fina, e milhares de anéis
 * finos que somem quando ficam menores que um pixel. O lado iluminado brilha; o outro só deixa passar luz onde o anel é fino.
 * A sombra do planeta tem borda suave. Raios em unidades do desenho.
 */
export const fragmentoDoAnel = /* glsl */ `
  uniform float interno, externo, gelo, densidade, semente, raioDoPlaneta;
  uniform vec3 estrela, centro, cor;
  varying vec3 vLocal, vMundo, vNormal;
  float sorteio(float x) { return fract(sin(x * 127.1 + semente * 311.7) * 43758.5453); }
  float ruido(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(sorteio(i), sorteio(i + 1.0), f); }
  /** Falha de largura l em volta de c, alargada até um pixel para não piscar. */
  float falha(float u, float c, float l, float pixel) { float w = max(l, pixel); return 1.0 - (l / w) * smoothstep(w, 0.6 * w, abs(u - c)); }
  void main() {
    float u = (length(vLocal.xy) - interno) / (externo - interno), pixel = fwidth(u);
    // Anéis finos em cinco escalas; cada escala vira a média dela quando fica menor que um pixel.
    float fino = 0.0, peso = 0.0;
    for (int k = 0; k < 5; k++) {
      float f = 14.0 * pow(2.4, float(k)), w = pow(0.65, float(k)), nitido = 1.0 - smoothstep(0.25, 0.9, f * pixel);
      fino += w * mix(0.5, ruido(u * f + 17.0 * float(k)), nitido);
      peso += w;
    }
    fino /= peso;
    float divisao = 0.56 + 0.12 * fract(semente * 0.37), externoDaFalha = divisao + (0.7 + 0.1 * fract(semente * 0.61)) * (1.0 - divisao);
    float a = smoothstep(0.0, 0.02, u) * smoothstep(1.0, 0.988, u);
    a *= mix(0.22, 1.0, smoothstep(0.1, 0.24, u));            // anel interno, quase transparente
    a *= u < divisao ? mix(0.85, 1.0, smoothstep(0.24, 0.45, u)) : 0.72; // o externo é menos denso
    a *= falha(u, divisao, 0.035, pixel) * falha(u, externoDaFalha, 0.006, pixel);
    a *= mix(0.45, 1.0, fino) * densidade;
    if (a < 0.004) discard;
    vec3 base = mix(vec3(0.52, 0.43, 0.35), vec3(0.9, 0.86, 0.78), gelo);
    vec3 c = mix(base * vec3(0.72, 0.66, 0.6), base, smoothstep(0.05, 0.4, u)) * (0.86 + 0.28 * ruido(u * 37.0 + 5.0));
    c = mix(c, c * cor * 1.6, 0.25);
    // Luz: o lado virado para a estrela reflete; o outro só deixa passar luz pelas partes finas.
    vec3 n = normalize(vNormal), l = normalize(estrela - vMundo), v = normalize(cameraPosition - vMundo);
    float alto = abs(dot(n, l)), luz = dot(n, l) * dot(n, v) > 0.0 ? 0.3 + 0.7 * sqrt(alto) : 0.18 + 0.9 * (1.0 - a) * alto;
    vec3 ate = centro - vMundo;
    float ao = dot(ate, l), perto = sqrt(max(0.0, dot(ate, ate) - ao * ao));
    float sombra = ao > 0.0 ? mix(0.06, 1.0, smoothstep(0.96 * raioDoPlaneta, 1.04 * raioDoPlaneta, perto)) : 1.0;
    gl_FragColor = vec4(c * luz * sombra, a);
    #include <colorspace_fragment>
  }
`;

/**
 * Asteroides de um cinturão: cada ponto segue a própria elipse, calculada aqui, sem passar pelo processador.
 * `elementos`: distância, alongamento e ponto da volta no começo. `angulos`: inclinação, nó e periastro, em radianos.
 * A distância na tela segue a mesma escala dos planetas: raioDaCena · (r / maior)^potencia.
 */
export const verticeDoCinturao = /* glsl */ `
  uniform float anos, massaDaEstrela, maior, potencia, raioDaCena, tamanho;
  attribute vec3 elementos, angulos;
  attribute float gelado;
  varying float vGelado;
  void main() {
    float a = elementos.x, e = elementos.y;
    float M = elementos.z + 6.2831853 * anos / sqrt(a * a * a / massaDaEstrela);
    M = mod(M, 6.2831853);
    float E = M;
    for (int k = 0; k < 4; k++) E = E - (E - e * sin(E) - M) / (1.0 - e * cos(E));
    float x = a * (cos(E) - e), y = a * sqrt(1.0 - e * e) * sin(E);
    float i = angulos.x, n = angulos.y, w = angulos.z;
    float pa = x * cos(w) - y * sin(w), pb = x * sin(w) + y * cos(w), pc = pb * cos(i);
    vec3 p = vec3(pa * cos(n) - pc * sin(n), pa * sin(n) + pc * cos(n), pb * sin(i));
    float r = length(p);
    p *= raioDaCena * pow(r / maior, potencia) / r;
    vec4 mv = modelViewMatrix * vec4(p.x, p.z, -p.y, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(tamanho / -mv.z, 1.0, 3.0);
    vGelado = gelado;
  }
`;
export const fragmentoDoCinturao = /* glsl */ `
  uniform float destaque, brilho;
  varying float vGelado;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    if (dot(d, d) > 0.25) discard;
    vec3 c = mix(vec3(0.55, 0.48, 0.4), vec3(0.78, 0.84, 0.9), vGelado);
    c = mix(c, vec3(0.45, 0.85, 1.0), 0.5 * destaque);
    gl_FragColor = vec4(c, brilho);
    #include <colorspace_fragment>
  }
`;

/** Cauda do cometa: um cone aberto, com a ponta no núcleo, que some no fim. `vLonge` vai de 0 na ponta a 1 no fim. */
export const verticeDaCauda = /* glsl */ `
  varying float vLonge;
  void main() {
    vLonge = position.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
export const fragmentoDaCauda = /* glsl */ `
  uniform float forca;
  uniform vec3 cor;
  varying float vLonge;
  void main() {
    float fim = pow(1.0 - clamp(vLonge, 0.0, 1.0), 2.0);
    gl_FragColor = vec4(cor * forca * fim * 0.55, 1.0);
    #include <colorspace_fragment>
  }
`;

/**
 * Estrelas do fundo, desviadas por um buraco negro como uma lente simples (lente pontual): cada estrela aparece em
 * duas imagens, uma de cada lado, mais claras perto do anel de Einstein. `lente`: centro na tela (de -1 a 1) e raio do
 * anel, em partes da meia altura da tela; zero, sem lente. `imagem`: 1, a imagem de fora; -1, a de dentro.
 * Fonte das fórmulas: Schneider, Ehlers e Falco (1992), lente pontual: θ± = (β ± √(β² + 4θE²))/2 e
 * μ± = (u² + 2)/(2u√(u² + 4)) ± 1/2, com u = β/θE.
 */
export const verticeDoCeu = /* glsl */ `
  uniform vec3 lente;
  uniform float sombra, aspecto, imagem, tamanho;
  attribute vec3 color;
  varying vec3 vCor;
  void main() {
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    float mu = imagem > 0.0 ? 1.0 : 0.0;
    if (lente.z > 0.0 && p.w > 0.0) {
      vec2 n = p.xy / p.w, b = (n - lente.xy) * vec2(aspecto, 1.0);
      float beta = max(length(b), 1e-5), E = lente.z, u = beta / E;
      float theta = 0.5 * (beta + imagem * sqrt(beta * beta + 4.0 * E * E));
      mu = abs((u * u + 2.0) / (2.0 * u * sqrt(u * u + 4.0)) + 0.5 * imagem);
      if (abs(theta) < sombra) mu = 0.0;
      p.xy = (lente.xy + (b / beta) * theta / vec2(aspecto, 1.0)) * p.w;
    }
    vCor = color * min(mu, 6.0);
    gl_PointSize = tamanho * clamp(sqrt(mu), 0.0, 2.5);
    gl_Position = p;
  }
`;
export const fragmentoDoCeu = /* glsl */ `
  varying vec3 vCor;
  void main() {
    if (max(vCor.r, max(vCor.g, vCor.b)) < 0.004) discard;
    gl_FragColor = vec4(vCor, 1.0);
    #include <colorspace_fragment>
  }
`;
