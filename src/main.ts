import './style.css';
import {
  AppMode,
  GestureType,
  loadConfig,
  resetConfig,
  saveConfig,
  VisualConfig,
} from './config/defaults';
import { SceneManager } from './scene/SceneManager';
import { Environment } from './scene/Environment';
import { ChristmasCenterpiece } from './scene/ChristmasCenterpiece';
import { ParticleSystem } from './scene/ParticleSystem';
import { PhotoGallery } from './scene/PhotoGallery';
import { Fireworks } from './scene/Fireworks';
import { GestureController } from './interaction/GestureController';
import { InputFallback } from './interaction/InputFallback';
import { ControlPanel } from './ui/ControlPanel';
import { ChristmasGreeting } from './ui/ChristmasGreeting';

class ChristmasAuroraApp {
  private readonly sceneManager: SceneManager;
  private readonly environment: Environment;
  private readonly centerpiece: ChristmasCenterpiece;
  private readonly particleSystem: ParticleSystem;
  private readonly photoGallery: PhotoGallery;
  private readonly fireworks: Fireworks;
  private readonly gestureController: GestureController;
  private readonly inputFallback: InputFallback;
  private readonly controlPanel: ControlPanel;
  private readonly christmasGreeting: ChristmasGreeting;

  private config: VisualConfig;
  private mode: AppMode = AppMode.TREE;

  private lastTime = performance.now();
  private elapsedTime = 0;
  private rafId = 0;

  private fpsFrameCount = 0;
  private fpsAccumTime = 0;
  private saveTimer: number | null = null;

  constructor() {
    const appContainer = document.getElementById('app');
    const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement | null;
    if (!appContainer || !canvas) {
      throw new Error('Missing #app or #scene-canvas element');
    }

    this.config = loadConfig();
    this.sceneManager = new SceneManager(canvas, this.config);
    this.sceneManager.setModeCameraPreset(this.mode);

    this.environment = new Environment(this.config, this.sceneManager.getFogColor());
    this.sceneManager.scene.add(this.environment.group);

    this.centerpiece = new ChristmasCenterpiece(this.config, AppMode.SCATTER);
    this.sceneManager.scene.add(this.centerpiece.group);

    this.particleSystem = new ParticleSystem(this.config, AppMode.SCATTER);
    this.sceneManager.scene.add(this.particleSystem.group);

    this.photoGallery = new PhotoGallery(
      this.config,
      this.sceneManager.renderer,
      AppMode.SCATTER
    );
    this.sceneManager.scene.add(this.photoGallery.group);

    this.fireworks = new Fireworks(this.config);
    this.sceneManager.scene.add(this.fireworks.group);

    // 圣诞树聚合完成时自动在树后方夜空绽放多轮烟花
    this.particleSystem.setOnTreeAssembled(() => {
      this.fireworks.triggerTreeCelebration(this.sceneManager.getCameraYaw());
    });

    // MediaPipe 手势识别控制器
    this.gestureController = new GestureController({
      onModeTriggered: (mode) => {
        this.setMode(mode);
      },
      onPinchNext: () => {
        if (this.mode === AppMode.FOCUS) {
          this.photoGallery.cycleFocus(1);
        }
      },
      onGestureDetected: (gesture) => {
        this.controlPanel.setDetectedGesture(gesture);
      },
      onHandMove: (dx, dy, gesture) => {
        if (this.mode === AppMode.RING && gesture === GestureType.VICTORY) {
          this.photoGallery.spinRing(dx * 7.5);
        } else if (this.mode !== AppMode.FOCUS) {
          this.sceneManager.orbitBy(dx * 2.2, dy * 1.1);
        }
      },
      onSwipe: (dir) => {
        if (this.mode === AppMode.FOCUS) {
          this.photoGallery.cycleFocus(dir);
        } else if (this.mode === AppMode.RING) {
          this.photoGallery.spinRing(dir * 2.6);
        }
      },
      onStatusChange: (status, message) => {
        this.controlPanel.setCameraStatus(status, message);
      },
    });

    // 键盘快捷键与鼠标拖拽/滚轮降级控制
    this.inputFallback = new InputFallback(canvas, {
      onSelectMode: (mode) => this.setMode(mode),
      onOrbit: (dYaw, dPitch) => {
        if (this.mode === AppMode.RING) {
          this.photoGallery.spinRing(-dYaw * 2.8);
          this.sceneManager.orbitBy(dYaw * 0.45, dPitch);
        } else {
          this.sceneManager.orbitBy(dYaw, dPitch);
        }
      },
      onZoom: (deltaDist) => this.sceneManager.zoomBy(deltaDist),
      onNavigatePhoto: (step) => {
        if (this.mode === AppMode.FOCUS) {
          this.photoGallery.cycleFocus(step);
        } else if (this.mode === AppMode.RING) {
          this.photoGallery.spinRing(step * 2.2);
        } else {
          this.sceneManager.orbitBy(step * 0.32, 0);
        }
      },
      onCanvasClick: (ndc) => {
        const hitIdx = this.photoGallery.pickCard(ndc, this.sceneManager.camera);
        if (hitIdx !== null) {
          this.photoGallery.setFocusedIndex(hitIdx);
          this.setMode(AppMode.FOCUS);
        } else if (this.mode === AppMode.FOCUS) {
          this.setMode(AppMode.RING);
        }
      },
      onFireworkTrigger: () => {
        this.fireworks.launchSingle(this.sceneManager.getCameraYaw());
      },
      onResetView: () => {
        this.sceneManager.targetYaw = 0;
        this.sceneManager.setModeCameraPreset(this.mode);
      },
    });

    // 左侧可折叠毛玻璃调节面板与摄像头小窗
    this.christmasGreeting = new ChristmasGreeting(appContainer);
    this.controlPanel = new ControlPanel(appContainer, this.config, this.mode, {
      onConfigChange: (nextConfig) => {
        this.applyVisualConfig(nextConfig, true);
      },
      onResetConfig: () => {
        const defaults = resetConfig();
        this.applyVisualConfig(defaults, false);
        return defaults;
      },
      onModeSelect: (mode) => this.setMode(mode),
      onCollapseChange: (collapsed) => {
        this.christmasGreeting.setPanelCollapsed(collapsed);
      },
      onToggleCamera: async (videoEl, overlayCanvas) => {
        if (this.gestureController.isRunning()) {
          this.gestureController.stop();
        } else {
          await this.gestureController.start(videoEl, overlayCanvas);
        }
      },
      onUploadPhotos: async (files) => {
        const count = await this.photoGallery.uploadLocalFiles(files);
        if (count > 0 && this.mode === AppMode.SCATTER) {
          this.setMode(AppMode.RING);
        }
        return count;
      },
      onResetPhotos: () => {
        this.photoGallery.loadDefaultCards();
      },
      onCyclePhoto: (step) => {
        if (this.mode === AppMode.FOCUS) {
          this.photoGallery.cycleFocus(step);
        } else {
          this.photoGallery.spinRing(step * 2.4);
          if (this.mode !== AppMode.RING) {
            this.setMode(AppMode.RING);
          }
        }
      },
      onTriggerFirework: () => {
        this.fireworks.triggerTreeCelebration(this.sceneManager.getCameraYaw());
      },
    });

    // 启动时从星空散开优雅聚合为圣诞树，并在聚合完成时绽放首轮极夜烟花
    requestAnimationFrame(() => {
      this.setMode(AppMode.TREE, true);
    });

    this.animate = this.animate.bind(this);
    this.rafId = requestAnimationFrame(this.animate);
  }

