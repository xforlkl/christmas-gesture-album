import * as THREE from 'three';
import { AppMode, VisualConfig } from '../config/defaults';
import { auroraFragmentShader, auroraVertexShader } from '../shaders/aurora.glsl';
import { snowFragmentShader, snowVertexShader } from '../shaders/snow.glsl';
import { snowGroundFragmentShader, snowGroundVertexShader } from '../shaders/snowGround.glsl';
import {
  snowMountainFragmentShader,
  snowMountainVertexShader,
} from '../shaders/snowMountain.glsl';

const MAX_SNOW_COUNT = 5200;
const FIXED_SNOW_SIZE = 0.4;

interface SnowData {
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  positions: Float32Array;
  baseVelocities: Float32Array;
  styles: Float32Array;
  randoms: Float32Array;
  maxCount: number;
}

export class Environment {
  public readonly group = new THREE.Group();

  private readonly auroraMaterials: THREE.ShaderMaterial[] = [];
  private readonly mountainMaterials: THREE.ShaderMaterial[] = [];
  private readonly treeWarmLight: THREE.PointLight;
  private readonly snowGroundMat: THREE.ShaderMaterial;
  private readonly snowData: SnowData;
  private readonly starPoints: THREE.Points;
  private readonly softDotTexture: THREE.CanvasTexture;

  private snowFallSpeed: number;
  private snowCount: number;
  private snowWind: number;
  private baseGlowStrength: number;
  private currentTreeGlowWeight = 0.5;

  constructor(config: VisualConfig, fogColor: THREE.Color) {
    this.snowFallSpeed = config.snowFallSpeed;
    this.snowCount = THREE.MathUtils.clamp(Math.round(config.snowCount), 100, MAX_SNOW_COUNT);
    this.snowWind = config.snowWind;
    this.baseGlowStrength = config.treeBaseGlow;
    this.softDotTexture = this.createSoftDotTexture();

    // 1. 远景星空穹顶
    this.starPoints = this.createBackgroundStars();
    this.group.add(this.starPoints);

    // 2. 层叠雪山群（近/中/远三层环绕弧形山脉）
    this.createLayeredMountains(config, fogColor);

    // 3. 多层流动极光帷幕
    this.createAuroraRibbons(config);

    // 4. 起伏雪丘雪地（自定义风纹冰晶着色器 + 无缝树底暖光）
    this.snowGroundMat = this.createSnowGround(config, fogColor);
    this.treeWarmLight = new THREE.PointLight(0xffb85c, 2.8, 22, 1.6);
    this.treeWarmLight.position.set(0, 1.5, 0);
    this.group.add(this.treeWarmLight);

    // 5. 多层飘雪与斜着飞雪
    this.snowData = this.createFallingSnow(config);
  }

