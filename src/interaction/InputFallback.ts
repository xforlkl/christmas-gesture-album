import * as THREE from 'three';
import { AppMode } from '../config/defaults';

export interface InputFallbackCallbacks {
  onSelectMode: (mode: AppMode) => void;
  onOrbit: (deltaYaw: number, deltaPitch: number) => void;
  onZoom: (deltaDistance: number) => void;
  onNavigatePhoto: (step: -1 | 1) => void;
  onCanvasClick: (ndc: THREE.Vector2) => void;
  onFireworkTrigger: () => void;
  onResetView: () => void;
}

export class InputFallback {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: InputFallbackCallbacks;

  private isPointerDown = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private draggedDistance = 0;

  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;

  constructor(canvas: HTMLCanvasElement, callbacks: InputFallbackCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.onPointerDownBound = this.onPointerDown.bind(this);
    this.onPointerMoveBound = this.onPointerMove.bind(this);
    this.onPointerUpBound = this.onPointerUp.bind(this);
    this.onWheelBound = this.onWheel.bind(this);
    this.onKeyDownBound = this.onKeyDown.bind(this);

    this.canvas.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    this.canvas.addEventListener('wheel', this.onWheelBound, { passive: false });
    window.addEventListener('keydown', this.onKeyDownBound);
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.isPointerDown = true;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.draggedDistance = 0;
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.isPointerDown) return;

    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.draggedDistance += Math.hypot(dx, dy);

    this.callbacks.onOrbit(-dx * 0.0055, dy * 0.0042);
  }

  private onPointerUp(e: PointerEvent): void {
    if (!this.isPointerDown) return;
    this.isPointerDown = false;

    // 非拖拽点击：用于点击照片进入单图聚焦
    if (this.draggedDistance < 6 && Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY) < 6) {
      const rect = this.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.callbacks.onCanvasClick(ndc);
    }
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    this.callbacks.onZoom(e.deltaY * 0.012);
  }

  private onKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    switch (e.key) {
      case '1':
        this.callbacks.onSelectMode(AppMode.SCATTER);
        break;
      case '2':
        this.callbacks.onSelectMode(AppMode.TREE);
        break;
      case '3':
        this.callbacks.onSelectMode(AppMode.RING);
        break;
      case '4':
        this.callbacks.onSelectMode(AppMode.FOCUS);
        break;
      case 'ArrowLeft':
      case 'a':
      case 'A':
        this.callbacks.onNavigatePhoto(-1);
        break;
      case 'ArrowRight':
      case 'd':
      case 'D':
        this.callbacks.onNavigatePhoto(1);
        break;
      case ' ':
        e.preventDefault();
        this.callbacks.onFireworkTrigger();
        break;
      case 'r':
      case 'R':
        this.callbacks.onResetView();
        break;
    }
  }

  public dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    this.canvas.removeEventListener('wheel', this.onWheelBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
  }
}
