/** Programas da placa de vídeo (GLSL) usados no globo. */

import { FACES } from '../nucleo/grade';

const eixos = (nome: string, eixo: 'n' | 'u' | 'v') =>
  `const vec3 ${nome}[6] = vec3[6](${FACES.map((f) => `vec3(${f[eixo].map((x) => x.toFixed(1)).join()})`).join()});`;

const eixosDasFaces = [eixos('EIXO_N', 'n'), eixos('EIXO_U', 'u'), eixos('EIXO_V', 'v')].join('\n');

const projecao = /* glsl */ `
  uniform highp sampler2DArray altura; // uma camada por face: altura e profundidade do lago em metros, com moldura de 1 célula
  uniform float celulas;      // células por lado da face
  uniform float relevo;       // exagero ÷ raio do planeta em metros; 0 durante o desenho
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
    return direcao(face, p) * (1.0 + max(d.r + d.g, 0.0) * relevo);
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
 * DESENHANDO mostra o desenho em vez do relevo, COM_PLACAS acrescenta as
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
  uniform vec4 marca;             // ponto consultado; o quarto número diz se aparece

  #ifdef COM_CLIMA
    const float CLAREZA = 0.64;   // a neve ao sol chega perto do branco sem perder o relevo
    uniform highp sampler2DArray vida, esteril;
    ${meses}
    uniform sampler2D paleta;
    uniform int camada;           // na ordem de CAMADAS
    uniform float comVida;
    vec3 daPaleta(float linha, float x) {
      vec3 c = texture(paleta, vec2((clamp(x, 0.0, 1.0) * 255.0 + 0.5) / 256.0, (linha + 0.5) / 4.0)).rgb;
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
      #ifdef COM_CLIMA
        vec3 tempo = mix(doMes(face, p, mes.x), doMes(face, p, mes.y), mes.z);
        float noChao = tempo.r - 0.0065 * max(h + dados.g, 0.0);
        vec3 lugar = vec3((p * celulas + 1.0) / (celulas + 2.0), float(face));
        if (camada == 1) cor = mix(corDaAltura(h), corDaAgua, agua);
        else if (camada == 2) cor = daPaleta(0.0, noChao / 100.0 + 0.5);
        else if (camada == 3) cor = daPaleta(1.0, sqrt(tempo.g / 500.0));
        else if (camada == 6 || camada == 7) {
          ivec2 q = ivec2(p * celulas) + 1;
          float clima = floor(texelFetch(vida, ivec3(q, face), 0).a * 255.0 + 0.5);
          cor = mix(daPaleta(float(camada) - 4.0, clima / 255.0), corDaAgua, agua);
        } else {
          vec3 chao = mix(texture(esteril, lugar).rgb, texture(vida, lugar).rgb, comVida);
          cor = chao * chao * CLAREZA;
          // Neve onde faz frio e cai alguma água no ano. A margem dos lagos e do mar congela depois.
          float neve = smoothstep(0.5, -5.0, noChao) * smoothstep(0.3, 2.0, doMes(face, p, 12.0).g);
          cor = mix(cor, vec3(0.74, 0.80, 0.87) * CLAREZA, 0.92 * neve);
          cor = mix(cor, corDaAgua, agua);
          float gelo = smoothstep(-2.0, -7.0, noChao) * agua;
          cor = mix(cor, vec3(0.62, 0.71, 0.79) * CLAREZA, 0.9 * gelo);
          agua *= 1.0 - gelo;
          if (camada == 4 || camada == 5) cor = mix(cor, vec3(dot(cor, vec3(0.3, 0.6, 0.1))), 0.55) * 0.55;
          if (camada == 8) cor = mix(cor * 0.7, vec3(0.85, 0.10, 0.22), 0.75 * smoothstep(0.02, mes.y > 11.5 ? 0.5 : 0.9, tempo.b) * (1.0 - terra));
        }
        // Nas camadas que cobrem o mar, uma linha escura marca a costa.
        if (camada == 2 || camada == 3) {
          cor *= 1.0 - 0.65 * (1.0 - smoothstep(0.6, 1.6, abs(h) / margem)) * (1.0 - smoothstep(50.0, 110.0, abs(h)));
          agua = 0.0;
        }
      #else
        cor = mix(corDaAltura(h), corDaAgua, agua);
      #endif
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
  uniform vec3 sol;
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
    vec3 saida = cor * (vec3(0.012, 0.016, 0.028) + 1.9 * luz * vec3(1.0, 0.97, 0.92));
    #ifdef COM_CLIMA
      // Camadas com legenda precisam da cor certa: a luz só sugere o relevo.
      if (camada == 2 || camada == 3 || camada == 6 || camada == 7) saida = cor * (0.45 + 0.6 * luz);
    #endif

    if (!luzTotal) {
      float brilho = pow(max(dot(normal, normalize(sol + olho)), 0.0), 220.0);
      saida += agua * dia * brilho * 0.16 * vec3(1.0, 0.93, 0.82);
    }
    // Véu azulado da atmosfera, mais forte na borda do disco.
    float borda = pow(1.0 - max(dot(centro, olho), 0.0), 3.0);
    #ifdef DESENHANDO
      borda *= 0.5;
    #endif
    saida += (luzTotal ? 0.3 : 0.55) * borda * dia * vec3(0.16, 0.40, 0.85);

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
      if (camada == 2 || camada == 3 || camada == 6 || camada == 7) gl_FragColor = vec4(cor * (0.5 + 0.65 * luz), 1.0);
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
      float noChao = mix(doMes(face, p, mes.x).r, doMes(face, p, mes.y).r, mes.z) - 0.0065 * max(inicio.w, 0.0);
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
  varying vec3 vMundo;
  void main() {
    vec4 mundo = modelMatrix * vec4(position, 1.0);
    vMundo = mundo.xyz;
    gl_Position = projectionMatrix * viewMatrix * mundo;
  }
`;

/** Brilho da atmosfera fora do disco, pela distância entre o olhar e o planeta. */
export const fragmentoDoHalo = /* glsl */ `
  uniform vec3 sol;
  uniform float raio;
  varying vec3 vMundo;
  void main() {
    vec3 olhar = normalize(vMundo - cameraPosition);
    vec3 perto = cameraPosition - dot(cameraPosition, olhar) * olhar;
    float altura = clamp((length(perto) - 1.0) / (raio - 1.0), 0.0, 1.0);
    float dia = smoothstep(-0.35, 0.5, dot(normalize(perto), sol));
    float forca = pow(1.0 - altura, 3.0) * dia * 0.75;
    gl_FragColor = vec4(vec3(0.20, 0.47, 1.0) * forca, forca);
    #include <colorspace_fragment>
  }
`;
