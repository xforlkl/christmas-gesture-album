import * as THREE from 'three';
import { VisualConfig } from '../config/defaults';

interface ScheduledLaunch {
  delay: number;
  cameraYaw: number;
  lateralOffset: number;
  targetHeight: number;
  paletteIndex: number;
  pattern: 'chrysanthemum' | 'ring' | 'willow';
}

const MAX_POOL_SIZE = 3800;

const FIREWORK_PALETTES: [string, string][] = [
  ['#ffd166', '#ff5d8f'], // 香槟金 + 玫红
  ['#38f2c2', '#60a5fa'], // 极光青 + 冰蓝
  ['#fde68a', '#fb923c'], // 鎏金 + 暖橘
  ['#c084fc', '#f472b6'], // 星紫 + 樱粉
  ['#a5f3fc', '#fef08a'], // 冰晶白 + 星辉金
];

const fireworkVertexShader = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aSparkle;

  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vSparkle = aSparkle;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(1.0, -mvPosition.z);
    gl_PointSize = clamp(aSize * uPixelRatio * (220.0 / dist), 0.0, 56.0);
  }
`;

const fireworkFragmentShader = /* glsl */ `
  uniform float uIntensity;
  uniform float uTime;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  void main() {
    if (vAlpha <= 0.01) discard;

    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float core = exp(-d * d * 24.0);
    float glow = exp(-d * d * 5.2) * 0.68;

    float flicker = 1.0;
    if (vSparkle > 0.5) {
      flicker = 0.65 + 0.55 * sin(uTime * 28.0 + vSparkle * 40.0);
    }

    vec3 col = (vColor * (core * 1.65 + glow) + vec3(1.0, 0.98, 0.94) * core * 0.55) * uIntensity * flicker;
    float alpha = clamp((core + glow * 0.9) * vAlpha, 0.0, 1.0);

    gl_FragColor = vec4(col, alpha);
  }
