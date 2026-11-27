import * as THREE from 'three';
import { AppMode, VisualConfig } from '../config/defaults';

interface GiftBoxItem {
  group: THREE.Group;
  treePos: THREE.Vector3;
  treeRot: THREE.Euler;
  scatterPos: THREE.Vector3;
  scatterRot: THREE.Euler;
  ringPos: THREE.Vector3;
  bobPhase: number;
  spinSpeed: THREE.Vector3;
}

interface HangingOrnamentItem {
  group: THREE.Group;
  treeAngle: number;
  treeRadius: number;
  treeY: number;
  baseScale: number;
  faceOutward: boolean;
  scatterPos: THREE.Vector3;
  scatterRot: THREE.Euler;
  ringAngle: number;
  ringRadius: number;
  ringY: number;
  swayPhase: number;
  spinSpeed: THREE.Vector3;
}

interface CandleFlameItem {
  flameMesh: THREE.Mesh;
  haloMesh: THREE.Mesh;
  baseY: number;
  baseScale: number;
  phase: number;
}

interface GiftStyle {
  boxColor: string;
  ribbonColor: string;
  lidColor: string;
}

interface BaubleStyle {
  color: string;
  emissive: string;
  roughness: number;
  metalness: number;
  hasBand: boolean;
}

const GIFT_STYLES: GiftStyle[] = [
  { boxColor: '#c92a42', lidColor: '#df3650', ribbonColor: '#ffd166' }, // 圣诞红 + 流金
  { boxColor: '#147a57', lidColor: '#1a966b', ribbonColor: '#fde68a' }, // 森林绿 + 香槟金
  { boxColor: '#254e8c', lidColor: '#2f62ad', ribbonColor: '#e2e8f0' }, // 极夜蓝 + 星银
  { boxColor: '#d97724', lidColor: '#eb8b34', ribbonColor: '#fff3c4' }, // 暖琥珀 + 奶金
  { boxColor: '#8b3a8f', lidColor: '#a448a8', ribbonColor: '#ffd166' }, // 暮光紫 + 鎏金
  { boxColor: '#e6eef8', lidColor: '#f8fbff', ribbonColor: '#e11d48' }, // 初雪白 + 莓红
  { boxColor: '#be3465', lidColor: '#d94378', ribbonColor: '#fef08a' }, // 玫瑰粉 + 浅金
];

const BAUBLE_STYLES: BaubleStyle[] = [
  { color: '#e11d48', emissive: '#6e0820', roughness: 0.16, metalness: 0.72, hasBand: true },  // 红宝石亮漆
  { color: '#fbbf24', emissive: '#784805', roughness: 0.18, metalness: 0.88, hasBand: false }, // 香槟鎏金
  { color: '#38bdf8', emissive: '#0c4a6e', roughness: 0.15, metalness: 0.76, hasBand: true },  // 冰川宝石蓝
  { color: '#10b981', emissive: '#064e3b', roughness: 0.2, metalness: 0.78, hasBand: false },  // 祖母绿
  { color: '#a855f7', emissive: '#4c1d95', roughness: 0.22, metalness: 0.7, hasBand: true },   // 星耀紫晶
  { color: '#f472b6', emissive: '#701a4a', roughness: 0.2, metalness: 0.62, hasBand: false },  // 樱粉珠光
  { color: '#e2e8f0', emissive: '#334155', roughness: 0.12, metalness: 0.92, hasBand: true },  // 镜面星银
  { color: '#f97316', emissive: '#7c2d12', roughness: 0.2, metalness: 0.82, hasBand: false },  // 暖铜琥珀
];

const ribbonVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const ribbonFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorGold;
  uniform vec3 uColorAccent;
  uniform float uOpacity;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    // 丝带横向中心高光 + 柔化羽化边缘
    float across = abs(vUv.y - 0.5) * 2.0;
    float edgeMask = 1.0 - smoothstep(0.55, 1.0, across);
    float coreLine = exp(-across * across * 9.0);
    float borderTrim = exp(-pow((across - 0.72) * 14.0, 2.0));

    // 沿树身螺旋持续向上流动的光浪与星芒脉冲
    float flow1 = sin(vUv.x * 38.0 - uTime * 2.6) * 0.5 + 0.5;
    float flow2 = pow(sin(vUv.x * 12.0 - uTime * 1.45) * 0.5 + 0.5, 3.0);
    float sparkle = pow(sin(vUv.x * 95.0 - uTime * 4.2) * 0.5 + 0.5, 6.0);

    // 底部到树顶的自然两端柔和渐隐
    float tipFade = smoothstep(0.0, 0.035, vUv.x) * smoothstep(1.0, 0.96, vUv.x);

    vec3 baseCol = mix(uColorGold, uColorAccent, 0.25 + 0.35 * flow1);
    vec3 col = baseCol * (0.72 + 0.65 * coreLine + 0.55 * flow2);
    col += vec3(1.0, 0.98, 0.9) * (borderTrim * 0.48 + sparkle * 0.75 * coreLine);

    float alpha = edgeMask * tipFade * (0.42 + 0.52 * coreLine + 0.25 * borderTrim) * uOpacity;
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
  }
