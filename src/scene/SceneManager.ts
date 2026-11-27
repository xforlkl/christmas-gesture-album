import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AppMode, VisualConfig } from '../config/defaults';

export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly fog: THREE.FogExp2;

  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private bloomEnabled: boolean;

  // 相机轨道参数（支持平滑插值、手势/鼠键操控与模式预设）
  public targetYaw = 0;
  public targetPitch = 0.14;
  public targetDistance = 24;
  public targetLookAt = new THREE.Vector3(0, 4.6, 0);

  private currentYaw = 0;
  private currentPitch = 0.14;
  private currentDistance = 24;
  private currentLookAt = new THREE.Vector3(0, 4.6, 0);

  private readonly resizeHandler: () => void;

  constructor(canvas: HTMLCanvasElement, config: VisualConfig) {
    this.scene = new THREE.Scene();
    const bgHex = 0x050b18;
    this.scene.background = new THREE.Color(bgHex);

    this.fog = new THREE.FogExp2(bgHex, config.fogDensity);
    this.scene.fog = this.fog;

    const width = window.innerWidth;
    const height = window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 380);
    this.camera.position.set(0, 7.2, 24);
    this.camera.lookAt(this.currentLookAt);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    // 灯光系统：清冷极夜天光 + 月光方向光 + 树底暖光将在 Environment 中叠加
    const hemiLight = new THREE.HemisphereLight(0x6ba7ff, 0x0b162a, 0.85);
    this.scene.add(hemiLight);

    const moonLight = new THREE.DirectionalLight(0xcbe2ff, 1.15);
    moonLight.position.set(22, 36, 18);
    this.scene.add(moonLight);

    const rimLight = new THREE.DirectionalLight(0x3ce8b5, 0.55);
    rimLight.position.set(-28, 18, -24);
    this.scene.add(rimLight);

    // 高阈值辉光后处理管线
    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      config.bloomStrength,
      0.55,
      config.bloomThreshold
    );
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);

    this.bloomEnabled = config.bloomEnabled;

    this.resizeHandler = this.onResize.bind(this);
    window.addEventListener('resize', this.resizeHandler);
  }

  public applyConfig(config: VisualConfig): void {
    this.fog.density = config.fogDensity;
    this.bloomEnabled = config.bloomEnabled;
    this.bloomPass.strength = config.bloomStrength;
    this.bloomPass.threshold = config.bloomThreshold;
  }

  public setModeCameraPreset(mode: AppMode): void {
    switch (mode) {
      case AppMode.SCATTER:
        this.targetDistance = 26;
        this.targetPitch = 0.14;
        this.targetLookAt.set(0, 4.8, 0);
        break;
      case AppMode.TREE:
        this.targetDistance = 23.5;
        this.targetPitch = 0.12;
        this.targetLookAt.set(0, 5.2, 0);
        break;
      case AppMode.RING:
        this.targetDistance = 22.5;
        this.targetPitch = 0.1;
        this.targetLookAt.set(0, 4.6, 0);
        break;
      case AppMode.FOCUS:
        this.targetDistance = 13.5;
        this.targetPitch = 0.04;
        this.targetLookAt.set(0, 4.8, 0);
        break;
    }
  }

  public orbitBy(deltaYaw: number, deltaPitch: number): void {
    this.targetYaw += deltaYaw;
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + deltaPitch, -0.05, 0.72);
  }

  public zoomBy(deltaDistance: number): void {
    this.targetDistance = THREE.MathUtils.clamp(this.targetDistance + deltaDistance, 9.5, 44);
  }

  public update(delta: number, autoRotate: boolean, mode: AppMode): void {
    if (autoRotate && mode !== AppMode.FOCUS) {
      const speed = mode === AppMode.RING ? 0.055 : 0.09;
      this.targetYaw += delta * speed;
    }

    const damping = 1 - Math.exp(-delta * 4.5);
    this.currentYaw += (this.targetYaw - this.currentYaw) * damping;
    this.currentPitch += (this.targetPitch - this.currentPitch) * damping;
    this.currentDistance += (this.targetDistance - this.currentDistance) * damping;
    this.currentLookAt.lerp(this.targetLookAt, damping);

    const cosPitch = Math.cos(this.currentPitch);
    const x = this.currentLookAt.x + Math.sin(this.currentYaw) * cosPitch * this.currentDistance;
    const y = this.currentLookAt.y + Math.sin(this.currentPitch) * this.currentDistance;
    const z = this.currentLookAt.z + Math.cos(this.currentYaw) * cosPitch * this.currentDistance;

    this.camera.position.set(x, Math.max(2.4, y), z);
    this.camera.lookAt(this.currentLookAt);
  }

  public render(): void {
    if (this.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public getFogColor(): THREE.Color {
    return this.fog.color;
  }

  public getCameraYaw(): number {
    return this.currentYaw;
  }

  private onResize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  }

  public dispose(): void {
    window.removeEventListener('resize', this.resizeHandler);
    this.composer.dispose();
    this.renderer.dispose();
  }
}
