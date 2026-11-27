export const particleVertexShader = /* glsl */ `
  attribute vec3 aTargetPos;
  attribute vec4 aRandom; // x: sizeScale, y: phase, z: tintMix, w: staggerDelay
  attribute float aRole;  // 0.0: foliage, 1.0: accent ornament, 2.0: gold garland, 3.0: topper star

  uniform float uTime;
  uniform float uMorphProgress;
  uniform float uSwirlStrength;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform float uModeIndex; // 0: SCATTER, 1: TREE, 2: RING, 3: FOCUS

  varying float vRole;
  varying float vTwinkle;
  varying float vTintMix;
  varying float vDepthFade;

  float easeOutCubic(float t) {
    float inv = 1.0 - t;
    return 1.0 - inv * inv * inv;
  }

  void main() {
    float delay = aRandom.w * 0.32;
    float localT = clamp((uMorphProgress - delay) / max(0.001, 1.0 - delay), 0.0, 1.0);
    float eased = easeOutCubic(localT);

    vec3 pos = mix(position, aTargetPos, eased);

    // 形态过渡时的螺旋星流弧线
    float arc = sin(eased * 3.14159265);
    float swirlAngle = arc * uSwirlStrength * (0.45 + aRandom.x * 0.85) * (aRandom.z > 0.5 ? 1.0 : -1.0);
    float cs = cos(swirlAngle);
    float sn = sin(swirlAngle);
    pos.xz = mat2(cs, -sn, sn, cs) * pos.xz;
    pos.y += arc * (aRandom.y - 0.5) * 2.2;

    // 静息呼吸与微漂浮
    float phase = aRandom.y * 6.2831853;
    float floatAmp = mix(0.28, 0.07, step(0.5, uModeIndex) * (1.0 - step(1.5, uModeIndex)));
    if (aRole > 2.5) {
      floatAmp = 0.03; // 树顶星辰更稳重
    }
    pos.x += sin(uTime * 0.9 + phase) * floatAmp;
    pos.y += cos(uTime * 1.15 + phase * 1.3) * floatAmp * 0.85;
    pos.z += sin(uTime * 0.75 + phase * 0.7) * floatAmp;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float roleSizeBoost = 1.0;
    if (aRole > 0.5 && aRole < 1.5) roleSizeBoost = 1.55;      // 彩球装饰
    else if (aRole >= 1.5 && aRole < 2.5) roleSizeBoost = 1.32; // 金色螺旋彩带
    else if (aRole >= 2.5) roleSizeBoost = 1.85;                // 树顶五角星

    float twinkle = 0.58 + 0.42 * sin(uTime * (2.2 + aRandom.x * 2.6) + phase);
    vTwinkle = twinkle;
    vRole = aRole;
    vTintMix = aRandom.z;

    float dist = max(1.0, -mvPosition.z);
    vDepthFade = clamp(1.12 - dist * 0.012, 0.35, 1.0);

    float pointSize = (8.8 * uSize * aRandom.x * roleSizeBoost * (0.85 + 0.25 * twinkle)) * uPixelRatio;
    gl_PointSize = clamp(pointSize * (16.0 / dist), 1.5, 34.0);
  }
`;

export const particleFragmentShader = /* glsl */ `
  uniform float uGlow;
  uniform float uBrightness;
  uniform vec3 uPrimaryColor;
  uniform vec3 uAccentColor;
  uniform vec3 uGoldColor;

  varying float vRole;
  varying float vTwinkle;
  varying float vTintMix;
  varying float vDepthFade;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    // 精致锐利核心 + 可控柔光晕，防止粒子高密度叠加过曝发白
    float core = exp(-d * d * 42.0);
    float haloSpread = mix(14.0, 4.2, clamp((uGlow - 0.4) / 3.6, 0.0, 1.0));
    float halo = exp(-d * d * haloSpread) * 0.42 * uGlow;

    // 金色与树顶星叠加精致十字星芒
    float starFlare = 0.0;
    if (vRole >= 1.5) {
      float ax = exp(-abs(uv.y) * 30.0) * exp(-abs(uv.x) * 8.0);
      float ay = exp(-abs(uv.x) * 30.0) * exp(-abs(uv.y) * 8.0);
      starFlare = (ax + ay) * (vRole >= 2.5 ? 0.65 : 0.32);
    }

    // 根据角色混合宝石质感色彩并分配能量权重
    vec3 baseColor;
    float roleEnergy;
    float whiteHot;
    if (vRole < 0.5) {
      // 松针主色调：浓郁翡翠青绿，微带冷白霜感
      baseColor = mix(uPrimaryColor * 0.85, vec3(0.45, 0.92, 0.95), vTintMix * 0.26);
      roleEnergy = 0.36;
      whiteHot = 0.08;
    } else if (vRole < 1.5) {
      // 节日彩球：浓郁红宝石 / 极光冰蓝
      baseColor = mix(uAccentColor, vec3(0.32, 0.78, 1.0), step(0.7, vTintMix) * 0.75);
      roleEnergy = 0.72;
      whiteHot = 0.16;
    } else if (vRole < 2.5) {
      // 金色星光螺旋彩带
      baseColor = mix(uGoldColor, vec3(1.0, 0.92, 0.65), vTintMix * 0.35);
      roleEnergy = 0.62;
      whiteHot = 0.18;
    } else {
      // 树顶闪耀星辰
      baseColor = mix(uGoldColor, vec3(1.0, 0.97, 0.82), 0.55);
      roleEnergy = 0.92;
      whiteHot = 0.28;
    }

    float intensity = (core * 1.15 + halo + starFlare) * roleEnergy * uBrightness * vTwinkle * vDepthFade;
    vec3 finalColor = baseColor * intensity + vec3(1.0, 0.98, 0.92) * core * whiteHot * uBrightness;

    float alpha = clamp((core * 0.95 + halo * 0.75 + starFlare * 0.6) * (0.45 + roleEnergy * 0.55) * vDepthFade, 0.0, 0.95);
    if (alpha < 0.008) discard;

    gl_FragColor = vec4(finalColor, alpha);
  }
`;