`;

export class ChristmasCenterpiece {
  public readonly group = new THREE.Group();

  private readonly treeGroup = new THREE.Group();
  private readonly giftsGroup = new THREE.Group();
  private readonly ornamentsGroup = new THREE.Group();
  private readonly candlesGroup = new THREE.Group();
  private readonly ribbonMesh: THREE.Mesh;
  private readonly ribbonMaterial: THREE.ShaderMaterial;
  private readonly starMesh: THREE.Mesh;
  private readonly starMaterial: THREE.MeshStandardMaterial;

  private readonly gifts: GiftBoxItem[] = [];
  private readonly ornaments: HangingOrnamentItem[] = [];
  private readonly candleFlames: CandleFlameItem[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private mode: AppMode;
  private morphSpeed: number;
  private currentTreeScale = 1.0;
  private currentStarScale = 0.0;
  private treeSpinAngle = 0;

  private readonly tmpTargetPos = new THREE.Vector3();
  private readonly tmpTargetScale = new THREE.Vector3();
  private readonly tmpTargetQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();

  constructor(config: VisualConfig, initialMode: AppMode = AppMode.TREE) {
    this.mode = initialMode;
    this.morphSpeed = config.morphSpeed;

    // 1. 高细节多层松针圣诞树 + 树顶金星（聚合态自动隐藏）
    const { starMesh, starMaterial } = this.buildDetailedCentralTree(config);
    this.starMesh = starMesh;
    this.starMaterial = starMaterial;
    this.group.add(this.treeGroup);

    // 2. 始终勾勒圣诞树轮廓的立体流光螺旋环带
    const { mesh, material } = this.buildSilhouetteRibbon(config);
    this.ribbonMesh = mesh;
    this.ribbonMaterial = material;
    this.group.add(this.ribbonMesh);

    // 3. 96 颗多色多尺寸圣诞球 + 5 类圣诞特色挂件（星星/铃铛/蝴蝶结/雪花/拐杖），聚合时挂于松枝
    this.buildHangingBaubles();
    this.buildThemedOrnaments();
    this.group.add(this.ornamentsGroup);

    // 4. 多种颜色大小的圣诞礼盒（聚合态摆放在树底雪地）
    this.buildGiftBoxes();
    this.group.add(this.giftsGroup);

    // 5. 圣诞树底部固定的温暖蜡烛堆
    this.buildFixedCandleClusters();
    this.group.add(this.candlesGroup);
  }

  /**
   * 高细节北欧雪松圣诞树：带树皮纹理树干、根部雪丘、9层主松枝 + 7层交错副松枝、枝梢霜雪渐变
   */
  private buildDetailedCentralTree(config: VisualConfig): {
    starMesh: THREE.Mesh;
    starMaterial: THREE.MeshStandardMaterial;
  } {
    const trunkGeo = new THREE.CylinderGeometry(0.36, 0.72, 2.3, 20, 6);
    const tPos = trunkGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tPos.count; i++) {
      const x = tPos.getX(i);
      const y = tPos.getY(i);
      const z = tPos.getZ(i);
      const angle = Math.atan2(z, x);
      const barkRib = 1.0 + Math.sin(angle * 10.0 + y * 1.4) * 0.065;
      const rootFlare = y < -0.5 ? 1.0 + Math.pow((-0.5 - y) * 0.6, 2) * 0.35 : 1.0;
      tPos.setXYZ(i, x * barkRib * rootFlare, y, z * barkRib * rootFlare);
    }
    trunkGeo.computeVertexNormals();

    const trunkMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#4a2c18'),
      roughness: 0.94,
      metalness: 0.04,
      flatShading: true,
    });
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 0.96;
    this.treeGroup.add(trunk);
    this.disposables.push(trunkGeo, trunkMat);

    const snowCollarGeo = new THREE.CylinderGeometry(0.95, 1.85, 0.36, 24, 2);
    const snowCollarMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8db2d9'),
      roughness: 0.88,
      metalness: 0.05,
      emissive: new THREE.Color('#0c1c36'),
      emissiveIntensity: 0.35,
    });
    const snowCollar = new THREE.Mesh(snowCollarGeo, snowCollarMat);
    snowCollar.position.y = -0.02;
    this.treeGroup.add(snowCollar);
    this.disposables.push(snowCollarGeo, snowCollarMat);

    const pineMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.8,
      metalness: 0.07,
      emissive: new THREE.Color('#052018'),
      emissiveIntensity: 0.38,
      flatShading: true,
    });
    this.disposables.push(pineMat);

    const deepCore = new THREE.Color('#06241b');
    const midSpruce = new THREE.Color('#0f4b37');
    const brightNeedle = new THREE.Color('#1c7353');
    const frostSnow = new THREE.Color('#c5ecf2');
    const tmpCol = new THREE.Color();

    const createSculptedBoughTier = (
      yCenter: number,
      radius: number,
      height: number,
      radialSegs: number,
      lobeCount: number,
      phase: number,
      droopAmount: number,
      snowWeight: number
    ) => {
      const geo = new THREE.ConeGeometry(radius, height, radialSegs, 7, false);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);

      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i);
        let y = pos.getY(i);
        let z = pos.getZ(i);

        const r = Math.hypot(x, z);
        const angle = Math.atan2(z, x);
        const hNorm = THREE.MathUtils.clamp((y + height * 0.5) / height, 0, 1);
        const bottomMask = Math.pow(Math.max(0, 1.0 - hNorm), 0.82);

        const primaryLobe = Math.sin(angle * lobeCount + phase);
        const needleTuft = Math.sin(angle * (lobeCount * 2.0 + 3.0) - phase * 1.7 + hNorm * 3.5);
        const radialScale =
          1.0 +
          primaryLobe * 0.125 * bottomMask +
          needleTuft * 0.058 * bottomMask +
          Math.sin(hNorm * Math.PI) * 0.06;

        x *= radialScale;
        z *= radialScale;

        const tipCurl =
          -Math.max(0, primaryLobe) * droopAmount * bottomMask +
          Math.max(0, needleTuft) * 0.085 * bottomMask;
        y += tipCurl;

        pos.setXYZ(i, x, y, z);

        const radialNorm = Math.min(1, r / Math.max(0.01, radius));
        tmpCol.copy(deepCore).lerp(midSpruce, 0.3 + hNorm * 0.55);
        tmpCol.lerp(brightNeedle, Math.max(0, primaryLobe * 0.5 + 0.5) * radialNorm * 0.52);

        const tipSnow =
          THREE.MathUtils.smoothstep(radialNorm, 0.66, 1.0) *
          (0.35 + 0.65 * Math.max(0, primaryLobe)) *
          (1.0 - hNorm * 0.55);
        const crownSnow = THREE.MathUtils.smoothstep(hNorm, 0.68, 1.0) * 0.52;
        const snowMix = Math.min(0.88, (tipSnow * 0.72 + crownSnow) * snowWeight);
        tmpCol.lerp(frostSnow, snowMix);

        colors[i * 3] = tmpCol.r;
        colors[i * 3 + 1] = tmpCol.g;
        colors[i * 3 + 2] = tmpCol.b;
      }

      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();

      const mesh = new THREE.Mesh(geo, pineMat);
      mesh.position.y = yCenter;
      mesh.rotation.y = phase * 0.45;
      this.treeGroup.add(mesh);
      this.disposables.push(geo);
    };

    const mainTiers = [
      { y: 1.95, r: 4.35, h: 2.35, segs: 42, lobes: 11, phase: 0.2, droop: 0.26, snow: 0.72 },
      { y: 3.12, r: 3.88, h: 2.25, segs: 40, lobes: 10, phase: 1.1, droop: 0.24, snow: 0.76 },
      { y: 4.26, r: 3.42, h: 2.15, segs: 38, lobes: 10, phase: 2.0, droop: 0.22, snow: 0.8 },
      { y: 5.38, r: 2.94, h: 2.02, segs: 36, lobes: 9, phase: 2.9, droop: 0.2, snow: 0.84 },
      { y: 6.46, r: 2.48, h: 1.9, segs: 34, lobes: 9, phase: 3.8, droop: 0.18, snow: 0.88 },
      { y: 7.5, r: 2.02, h: 1.78, segs: 32, lobes: 8, phase: 4.7, droop: 0.16, snow: 0.92 },
      { y: 8.48, r: 1.56, h: 1.65, segs: 30, lobes: 7, phase: 5.5, droop: 0.14, snow: 0.95 },
      { y: 9.4, r: 1.12, h: 1.52, segs: 28, lobes: 7, phase: 6.3, droop: 0.12, snow: 0.98 },
      { y: 10.28, r: 0.7, h: 1.48, segs: 24, lobes: 6, phase: 7.1, droop: 0.08, snow: 1.0 },
    ];

    for (const t of mainTiers) {
      createSculptedBoughTier(t.y, t.r, t.h, t.segs, t.lobes, t.phase, t.droop, t.snow);
    }

    const subTiers = [
      { y: 2.48, r: 3.98, h: 1.55, segs: 32, lobes: 13, phase: 1.7, droop: 0.2, snow: 0.62 },
      { y: 3.65, r: 3.52, h: 1.5, segs: 30, lobes: 12, phase: 2.6, droop: 0.18, snow: 0.66 },
      { y: 4.78, r: 3.06, h: 1.45, segs: 28, lobes: 11, phase: 3.5, droop: 0.17, snow: 0.7 },
      { y: 5.88, r: 2.6, h: 1.38, segs: 28, lobes: 10, phase: 4.4, droop: 0.15, snow: 0.75 },
      { y: 6.95, r: 2.12, h: 1.32, segs: 26, lobes: 9, phase: 5.3, droop: 0.14, snow: 0.8 },
      { y: 7.95, r: 1.66, h: 1.24, segs: 24, lobes: 8, phase: 6.2, droop: 0.12, snow: 0.85 },
      { y: 8.9, r: 1.22, h: 1.16, segs: 22, lobes: 7, phase: 7.0, droop: 0.1, snow: 0.9 },
    ];

    for (const t of subTiers) {
      createSculptedBoughTier(t.y, t.r, t.h, t.segs, t.lobes, t.phase, t.droop, t.snow);
    }

    const starShape = this.createFivePointStarShape(0.68, 0.28);
    const starGeo = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    starGeo.center();

    const starMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.treeGoldColor),
      emissive: new THREE.Color(config.treeGoldColor),
      emissiveIntensity: 1.15,
      roughness: 0.22,
      metalness: 0.78,
    });
    const starMesh = new THREE.Mesh(starGeo, starMaterial);
    starMesh.position.y = 11.42;
    this.currentStarScale = this.mode === AppMode.TREE ? 0.0 : 1.0;
    starMesh.scale.setScalar(this.currentStarScale);
    starMesh.visible = this.currentStarScale > 0.01;
    this.treeGroup.add(starMesh);
    this.disposables.push(starGeo, starMaterial);

    return { starMesh, starMaterial };
  }

  private createFivePointStarShape(outerR: number, innerR: number): THREE.Shape {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const sx = Math.cos(a) * r;
      const sy = Math.sin(a) * r;
      if (i === 0) shape.moveTo(sx, sy);
      else shape.lineTo(sx, sy);
    }
    shape.closePath();
    return shape;
  }

  /**
   * 始终环绕并勾勒圣诞树锥形轮廓的丝绸流光环带
   */
  private buildSilhouetteRibbon(config: VisualConfig): {
    mesh: THREE.Mesh;
    material: THREE.ShaderMaterial;
  } {
    const segments = 260;
    const turns = 5.4;
    const baseY = 0.42;
    const topY = 11.25;
    const baseR = 4.92;
    const topR = 0.22;

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const angle = t * Math.PI * 2 * turns;
      const y = THREE.MathUtils.lerp(baseY, topY, t);
      const tierBreath = 1.0 + 0.035 * Math.sin(t * Math.PI * 12.0);
      const r = THREE.MathUtils.lerp(baseR, topR, Math.pow(t, 0.96)) * tierBreath;

      const cx = Math.cos(angle) * r;
      const cz = Math.sin(angle) * r;
      const halfWidth = THREE.MathUtils.lerp(0.24, 0.065, t);

      const nx = Math.cos(angle);
      const nz = Math.sin(angle);
      const tiltOut = halfWidth * 0.34;
      const tiltUp = halfWidth * 0.94;

      positions.push(cx + nx * tiltOut, y - tiltUp, cz + nz * tiltOut);
      normals.push(nx, 0.22, nz);
      uvs.push(t, 0);

      positions.push(cx - nx * tiltOut, y + tiltUp, cz - nz * tiltOut);
      normals.push(nx, 0.22, nz);
      uvs.push(t, 1);

      if (i < segments) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2);
        indices.push(base + 1, base + 3, base + 2);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);

    const material = new THREE.ShaderMaterial({
      vertexShader: ribbonVertexShader,
      fragmentShader: ribbonFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uColorGold: { value: new THREE.Color(config.treeGoldColor) },
        uColorAccent: { value: new THREE.Color(config.treePrimaryColor) },
        uOpacity: { value: 0.92 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.disposables.push(geometry, material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 2;
    return { mesh, material };
  }

  /**
   * 创建 96 颗多种颜色与大小的精致圣诞球（带金色挂帽、挂环与装饰腰线）
   */
  private buildHangingBaubles(): void {
    const baubleCount = 96;

    const unitSphereGeo = new THREE.SphereGeometry(1, 18, 14);
    const capGeo = new THREE.CylinderGeometry(0.24, 0.32, 0.26, 10);
    const ringGeo = new THREE.TorusGeometry(0.16, 0.04, 8, 14);
    const bandGeo = new THREE.TorusGeometry(1.01, 0.055, 8, 24);
    bandGeo.rotateX(Math.PI / 2);

    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffd873'),
      emissive: new THREE.Color('#6b4708'),
      emissiveIntensity: 0.35,
      roughness: 0.2,
      metalness: 0.9,
    });

    const styleMaterials = BAUBLE_STYLES.map((style) => {
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(style.color),
        emissive: new THREE.Color(style.emissive),
        emissiveIntensity: 0.48,
        roughness: style.roughness,
        metalness: style.metalness,
      });
      this.disposables.push(mat);
      return mat;
    });

    this.disposables.push(unitSphereGeo, capGeo, ringGeo, bandGeo, goldTrimMat);

    const sizePresets = [0.14, 0.19, 0.25, 0.32];

    for (let i = 0; i < baubleCount; i++) {
      const styleIdx = i % BAUBLE_STYLES.length;
      const style = BAUBLE_STYLES[styleIdx];
      const mat = styleMaterials[styleIdx];

      const t = (i + 0.35) / baubleCount;
      const hNorm = Math.pow(t, 0.78);
      const treeY = 1.2 + hNorm * 9.1;

      const baseRadius = sizePresets[(i * 3 + (i % 4)) % sizePresets.length];
      const radiusScale = baseRadius * THREE.MathUtils.lerp(1.06, 0.68, hNorm);

      const coneSurfaceR = THREE.MathUtils.lerp(4.32, 0.54, hNorm);
      const treeRadius = coneSurfaceR + radiusScale * 0.68;
      const treeAngle = i * 2.3999632 + 0.65;

      const baubleGroup = new THREE.Group();

      const orb = new THREE.Mesh(unitSphereGeo, mat);
      orb.scale.setScalar(radiusScale);
      baubleGroup.add(orb);

      const cap = new THREE.Mesh(capGeo, goldTrimMat);
      cap.scale.setScalar(radiusScale);
      cap.position.y = radiusScale * 0.96;
      baubleGroup.add(cap);

      const hook = new THREE.Mesh(ringGeo, goldTrimMat);
      hook.scale.setScalar(radiusScale);
      hook.position.y = radiusScale * 1.18;
      baubleGroup.add(hook);

      if (style.hasBand && radiusScale >= 0.2) {
        const band = new THREE.Mesh(bandGeo, goldTrimMat);
        band.scale.setScalar(radiusScale);
        baubleGroup.add(band);
      }

      const scatterAngle = i * 2.3999632 + 1.4;
      const scatterR = 8.5 + (i % 7) * 1.85;
      const scatterPos = new THREE.Vector3(
        Math.cos(scatterAngle) * scatterR,
        2.2 + ((i * 1.61) % 12.2),
        Math.sin(scatterAngle) * scatterR
      );
      const scatterRot = new THREE.Euler(
        (i % 5 - 2) * 0.35,
        scatterAngle,
        ((i + 2) % 5 - 2) * 0.3
      );

      const ringAngle = (i / baubleCount) * Math.PI * 2;
      const ringRadius = 12.6 + (i % 3) * 1.25;
      const ringY = 2.0 + (i % 5) * 1.55;

      baubleGroup.position.copy(scatterPos);
      baubleGroup.rotation.copy(scatterRot);
      this.ornamentsGroup.add(baubleGroup);

      this.ornaments.push({
        group: baubleGroup,
        treeAngle,
        treeRadius,
        treeY,
        baseScale: 1.0,
        faceOutward: false,
        scatterPos,
        scatterRot,
        ringAngle,
        ringRadius,
        ringY,
        swayPhase: i * 0.83,
        spinSpeed: new THREE.Vector3(
          (i % 2 === 0 ? 1 : -1) * 0.35,
          0.45 + (i % 4) * 0.14,
          (i % 3 === 0 ? -1 : 1) * 0.28
        ),
      });
    }
  }

  /**
   * 新增 5 类立体圣诞挂件：星星、铃铛、蝴蝶结、雪花、红白拐杖糖（共 50 个，聚合时精准挂在圣诞树上）
   */
  private buildThemedOrnaments(): void {
    // 共享材质
    const goldMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffd35c'),
      emissive: new THREE.Color('#7a5208'),
      emissiveIntensity: 0.48,
      roughness: 0.2,
      metalness: 0.88,
    });
    const champagneMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#fef0b8'),
      emissive: new THREE.Color('#6b5314'),
      emissiveIntensity: 0.42,
      roughness: 0.22,
      metalness: 0.82,
    });
    const crimsonVelvetMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#dc2645'),
      emissive: new THREE.Color('#5c0819'),
      emissiveIntensity: 0.38,
      roughness: 0.35,
      metalness: 0.28,
    });
    const snowCrystalMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e0f7ff'),
      emissive: new THREE.Color('#38bdf8'),
      emissiveIntensity: 0.72,
      roughness: 0.15,
      metalness: 0.45,
    });
    const hollyGreenMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#16a34a'),
      emissive: new THREE.Color('#064e24'),
      emissiveIntensity: 0.32,
      roughness: 0.38,
      metalness: 0.25,
    });

    // 红白螺旋条纹拐杖糖纹理
    const caneTexture = this.createCandyCaneTexture();
    const caneMat = new THREE.MeshStandardMaterial({
      map: caneTexture,
      roughness: 0.24,
      metalness: 0.12,
      emissive: new THREE.Color('#381016'),
      emissiveIntensity: 0.25,
    });

    this.disposables.push(
      goldMat,
      champagneMat,
      crimsonVelvetMat,
      snowCrystalMat,
      hollyGreenMat,
      caneTexture,
      caneMat
    );

    // 1) 共享小星星几何
    const miniStarGeo = new THREE.ExtrudeGeometry(this.createFivePointStarShape(0.28, 0.12), {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 2,
    });
    miniStarGeo.center();

    // 2) 共享圣诞铃铛旋转体几何（优雅喇叭口铃身 + 铃舌）
    const bellPoints = [
      new THREE.Vector2(0.0, 0.28),
      new THREE.Vector2(0.08, 0.26),
      new THREE.Vector2(0.13, 0.18),
      new THREE.Vector2(0.16, 0.04),
      new THREE.Vector2(0.24, -0.14),
      new THREE.Vector2(0.27, -0.19),
      new THREE.Vector2(0.22, -0.2),
    ];
    const bellBodyGeo = new THREE.LatheGeometry(bellPoints, 18);
    const bellClapperGeo = new THREE.SphereGeometry(0.072, 10, 10);

    // 3) 共享蝴蝶结几何（双环 + 中心结 + 飘带尾）
    const bowLoopGeo = new THREE.TorusGeometry(0.16, 0.052, 10, 18);
    const bowKnotGeo = new THREE.SphereGeometry(0.075, 10, 10);
    const bowTailGeo = new THREE.BoxGeometry(0.075, 0.28, 0.028);

    // 4) 共享雪花枝条几何
    const flakeMainBarGeo = new THREE.BoxGeometry(0.042, 0.54, 0.028);
    const flakeTwigGeo = new THREE.BoxGeometry(0.03, 0.16, 0.024);
    const flakeCoreGeo = new THREE.OctahedronGeometry(0.08, 0);

    // 5) 共享 J 形圣诞拐杖糖几何
    const caneCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, -0.34, 0.0),
      new THREE.Vector3(0.0, 0.12, 0.0),
      new THREE.Vector3(0.02, 0.26, 0.0),
      new THREE.Vector3(0.12, 0.32, 0.0),
      new THREE.Vector3(0.21, 0.25, 0.0),
      new THREE.Vector3(0.22, 0.14, 0.0),
    ]);
    const caneTubeGeo = new THREE.TubeGeometry(caneCurve, 28, 0.052, 10, false);
    const caneTieGeo = new THREE.TorusGeometry(0.068, 0.02, 8, 12);
    const hookRingGeo = new THREE.TorusGeometry(0.048, 0.014, 8, 12);

    this.disposables.push(
      miniStarGeo,
      bellBodyGeo,
      bellClapperGeo,
      bowLoopGeo,
      bowKnotGeo,
      bowTailGeo,
      flakeMainBarGeo,
      flakeTwigGeo,
      flakeCoreGeo,
      caneTubeGeo,
      caneTieGeo,
      hookRingGeo
    );

    const ornamentTypes = ['star', 'bell', 'bow', 'snowflake', 'candyCane'] as const;
    const totalCount = 50; // 每种挂件各 10 个

    for (let i = 0; i < totalCount; i++) {
      const kind = ornamentTypes[i % ornamentTypes.length];
      const ornamentGroup = new THREE.Group();

      const t = (i + 0.5) / totalCount;
      const hNorm = Math.pow(t, 0.8);
      const treeY = 1.4 + hNorm * 8.8;
      const scaleVar = THREE.MathUtils.lerp(1.12, 0.78, hNorm) * (0.92 + (i % 3) * 0.1);

      switch (kind) {
        case 'star': {
          const star = new THREE.Mesh(miniStarGeo, i % 2 === 0 ? goldMat : champagneMat);
          const ring = new THREE.Mesh(hookRingGeo, goldMat);
          ring.position.y = 0.3;
          ornamentGroup.add(star, ring);
          break;
        }
        case 'bell': {
          const bell = new THREE.Mesh(bellBodyGeo, goldMat);
          const clapper = new THREE.Mesh(bellClapperGeo, champagneMat);
          clapper.position.y = -0.18;
          // 铃铛顶精致红色小蝴蝶结
          const topLoopL = new THREE.Mesh(bowLoopGeo, crimsonVelvetMat);
          topLoopL.scale.setScalar(0.55);
          topLoopL.position.set(-0.08, 0.31, 0.02);
          topLoopL.rotation.z = 0.45;
          const topLoopR = new THREE.Mesh(bowLoopGeo, crimsonVelvetMat);
          topLoopR.scale.setScalar(0.55);
          topLoopR.position.set(0.08, 0.31, 0.02);
          topLoopR.rotation.z = -0.45;
          const topKnot = new THREE.Mesh(bowKnotGeo, crimsonVelvetMat);
          topKnot.scale.setScalar(0.55);
          topKnot.position.set(0, 0.29, 0.03);
          ornamentGroup.add(bell, clapper, topLoopL, topLoopR, topKnot);
          break;
        }
        case 'bow': {
          const mat = i % 3 === 0 ? goldMat : crimsonVelvetMat;
          const trimMat = i % 3 === 0 ? crimsonVelvetMat : goldMat;
          const loopL = new THREE.Mesh(bowLoopGeo, mat);
          loopL.position.set(-0.15, 0.04, 0);
          loopL.rotation.set(0.12, 0.18, 0.35);
          const loopR = new THREE.Mesh(bowLoopGeo, mat);
          loopR.position.set(0.15, 0.04, 0);
          loopR.rotation.set(0.12, -0.18, -0.35);
          const knot = new THREE.Mesh(bowKnotGeo, trimMat);
          knot.position.set(0, 0.03, 0.04);
          const tailL = new THREE.Mesh(bowTailGeo, mat);
          tailL.position.set(-0.09, -0.17, -0.01);
          tailL.rotation.z = -0.26;
          const tailR = new THREE.Mesh(bowTailGeo, mat);
          tailR.position.set(0.09, -0.17, -0.01);
          tailR.rotation.z = 0.26;
          ornamentGroup.add(loopL, loopR, knot, tailL, tailR);
          break;
        }
        case 'snowflake': {
          const core = new THREE.Mesh(flakeCoreGeo, snowCrystalMat);
          ornamentGroup.add(core);
          for (let arm = 0; arm < 3; arm++) {
            const bar = new THREE.Mesh(flakeMainBarGeo, snowCrystalMat);
            bar.rotation.z = (arm * Math.PI) / 3;
            ornamentGroup.add(bar);
          }
          // 6 个方向的精致冰晶分叉
          for (let tip = 0; tip < 6; tip++) {
            const a = (tip * Math.PI) / 3;
            const bx = Math.cos(a) * 0.17;
            const by = Math.sin(a) * 0.17;
            const twig1 = new THREE.Mesh(flakeTwigGeo, snowCrystalMat);
            twig1.position.set(bx, by, 0);
            twig1.rotation.z = a + Math.PI / 4;
            const twig2 = new THREE.Mesh(flakeTwigGeo, snowCrystalMat);
            twig2.position.set(bx, by, 0);
            twig2.rotation.z = a - Math.PI / 4;
            ornamentGroup.add(twig1, twig2);
          }
          const ring = new THREE.Mesh(hookRingGeo, snowCrystalMat);
          ring.position.y = 0.3;
          ornamentGroup.add(ring);
          break;
        }
        case 'candyCane': {
          const cane = new THREE.Mesh(caneTubeGeo, caneMat);
          cane.position.x = -0.08;
          const tie = new THREE.Mesh(caneTieGeo, hollyGreenMat);
          tie.position.set(-0.08, 0.04, 0);
          tie.rotation.x = Math.PI / 2;
          const miniBowL = new THREE.Mesh(bowLoopGeo, hollyGreenMat);
          miniBowL.scale.setScalar(0.45);
          miniBowL.position.set(-0.14, 0.04, 0.06);
          const miniBowR = new THREE.Mesh(bowLoopGeo, hollyGreenMat);
          miniBowR.scale.setScalar(0.45);
          miniBowR.position.set(-0.02, 0.04, 0.06);
          ornamentGroup.add(cane, tie, miniBowL, miniBowR);
          break;
        }
      }

      ornamentGroup.scale.setScalar(scaleVar);

      const coneSurfaceR = THREE.MathUtils.lerp(4.36, 0.56, hNorm);
      const treeRadius = coneSurfaceR + 0.28 * scaleVar;
      // 与圣诞球错开初始相角，分布更加均匀层次丰富
      const treeAngle = i * 2.3999632 + 2.15;

      const scatterAngle = i * 2.3999632 + 3.2;
      const scatterR = 9.0 + (i % 6) * 2.0;
      const scatterPos = new THREE.Vector3(
        Math.cos(scatterAngle) * scatterR,
        2.5 + ((i * 1.93) % 12.0),
        Math.sin(scatterAngle) * scatterR
      );
      const scatterRot = new THREE.Euler(
        (i % 4 - 1.5) * 0.4,
        scatterAngle,
        ((i + 1) % 4 - 1.5) * 0.35
      );

      const ringAngle = (i / totalCount) * Math.PI * 2 + 0.31;
      const ringRadius = 13.4 + (i % 3) * 1.1;
      const ringY = 2.4 + (i % 5) * 1.45;

      ornamentGroup.position.copy(scatterPos);
      ornamentGroup.rotation.copy(scatterRot);
      this.ornamentsGroup.add(ornamentGroup);

      this.ornaments.push({
        group: ornamentGroup,
        treeAngle,
        treeRadius,
        treeY,
        baseScale: scaleVar,
        faceOutward: true,
        scatterPos,
        scatterRot,
        ringAngle,
        ringRadius,
        ringY,
        swayPhase: i * 1.17 + 0.5,
        spinSpeed: new THREE.Vector3(
          (i % 2 === 0 ? 1 : -1) * 0.32,
          0.5 + (i % 3) * 0.18,
          (i % 3 === 0 ? -1 : 1) * 0.24
        ),
      });
    }
  }

  private createCandyCaneTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#fff8f5';
    ctx.fillRect(0, 0, 128, 128);

    // 经典红白斜向糖果条纹
    ctx.fillStyle = '#dc2638';
    for (let offset = -128; offset < 256; offset += 32) {
      ctx.beginPath();
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset + 14, 0);
      ctx.lineTo(offset + 14 + 128, 128);
      ctx.lineTo(offset + 128, 128);
      ctx.closePath();
      ctx.fill();
    }

    // 细微金粉镶边增加精致感
    ctx.strokeStyle = 'rgba(255, 220, 140, 0.55)';
    ctx.lineWidth = 2;
    for (let offset = -128; offset < 256; offset += 32) {
      ctx.beginPath();
      ctx.moveTo(offset + 14, 0);
      ctx.lineTo(offset + 14 + 128, 128);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    return tex;
  }

  /**
   * 圣诞树底部固定的 5 处温暖圣诞蜡烛堆（常驻雪地，带跃动摇曳烛火与雪面暖光晕）
   */
  private buildFixedCandleClusters(): void {
    const waxIvoryMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#fff5e0'),
      emissive: new THREE.Color('#472a08'),
      emissiveIntensity: 0.32,
      roughness: 0.58,
      metalness: 0.04,
    });
    const waxRedMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b91c34'),
      emissive: new THREE.Color('#3b0811'),
      emissiveIntensity: 0.28,
      roughness: 0.52,
      metalness: 0.06,
    });
    const waxAmberMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f5d093'),
      emissive: new THREE.Color('#523209'),
      emissiveIntensity: 0.35,
      roughness: 0.55,
      metalness: 0.05,
    });
    const wickMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1c1410'),
      roughness: 0.9,
    });
    const holderMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8c6b32'),
      roughness: 0.35,
      metalness: 0.72,
    });

    // 立体水滴状烛焰几何
    const flamePoints = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.042, 0.03),
      new THREE.Vector2(0.056, 0.08),
      new THREE.Vector2(0.038, 0.16),
      new THREE.Vector2(0.012, 0.24),
      new THREE.Vector2(0.0, 0.28),
    ];
    const flameGeo = new THREE.LatheGeometry(flamePoints, 12);
    const flameMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#fff4b8'),
    });

    const haloGeo = new THREE.SphereGeometry(0.14, 10, 10);
    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ff8c24'),
      transparent: true,
      opacity: 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const groundPoolGeo = new THREE.CircleGeometry(1.15, 24);
    groundPoolGeo.rotateX(-Math.PI / 2);
    const groundPoolMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          if (d >= 1.0) discard;
          float glow = pow(1.0 - d, 2.6);
          gl_FragColor = vec4(vec3(1.0, 0.68, 0.24), glow * 0.42);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const wickGeo = new THREE.CylinderGeometry(0.008, 0.01, 0.07, 6);
    const dishGeo = new THREE.CylinderGeometry(0.55, 0.62, 0.06, 18);

    this.disposables.push(
      waxIvoryMat,
      waxRedMat,
      waxAmberMat,
      wickMat,
      holderMat,
      flameGeo,
      flameMat,
      haloGeo,
      haloMat,
      groundPoolGeo,
      groundPoolMat,
      wickGeo,
      dishGeo
    );

    const waxMaterials = [waxIvoryMat, waxRedMat, waxAmberMat];

    // 5 组错落环绕在树底礼盒外缘的固定蜡烛堆（避开全部礼盒坐标，前视即清晰可见）
    const clusterPositions = [
      { angle: 1.24, radius: 5.25, count: 5 },
      { angle: 1.82, radius: 5.45, count: 4 },
      { angle: 2.38, radius: 5.2, count: 4 },
      { angle: 3.48, radius: 5.35, count: 4 },
      { angle: 5.48, radius: 5.28, count: 5 },
    ];

    const candleOffsets = [
      { ox: 0.0, oz: 0.0, r: 0.145, h: 0.96, matIdx: 0 },
      { ox: 0.25, oz: 0.12, r: 0.125, h: 0.68, matIdx: 1 },
      { ox: -0.23, oz: 0.14, r: 0.13, h: 0.54, matIdx: 2 },
      { ox: 0.06, oz: -0.24, r: 0.115, h: 0.78, matIdx: 0 },
      { ox: -0.18, oz: -0.18, r: 0.105, h: 0.42, matIdx: 1 },
    ];

    const groundY = -0.18;

    clusterPositions.forEach((cluster, cIdx) => {
      const clusterGroup = new THREE.Group();
      clusterGroup.position.set(
        Math.cos(cluster.angle) * cluster.radius,
        groundY,
        Math.sin(cluster.angle) * cluster.radius
      );
      clusterGroup.rotation.y = cluster.angle + 0.4;

      // 古铜烛台托盘 + 暖色雪面光斑
      const dish = new THREE.Mesh(dishGeo, holderMat);
      dish.position.y = 0.03;
      clusterGroup.add(dish);

      const pool = new THREE.Mesh(groundPoolGeo, groundPoolMat);
      pool.position.y = 0.04;
      clusterGroup.add(pool);

      for (let k = 0; k < cluster.count; k++) {
        const spec = candleOffsets[k % candleOffsets.length];
        const height = spec.h * (0.9 + ((cIdx + k) % 3) * 0.12);
        const radius = spec.r;

        const bodyGeo = new THREE.CylinderGeometry(radius * 0.96, radius, height, 14);
        const bodyMesh = new THREE.Mesh(bodyGeo, waxMaterials[(spec.matIdx + cIdx) % waxMaterials.length]);
        bodyMesh.position.set(spec.ox, 0.06 + height * 0.5, spec.oz);
        clusterGroup.add(bodyMesh);
        this.disposables.push(bodyGeo);

        // 顶部略微融化的蜡泪滴边
        const dripGeo = new THREE.TorusGeometry(radius * 0.92, radius * 0.14, 6, 14);
        dripGeo.rotateX(Math.PI / 2);
        const dripMesh = new THREE.Mesh(dripGeo, waxMaterials[(spec.matIdx + cIdx) % waxMaterials.length]);
        dripMesh.position.set(spec.ox, 0.06 + height - 0.01, spec.oz);
        clusterGroup.add(dripMesh);
        this.disposables.push(dripGeo);

        // 烛芯
        const wick = new THREE.Mesh(wickGeo, wickMat);
        wick.position.set(spec.ox, 0.06 + height + 0.03, spec.oz);
        clusterGroup.add(wick);

        // 摇曳烛焰 + 温暖光晕球
        const flameY = 0.06 + height + 0.05;
        const flameScale = 0.85 + (radius / 0.145) * 0.35;
        const flame = new THREE.Mesh(flameGeo, flameMat);
        flame.position.set(spec.ox, flameY, spec.oz);
        flame.scale.setScalar(flameScale);
        clusterGroup.add(flame);

        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.position.set(spec.ox, flameY + 0.11 * flameScale, spec.oz);
        halo.scale.setScalar(flameScale);
        clusterGroup.add(halo);

        this.candleFlames.push({
          flameMesh: flame,
          haloMesh: halo,
          baseY: flameY,
          baseScale: flameScale,
          phase: cIdx * 2.1 + k * 1.37,
        });
      }

      this.candlesGroup.add(clusterGroup);
    });
  }

  /**
   * 创建 18 个不同颜色、尺寸、礼盒盖与立体丝带蝴蝶结的圣诞礼盒
   */
  private buildGiftBoxes(): void {
    const specs: Array<{
      w: number;
      h: number;
      d: number;
      angle: number;
      radius: number;
      styleIdx: number;
      yaw: number;
    }> = [
      { w: 1.15, h: 0.92, d: 1.05, angle: 0.18, radius: 2.35, styleIdx: 0, yaw: 0.4 },
      { w: 0.88, h: 1.18, d: 0.88, angle: 0.95, radius: 2.55, styleIdx: 1, yaw: -0.25 },
      { w: 1.22, h: 0.68, d: 0.95, angle: 1.72, radius: 2.45, styleIdx: 2, yaw: 0.8 },
      { w: 0.95, h: 0.86, d: 0.95, angle: 2.48, radius: 2.35, styleIdx: 3, yaw: -0.6 },
      { w: 1.08, h: 1.02, d: 0.86, angle: 3.32, radius: 2.6, styleIdx: 4, yaw: 0.35 },
      { w: 0.82, h: 0.76, d: 1.12, angle: 4.18, radius: 2.4, styleIdx: 5, yaw: 1.1 },
      { w: 1.14, h: 0.82, d: 1.02, angle: 5.05, radius: 2.5, styleIdx: 6, yaw: -0.45 },
      { w: 0.78, h: 0.98, d: 0.78, angle: 5.75, radius: 2.45, styleIdx: 0, yaw: 0.15 },

      { w: 0.76, h: 0.62, d: 0.76, angle: 0.55, radius: 3.85, styleIdx: 5, yaw: 0.7 },
      { w: 1.05, h: 0.54, d: 0.85, angle: 1.32, radius: 4.15, styleIdx: 6, yaw: -0.3 },
      { w: 0.66, h: 0.82, d: 0.66, angle: 2.08, radius: 3.95, styleIdx: 0, yaw: 0.55 },
      { w: 0.96, h: 0.72, d: 0.92, angle: 2.86, radius: 4.25, styleIdx: 1, yaw: -0.85 },
      { w: 0.62, h: 0.52, d: 0.74, angle: 3.68, radius: 3.8, styleIdx: 3, yaw: 0.2 },
      { w: 1.02, h: 0.88, d: 0.84, angle: 4.48, radius: 4.2, styleIdx: 2, yaw: 0.95 },
      { w: 0.72, h: 0.64, d: 0.72, angle: 5.32, radius: 3.9, styleIdx: 4, yaw: -0.5 },
      { w: 0.86, h: 0.58, d: 0.96, angle: 6.02, radius: 4.35, styleIdx: 1, yaw: 0.3 },
      { w: 0.56, h: 0.48, d: 0.56, angle: 0.82, radius: 4.85, styleIdx: 3, yaw: 0.9 },
      { w: 0.64, h: 0.56, d: 0.64, angle: 3.95, radius: 4.9, styleIdx: 6, yaw: -0.7 },
    ];

    const bowLoopGeo = new THREE.TorusGeometry(0.14, 0.042, 8, 16);
    const knotGeo = new THREE.SphereGeometry(0.065, 8, 8);
    this.disposables.push(bowLoopGeo, knotGeo);

    specs.forEach((spec, idx) => {
      const style = GIFT_STYLES[spec.styleIdx % GIFT_STYLES.length];
      const boxGroup = new THREE.Group();

      const bodyMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(style.boxColor),
        roughness: 0.48,
        metalness: 0.16,
      });
      const lidMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(style.lidColor),
        roughness: 0.42,
        metalness: 0.2,
      });
      const ribbonMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(style.ribbonColor),
        emissive: new THREE.Color(style.ribbonColor),
        emissiveIntensity: 0.24,
        roughness: 0.28,
        metalness: 0.62,
      });
      this.disposables.push(bodyMat, lidMat, ribbonMat);

      const bodyHeight = spec.h * 0.82;
      const lidHeight = spec.h * 0.2;
      const bodyGeo = new THREE.BoxGeometry(spec.w, bodyHeight, spec.d);
      const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
      bodyMesh.position.y = bodyHeight * 0.5;
      boxGroup.add(bodyMesh);
      this.disposables.push(bodyGeo);

      const lidGeo = new THREE.BoxGeometry(spec.w * 1.06, lidHeight, spec.d * 1.06);
      const lidMesh = new THREE.Mesh(lidGeo, lidMat);
      lidMesh.position.y = bodyHeight + lidHeight * 0.45;
      boxGroup.add(lidMesh);
      this.disposables.push(lidGeo);

      const ribbonWidth = Math.min(spec.w, spec.d) * 0.18;
      const totalH = bodyHeight + lidHeight;
      const ribbonXGeo = new THREE.BoxGeometry(spec.w * 1.08, totalH + 0.02, ribbonWidth);
      const ribbonZGeo = new THREE.BoxGeometry(ribbonWidth, totalH + 0.02, spec.d * 1.08);

      const ribbonX = new THREE.Mesh(ribbonXGeo, ribbonMat);
      ribbonX.position.y = totalH * 0.5;
      const ribbonZ = new THREE.Mesh(ribbonZGeo, ribbonMat);
      ribbonZ.position.y = totalH * 0.5;
      boxGroup.add(ribbonX, ribbonZ);
      this.disposables.push(ribbonXGeo, ribbonZGeo);

      const bowScale = Math.min(spec.w, spec.d) * 0.92;
      const bowY = totalH + 0.04;
      const loop1 = new THREE.Mesh(bowLoopGeo, ribbonMat);
      loop1.scale.setScalar(bowScale);
      loop1.position.set(-0.11 * bowScale, bowY + 0.05 * bowScale, 0);
      loop1.rotation.set(0.25, 0.2, 0.55);

      const loop2 = new THREE.Mesh(bowLoopGeo, ribbonMat);
      loop2.scale.setScalar(bowScale);
      loop2.position.set(0.11 * bowScale, bowY + 0.05 * bowScale, 0);
      loop2.rotation.set(-0.25, -0.2, -0.55);

      const knot = new THREE.Mesh(knotGeo, ribbonMat);
      knot.scale.setScalar(bowScale);
      knot.position.set(0, bowY + 0.02, 0);

      boxGroup.add(loop1, loop2, knot);

      const groundY = -0.18;
      const treePos = new THREE.Vector3(
        Math.cos(spec.angle) * spec.radius,
        groundY,
        Math.sin(spec.angle) * spec.radius
      );
      const treeRot = new THREE.Euler(0, spec.yaw, 0);

      const scatterAngle = idx * 2.3999632 + 0.4;
      const scatterR = 9.5 + (idx % 5) * 2.1;
      const scatterPos = new THREE.Vector3(
        Math.cos(scatterAngle) * scatterR,
        3.2 + (idx % 6) * 1.9,
        Math.sin(scatterAngle) * scatterR
      );
      const scatterRot = new THREE.Euler(
        (idx % 3 - 1) * 0.55,
        spec.yaw + 1.2,
        ((idx + 1) % 3 - 1) * 0.45
      );

      const ringPos = new THREE.Vector3(
        Math.cos(spec.angle) * (spec.radius + 0.7),
        groundY,
        Math.sin(spec.angle) * (spec.radius + 0.7)
      );

      boxGroup.position.copy(scatterPos);
      boxGroup.rotation.copy(scatterRot);
      this.giftsGroup.add(boxGroup);

      this.gifts.push({
        group: boxGroup,
        treePos,
        treeRot,
        scatterPos,
        scatterRot,
        ringPos,
        bobPhase: idx * 0.7,
        spinSpeed: new THREE.Vector3(
          (idx % 2 === 0 ? 1 : -1) * 0.25,
          0.35 + (idx % 3) * 0.12,
          (idx % 3 === 0 ? -1 : 1) * 0.2
        ),
      });
    });
  }

  public setMode(newMode: AppMode): void {
    this.mode = newMode;
  }

  public applyConfig(config: VisualConfig): void {
    this.morphSpeed = config.morphSpeed;
    this.ribbonMaterial.uniforms.uColorGold.value.set(config.treeGoldColor);
    this.ribbonMaterial.uniforms.uColorAccent.value.set(config.treePrimaryColor);
    this.starMaterial.color.set(config.treeGoldColor);
    this.starMaterial.emissive.set(config.treeGoldColor);
  }

  public update(elapsedTime: number, delta: number): void {
    // 轮廓流光环带持续流动与缓慢优雅旋转
    this.ribbonMaterial.uniforms.uTime.value = elapsedTime;
    this.ribbonMesh.rotation.y += delta * 0.14;

    // 粒子聚合为圣诞树时不显示实体树顶星，其余形态平滑显现
    const targetStarScale = this.mode === AppMode.TREE ? 0.0 : 1.0;
    this.currentStarScale += (targetStarScale - this.currentStarScale) * (1 - Math.exp(-delta * 7.0));
    this.starMesh.visible = this.currentStarScale > 0.015;
    if (this.starMesh.visible) {
      this.starMesh.scale.setScalar(this.currentStarScale);
      this.starMesh.rotation.y = elapsedTime * 0.85;
      this.starMaterial.emissiveIntensity = 1.05 + Math.sin(elapsedTime * 2.6) * 0.28;
    }

    // 中心圣诞树与各形态和谐缩放
    const targetScale =
      this.mode === AppMode.TREE
        ? 1.0
        : this.mode === AppMode.RING
          ? 0.86
          : this.mode === AppMode.FOCUS
            ? 0.82
            : 0.76;

    const scaleDamp = 1 - Math.exp(-delta * 3.8);
    this.currentTreeScale += (targetScale - this.currentTreeScale) * scaleDamp;
    this.treeGroup.scale.setScalar(this.currentTreeScale);
    this.ribbonMesh.scale.setScalar(this.currentTreeScale);

    const spinRate = this.mode === AppMode.TREE ? 0.14 : 0.08;
    this.treeSpinAngle += delta * spinRate;
    this.treeGroup.rotation.y = this.treeSpinAngle;

    const posLerp = 1 - Math.exp(-delta * (2.4 + this.morphSpeed * 0.72));
    const rotLerp = 1 - Math.exp(-delta * 4.8);

    // 1) 圣诞球 + 5类挂件（星星/铃铛/蝴蝶结/雪花/拐杖）统一动态过渡，与树身同向同步旋转
    for (const item of this.ornaments) {
      if (this.mode === AppMode.TREE) {
        const angle = item.treeAngle - this.treeSpinAngle;
        const r = item.treeRadius * this.currentTreeScale;
        const y = item.treeY * this.currentTreeScale;
        this.tmpTargetPos.set(Math.cos(angle) * r, y, Math.sin(angle) * r);

        const swayX = Math.sin(elapsedTime * 1.8 + item.swayPhase) * 0.05;
        const swayZ = Math.cos(elapsedTime * 1.5 + item.swayPhase) * 0.05;
        // 平面立体挂件（星星/蝴蝶结/雪花/拐杖/铃铛）正面垂直朝向树外侧
        const yaw = item.faceOutward ? Math.PI / 2 - angle : -angle;
        this.tmpEuler.set(swayX, yaw, swayZ);
        this.tmpTargetQuat.setFromEuler(this.tmpEuler);
        this.tmpTargetScale.setScalar(item.baseScale);
      } else if (this.mode === AppMode.SCATTER) {
        const bob = Math.sin(elapsedTime * 1.2 + item.swayPhase) * 0.6;
        this.tmpTargetPos.set(item.scatterPos.x, item.scatterPos.y + bob, item.scatterPos.z);
        this.tmpEuler.set(
          item.scatterRot.x + elapsedTime * item.spinSpeed.x,
          item.scatterRot.y + elapsedTime * item.spinSpeed.y,
          item.scatterRot.z + elapsedTime * item.spinSpeed.z
        );
        this.tmpTargetQuat.setFromEuler(this.tmpEuler);
        this.tmpTargetScale.setScalar(item.baseScale * 0.95);
      } else {
        const angle = item.ringAngle + elapsedTime * 0.1;
        const bob = Math.sin(elapsedTime * 1.0 + item.swayPhase) * 0.35;
        this.tmpTargetPos.set(
          Math.cos(angle) * item.ringRadius,
          item.ringY + bob,
          Math.sin(angle) * item.ringRadius
        );
        this.tmpEuler.set(0, Math.PI / 2 - angle, Math.sin(elapsedTime + item.swayPhase) * 0.08);
        this.tmpTargetQuat.setFromEuler(this.tmpEuler);
        this.tmpTargetScale.setScalar(item.baseScale * 0.68);
      }

      item.group.position.lerp(this.tmpTargetPos, posLerp);
      item.group.quaternion.slerp(this.tmpTargetQuat, rotLerp);
      item.group.scale.lerp(this.tmpTargetScale, rotLerp);
    }

    // 2) 礼盒动态过渡：圣诞树聚合时稳稳摆放在树底雪地上
    for (const gift of this.gifts) {
      if (this.mode === AppMode.SCATTER) {
        const bob = Math.sin(elapsedTime * 1.1 + gift.bobPhase) * 0.55;
        this.tmpTargetPos.set(gift.scatterPos.x, gift.scatterPos.y + bob, gift.scatterPos.z);
        this.tmpEuler.set(
          gift.scatterRot.x + elapsedTime * gift.spinSpeed.x,
          gift.scatterRot.y + elapsedTime * gift.spinSpeed.y,
          gift.scatterRot.z + elapsedTime * gift.spinSpeed.z
        );
        this.tmpTargetQuat.setFromEuler(this.tmpEuler);
      } else if (this.mode === AppMode.TREE) {
        this.tmpTargetPos.copy(gift.treePos);
        this.tmpTargetQuat.setFromEuler(gift.treeRot);
      } else {
        this.tmpTargetPos.copy(gift.ringPos);
        this.tmpTargetQuat.setFromEuler(gift.treeRot);
      }

      gift.group.position.lerp(this.tmpTargetPos, posLerp);
      gift.group.quaternion.slerp(this.tmpTargetQuat, rotLerp);
    }

    // 3) 底部固定蜡烛堆的烛火摇曳与温暖呼吸光晕
    for (const cf of this.candleFlames) {
      const flicker =
        1.0 +
        Math.sin(elapsedTime * 11.5 + cf.phase) * 0.09 +
        Math.sin(elapsedTime * 23.0 + cf.phase * 1.7) * 0.05;
      const sway = Math.sin(elapsedTime * 7.2 + cf.phase) * 0.07;

      cf.flameMesh.scale.set(
        cf.baseScale * (0.94 + flicker * 0.06),
        cf.baseScale * flicker,
        cf.baseScale * (0.94 + flicker * 0.06)
      );
      cf.flameMesh.rotation.z = sway;
      cf.flameMesh.position.y = cf.baseY;

      cf.haloMesh.scale.setScalar(cf.baseScale * (0.92 + flicker * 0.14));
    }
  }

  public dispose(): void {
    for (const item of this.disposables) {
      item.dispose();
    }
  }
}
