import { FilesetResolver, HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { AppMode, GestureType } from '../config/defaults';

export type CameraStatus = 'idle' | 'loading' | 'active' | 'error';

export interface GestureCallbacks {
  onModeTriggered: (mode: AppMode, gesture: GestureType) => void;
  onPinchNext?: () => void;
  onGestureDetected?: (gesture: GestureType, confidence: number) => void;
  onHandMove?: (dx: number, dy: number, gesture: GestureType) => void;
  onSwipe?: (direction: -1 | 1) => void;
  onStatusChange?: (status: CameraStatus, message: string) => void;
}

const WASM_CDN_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const STABLE_HOLD_MS = 280;
const MODE_COOLDOWN_MS = 520;
const PINCH_RELEASE_MS = 120;
const PINCH_RETRIGGER_HOLD_MS = 180;
const PINCH_NEXT_COOLDOWN_MS = 350;
const FOCUS_EXIT_PALM_HOLD_MS = 900;
const SWIPE_COOLDOWN_MS = 650;
const INFER_INTERVAL_MS = 50; // ~20 Hz 手势推理，留出充足主线程算力保障 60 FPS 渲染

export class GestureController {
  private readonly callbacks: GestureCallbacks;
  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private overlayCanvas: HTMLCanvasElement | null = null;

  private status: CameraStatus = 'idle';
  private running = false;
  private lastInferTime = 0;

  // 防抖状态机字段
  private currentAppMode: AppMode = AppMode.TREE;
  private candidateGesture: GestureType = GestureType.NONE;
  private candidateSince = 0;
  private confirmedGesture: GestureType = GestureType.NONE;
  private lastModeTriggerTime = 0;
  private pinchReleasedInFocus = false;
  private nonPinchSince: number | null = null;

  // 手部移动轨迹与挥手翻页检测
  private lastPalmX: number | null = null;
  private lastPalmY: number | null = null;
  private lastSwipeTime = 0;

  constructor(callbacks: GestureCallbacks) {
    this.callbacks = callbacks;
  }

  public getStatus(): CameraStatus {
    return this.status;
  }

  public isRunning(): boolean {
    return this.running;
  }

  private setStatus(status: CameraStatus, message: string): void {
    this.status = status;
    this.callbacks.onStatusChange?.(status, message);
  }

  public async start(
    videoEl: HTMLVideoElement,
    overlayCanvas: HTMLCanvasElement | null = null
  ): Promise<boolean> {
    if (this.running || this.status === 'loading') return false;

    this.videoEl = videoEl;
    this.overlayCanvas = overlayCanvas;
    this.setStatus('loading', '正在初始化手势模型与摄像头...');

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('当前浏览器不支持摄像头访问，请使用键鼠控制');
      }

      // 1. 请求摄像头权限（轻量化 320x240 降低推理开销）
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 320 },
          height: { ideal: 240 },
          facingMode: 'user',
        },
        audio: false,
      });

      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();

      // 2. 懒加载 MediaPipe HandLandmarker（本地 WASM + WebGL GPU 加速）
      if (!this.landmarker) {
        const vision = await FilesetResolver.forVisionTasks(WASM_CDN_URL);
        this.landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: HAND_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.62,
          minHandPresenceConfidence: 0.6,
          minTrackingConfidence: 0.58,
        });
      }

      this.running = true;
      this.resetStateMachine();
      this.setStatus('active', '手势识别运行中');
      return true;
    } catch (err) {
      this.stop(false);
      const msg =
        err instanceof Error
          ? err.message
          : '摄像头或手势模型加载失败，已保留键鼠降级控制';
      this.setStatus('error', msg);
      return false;
    }
  }

  public stop(updateStatus = true): void {
    this.running = false;
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
    this.clearOverlay();
    this.resetStateMachine();
    if (updateStatus) {
      this.setStatus('idle', '摄像头未开启（支持键鼠控制）');
    }
  }

  public setCurrentMode(mode: AppMode): void {
    this.currentAppMode = mode;
    if (mode === AppMode.FOCUS) {
      this.pinchReleasedInFocus = this.confirmedGesture !== GestureType.PINCH;
      this.nonPinchSince = null;
    } else {
      this.pinchReleasedInFocus = false;
      this.nonPinchSince = null;
    }
  }

  private resetStateMachine(): void {
    this.candidateGesture = GestureType.NONE;
    this.candidateSince = 0;
    this.confirmedGesture = GestureType.NONE;
    this.pinchReleasedInFocus = false;
    this.nonPinchSince = null;
    this.lastPalmX = null;
    this.lastPalmY = null;
    this.callbacks.onGestureDetected?.(GestureType.NONE, 0);
  }

  /**
   * 由主渲染循环按需驱动，内部节流至 20Hz，不阻塞 60 FPS 渲染
   */
  public update(nowMs: number): void {
    if (!this.running || !this.landmarker || !this.videoEl) return;
    if (this.videoEl.readyState < 2) return;
    if (nowMs - this.lastInferTime < INFER_INTERVAL_MS) return;

    this.lastInferTime = nowMs;

    let result;
    try {
      result = this.landmarker.detectForVideo(this.videoEl, nowMs);
    } catch {
      return;
    }

    const landmarks = result.landmarks?.[0];
    if (!landmarks || landmarks.length < 21) {
      this.clearOverlay();
      this.lastPalmX = null;
      this.lastPalmY = null;
      this.processDebouncedGesture(GestureType.NONE, nowMs, 0);
      return;
    }

    const { gesture, confidence } = this.classifyHandGesture(landmarks);
    this.drawLandmarks(landmarks, gesture);
    this.processDebouncedGesture(gesture, nowMs, confidence);
    this.processHandMotion(landmarks, gesture, nowMs);
  }

  private dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private classifyHandGesture(landmarks: NormalizedLandmark[]): {
    gesture: GestureType;
    confidence: number;
  } {
    const wrist = landmarks[0];
    const middleMcp = landmarks[9];
    const palmSize = Math.max(0.06, this.dist2D(wrist, middleMcp));

    const isFingerExtended = (tipIdx: number, pipIdx: number): boolean => {
      const tipDist = this.dist2D(landmarks[tipIdx], wrist);
      const pipDist = this.dist2D(landmarks[pipIdx], wrist);
      return tipDist > pipDist * 1.12 && tipDist > palmSize * 1.28;
    };

    const isFingerCurled = (tipIdx: number, mcpIdx: number): boolean => {
      const tipDist = this.dist2D(landmarks[tipIdx], wrist);
      const mcpDist = this.dist2D(landmarks[mcpIdx], wrist);
      return tipDist < mcpDist * 1.24;
    };

    const indexExt = isFingerExtended(8, 6);
    const middleExt = isFingerExtended(12, 10);
    const ringExt = isFingerExtended(16, 14);
    const pinkyExt = isFingerExtended(20, 18);

    const indexCurled = isFingerCurled(8, 5);
    const middleCurled = isFingerCurled(12, 9);
    const ringCurled = isFingerCurled(16, 13);
    const pinkyCurled = isFingerCurled(20, 17);

    // 1. 捏合（拇指指尖与食指指尖靠近）-> 单图聚焦
    const pinchDist = this.dist2D(landmarks[4], landmarks[8]) / palmSize;
    if (pinchDist < 0.36 && (middleExt || !middleCurled)) {
      return { gesture: GestureType.PINCH, confidence: 1 - pinchDist };
    }

    // 2. 比耶 / 剪刀手（食指 + 中指伸展，无名指 + 小指弯曲）-> 3D 环形相册
    if (indexExt && middleExt && ringCurled && pinkyCurled) {
      return { gesture: GestureType.VICTORY, confidence: 0.92 };
    }

    // 3. 握拳（四指均弯曲）-> 圣诞树聚合
    if (indexCurled && middleCurled && ringCurled && pinkyCurled) {
      return { gesture: GestureType.CLOSED_FIST, confidence: 0.94 };
    }

    // 4. 张开手掌（至少三至四指舒展）-> 星空散开
    const extendedCount = [indexExt, middleExt, ringExt, pinkyExt].filter(Boolean).length;
    if (extendedCount >= 4 && pinchDist > 0.42) {
      return { gesture: GestureType.OPEN_PALM, confidence: 0.9 };
    }

    return { gesture: GestureType.NONE, confidence: 0.2 };
  }

  private processDebouncedGesture(
    rawGesture: GestureType,
    nowMs: number,
    confidence: number
  ): void {
    this.callbacks.onGestureDetected?.(rawGesture, confidence);

    // 聚焦模式下监听「张开/松开捏合 -> 再次捏合」切下一张状态
    if (this.currentAppMode === AppMode.FOCUS) {
      if (rawGesture !== GestureType.PINCH) {
        if (this.nonPinchSince === null) {
          this.nonPinchSince = nowMs;
        }
        if (nowMs - this.nonPinchSince >= PINCH_RELEASE_MS) {
          this.pinchReleasedInFocus = true;
          if (this.confirmedGesture === GestureType.PINCH) {
            this.confirmedGesture = GestureType.NONE;
          }
        }
      } else {
        this.nonPinchSince = null;
      }
    }

    if (rawGesture !== this.candidateGesture) {
      this.candidateGesture = rawGesture;
      this.candidateSince = nowMs;
      return;
    }

    if (rawGesture === GestureType.NONE) {
      this.confirmedGesture = GestureType.NONE;
      return;
    }

    // 聚焦模式下短暂张掌准备再捏合时，适当提高退出至星空散开的稳定阈值以防误触
    let requiredHoldMs = STABLE_HOLD_MS;
    if (this.currentAppMode === AppMode.FOCUS && rawGesture === GestureType.OPEN_PALM) {
      requiredHoldMs = FOCUS_EXIT_PALM_HOLD_MS;
    } else if (
      this.currentAppMode === AppMode.FOCUS &&
      rawGesture === GestureType.PINCH &&
      this.pinchReleasedInFocus
    ) {
      requiredHoldMs = PINCH_RETRIGGER_HOLD_MS;
    }

    if (nowMs - this.candidateSince < requiredHoldMs) return;

    // 聚焦态松手后再次捏合 -> 切换下一张照片
    if (
      this.currentAppMode === AppMode.FOCUS &&
      rawGesture === GestureType.PINCH &&
      this.pinchReleasedInFocus &&
      nowMs - this.lastModeTriggerTime >= PINCH_NEXT_COOLDOWN_MS
    ) {
      this.confirmedGesture = GestureType.PINCH;
      this.pinchReleasedInFocus = false;
      this.lastModeTriggerTime = nowMs;
      this.callbacks.onPinchNext?.();
      return;
    }

    if (rawGesture !== this.confirmedGesture && nowMs - this.lastModeTriggerTime >= MODE_COOLDOWN_MS) {
      this.confirmedGesture = rawGesture;
      this.lastModeTriggerTime = nowMs;

      const mappedMode = this.gestureToMode(rawGesture);
      if (mappedMode) {
        if (mappedMode === AppMode.FOCUS) {
          this.pinchReleasedInFocus = false;
          this.nonPinchSince = null;
        }
        this.callbacks.onModeTriggered(mappedMode, rawGesture);
      }
    }
  }

  private gestureToMode(gesture: GestureType): AppMode | null {
    switch (gesture) {
      case GestureType.OPEN_PALM:
        return AppMode.SCATTER;
      case GestureType.CLOSED_FIST:
        return AppMode.TREE;
      case GestureType.VICTORY:
        return AppMode.RING;
      case GestureType.PINCH:
        return AppMode.FOCUS;
      default:
        return null;
    }
  }

  private processHandMotion(
    landmarks: NormalizedLandmark[],
    gesture: GestureType,
    nowMs: number
  ): void {
    // 使用镜像坐标（摄像头预览水平翻转，让用户手向右移画面也顺应右移）
    const palmX = 1 - landmarks[9].x;
    const palmY = landmarks[9].y;

    if (this.lastPalmX !== null && this.lastPalmY !== null) {
      const dx = palmX - this.lastPalmX;
      const dy = palmY - this.lastPalmY;

      // 过滤微小抖动噪声
      if (Math.hypot(dx, dy) > 0.008) {
        this.callbacks.onHandMove?.(dx, dy, gesture);
      }

      // 快速横向挥手切换单图聚焦照片
      if (Math.abs(dx) > 0.085 && nowMs - this.lastSwipeTime > SWIPE_COOLDOWN_MS) {
        this.lastSwipeTime = nowMs;
        this.callbacks.onSwipe?.(dx > 0 ? 1 : -1);
      }
    }

    this.lastPalmX = palmX;
    this.lastPalmY = palmY;
  }

  private clearOverlay(): void {
    if (!this.overlayCanvas) return;
    const ctx = this.overlayCanvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
    }
  }

  private drawLandmarks(landmarks: NormalizedLandmark[], gesture: GestureType): void {
    if (!this.overlayCanvas) return;
    const ctx = this.overlayCanvas.getContext('2d');
    if (!ctx) return;

    const w = this.overlayCanvas.width;
    const h = this.overlayCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const strokeColor =
      gesture === GestureType.PINCH
        ? '#ffd166'
        : gesture === GestureType.VICTORY
          ? '#38bdf8'
          : gesture === GestureType.CLOSED_FIST
            ? '#ff6b8b'
            : '#2de2a6';

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      const p1 = landmarks[a];
      const p2 = landmarks[b];
      ctx.moveTo((1 - p1.x) * w, p1.y * h);
      ctx.lineTo((1 - p2.x) * w, p2.y * h);
    }
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      ctx.beginPath();
      ctx.arc((1 - lm.x) * w, lm.y * h, i % 4 === 0 ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  public dispose(): void {
    this.stop(false);
    this.landmarker?.close();
    this.landmarker = null;
  }
}
