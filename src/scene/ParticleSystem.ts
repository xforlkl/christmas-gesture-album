import * as THREE from 'three';
import { AppMode, VisualConfig } from '../config/defaults';
import { particleFragmentShader, particleVertexShader } from '../shaders/particle.glsl';

const PARTICLE_COUNT = 11500;

export class ParticleSystem {
  public readonly group = new THREE.Group();

  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly points: THREE.Points;

  private readonly startPositions: Float32Array;
  private readonly targetPositions: Float32Array;
  private readonly randomData: Float32Array;
  private readonly roles: Float32Array;

  private readonly modePositions: Record<AppMode, Float32Array>;

  private currentMode: AppMode;
  private morphProgress = 1.0;
  private morphSpeed: number;
  private treeAssembleNotified = false;
  private onTreeAssembledCallback?: () => void;

  constructor(config: VisualConfig, initialMode: AppMode = AppMode.TREE) {
    this.currentMode = initialMode;
    this.morphSpeed = config.morphSpeed;

    this.randomData = new Float32Array(PARTICLE_COUNT * 4);
    this.roles = new Float32Array(PARTICLE_COUNT);

    // 分配粒子角色：松针 66%、彩球 15%、金色螺旋彩带 15%、树顶星 4%
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const r = i / PARTICLE_COUNT;
      if (r < 0.66) {
        this.roles[i] = 0;
      } else if (r < 0.81) {
        this.roles[i] = 1;
      } else if (r < 0.96) {
        this.roles[i] = 2;
      } else {
        this.roles[i] = 3;
      }

      this.randomData[i * 4] = 0.55 + Math.random() * 0.95; // sizeScale
      this.randomData[i * 4 + 1] = Math.random();           // phase
      this.randomData[i * 4 + 2] = Math.random();           // tintMix
      this.randomData[i * 4 + 3] = Math.random();           // staggerDelay
    }

    this.modePositions = {
      [AppMode.SCATTER]: this.generateScatterPositions(),
      [AppMode.TREE]: this.generateTreePositions(),
      [AppMode.RING]: this.generateRingPositions(),
      [AppMode.FOCUS]: this.generateFocusPositions(),
    };

