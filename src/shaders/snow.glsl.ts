export const snowVertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aStyle; // 0.0: 柔粉雪点, 1.0: 旋转六瓣冰晶, 2.0: 斜着飞雪风迹
  attribute vec4 aRandom; // x: phase, y: spinSpeed, z: opacityVar, w: slantSensitivity

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSizeScale;
  uniform float uWindStrength;
  uniform float uFogDensity;

  varying float vStyle;
  varying float vAlpha;
  varying float vRotation;
  varying float vSlantMix;
  varying float vWarmTint;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(1.0, -mvPosition.z);
    gl_PointSize = clamp(aSize * uSizeScale * 13.5 * uPixelRatio * (18.0 / dist), 1.4, 48.0);

    vStyle = aStyle;
    vRotation = aRandom.x * 6.2831853 + uTime * aRandom.y;
    vSlantMix = clamp(uWindStrength * aRandom.w * 0.55, 0.0, 1.0);

    // 垂直出没柔和渐变 + 指数雾远距衰减
    float heightFade = smoothstep(-0.3, 1.4, position.y) * (1.0 - smoothstep(38.0, 44.0, position.y));
    float fogFade = exp(-pow(uFogDensity * dist * 0.72, 2.0));
    vAlpha = clamp(aRandom.z * heightFade * fogFade, 0.0, 1.0);

    // 靠近圣诞树底暖光区域的雪花柔和染上暖金烛晖
    float radialXZ = length(position.xz);
    float nearTree = (1.0 - smoothstep(3.5, 11.0, radialXZ)) * (1.0 - smoothstep(1.5, 10.0, position.y));
    vWarmTint = clamp(nearTree * 0.65, 0.0, 0.65);
  }
`;

export const snowFragmentShader = /* glsl */ `
  varying float vStyle;
  varying float vAlpha;
  varying float vRotation;
  varying float vSlantMix;
  varying float vWarmTint;

  void main() {
    if (vAlpha <= 0.01) discard;

    vec2 uv = gl_PointCoord - vec2(0.5);
    float mask = 0.0;

    if (vStyle < 0.5) {
      // 0: 柔和粉雪/前景柔焦大雪
      float d = length(uv);
      if (d > 0.5) discard;
      float core = exp(-d * d * 18.0);
      float halo = exp(-d * d * 5.5) * 0.55;
      mask = core + halo;
    } else if (vStyle < 1.5) {
      // 1: 旋转六角冰晶雪花
      float c = cos(vRotation);
      float s = sin(vRotation);
      vec2 rUv = mat2(c, -s, s, c) * uv;
      float d = length(rUv);
      if (d > 0.5) discard;

      float angle = atan(rUv.y, rUv.x);
      float petals = 0.5 + 0.5 * cos(angle * 6.0);
      float arms = pow(petals, 3.2) * smoothstep(0.49, 0.08, d);
      float subRibs = pow(0.5 + 0.5 * cos(angle * 12.0), 4.0) * smoothstep(0.36, 0.14, d) * 0.45;
      float crystalCore = exp(-d * d * 26.0);
      float frostHalo = exp(-d * d * 7.5) * 0.34;
      mask = crystalCore + arms * 0.68 + subRibs + frostHalo;
    } else {
      // 2: 斜着飞雪（风吹斜向拉丝雪痕）
      float slantAngle = mix(0.35, 0.88, vSlantMix);
      float c = cos(slantAngle);
      float s = sin(slantAngle);
      vec2 rUv = mat2(c, -s, s, c) * uv;
      vec2 stretched = vec2(
        rUv.x * mix(1.0, 0.45, vSlantMix),
        rUv.y * mix(1.0, 2.15, vSlantMix)
      );
      float d = length(stretched);
      if (d > 0.5) discard;

      float streakCore = exp(-d * d * 20.0);
      float streakTail = exp(-d * d * 6.5) * 0.48;
      mask = streakCore + streakTail;
    }

    float alpha = clamp(mask * vAlpha, 0.0, 0.92);
    if (alpha < 0.01) discard;

    vec3 coolIce = vec3(0.88, 0.95, 1.0);
    vec3 warmCandle = vec3(1.0, 0.9, 0.72);
    vec3 finalColor = mix(coolIce, warmCandle, vWarmTint);

    gl_FragColor = vec4(finalColor, alpha);
  }
`;