`;

export class Fireworks {
  public readonly group = new THREE.Group();

  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;

  // 固定大小对象池缓冲区（零运行时 GC）
  private readonly positions = new Float32Array(MAX_POOL_SIZE * 3);
  private readonly velocities = new Float32Array(MAX_POOL_SIZE * 3);
  private readonly colors = new Float32Array(MAX_POOL_SIZE * 3);
  private readonly sizes = new Float32Array(MAX_POOL_SIZE);
  private readonly alphas = new Float32Array(MAX_POOL_SIZE);
  private readonly sparkles = new Float32Array(MAX_POOL_SIZE);

  private readonly active = new Uint8Array(MAX_POOL_SIZE);
  private readonly isRocket = new Uint8Array(MAX_POOL_SIZE);
  private readonly life = new Float32Array(MAX_POOL_SIZE);
  private readonly maxLife = new Float32Array(MAX_POOL_SIZE);
  private readonly drag = new Float32Array(MAX_POOL_SIZE);
  private readonly gravityScale = new Float32Array(MAX_POOL_SIZE);
  private readonly rocketPalette = new Uint8Array(MAX_POOL_SIZE);
  private readonly rocketPattern = new Uint8Array(MAX_POOL_SIZE); // 0: chrysanthemum, 1: ring, 2: willow
  private readonly trailCooldown = new Float32Array(MAX_POOL_SIZE);

  private allocCursor = 0;
  private activeCount = 0;
  private enabled: boolean;
  private intensity: number;

  private readonly queue: ScheduledLaunch[] = [];
  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();
  private readonly tmpColorMix = new THREE.Color();

  constructor(config: VisualConfig) {
    this.enabled = config.fireworksEnabled;
    this.intensity = config.fireworkIntensity;

    // 初始将所有未激活粒子放到视野外并透明
    this.positions.fill(-9999);

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    this.geometry.setAttribute('aSparkle', new THREE.BufferAttribute(this.sparkles, 1));

    this.material = new THREE.ShaderMaterial({
      vertexShader: fireworkVertexShader,
      fragmentShader: fireworkFragmentShader,
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uIntensity: { value: this.intensity },
        uTime: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const points = new THREE.Points(this.geometry, this.material);
    points.frustumCulled = false;
    this.group.add(points);
  }

  public applyConfig(config: VisualConfig): void {
    this.enabled = config.fireworksEnabled;
    this.intensity = config.fireworkIntensity;
    this.material.uniforms.uIntensity.value = this.intensity;
  }

  /**
   * 圣诞树聚合完成时触发的 5 连发极夜烟花盛典（自动定位在当前视角树后方夜空）
   */
  public triggerTreeCelebration(cameraYaw: number): void {
    if (!this.enabled) return;

    const shots: Omit<ScheduledLaunch, 'cameraYaw'>[] = [
      { delay: 0.02, lateralOffset: -8.5, targetHeight: 16.5, paletteIndex: 0, pattern: 'chrysanthemum' },
      { delay: 0.34, lateralOffset: 8.8, targetHeight: 18.0, paletteIndex: 1, pattern: 'ring' },
      { delay: 0.72, lateralOffset: 0.4, targetHeight: 20.5, paletteIndex: 2, pattern: 'willow' },
      { delay: 1.16, lateralOffset: -12.0, targetHeight: 15.5, paletteIndex: 3, pattern: 'chrysanthemum' },
      { delay: 1.52, lateralOffset: 11.5, targetHeight: 17.2, paletteIndex: 4, pattern: 'willow' },
    ];

    for (const shot of shots) {
      this.queue.push({ ...shot, cameraYaw });
    }
  }

  /**
   * 手动发射单发随机烟花（供空格键或面板按钮体验）
   */
  public launchSingle(cameraYaw: number): void {
    const patterns: ('chrysanthemum' | 'ring' | 'willow')[] = ['chrysanthemum', 'ring', 'willow'];
    this.queue.push({
      delay: 0,
      cameraYaw,
      lateralOffset: (Math.random() - 0.5) * 20,
      targetHeight: 15.5 + Math.random() * 6.5,
      paletteIndex: Math.floor(Math.random() * FIREWORK_PALETTES.length),
      pattern: patterns[Math.floor(Math.random() * patterns.length)],
    });
  }

  private allocateSlot(): number {
    for (let step = 0; step < MAX_POOL_SIZE; step++) {
      const idx = (this.allocCursor + step) % MAX_POOL_SIZE;
      if (this.active[idx] === 0) {
        this.allocCursor = (idx + 1) % MAX_POOL_SIZE;
        this.active[idx] = 1;
        this.activeCount++;
        return idx;
      }
    }
    // 池满时复用游标处最旧槽位
    const idx = this.allocCursor;
    this.allocCursor = (idx + 1) % MAX_POOL_SIZE;
    return idx;
  }

  private spawnRocket(shot: ScheduledLaunch): void {
    const slot = this.allocateSlot();

    // 相机在 (sin(yaw), cos(yaw)) 方向，因此树后方夜空位于 (-sin(yaw), -cos(yaw))
    const backDist = 17.5 + Math.random() * 8.5;
    const backX = -Math.sin(shot.cameraYaw) * backDist;
    const backZ = -Math.cos(shot.cameraYaw) * backDist;

    // 垂直于视线的左右展布方向
    const rightX = Math.cos(shot.cameraYaw);
    const rightZ = -Math.sin(shot.cameraYaw);

    const startX = backX + rightX * shot.lateralOffset;
    const startY = 0.6;
    const startZ = backZ + rightZ * shot.lateralOffset;

    const flightTime = 0.85 + Math.random() * 0.25;
    const gravity = 9.2;
    const initialVy = (shot.targetHeight - startY + 0.5 * gravity * flightTime * flightTime) / flightTime;

    const i3 = slot * 3;
    this.positions[i3] = startX;
    this.positions[i3 + 1] = startY;
    this.positions[i3 + 2] = startZ;

    this.velocities[i3] = (Math.random() - 0.5) * 1.4;
    this.velocities[i3 + 1] = initialVy;
    this.velocities[i3 + 2] = (Math.random() - 0.5) * 1.4;

    this.colors[i3] = 1.0;
    this.colors[i3 + 1] = 0.92;
    this.colors[i3 + 2] = 0.68;

    this.sizes[slot] = 2.6;
    this.alphas[slot] = 1.0;
    this.sparkles[slot] = 0.0;

    this.isRocket[slot] = 1;
    this.life[slot] = 0;
    this.maxLife[slot] = flightTime;
    this.drag[slot] = 0.15;
    this.gravityScale[slot] = 1.0;
    this.rocketPalette[slot] = shot.paletteIndex % FIREWORK_PALETTES.length;
    this.rocketPattern[slot] =
      shot.pattern === 'chrysanthemum' ? 0 : shot.pattern === 'ring' ? 1 : 2;
    this.trailCooldown[slot] = 0;
  }

  private spawnTrailSpark(x: number, y: number, z: number): void {
    const slot = this.allocateSlot();
    const i3 = slot * 3;

    this.positions[i3] = x + (Math.random() - 0.5) * 0.15;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z + (Math.random() - 0.5) * 0.15;

    this.velocities[i3] = (Math.random() - 0.5) * 1.2;
    this.velocities[i3 + 1] = -1.2 - Math.random() * 1.6;
    this.velocities[i3 + 2] = (Math.random() - 0.5) * 1.2;

    this.colors[i3] = 1.0;
    this.colors[i3 + 1] = 0.82;
    this.colors[i3 + 2] = 0.45;

    this.sizes[slot] = 1.25;
    this.alphas[slot] = 0.85;
    this.sparkles[slot] = 0.0;

    this.isRocket[slot] = 0;
    this.life[slot] = 0;
    this.maxLife[slot] = 0.35 + Math.random() * 0.25;
    this.drag[slot] = 2.2;
    this.gravityScale[slot] = 0.45;
  }

  private explodeRocket(slot: number): void {
    const i3 = slot * 3;
    const cx = this.positions[i3];
    const cy = this.positions[i3 + 1];
    const cz = this.positions[i3 + 2];

    const palette = FIREWORK_PALETTES[this.rocketPalette[slot] % FIREWORK_PALETTES.length];
    const pattern = this.rocketPattern[slot];
    this.tmpColorA.set(palette[0]);
    this.tmpColorB.set(palette[1]);

    const burstCount = pattern === 2 ? 175 : 150;

    for (let k = 0; k < burstCount; k++) {
      const pSlot = this.allocateSlot();
      const p3 = pSlot * 3;

      this.positions[p3] = cx;
      this.positions[p3 + 1] = cy;
      this.positions[p3 + 2] = cz;

      let vx = 0;
      let vy = 0;
      let vz = 0;
      let mixRatio = Math.random();

      if (pattern === 1 && k < 105) {
        // 环形星环礼花（外圈主环 + 内部星核）
        const angle = (k / 105) * Math.PI * 2;
        const speed = 7.8 + (Math.random() - 0.5) * 1.1;
        vx = Math.cos(angle) * speed;
        vy = Math.sin(angle) * speed * 0.88;
        vz = (Math.random() - 0.5) * 2.2;
        mixRatio = 0.15;
      } else {
        // 3D 球形斐波那契近似均匀喷射
        const theta = Math.random() * Math.PI * 2;
        const cosPhi = Math.random() * 2 - 1;
        const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
        const baseSpeed = pattern === 2 ? 4.8 + Math.random() * 5.2 : 5.2 + Math.random() * 4.8;

        vx = sinPhi * Math.cos(theta) * baseSpeed;
        vy = cosPhi * baseSpeed;
        vz = sinPhi * Math.sin(theta) * baseSpeed;
      }

      this.velocities[p3] = vx;
      this.velocities[p3 + 1] = vy;
      this.velocities[p3 + 2] = vz;

      this.tmpColorMix.copy(this.tmpColorA).lerp(this.tmpColorB, mixRatio);
      this.colors[p3] = this.tmpColorMix.r;
      this.colors[p3 + 1] = this.tmpColorMix.g;
      this.colors[p3 + 2] = this.tmpColorMix.b;

      this.sizes[pSlot] = pattern === 2 ? 1.85 + Math.random() * 1.1 : 1.55 + Math.random() * 1.25;
      this.alphas[pSlot] = 1.0;
      this.sparkles[pSlot] = Math.random() > 0.55 ? 0.6 + Math.random() * 0.4 : 0.0;

      this.isRocket[pSlot] = 0;
      this.life[pSlot] = 0;
      this.maxLife[pSlot] = pattern === 2 ? 1.65 + Math.random() * 0.75 : 1.15 + Math.random() * 0.65;
      this.drag[pSlot] = pattern === 2 ? 1.25 : 1.75;
      this.gravityScale[pSlot] = pattern === 2 ? 0.68 : 0.48;
    }
  }

  public update(elapsedTime: number, delta: number): void {
    this.material.uniforms.uTime.value = elapsedTime;

    // 处理延时排程发射队列
    for (let i = this.queue.length - 1; i >= 0; i--) {
      this.queue[i].delay -= delta;
      if (this.queue[i].delay <= 0) {
        const shot = this.queue.splice(i, 1)[0];
        this.spawnRocket(shot);
      }
    }

    if (this.activeCount === 0) return;

    const gravity = 9.2;
    let dirty = false;

    for (let i = 0; i < MAX_POOL_SIZE; i++) {
      if (this.active[i] === 0) continue;
      dirty = true;

      this.life[i] += delta;
      const ratio = this.life[i] / this.maxLife[i];

      if (ratio >= 1.0) {
        if (this.isRocket[i] === 1) {
          this.explodeRocket(i);
        }
        this.active[i] = 0;
        this.isRocket[i] = 0;
        this.alphas[i] = 0;
        this.positions[i * 3 + 1] = -9999;
        this.activeCount = Math.max(0, this.activeCount - 1);
        continue;
      }

      const i3 = i * 3;
      const damping = Math.exp(-this.drag[i] * delta);
      this.velocities[i3] *= damping;
      this.velocities[i3 + 1] = this.velocities[i3 + 1] * damping - gravity * this.gravityScale[i] * delta;
      this.velocities[i3 + 2] *= damping;

      this.positions[i3] += this.velocities[i3] * delta;
      this.positions[i3 + 1] += this.velocities[i3 + 1] * delta;
      this.positions[i3 + 2] += this.velocities[i3 + 2] * delta;

      if (this.isRocket[i] === 1) {
        this.alphas[i] = 1.0;
        this.trailCooldown[i] -= delta;
        if (this.trailCooldown[i] <= 0) {
          this.trailCooldown[i] = 0.025;
          this.spawnTrailSpark(this.positions[i3], this.positions[i3 + 1], this.positions[i3 + 2]);
        }
      } else {
        // 尾段丝滑渐隐
        this.alphas[i] = Math.pow(1.0 - ratio, 1.55);
      }
    }

    if (dirty) {
      (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.geometry.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
      (this.geometry.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
      (this.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
      (this.geometry.attributes.aSparkle as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
