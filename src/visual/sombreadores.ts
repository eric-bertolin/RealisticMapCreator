/** Programas da placa de vídeo (GLSL) usados no globo. */

const projecao = /* glsl */ `
  uniform sampler2D altura;   // altura e profundidade do lago em metros, com moldura de 1 célula
  uniform float celulas;      // células por lado da face
  uniform float relevo;       // exagero ÷ raio do planeta em metros; 0 durante o desenho
  uniform vec3 eixoN, eixoU, eixoV;

  vec3 direcao(vec2 p) {
    vec2 a = tan((p * 2.0 - 1.0) * 0.7853981633974483);
    return normalize(eixoN + a.x * eixoU + a.y * eixoV);
  }
  vec2 dadosEm(vec2 p) {
    return texture(altura, (p * celulas + 1.0) / (celulas + 2.0)).rg;
  }
  vec3 superficie(vec2 p) {
    vec2 d = dadosEm(p);
    return direcao(p) * (1.0 + max(d.r + d.g, 0.0) * relevo);
  }
`;

export const verticeDoGlobo = /* glsl */ `
  ${projecao}
  varying vec2 vFace;
  varying vec3 vMundo;
  void main() {
    vFace = uv;
    vec4 mundo = modelMatrix * vec4(superficie(uv), 1.0);
    vMundo = mundo.xyz;
    gl_Position = projectionMatrix * viewMatrix * mundo;
  }
`;

/**
 * Tem versões: DESENHANDO mostra o desenho em vez do relevo, e COM_PLACAS
 * acrescenta as placas. Assim, o vídeo só faz as contas do que aparece.
 */
export const fragmentoDoGlobo = /* glsl */ `
  ${projecao}
  uniform sampler2D desenho;      // vermelho: número da placa; verde: terra (1) ou mar (0)
  uniform float celulasDoDesenho;
  uniform float escolhida;        // placa em destaque, ou −1
  uniform bool luzTotal;
  uniform vec3 sol;
  uniform vec4 pincel;            // direção e raio em radianos; raio 0 esconde
  uniform mat4 modelMatrix;
  varying vec2 vFace;
  varying vec3 vMundo;

  vec3 corDaTerra(float h) {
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
  void lerDesenho(out float placa, out float terra, out float folga) {
    vec2 p = vFace * celulasDoDesenho, c = min(floor(p), celulasDoDesenho - 1.0), t = p - c - 0.5;
    vec3 px = vec3(0.5 * (0.5 - t.x) * (0.5 - t.x), 0.75 - t.x * t.x, 0.5 * (0.5 + t.x) * (0.5 + t.x));
    vec3 py = vec3(0.5 * (0.5 - t.y) * (0.5 - t.y), 0.75 - t.y * t.y, 0.5 * (0.5 + t.y) * (0.5 + t.y));
    ivec2 q = ivec2(c);
    #define LER(i, j) texelFetch(desenho, q + ivec2(i, j), 0).rg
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

  void main() {
    vec3 local = direcao(vFace);
    vec3 centro = normalize(mat3(modelMatrix) * local);
    vec3 olho = normalize(cameraPosition - vMundo);
    vec3 normal = centro, cor;
    float agua = 0.0;

    #if defined(DESENHANDO) || defined(COM_PLACAS)
      float placa, terraDesenhada, folga;
      lerDesenho(placa, terraDesenhada, folga);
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
      vec2 dados = dadosEm(vFace);
      float h = dados.r, d = 0.5 / celulas;
      vec3 tu = superficie(vFace + vec2(d, 0.0)) - superficie(vFace - vec2(d, 0.0));
      vec3 tv = superficie(vFace + vec2(0.0, d)) - superficie(vFace - vec2(0.0, d));
      normal = normalize(mat3(modelMatrix) * cross(tu, tv));
      float margem = max(fwidth(h), 1.0);
      float terra = smoothstep(-0.5 * margem, 0.5 * margem, h);
      float lago = smoothstep(4.0, 30.0, dados.g) * terra;
      normal = normalize(mix(centro, normal, terra));
      cor = mix(mix(corDoMar(h), corDaTerra(h), terra), vec3(0.03, 0.15, 0.24), lago);
      agua = max(1.0 - terra, lago);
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
    #endif

    float dia = luzTotal ? 1.0 : smoothstep(-0.12, 0.2, dot(centro, sol));
    float luz = max(dot(normal, sol), 0.0) * dia;
    if (luzTotal) luz = 0.25 + 0.75 * luz;
    vec3 saida = cor * (vec3(0.012, 0.016, 0.028) + 1.9 * luz * vec3(1.0, 0.97, 0.92));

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

/**
 * Fitas sobre a superfície: rios e o traço do lápis. Cada trecho é um
 * retângulo que a placa de vídeo estica entre duas pontas, sempre de frente.
 */
export const verticeDaFita = /* glsl */ `
  attribute vec4 inicio, fim;     // direção e altura em metros
  attribute float largura;        // pixels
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
    // Só aparece antes do horizonte. O teste usa o meio do trecho, igual para os quatro cantos.
    vec3 meio = normalize(mat3(modelMatrix) * (inicio.xyz + fim.xyz));
    if (dot(meio, cameraPosition) < 1.0 || pixels < 0.15) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec2 rumo = (b.xy / b.w - a.xy / a.w) * tela;
    float t = length(rumo);
    rumo = t > 1e-4 ? rumo / t : vec2(1.0, 0.0);
    // Avança um pouco nas pontas, para as curvas não mostrarem falhas.
    vec2 passo = vec2(-rumo.y, rumo.x) * position.y + rumo * (position.x * 2.0 - 1.0) * 0.5;
    gl_Position.xy += passo * max(1.0, pixels) / tela * gl_Position.w;
  }
`;

export const fragmentoDaFita = /* glsl */ `
  uniform vec3 cor, sol;
  uniform bool luzTotal;
  varying vec3 vCentro;
  varying float vForca;
  void main() {
    float dia = luzTotal ? 1.0 : 0.06 + 0.94 * smoothstep(-0.12, 0.3, dot(vCentro, sol));
    gl_FragColor = vec4(cor * dia, vForca);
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