  private createSoftDotTexture(): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.75)');
    grad.addColorStop(0.75, 'rgba(255,255,255,0.18)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  private createBackgroundStars(): THREE.Points {
    const count = 1600;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    const palette = [
      new THREE.Color('#dbeafe'),
      new THREE.Color('#fef3c7'),
      new THREE.Color('#a5f3fc'),
      new THREE.Color('#e0e7ff'),
    ];

    for (let i = 0; i < count; i++) {
      const radius = 115 + Math.random() * 65;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.12 + Math.random() * 0.88); // 主要分布在地平线以上

      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.cos(phi);
      positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

      const col = palette[Math.floor(Math.random() * palette.length)];
      const brightness = 0.55 + Math.random() * 0.45;
      colors[i * 3] = col.r * brightness;
      colors[i * 3 + 1] = col.g * brightness;
      colors[i * 3 + 2] = col.b * brightness;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
      size: 1.35,
      map: this.softDotTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });

    return new THREE.Points(geometry, material);
  }

  private pseudoNoise(x: number, seed: number): number {
    return (
      Math.sin(x * 1.1 + seed) * 0.5 +
      Math.sin(x * 2.37 + seed * 1.9) * 0.28 +
      Math.cos(x * 4.71 - seed * 0.7) * 0.14 +
      Math.sin(x * 9.3 + seed * 3.1) * 0.08
    );
  }

  private createMountainRingMesh(params: {
    innerRadius: number;
    outerRadius: number;
    maxHeight: number;
    seed: number;
    baseColor: string;
    snowColor: string;
    layerDepth: number;
    config: VisualConfig;
    fogColor: THREE.Color;
  }): THREE.Mesh {
    const radialSegs = 220;
    const depthSegs = 24;
    const geometry = new THREE.BufferGeometry();

    const vertices: number[] = [];
    const indices: number[] = [];

    for (let d = 0; d <= depthSegs; d++) {
      const v = d / depthSegs; // 0 = 内山脚, 0.5 = 主山脊, 1 = 外山脚
      const radius = THREE.MathUtils.lerp(params.innerRadius, params.outerRadius, v);
      // 陡峭高山脊剖面：坡腰舒展，主脊峻峭
      const ridgeProfile = Math.sin(v * Math.PI);
      const sharpenedProfile = Math.pow(ridgeProfile, 1.28);

      for (let r = 0; r <= radialSegs; r++) {
        const u = r / radialSegs;
        const angle = u * Math.PI * 2;

        // 多频尖锐山峰（ridged multifractal 风格，营造阿尔卑斯锯齿峰脊）
        const n1 = Math.abs(this.pseudoNoise(angle * 3.0, params.seed));
        const n2 = Math.abs(this.pseudoNoise(angle * 7.0, params.seed + 7.4));
        const n3 = Math.abs(this.pseudoNoise(angle * 15.0, params.seed + 13.9));
        const sharpPeak =
          Math.pow(0.28 + n1 * 0.72, 1.45) +
          Math.pow(n2, 1.2) * 0.36 +
          n3 * 0.14;

        // 沿坡面向下延伸的山肋与沟壑（rib/gully）立体起伏
        const flankFactor = Math.sin(v * Math.PI * 2.0);
        const ribWave =
          (Math.sin(angle * 23.0 + params.seed + flankFactor * 0.8) * 0.55 +
            Math.cos(angle * 41.0 - params.seed * 1.4 + v * 5.0) * 0.45) *
          0.95 *
          ridgeProfile;

        // 稍微曲折的主山脊走向，避免机械圆环感
        const ridgeWobble = Math.sin(angle * 5.0 + params.seed) * 2.8 * ridgeProfile;
        const backBias = 0.74 + 0.36 * (0.5 - 0.5 * Math.cos(angle));

        const y =
          -1.4 +
          (params.maxHeight * sharpPeak * backBias) * sharpenedProfile +
          ribWave;

        const rFinal = radius + ridgeWobble;
        const x = Math.sin(angle) * rFinal;
        const z = Math.cos(angle) * rFinal;
        vertices.push(x, y, z);
      }
    }

    const rowStride = radialSegs + 1;
    for (let d = 0; d < depthSegs; d++) {
      for (let r = 0; r < radialSegs; r++) {
        const a = d * rowStride + r;
        const b = a + 1;
        const c = (d + 1) * rowStride + r;
        const e = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, e);
      }
    }

    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    const material = new THREE.ShaderMaterial({
      vertexShader: snowMountainVertexShader,
      fragmentShader: snowMountainFragmentShader,
      uniforms: {
        uMinHeight: { value: -1.4 },
        uMaxHeight: { value: params.maxHeight * 1.15 },
        uBaseColor: { value: new THREE.Color(params.baseColor) },
        uSnowColor: { value: new THREE.Color(params.snowColor) },
        uAuroraTint: { value: new THREE.Color(params.config.auroraColor1) },
        uFogColor: { value: params.fogColor.clone() },
        uFogDensity: { value: params.config.fogDensity },
        uPeakGlow: { value: 1.0 },
        uTime: { value: 0 },
        uLayerDepth: { value: params.layerDepth },
      },
      side: THREE.DoubleSide,
    });

    this.mountainMaterials.push(material);
    return new THREE.Mesh(geometry, material);
  }

  private createLayeredMountains(config: VisualConfig, fogColor: THREE.Color): void {
    // 扩大环绕山谷半径（最近山脚 innerRadius = 54），确保镜头拉远到最大缩放距离(44)时仍完全位于雪山内侧不被遮挡
    const layers = [
      {
        innerRadius: 54,
        outerRadius: 80,
        maxHeight: 16.5,
        seed: 1.7,
        baseColor: '#132138',
        snowColor: '#d9ecff',
        layerDepth: 0.3,
      },
      {
        innerRadius: 74,
        outerRadius: 112,
        maxHeight: 26.5,
        seed: 9.3,
        baseColor: '#0e192e',
        snowColor: '#bdd9f7',
        layerDepth: 1.1,
      },
      {
        innerRadius: 104,
        outerRadius: 152,
        maxHeight: 39.0,
        seed: 18.6,
        baseColor: '#0a1224',
        snowColor: '#9bc0ea',
        layerDepth: 2.2,
      },
    ];

    for (const layer of layers) {
      const mesh = this.createMountainRingMesh({
        ...layer,
        config,
        fogColor,
      });
      this.group.add(mesh);
    }
  }

  private createAuroraRibbons(config: VisualConfig): void {
    const ribbonConfigs = [
      {
        radius: 82,
        arcStart: -Math.PI * 0.85,
        arcLength: Math.PI * 1.7,
        height: 26,
        baseY: 25,
        waveAmp: 4.8,
        phase: 0.0,
        tiltX: 0.08,
      },
      {
        radius: 98,
        arcStart: -Math.PI * 0.72,
        arcLength: Math.PI * 1.45,
        height: 30,
        baseY: 30,
        waveAmp: 5.8,
        phase: 2.3,
        tiltX: -0.05,
      },
      {
        radius: 114,
        arcStart: -Math.PI * 0.95,
        arcLength: Math.PI * 1.9,
        height: 28,
        baseY: 35,
        waveAmp: 6.5,
        phase: 4.6,
        tiltX: 0.04,
      },
    ];

    for (const cfg of ribbonConfigs) {
      const segX = 96;
      const segY = 16;
      const geometry = new THREE.PlaneGeometry(1, cfg.height, segX, segY);
      const posAttr = geometry.attributes.position as THREE.BufferAttribute;

      for (let i = 0; i < posAttr.count; i++) {
        const u = posAttr.getX(i) + 0.5; // 0..1
        const localY = posAttr.getY(i);
        const angle = cfg.arcStart + u * cfg.arcLength;

        const x = Math.sin(angle) * cfg.radius;
        const z = -Math.cos(angle) * cfg.radius;
        const y = cfg.baseY + localY + Math.sin(u * Math.PI) * 3.5;

        posAttr.setXYZ(i, x, y, z);
      }

      geometry.computeVertexNormals();

      const material = new THREE.ShaderMaterial({
        vertexShader: auroraVertexShader,
        fragmentShader: auroraFragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uSpeed: { value: config.auroraSpeed },
          uIntensity: { value: config.auroraIntensity },
          uWaveAmp: { value: cfg.waveAmp },
          uPhaseOffset: { value: cfg.phase },
          uColor1: { value: new THREE.Color(config.auroraColor1) },
          uColor2: { value: new THREE.Color(config.auroraColor2) },
          uColor3: { value: new THREE.Color('#ff70c8') },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.rotation.x = cfg.tiltX;
      this.auroraMaterials.push(material);
      this.group.add(mesh);
    }
  }

  private createSnowGround(config: VisualConfig, fogColor: THREE.Color): THREE.ShaderMaterial {
    const planeGeo = new THREE.PlaneGeometry(260, 260, 180, 180);
    planeGeo.rotateX(-Math.PI / 2);

    const pos = planeGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const dist = Math.hypot(x, z);

      // 树底核心空地 (dist <= 6.4) 保持平整，确保树干、18个礼盒与5组固定蜡烛盘稳稳贴地不穿模
      const nearRamp = THREE.MathUtils.smoothstep(dist, 6.4, 17.0);
      const farRamp = THREE.MathUtils.smoothstep(dist, 15.0, 38.0);

      // 多方向旋转斜波叠加，雕刻自然非网格化的连绵雪丘与风吹雪堆
      const rx1 = x * 0.82 - z * 0.57;
      const rz1 = x * 0.57 + z * 0.82;
      const rx2 = x * 0.36 + z * 0.93;
      const rz2 = -x * 0.93 + z * 0.36;

      const nearPillows =
        (Math.sin(rx1 * 0.19) * Math.cos(rz1 * 0.16) * 0.62 +
          Math.sin(rx2 * 0.31 + 1.2) * 0.28 +
          Math.cos(dist * 0.24 - 0.6) * 0.22) *
        nearRamp;

      const farDrifts =
        (Math.sin(rx1 * 0.085 + 0.7) * Math.cos(rz2 * 0.078) * 1.12 +
          Math.sin((rx2 + rz1) * 0.125) * 0.45 +
          Math.cos(dist * 0.095) * 0.32) *
        farRamp;

      // 温和限制近/中景雪丘最大隆起高度，避免任何角度遮挡最低机位(y >= 2.4)或礼盒
      const rawHill = nearPillows + farDrifts;
      const maxAllowance = dist < 44 ? 1.72 : 2.35;
      const clampedHill = THREE.MathUtils.clamp(rawHill, -0.58, maxAllowance);

      pos.setY(i, clampedHill - 0.18);
    }
    planeGeo.computeVertexNormals();

    const material = new THREE.ShaderMaterial({
      vertexShader: snowGroundVertexShader,
      fragmentShader: snowGroundFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uFogColor: { value: fogColor.clone() },
        uFogDensity: { value: config.fogDensity },
        uAuroraTint: { value: new THREE.Color(config.auroraColor1) },
        uAuroraIntensity: { value: config.auroraIntensity },
        uTreeGlowStrength: { value: config.treeBaseGlow },
      },
    });

    const ground = new THREE.Mesh(planeGeo, material);
    ground.receiveShadow = false;
    this.group.add(ground);
    return material;
  }

  private createFallingSnow(config: VisualConfig): SnowData {
    const maxCount = MAX_SNOW_COUNT;
    const positions = new Float32Array(maxCount * 3);
    const baseVelocities = new Float32Array(maxCount * 3);
    const sizes = new Float32Array(maxCount);
    const styles = new Float32Array(maxCount);
    const randoms = new Float32Array(maxCount * 4);

    for (let i = 0; i < maxCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 120;
      positions[i * 3 + 1] = Math.random() * 44;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 120;

      const archetype = i % 3;
      const i4 = i * 4;
      randoms[i4] = Math.random(); // phase

      if (archetype === 0) {
        // 35% 斜着飞雪：迎风斜掠、轨迹拉长、较小颗轻盈高速
        styles[i] = 2.0;
        sizes[i] = 0.55 + Math.random() * 1.0;
        baseVelocities[i * 3] = 0.8 + Math.random() * 1.2;
        baseVelocities[i * 3 + 1] = -(1.9 + Math.random() * 1.5);
        baseVelocities[i * 3 + 2] = 0.25 + Math.random() * 0.65;
        randoms[i4 + 1] = (Math.random() - 0.5) * 0.4;
        randoms[i4 + 2] = 0.55 + Math.random() * 0.35;
        randoms[i4 + 3] = 0.85 + Math.random() * 0.5;
      } else if (archetype === 1) {
        // 35% 旋转六角冰晶雪花：大小错落丰富，缓缓飘摇旋转
        styles[i] = 1.0;
        sizes[i] = 0.95 + Math.pow(Math.random(), 1.3) * 1.9;
        baseVelocities[i * 3] = (Math.random() - 0.5) * 0.45;
        baseVelocities[i * 3 + 1] = -(0.55 + Math.random() * 0.8);
        baseVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.45;
        randoms[i4 + 1] = (Math.random() > 0.5 ? 1 : -1) * (0.4 + Math.random() * 1.2);
        randoms[i4 + 2] = 0.6 + Math.random() * 0.35;
        randoms[i4 + 3] = 0.18 + Math.random() * 0.24;
      } else {
        // 30% 细密霜尘雪粉 + 少量前景柔焦大雪绒团
        styles[i] = 0.0;
        const isBigPuff = Math.random() < 0.22;
        sizes[i] = isBigPuff ? 1.6 + Math.random() * 0.9 : 0.38 + Math.random() * 0.47;
        baseVelocities[i * 3] = (Math.random() - 0.5) * 0.4;
        baseVelocities[i * 3 + 1] = isBigPuff
          ? -(0.7 + Math.random() * 0.5)
          : -(0.85 + Math.random() * 0.7);
        baseVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
        randoms[i4 + 1] = 0.0;
        randoms[i4 + 2] = isBigPuff ? 0.42 + Math.random() * 0.25 : 0.5 + Math.random() * 0.4;
        randoms[i4 + 3] = 0.22 + Math.random() * 0.28;
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aStyle', new THREE.BufferAttribute(styles, 1));
    geometry.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 4));
    geometry.setDrawRange(0, this.snowCount);

    const material = new THREE.ShaderMaterial({
      vertexShader: snowVertexShader,
      fragmentShader: snowFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uSizeScale: { value: FIXED_SNOW_SIZE },
        uWindStrength: { value: config.snowWind },
        uFogDensity: { value: config.fogDensity },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    this.group.add(points);

    return {
      geometry,
      material,
      positions,
      baseVelocities,
      styles,
      randoms,
      maxCount,
    };
  }

  public applyConfig(config: VisualConfig): void {
    this.snowFallSpeed = config.snowFallSpeed;
    this.snowWind = config.snowWind;
    this.snowCount = THREE.MathUtils.clamp(Math.round(config.snowCount), 100, MAX_SNOW_COUNT);
    this.baseGlowStrength = config.treeBaseGlow;

    this.snowData.geometry.setDrawRange(0, this.snowCount);
    this.snowData.material.uniforms.uWindStrength.value = this.snowWind;
    this.snowData.material.uniforms.uFogDensity.value = config.fogDensity;

    const c1 = new THREE.Color(config.auroraColor1);
    const c2 = new THREE.Color(config.auroraColor2);

    this.snowGroundMat.uniforms.uFogDensity.value = config.fogDensity;
    this.snowGroundMat.uniforms.uAuroraTint.value.copy(c1);
    this.snowGroundMat.uniforms.uAuroraIntensity.value = config.auroraIntensity;

    for (const mat of this.auroraMaterials) {
      mat.uniforms.uIntensity.value = config.auroraIntensity;
      mat.uniforms.uSpeed.value = config.auroraSpeed;
      mat.uniforms.uColor1.value.copy(c1);
      mat.uniforms.uColor2.value.copy(c2);
    }

    for (const mat of this.mountainMaterials) {
      mat.uniforms.uFogDensity.value = config.fogDensity;
      mat.uniforms.uAuroraTint.value.copy(c1);
      mat.uniforms.uPeakGlow.value = 0.65 + config.auroraIntensity * 0.4;
    }
  }

  public update(elapsedTime: number, delta: number, mode: AppMode): void {
    for (const mat of this.auroraMaterials) {
      mat.uniforms.uTime.value = elapsedTime;
    }

    for (const mat of this.mountainMaterials) {
      mat.uniforms.uTime.value = elapsedTime;
    }

    // 树底暖光在圣诞树模式下更温暖明亮
    const targetWeight = mode === AppMode.TREE ? 1.15 : 0.45;
    this.currentTreeGlowWeight +=
      (targetWeight - this.currentTreeGlowWeight) * (1 - Math.exp(-delta * 3.0));

    this.treeWarmLight.intensity =
      (3.8 + Math.sin(elapsedTime * 2.1) * 0.35) *
      this.baseGlowStrength *
      this.currentTreeGlowWeight;

    this.snowGroundMat.uniforms.uTime.value = elapsedTime;
    this.snowGroundMat.uniforms.uTreeGlowStrength.value =
      this.baseGlowStrength * this.currentTreeGlowWeight;

    // 缓慢旋转远景星空
    this.starPoints.rotation.y = elapsedTime * 0.008;

    // 多层级飘雪与斜着飞雪物理更新
    this.snowData.material.uniforms.uTime.value = elapsedTime;
    const { positions, baseVelocities, styles, randoms, geometry } = this.snowData;
    const activeCount = this.snowCount;
    const speed = this.snowFallSpeed;
    const wind = this.snowWind;
    const gust = 0.75 + 0.38 * Math.sin(elapsedTime * 0.42) + 0.2 * Math.sin(elapsedTime * 1.18);

    for (let i = 0; i < activeCount; i++) {
      const idx = i * 3;
      const phase = randoms[i * 4] * 6.2831853;
      const windSens = randoms[i * 4 + 3];
      const style = styles[i];

      let vx = baseVelocities[idx];
      const vy = baseVelocities[idx + 1];
      let vz = baseVelocities[idx + 2];

      if (style > 1.5) {
        // 斜着飞雪：强风斜掠 + 阵风湍流
        vx += (4.4 + Math.sin(elapsedTime * 2.2 + phase) * 0.9) * wind * gust * windSens;
        vz += (1.3 + Math.cos(elapsedTime * 1.7 + phase) * 0.5) * wind * gust * windSens;
      } else {
        // 温柔飘雪：双频 S 形摆动 + 轻微随风侧移
        vx +=
          (Math.sin(elapsedTime * 0.75 + phase) * 0.55 +
            Math.sin(elapsedTime * 1.65 + phase * 1.3) * 0.22) +
          2.2 * wind * gust * windSens;
        vz +=
          Math.cos(elapsedTime * 0.65 + phase * 0.9) * 0.48 +
          0.7 * wind * gust * windSens;
      }

      positions[idx] += vx * delta * speed;
      positions[idx + 1] += vy * delta * speed;
      positions[idx + 2] += vz * delta * speed;

      // 落地循环与逆风/顺风边界无缝环绕
      if (positions[idx + 1] < -0.5) {
        positions[idx + 1] = 43 + Math.random() * 2;
        positions[idx] = (Math.random() - 0.5) * 120;
        positions[idx + 2] = (Math.random() - 0.5) * 120;
      }
      if (positions[idx] > 60) positions[idx] -= 120;
      else if (positions[idx] < -60) positions[idx] += 120;

      if (positions[idx + 2] > 60) positions[idx + 2] -= 120;
      else if (positions[idx + 2] < -60) positions[idx + 2] += 120;
    }

    (geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}
