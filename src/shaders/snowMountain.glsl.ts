export const snowMountainVertexShader = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vNormalizedHeight;
  varying float vRidgeMask;

  uniform float uMinHeight;
  uniform float uMaxHeight;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vNormalizedHeight = clamp((position.y - uMinHeight) / max(0.001, uMaxHeight - uMinHeight), 0.0, 1.0);
    vRidgeMask = smoothstep(0.35, 0.95, vNormalizedHeight);

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const snowMountainFragmentShader = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uSnowColor;
  uniform vec3 uAuroraTint;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uPeakGlow;
  uniform float uTime;
  uniform float uLayerDepth;

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vNormalizedHeight;
  varying float vRidgeMask;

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
      p = rot * p * 2.04 + vec2(3.1, 7.4);
      a *= 0.5;
    }
    return v;
  }

  // 山脊与岩沟褶皱噪声
  float ridgedFbm(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 3; i++) {
      float n = 1.0 - abs(noise(p) * 2.0 - 1.0);
      v += a * n * n;
      p = rot * p * 2.15 + vec2(5.2, 1.8);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 geomN = normalize(vNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);

    // 基于世界坐标生成多尺度岩石裂隙与沟壑纹理
    vec2 worldXZ = vWorldPos.xz * 0.095 + vec2(uLayerDepth * 4.7);
    float macroNoise = fbm(worldXZ * 0.65);
    float rockDetail = fbm(worldXZ * 2.3 + vec2(0.0, vWorldPos.y * 0.18));
    float gullyNoise = ridgedFbm(worldXZ * 1.45 + vec2(vWorldPos.y * 0.07));

    // 轻微扰动法线以呈现陡峭岩壁与山谷沟壑的立体明暗
    vec3 detailBump = normalize(vec3(
      (rockDetail - 0.5) * 0.42 + (gullyNoise - 0.5) * 0.28,
      0.08,
      (fbm(worldXZ * 2.3 + vec2(11.3, 4.1)) - 0.5) * 0.42
    ));
    vec3 N = normalize(geomN + detailBump * 0.48);

    // 清冷侧月光照亮山体阴阳两面
    vec3 moonDir = normalize(vec3(0.58, 0.68, 0.42));
    float diff = max(dot(N, moonDir), 0.0);
    float geomDiff = max(dot(geomN, moonDir), 0.0);
    float shadowSide = smoothstep(0.0, 0.55, diff);

    // 1. 清晰自然的高山雪线（受高度、坡度、沟壑积雪槽与随机起伏共同影响）
    float slope = clamp(geomN.y, 0.0, 1.0);
    // 沟壑处积雪线略低，峭壁处积雪线略高，形成真实的锯齿状高山雪线
    float snowlineWarp = (macroNoise - 0.5) * 0.16 + (gullyNoise - 0.5) * 0.11;
    float baseSnowline = 0.50 + snowlineWarp - (slope - 0.62) * 0.24;

    // 锐利又自然的雪线过渡带 + 少量悬崖裸岩斑块
    float rawSnowMask = smoothstep(baseSnowline - 0.032, baseSnowline + 0.038, vNormalizedHeight);
    // 山顶极高处（> 0.72）厚实铺雪覆盖绝大部分峰顶，仅极陡峭岩棱微露纹理
    float summitCap = smoothstep(0.68, 0.84, vNormalizedHeight + (macroNoise - 0.5) * 0.08);
    float steepRockBreak = smoothstep(0.52, 0.24, slope) * smoothstep(0.45, 0.82, rockDetail) * (1.0 - summitCap * 0.75);
    float snowMask = clamp(max(rawSnowMask - steepRockBreak * 0.55, summitCap * 0.92), 0.0, 1.0);

    // 雪线下方沟壑里的零星残雪条纹
    float snowChutes = smoothstep(0.64, 0.84, gullyNoise) *
      smoothstep(baseSnowline - 0.16, baseSnowline, vNormalizedHeight) *
      smoothstep(0.42, 0.76, slope) * 0.65;
    snowMask = clamp(max(snowMask, snowChutes), 0.0, 1.0);

    // 2. 深邃寒岩材质（带层理与暗部冷蓝反光）
    vec3 rockDark = uBaseColor * 0.52;
    vec3 rockLit = uBaseColor * 1.48 + vec3(0.06, 0.09, 0.15);
    vec3 rockCol = mix(rockDark, rockLit, shadowSide * 0.78 + rockDetail * 0.25);
    // 岩壁冷灰高光与垂直岩脊刻画
    rockCol *= 0.82 + 0.34 * gullyNoise;

    // 3. 山顶厚雪材质（阳面银白耀雪 + 阴面冰川冷蓝阴影）
    vec3 snowShadow = mix(uSnowColor * 0.52, vec3(0.28, 0.44, 0.68), 0.45);
    vec3 snowLit = mix(uSnowColor, vec3(0.95, 0.98, 1.0), 0.72);
    vec3 snowCol = mix(snowShadow, snowLit, 0.22 + 0.78 * smoothstep(0.05, 0.72, diff * 0.7 + geomDiff * 0.3));
    // 雪面细微风纹起伏
    snowCol *= 0.94 + 0.12 * rockDetail;

    vec3 color = mix(rockCol, snowCol, snowMask);

    // 雪线边缘微亮积雪反差与霜寒层次
    float snowlineBand = exp(-pow((vNormalizedHeight - baseSnowline) * 26.0, 2.0));
    color += vec3(0.14, 0.22, 0.34) * snowlineBand * (0.4 + 0.6 * diff);

    // 山脊顶部极光微光与菲涅尔月辉轮廓
    float rim = pow(1.0 - max(dot(geomN, V), 0.0), 2.8);
    float shimmer = 0.88 + 0.12 * sin(uTime * 0.7 + vWorldPos.x * 0.05 + uLayerDepth);

    color += uAuroraTint * vRidgeMask * (0.08 + 0.22 * rim) * uPeakGlow * shimmer * (0.35 + 0.65 * snowMask);
    color += vec3(0.8, 0.91, 1.0) * rim * vRidgeMask * snowMask * 0.26;

    // 雪顶细碎冰晶微闪
    vec2 sparkleCell = floor(vWorldPos.xz * 0.55);
    float sparkle = step(0.982, hash(sparkleCell)) * snowMask * (0.45 + 0.55 * sin(uTime * 2.4 + vWorldPos.x));
    color += vec3(0.92, 0.97, 1.0) * sparkle * 0.32;

    // 与 Three.js FogExp2 完全一致的指数雾混合
    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-pow(uFogDensity * dist, 2.0));
    fogFactor = clamp(fogFactor, 0.0, 0.94);

    color = mix(color, uFogColor, fogFactor);
    gl_FragColor = vec4(color, 1.0);
  }
`;
