export const auroraVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uWaveAmp;
  uniform float uPhaseOffset;

  varying vec2 vUv;
  varying float vWave;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec3 pos = position;

    float t = uTime * uSpeed + uPhaseOffset;
    // 柔和起伏的极光帷幕波浪
    float wave1 = sin(uv.x * 9.0 + t * 1.15) * uWaveAmp;
    float wave2 = cos(uv.x * 16.0 - t * 0.75 + uv.y * 2.5) * (uWaveAmp * 0.45);
    float wave3 = sin(uv.x * 4.2 + t * 0.45) * (uWaveAmp * 0.8);

    // 底部波浪更舒展，顶部更飘逸
    float verticalFactor = smoothstep(0.0, 1.0, uv.y);
    pos.z += (wave1 + wave2 + wave3) * (0.45 + 0.85 * verticalFactor);
    pos.y += sin(uv.x * 5.0 - t * 0.5) * 1.15 * verticalFactor;

    vWave = wave1 + wave2;
    vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPosition.xyz;

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const auroraFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uIntensity;
  uniform float uPhaseOffset;
  uniform vec3 uColor1;
  uniform vec3 uColor2;
  uniform vec3 uColor3;

  varying vec2 vUv;
  varying float vWave;
  varying vec3 vWorldPos;

  // 轻量 2D 哈希与平滑值噪声
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);

    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));

    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      val += amp * noise(p);
      p = rot * p * 2.02 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return val;
  }

  void main() {
    float t = uTime * uSpeed + uPhaseOffset;

    // 极光竖向光柱纹理
    vec2 rayUv = vec2(vUv.x * 7.5 + sin(t * 0.25) * 0.4, vUv.y * 1.4 - t * 0.14);
    float n1 = fbm(rayUv);
    float n2 = fbm(vec2(vUv.x * 18.0 - t * 0.22, vUv.y * 2.6 - t * 0.35 + n1 * 0.85));
    float rays = smoothstep(0.28, 0.86, n1 * 0.55 + n2 * 0.65);

    // 细密闪烁帘纹
    float shimmer = 0.65 + 0.35 * sin(vUv.x * 46.0 + n1 * 7.0 + t * 1.9);

    // 无硬边四向柔和衰减
    float edgeX = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
    float bottomFade = smoothstep(0.0, 0.26, vUv.y);
    float topFade = pow(1.0 - smoothstep(0.32, 1.0, vUv.y), 1.65);
    float verticalBand = bottomFade * topFade;

    // 底部亮青绿 -> 中部幻彩 -> 顶部紫粉晕染
    vec3 col = mix(uColor1, uColor2, smoothstep(0.18, 0.78, vUv.y + (n1 - 0.5) * 0.25));
    col = mix(col, uColor3, smoothstep(0.55, 0.96, vUv.y) * 0.65);

    // 底部边缘的高亮极光锋面
    float curtainCore = exp(-pow((vUv.y - 0.22) * 5.5, 2.0)) * (0.65 + 0.55 * n2);
    col += uColor1 * curtainCore * 0.55;

    float alpha = verticalBand * edgeX * (0.28 + 0.92 * rays) * shimmer * uIntensity * 0.68;
    alpha = clamp(alpha, 0.0, 0.95);

    if (alpha < 0.003) discard;

    gl_FragColor = vec4(col * (1.1 + curtainCore * 0.75), alpha);
  }
`;