  private applyVisualConfig(nextConfig: VisualConfig, persist: boolean): void {
    this.config = { ...nextConfig };
    this.sceneManager.applyConfig(this.config);
    this.environment.applyConfig(this.config);
    this.centerpiece.applyConfig(this.config);
    this.particleSystem.applyConfig(this.config);
    this.photoGallery.applyConfig(this.config);
    this.fireworks.applyConfig(this.config);

    if (persist) {
      if (this.saveTimer !== null) {
        window.clearTimeout(this.saveTimer);
      }
      this.saveTimer = window.setTimeout(() => {
        saveConfig(this.config);
        this.saveTimer = null;
      }, 150);
    }
  }

  public setMode(newMode: AppMode, forceReplay = false): void {
    const modeChanged = this.mode !== newMode;
    this.mode = newMode;
    this.sceneManager.setModeCameraPreset(newMode);
    this.centerpiece.setMode(newMode);
    this.particleSystem.setMode(newMode, forceReplay);
    this.photoGallery.setMode(newMode, this.sceneManager.camera);
    this.gestureController.setCurrentMode(newMode);
    this.controlPanel.setActiveMode(newMode);

    if (newMode === AppMode.TREE) {
      if (modeChanged || forceReplay) {
        this.christmasGreeting.startWriting();
      }
    } else {
      this.christmasGreeting.hide();
    }
  }

  private animate(now: number): void {
    this.rafId = requestAnimationFrame(this.animate);

    const elapsedMs = now - this.lastTime;
    const minIntervalMs = 1000 / this.config.fpsLimit;
    if (elapsedMs < minIntervalMs - 0.8) return;

    const delta = Math.min(elapsedMs / 1000, 0.1);
    this.lastTime = now;
    this.elapsedTime += delta;

    // 实时 FPS 采样更新（每 0.5 秒刷新 UI，避免高频 DOM 重排）
    this.fpsFrameCount++;
    this.fpsAccumTime += elapsedMs / 1000;
    if (this.fpsAccumTime >= 0.5) {
      this.controlPanel.updateFps(this.fpsFrameCount / this.fpsAccumTime);
      this.fpsFrameCount = 0;
      this.fpsAccumTime = 0;
    }

    this.gestureController.update(now);
    this.environment.update(this.elapsedTime, delta, this.mode);
    this.centerpiece.update(this.elapsedTime, delta);
    this.particleSystem.update(this.elapsedTime, delta);
    this.fireworks.update(this.elapsedTime, delta);
    this.sceneManager.update(delta, this.config.autoRotateScene, this.mode);
    this.photoGallery.update(this.elapsedTime, delta, this.sceneManager.camera);
    this.christmasGreeting.update(this.elapsedTime, delta);
    this.sceneManager.render();
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
    }
    this.gestureController.dispose();
    this.inputFallback.dispose();
    this.controlPanel.dispose();
    this.christmasGreeting.dispose();
    this.centerpiece.dispose();
    this.particleSystem.dispose();
    this.photoGallery.dispose();
    this.fireworks.dispose();
    this.sceneManager.dispose();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new ChristmasAuroraApp();
});
