/** Programas da placa de vídeo (GLSL) usados no globo. */

const projecao = /* glsl */ `
  uniform sampler2D altura;   // metros, com moldura de 1 célula
  uniform float celulas;      // células por lado da face
  uniform float relevo;       // exagero ÷ raio do planeta em metros
  uniform vec3 eixoN, eixoU, eixoV;

  vec3 direcao(vec2 p) {
    vec2 a = tan((p * 2.0 - 1.0) * 0.7853981633974483);
    return normalize(eixoN + a.x * eixoU + a.y * eixoV);
  }
  float alturaEm(vec2 p) {
    return texture(altura, (p * celulas + 1.0) / (celulas + 2.0)).r;
  }
  vec3 superficie(vec2 p) {
    return direcao(p) * (1.0 + max(alturaEm(p), 0.0) * relevo);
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

export const fragmentoDoGlobo = /* glsl */ `
  ${projecao}
  uniform vec3 sol;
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
    return mix(c, vec3(0.004, 0.022, 0.065), smoothstep(-1200.0, -5000.0, h));
  }

  void main() {
    float h = alturaEm(vFace);
    vec3 centro = normalize(mat3(modelMatrix) * direcao(vFace));

    float d = 0.5 / celulas;
    vec3 tu = superficie(vFace + vec2(d, 0.0)) - superficie(vFace - vec2(d, 0.0));
    vec3 tv = superficie(vFace + vec2(0.0, d)) - superficie(vFace - vec2(0.0, d));
    vec3 normal = normalize(mat3(modelMatrix) * cross(tu, tv));

    float margem = max(fwidth(h), 1.0);
    float terra = smoothstep(-0.5 * margem, 0.5 * margem, h);
    normal = normalize(mix(centro, normal, terra));

    vec3 olho = normalize(cameraPosition - vMundo);
    float dia = smoothstep(-0.12, 0.2, dot(centro, sol));
    float luz = max(dot(normal, sol), 0.0) * dia;
    vec3 cor = mix(corDoMar(h), corDaTerra(h), terra);
    vec3 saida = cor * (vec3(0.012, 0.016, 0.028) + 1.9 * luz * vec3(1.0, 0.97, 0.92));

    float brilho = pow(max(dot(normal, normalize(sol + olho)), 0.0), 220.0);
    saida += (1.0 - terra) * dia * brilho * 0.16 * vec3(1.0, 0.93, 0.82);

    // Véu azulado da atmosfera, mais forte na borda do disco.
    float borda = pow(1.0 - max(dot(centro, olho), 0.0), 3.0);
    saida += borda * dia * 0.55 * vec3(0.16, 0.40, 0.85);

    gl_FragColor = vec4(saida, 1.0);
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
