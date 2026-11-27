export const photoFrameVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPosition.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const photoFrameFragmentShader = /* glsl */ `
  uniform sampler2D uTexture;
  uniform float uTime;
  uniform float uCardAspect;
  uniform float uImageAspect;
  uniform float uBorderRadius;
  uniform float uFrameGlow;
  uniform float uFocusFactor;
  uniform float uOpacity;
  uniform float uFrameStyle; // 0.0: 金属, 1.0: 木质, 2.0: 不锈钢
  uniform vec3 uFrameColor;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  // 2D 圆角矩形有向距离场（SDF）
  float sdRoundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + vec2(r);
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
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

  void main() {
    float isWood = clamp(1.0 - abs(uFrameStyle - 1.0), 0.0, 1.0);
    float isSteel = smoothstep(1.5, 2.0, uFrameStyle);
    float isMetal = clamp(1.0 - isWood - isSteel, 0.0, 1.0);

    // 归一化到 [-aspect*0.5, aspect*0.5] x [-0.5, 0.5] 空间以保证四角圆弧等比无拉伸
    vec2 p = (vUv - 0.5) * vec2(uCardAspect, 1.0);
    vec2 halfSize = vec2(uCardAspect * 0.5, 0.5);
    float radius = clamp(uBorderRadius, 0.01, 0.22);

    float outerDist = sdRoundedBox(p, halfSize - vec2(0.012), radius);
    if (outerDist > 0.004) discard;

    // 外缘抗锯齿平滑裁剪
    float outerAlpha = 1.0 - smoothstep(-0.006, 0.004, outerDist);

    // 木质相框略厚以突显榫卯木框质感，金属与不锈钢相框纤细锐利
    float borderThickness = 0.036 * isMetal + 0.052 * isWood + 0.038 * isSteel;
    float innerDist = sdRoundedBox(
      p,
      halfSize - vec2(0.012 + borderThickness),
      max(0.005, radius - borderThickness * 0.65)
    );
    float isPhoto = 1.0 - smoothstep(-0.004, 0.004, innerDist);

    float edgeHighlight = exp(-abs(outerDist + 0.014) * 58.0);
    float innerRim = exp(-abs(innerDist) * 75.0);

    // 1) 金属材质边框：拉丝纹理 + 镜面动态流光扫过 + 锐利高光倒角
    float brushedMetal = 0.92 + 0.08 * sin((vUv.x + vUv.y * 0.35) * 180.0);
    float sweep = sin(vUv.x * 5.0 - vUv.y * 4.0 + uTime * 1.9) * 0.5 + 0.5;
    float shimmer = 0.72 + 0.52 * pow(sweep, 2.2);
    vec3 metalFrame = uFrameColor * brushedMetal * (0.76 + 0.58 * shimmer + edgeHighlight * 1.05 + innerRim * 0.5);
    metalFrame += vec3(1.0, 0.98, 0.92) * pow(sweep, 4.0) * 0.22;
    metalFrame *= (0.74 + uFrameGlow * 0.65 + uFocusFactor * 0.45);

    // 2) 木质材质边框：胡桃木自然年轮木纹 + 45° 斜接拼框明暗 + 温润清漆内槽
    bool isHorizontalRail = abs(p.y) / halfSize.y > abs(p.x) / halfSize.x;
    vec2 grainCoord = isHorizontalRail ? vec2(p.x * 7.5, p.y * 58.0) : vec2(p.y * 7.5, p.x * 58.0);
    float woodWarp = noise(grainCoord * vec2(0.8, 0.22)) * 3.8 + noise(grainCoord * vec2(2.2, 0.6)) * 1.4;
    float woodRings = sin(grainCoord.y * 0.75 + woodWarp) * 0.5 + 0.5;
    float fineFiber = noise(grainCoord * vec2(0.5, 3.2));

    vec3 woodDark = uFrameColor * vec3(0.46, 0.34, 0.24);
    vec3 woodMid = uFrameColor * vec3(0.95, 0.86, 0.76);
    vec3 woodLight = uFrameColor * vec3(1.22, 1.08, 0.92);
    vec3 woodColor = mix(woodDark, woodMid, smoothstep(0.15, 0.85, woodRings));
    woodColor = mix(woodColor, woodLight, fineFiber * 0.28);

    // 木框斜接榫缝微阴影与立体坡面光影
    float miterDiag = abs(abs(p.x) / halfSize.x - abs(p.y) / halfSize.y);
    float miterSeam = 1.0 - 0.28 * exp(-miterDiag * 55.0);
    float bevelShade = isHorizontalRail ? (p.y > 0.0 ? 1.12 : 0.84) : (p.x < 0.0 ? 1.06 : 0.9);
    float woodInnerGold = innerRim * 0.48 * (0.5 + uFrameGlow * 0.5);

    vec3 woodFrame = woodColor * miterSeam * bevelShade * (0.85 + uFocusFactor * 0.22);
    woodFrame += vec3(1.0, 0.88, 0.68) * (edgeHighlight * 0.22 * uFrameGlow + woodInnerGold);

    // 3) 不锈钢材质边框：顺框精密拉丝细纹 + 冷冽铬银各向异性反光 + 锐利斜接倒角
    float railAxis = isHorizontalRail ? p.y : p.x;
    float alongAxis = isHorizontalRail ? p.x : p.y;
    float hairline = sin(railAxis * 340.0 + noise(vec2(alongAxis * 6.0, railAxis * 90.0)) * 2.2) * 0.5 + 0.5;
    float microGrain = noise(vec2(alongAxis * 14.0, railAxis * 220.0));
    float brushMask = mix(0.84, 1.08, hairline * 0.65 + microGrain * 0.35);

    float viewShift = dot(normalize(vViewDir), normalize(vec3(0.55, 0.72, 0.42)));
    float anisoWave = sin((p.x * 4.5 + p.y * 2.8) + viewShift * 3.0 + uTime * 0.75) * 0.5 + 0.5;
    float chromeBand = pow(anisoWave, 2.4);
    float specStreak = pow(sin((p.x * 7.2 - p.y * 5.4) + viewShift * 2.2 - uTime * 0.95) * 0.5 + 0.5, 5.0);

    vec3 steelDark = uFrameColor * vec3(0.42, 0.47, 0.54);
    vec3 steelMid = uFrameColor * vec3(0.84, 0.90, 0.97);
    vec3 steelBright = vec3(0.96, 0.99, 1.0);

    vec3 steelBase = mix(steelDark, steelMid, 0.35 + 0.65 * chromeBand);
    steelBase = mix(steelBase, steelBright, specStreak * 0.55);
    steelBase *= brushMask * (0.82 + 0.26 * bevelShade) * miterSeam;

    // 锐利外倒角高光与抛光内唇银线
    float chamferGlow = (edgeHighlight * 1.15 + innerRim * 0.82) * (0.55 + 0.55 * uFrameGlow);
    vec3 steelFrame = steelBase * (0.82 + uFrameGlow * 0.32 + uFocusFactor * 0.35) + steelBright * chamferGlow * 0.65;

    vec3 frameSurface = metalFrame * isMetal + woodFrame * isWood + steelFrame * isSteel;
    vec3 finalColor;

    if (gl_FrontFacing) {
      // 保持照片原始纵横比进行 cover 裁切采样
      float inset = 0.045 * isMetal + 0.062 * isWood + 0.048 * isSteel;
      vec2 innerUv = (vUv - inset) / (1.0 - inset * 2.0);
      vec2 coverUv = innerUv - 0.5;
      float innerAspect = uCardAspect;
      if (uImageAspect > innerAspect) {
        coverUv.x *= innerAspect / uImageAspect;
      } else {
        coverUv.y *= uImageAspect / innerAspect;
      }
      coverUv += 0.5;

      vec3 texColor = texture2D(uTexture, clamp(coverUv, 0.002, 0.998)).rgb;

      float fresnel = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewDir))), 3.0);
      vec3 glassSheen = vec3(0.85, 0.94, 1.0) * fresnel * (0.15 * isMetal + 0.09 * isWood + 0.18 * isSteel);
      vec3 photoCol = texColor * (0.94 + uFocusFactor * 0.14) + glassSheen;

      finalColor = mix(frameSurface, photoCol, isPhoto);
      finalColor += uFrameColor * innerRim * (0.25 * isMetal + 0.14 * isWood + 0.22 * isSteel) * uFrameGlow * (0.45 + uFocusFactor * 0.7);
    } else {
      // 背面随相框材质切换：金属为极夜磨砂星卡，木质为深胡桃实木背板，不锈钢为横向拉丝暗银钢板
      vec2 centered = (vUv - 0.5) * vec2(uCardAspect, 1.0);
      float rDist = length(centered);
      float starAngle = atan(centered.y, centered.x);
      float starShape = 0.12 + 0.055 * cos(starAngle * 6.0);
      float emblem = smoothstep(starShape + 0.01, starShape - 0.005, rDist);

      vec3 metalBack = mix(vec3(0.06, 0.11, 0.22), vec3(0.11, 0.19, 0.34), 1.0 - rDist * 1.1);
      float backWoodGrain = sin(vUv.y * 42.0 + noise(vUv * 8.0) * 3.0) * 0.5 + 0.5;
      vec3 woodBack = mix(uFrameColor * 0.3, uFrameColor * 0.48, backWoodGrain);
      float backSteelGrain = sin(vUv.y * 280.0) * 0.5 + 0.5;
      vec3 steelBack = mix(vec3(0.16, 0.19, 0.24), vec3(0.28, 0.33, 0.40), backSteelGrain * 0.55 + (1.0 - rDist * 0.9) * 0.45);

      vec3 backBase = metalBack * isMetal + woodBack * isWood + steelBack * isSteel;
      vec3 emblemCol = uFrameColor * 0.85 * isMetal + vec3(0.98, 0.84, 0.52) * isWood + vec3(0.86, 0.93, 1.0) * isSteel;
      vec3 backPattern = mix(backBase, emblemCol, emblem * 0.65);
      finalColor = mix(frameSurface * 0.82, backPattern, isPhoto);
    }

    float finalAlpha = outerAlpha * uOpacity;
    if (finalAlpha < 0.01) discard;

    gl_FragColor = vec4(finalColor, finalAlpha);
  }
`;