    this.startPositions = new Float32Array(this.modePositions[initialMode]);
    this.targetPositions = new Float32Array(this.modePositions[initialMode]);

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.startPositions, 3));
    this.geometry.setAttribute('aTargetPos', new THREE.BufferAttribute(this.targetPositions, 3));
    this.geometry.setAttribute('aRandom', new THREE.BufferAttribute(this.randomData, 4));
    this.geometry.setAttribute('aRole', new THREE.BufferAttribute(this.roles, 1));

    this.material = new THREE.ShaderMaterial({
      vertexShader: particleVertexShader,
      fragmentShader: particleFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uMorphProgress: { value: 1.0 },
        uSwirlStrength: { value: 1.45 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uSize: { value: config.particleSize },
        uGlow: { value: config.particleGlow },
        uBrightness: { value: config.particleBrightness },
        uPrimaryColor: { value: new THREE.Color(config.treePrimaryColor) },
        uAccentColor: { value: new THREE.Color(config.treeAccentColor) },
        uGoldColor: { value: new THREE.Color(config.treeGoldColor) },
        uModeIndex: { value: this.modeToIndex(initialMode) },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.group.add(this.points);
  }

  private modeToIndex(mode: AppMode): number {
    switch (mode) {
      case AppMode.SCATTER:
        return 0;
      case AppMode.TREE:
        return 1;
      case AppMode.RING:
        return 2;
      case AppMode.FOCUS:
        return 3;
    }
  }

  /**
   * 形态 1：星空散开 —— 螺旋银河与球状星云交织
   */
  private generateScatterPositions(): Float32Array {
    const out = new Float32Array(PARTICLE_COUNT * 3);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const idx = i * 3;
      const u = Math.random();

      if (u < 0.58) {
        // 银河旋臂星云
        const arm = i % 3;
        const dist = 4.5 + Math.pow(Math.random(), 0.72) * 23.0;
        const angle = arm * ((Math.PI * 2) / 3) + dist * 0.24 + (Math.random() - 0.5) * 0.85;
        const verticalSpread = (Math.random() - 0.5) * (3.5 + dist * 0.26);

        out[idx] = Math.cos(angle) * dist;
        out[idx + 1] = 7.2 + verticalSpread;
        out[idx + 2] = Math.sin(angle) * dist;
      } else {
        // 3D 球形星空散射
        const radius = 8.0 + Math.pow(Math.random(), 0.6) * 22.0;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);

        out[idx] = radius * Math.sin(phi) * Math.cos(theta);
        out[idx + 1] = Math.max(0.6, 8.2 + radius * Math.cos(phi) * 0.62);
        out[idx + 2] = radius * Math.sin(phi) * Math.sin(theta);
      }
    }

    return out;
  }

  /**
   * 形态 2：3D 圣诞树 —— 分层松针锥体 + 螺旋金丝彩带 + 彩球装饰 + 树顶立体五角星
   */
  private generateTreePositions(): Float32Array {
    const out = new Float32Array(PARTICLE_COUNT * 3);
    const treeHeight = 11.2;
    const baseY = 0.25;
    const maxRadius = 4.85;

    // 统计角色数量以均匀分布螺旋与五角星
    let garlandCount = 0;
    let starCount = 0;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      if (this.roles[i] === 2) garlandCount++;
      else if (this.roles[i] === 3) starCount++;
    }

    let garlandIdx = 0;
    let starIdx = 0;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const idx = i * 3;
      const role = this.roles[i];

      if (role === 0) {
        // 分层松针枝叶（带 7 层松枝波浪轮廓）
        const hNorm = Math.pow(Math.random(), 0.78); // 底部略密
        const y = baseY + hNorm * treeHeight;

        const tierWave = 1.0 + 0.16 * Math.sin(hNorm * Math.PI * 14.0);
        const coneR = Math.max(0.08, (1.0 - hNorm) * maxRadius * tierWave);

        // 75% 分布在树冠外缘勾勒轮廓，25% 填充内部层次
        const shellFactor = Math.random() < 0.75 ? 0.72 + Math.random() * 0.3 : Math.random() * 0.72;
        const r = coneR * shellFactor;
        const angle = Math.random() * Math.PI * 2;

        // 轻微枝梢下垂感
        const droop = -shellFactor * (1.0 - hNorm) * 0.35;

        out[idx] = Math.cos(angle) * r;
        out[idx + 1] = Math.max(0.15, y + droop);
        out[idx + 2] = Math.sin(angle) * r;
      } else if (role === 1) {
        // 节日彩球装饰：点缀在树冠外表面
        const hNorm = 0.06 + Math.random() * 0.86;
        const y = baseY + hNorm * treeHeight;
        const coneR = (1.0 - hNorm) * maxRadius * 1.03;
        const angle = Math.random() * Math.PI * 2;
        const r = coneR * (0.94 + Math.random() * 0.12);

        out[idx] = Math.cos(angle) * r;
        out[idx + 1] = y;
        out[idx + 2] = Math.sin(angle) * r;
      } else if (role === 2) {
        // 双螺旋金色丝带环绕圣诞树
        const t = garlandIdx / Math.max(1, garlandCount - 1);
        garlandIdx++;
        const strand = garlandIdx % 2;
        const turns = 6.2;
        const angle = t * Math.PI * 2 * turns + strand * Math.PI;
        const y = baseY + 0.2 + t * (treeHeight - 0.55);
        const r = (1.0 - t) * (maxRadius + 0.18) + (Math.random() - 0.5) * 0.16;

        out[idx] = Math.cos(angle) * r;
        out[idx + 1] = y + (Math.random() - 0.5) * 0.15;
        out[idx + 2] = Math.sin(angle) * r;
      } else {
        // 树顶立体五角星（位于 y = baseY + treeHeight + 0.55）
        const t = starIdx / Math.max(1, starCount);
        starIdx++;

        const points = 5;
        const outerR = 0.92;
        const innerR = 0.38;
        const seg = Math.floor(t * points * 2);
        const localT = (t * points * 2) - seg;

        const a0 = (seg / (points * 2)) * Math.PI * 2 + Math.PI / 2;
        const a1 = ((seg + 1) / (points * 2)) * Math.PI * 2 + Math.PI / 2;
        const r0 = seg % 2 === 0 ? outerR : innerR;
        const r1 = (seg + 1) % 2 === 0 ? outerR : innerR;

        // 填充边缘与内部核心
        const fill = Math.pow(Math.random(), 0.45);
        const sx = THREE.MathUtils.lerp(Math.cos(a0) * r0, Math.cos(a1) * r1, localT) * fill;
        const sy = THREE.MathUtils.lerp(Math.sin(a0) * r0, Math.sin(a1) * r1, localT) * fill;
        const sz = (1.0 - fill) * (Math.random() > 0.5 ? 1 : -1) * 0.28 + (Math.random() - 0.5) * 0.08;

        out[idx] = sx;
        out[idx + 1] = baseY + treeHeight + 0.62 + sy;
        out[idx + 2] = sz;
      }
    }

    return out;
  }

  /**
   * 形态 3：3D 环形相册星轨 —— 双层星环环绕相册走廊
   */
  private generateRingPositions(): Float32Array {
    const out = new Float32Array(PARTICLE_COUNT * 3);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const idx = i * 3;
      const role = this.roles[i];
      const angle = (i / PARTICLE_COUNT) * Math.PI * 2 * 13.0 + Math.random() * 0.5;

      if (role === 2 || role === 3) {
        // 上下两条精致金色轨道边界线
        const upper = i % 2 === 0 ? 1 : -1;
        const radius = 10.6 + (Math.random() - 0.5) * 0.45;
        out[idx] = Math.cos(angle) * radius;
        out[idx + 1] = 4.6 + upper * 2.45 + Math.sin(angle * 3.0) * 0.22;
        out[idx + 2] = Math.sin(angle) * radius;
      } else {
        // 外环星尘带 + 中心悬浮星柱微光
        if (Math.random() < 0.82) {
          const radius = 9.0 + Math.random() * 4.6;
          const heightWave = Math.sin(angle * 2.0) * 0.55;
          out[idx] = Math.cos(angle) * radius;
          out[idx + 1] = 4.6 + heightWave + (Math.random() - 0.5) * 5.2;
          out[idx + 2] = Math.sin(angle) * radius;
        } else {
          // 环形中央梦幻星尘旋涡
          const r = Math.pow(Math.random(), 0.7) * 4.2;
          const a = Math.random() * Math.PI * 2;
          out[idx] = Math.cos(a) * r;
          out[idx + 1] = 1.6 + Math.random() * 6.5;
          out[idx + 2] = Math.sin(a) * r;
        }
      }
    }

    return out;
  }

  /**
   * 形态 4：单图聚焦光幕 —— 中央留白供聚焦相片展示，四周形成梦幻光斑环幕
   */
  private generateFocusPositions(): Float32Array {
    const out = new Float32Array(PARTICLE_COUNT * 3);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const idx = i * 3;
      const u = Math.random();

      if (u < 0.42) {
        // 环绕中央舞台的外圈浪漫星环（避开中心 radius < 5.5 区域）
        const angle = Math.random() * Math.PI * 2;
        const radius = 6.2 + Math.pow(Math.random(), 0.65) * 11.0;
        const depth = (Math.random() - 0.5) * 12.0 - 4.0;

        out[idx] = Math.cos(angle) * radius;
        out[idx + 1] = Math.max(0.6, 4.8 + Math.sin(angle) * radius * 0.55);
        out[idx + 2] = depth;
      } else {
        // 远处柔焦散景星幕
        const angle = Math.random() * Math.PI * 2;
        const radius = 11.5 + Math.random() * 14.0;
        out[idx] = Math.cos(angle) * radius;
        out[idx + 1] = 1.2 + Math.random() * 14.5;
        out[idx + 2] = Math.sin(angle) * radius;
      }
    }

    return out;
  }

  public setOnTreeAssembled(cb: () => void): void {
    this.onTreeAssembledCallback = cb;
  }

  public setMode(newMode: AppMode, forceReplay = false): void {
    if (newMode === this.currentMode && !forceReplay) return;

    // 将当前正在插值的位置快照写入 startPositions，保证中途打断切换无跳变
    const currentProgress = this.morphProgress;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const delay = this.randomData[i * 4 + 3] * 0.32;
      const localT = THREE.MathUtils.clamp((currentProgress - delay) / Math.max(0.001, 1 - delay), 0, 1);
      const inv = 1 - localT;
      const eased = 1 - inv * inv * inv;

      const idx = i * 3;
      this.startPositions[idx] = THREE.MathUtils.lerp(
        this.startPositions[idx],
        this.targetPositions[idx],
        eased
      );
      this.startPositions[idx + 1] = THREE.MathUtils.lerp(
        this.startPositions[idx + 1],
        this.targetPositions[idx + 1],
        eased
      );
      this.startPositions[idx + 2] = THREE.MathUtils.lerp(
        this.startPositions[idx + 2],
        this.targetPositions[idx + 2],
        eased
      );
    }

    const nextTargets = this.modePositions[newMode];
    this.targetPositions.set(nextTargets);

    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.aTargetPos as THREE.BufferAttribute).needsUpdate = true;

    this.currentMode = newMode;
    this.morphProgress = 0;
    this.treeAssembleNotified = false;
    this.material.uniforms.uMorphProgress.value = 0;
    this.material.uniforms.uModeIndex.value = this.modeToIndex(newMode);
  }

  public applyConfig(config: VisualConfig): void {
    this.morphSpeed = config.morphSpeed;
    this.material.uniforms.uSize.value = config.particleSize;
    this.material.uniforms.uGlow.value = config.particleGlow;
    this.material.uniforms.uBrightness.value = config.particleBrightness;
    this.material.uniforms.uPrimaryColor.value.set(config.treePrimaryColor);
    this.material.uniforms.uAccentColor.value.set(config.treeAccentColor);
    this.material.uniforms.uGoldColor.value.set(config.treeGoldColor);
  }

  public update(elapsedTime: number, delta: number): void {
    this.material.uniforms.uTime.value = elapsedTime;

    if (this.morphProgress < 1.0) {
      // morphSpeed 约 1.5 ~ 6.0，换算为约 0.8s ~ 2.2s 丝滑过渡
      const step = delta * (0.24 * this.morphSpeed);
      this.morphProgress = Math.min(1.0, this.morphProgress + step);
      this.material.uniforms.uMorphProgress.value = this.morphProgress;

      if (
        this.currentMode === AppMode.TREE &&
        !this.treeAssembleNotified &&
        this.morphProgress >= 0.96
      ) {
        this.treeAssembleNotified = true;
        this.onTreeAssembledCallback?.();
      }
    }

    // 圣诞树或环形模式下轻轻自转粒子群，增强层次感
    if (this.currentMode === AppMode.TREE) {
      this.group.rotation.y += delta * 0.14;
    } else if (this.currentMode === AppMode.RING) {
      this.group.rotation.y += delta * 0.08;
    } else if (this.currentMode === AppMode.SCATTER) {
      this.group.rotation.y += delta * 0.03;
    }
  }

  public getMorphProgress(): number {
    return this.morphProgress;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
