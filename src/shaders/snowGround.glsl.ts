export const snowGroundVertexShader = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vElevation;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vElevation = position.y;

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const snowGroundFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform vec3 uAuroraTint;
  uniform float uAuroraIntensity;
  uniform float uTreeGlowStrength;

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vElevation;

  float hash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.03 + vec2(4.1, 8.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 geomN = normalize(vNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float dist = length(cameraPosition - vWorldPos);

    // 1. 风雕雪浪波纹 (Sastrugi) + 微粒雪砂凹凸法线扰动
    vec2 windUv = vec2(
      vWorldPos.x * 0.24 + vWorldPos.z * 0.11,
      vWorldPos.z * 0.72 - vWorldPos.x * 0.34
    );
    float driftWave = fbm(windUv);
    float ripple = sin(windUv.y * 2.6 + driftWave * 4.5) * 0.5 + 0.5;
    float fineGrain = noise(vWorldPos.xz * 3.8);
    float eps = 0.28;
    float hC = driftWave * 0.65 + ripple * 0.35;
    float hX = fbm(windUv + vec2(eps, 0.0)) * 0.65 +
      (sin((windUv.y) * 2.6 + fbm(windUv + vec2(eps, 0.0)) * 4.5) * 0.5 + 0.5) * 0.35;
    float hZ = fbm(windUv + vec2(0.0, eps)) * 0.65 +
      (sin((windUv.y + eps) * 2.6 + fbm(windUv + vec2(0.0, eps)) * 4.5) * 0.5 + 0.5) * 0.35;

    vec3 rippleBump = vec3((hC - hX) * 0.42, 0.0, (hC - hZ) * 0.55) +
      vec3((fineGrain - 0.5) * 0.14, 0.0, (noise(vWorldPos.xz * 3.8 + vec2(7.1, 3.4)) - 0.5) * 0.14);
    vec3 N = normalize(geomN + rippleBump * 0.52);

    // 2. 极夜冷月光雕塑雪丘立体明暗
    vec3 moonDir = normalize(vec3(0.55, 0.65, 0.42));
    float diff = max(dot(N, moonDir), 0.0);
    float geomDiff = max(dot(geomN, moonDir), 0.0);
    float lighting = smoothstep(0.05, 0.88, diff * 0.72 + geomDiff * 0.28);

    // 雪丘高脊受月光偏亮、低谷呈现深邃极夜冰蓝阴影，衬托雪山雪线与树底暖光
    float crestBoost = smoothstep(-0.25, 1.45, vElevation);
    vec3 shadowCol = vec3(0.045, 0.095, 0.205);
    vec3 litCol = vec3(0.23, 0.37, 0.56);
    vec3 snowBase = mix(shadowCol, litCol, clamp(lighting * 0.76 + crestBoost * 0.28, 0.0, 1.0));
    snowBase *= 0.90 + 0.20 * ripple + (fineGrain - 0.5) * 0.08;

    // 柔和天光边缘提亮（雪丘轮廓透感）
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.4);
    snowBase += vec3(0.18, 0.30, 0.48) * rim * (0.22 + 0.52 * crestBoost);

    // 3. 极光映照雪面柔光
    float auroraFactor = clamp(0.18 + uAuroraIntensity * 0.55, 0.0, 0.95);
    snowBase += uAuroraTint * auroraFactor * 0.09 * (0.4 + 0.6 * max(N.y, 0.0));

    // 4. 随视角闪烁的雪面细碎圆形冰晶微闪（亚像素级圆点光斑，无方形格子感）
    vec2 cellUv = vWorldPos.xz * 4.2;
    vec2 cell = floor(cellUv);
    vec2 cellLocal = fract(cellUv) - 0.5;
    float cellRand = hash(cell);
    vec2 jitter = vec2(hash(cell + vec2(17.3, 5.1)), hash(cell + vec2(3.7, 29.4))) - 0.5;
    float pointDist = length(cellLocal - jitter * 0.48);
    float dotMask = smoothstep(0.24, 0.02, pointDist);
    float viewSpec = pow(max(dot(reflect(-moonDir, N), V), 0.0), 6.0);
    float glintWave = 0.5 + 0.5 * sin(uTime * 3.1 + cellRand * 42.0 + dot(V.xz, vec2(5.2, 3.7)));
    float nearMask = 1.0 - smoothstep(12.0, 42.0, dist);
    float sparkle = step(0.955, cellRand) * dotMask * pow(glintWave, 3.0) * (0.35 + 0.65 * viewSpec) * nearMask;
    snowBase += vec3(0.92, 0.97, 1.0) * sparkle * 0.65;

    // 5. 无缝树底暖金烛晖（取代原圆形光斑贴片，完全贴合雪波凹凸起伏）
    float rXZ = length(vWorldPos.xz);
    float pulse = 0.92 + 0.08 * sin(uTime * 1.8);
    float warmCore = exp(-(rXZ * rXZ) / 42.0);
    float warmWide = pow(max(0.0, 1.0 - rXZ / 15.5), 3.0);
    float warmMask = (warmCore * 0.64 + warmWide * 0.42) * uTreeGlowStrength * pulse;
    vec3 warmColor = mix(vec3(1.0, 0.48, 0.16), vec3(1.0, 0.82, 0.46), smoothstep(13.0, 1.8, rXZ));
    snowBase += warmColor * warmMask * (0.72 + 0.35 * max(N.y, 0.0));

    // 6. 与 Three.js FogExp2 一致的指数雾混合
    float fogFactor = 1.0 - exp(-pow(uFogDensity * dist, 2.0));
    fogFactor = clamp(fogFactor, 0.0, 0.96);

    vec3 finalColor = mix(snowBase, uFogColor, fogFactor);
    gl_FragColor = vec4(finalColor, 1.0);
  }
`;
