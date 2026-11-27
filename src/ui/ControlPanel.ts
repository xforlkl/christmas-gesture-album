import {
  AppMode,
  FPS_LIMIT_OPTIONS,
  GESTURE_LABELS,
  GestureType,
  MODE_LABELS,
  PARTICLE_COLOR_PRESETS,
  PHOTO_FRAME_PRESETS,
  PhotoFramePresetId,
  VisualConfig,
} from '../config/defaults';
import { CameraStatus } from '../interaction/GestureController';

export interface ControlPanelCallbacks {
  onConfigChange: (config: VisualConfig) => void;
  onResetConfig: () => VisualConfig;
  onModeSelect: (mode: AppMode) => void;
  onCollapseChange?: (collapsed: boolean) => void;
  onToggleCamera: (videoEl: HTMLVideoElement, overlayCanvas: HTMLCanvasElement) => Promise<void>;
  onUploadPhotos: (files: FileList) => Promise<number>;
  onResetPhotos: () => void;
  onCyclePhoto: (step: -1 | 1) => void;
  onTriggerFirework: () => void;
}

type NumericConfigKey = {
  [K in keyof VisualConfig]: number extends VisualConfig[K] ? K : never;
}[keyof VisualConfig];

type ColorConfigKey = {
  [K in keyof VisualConfig]: string extends VisualConfig[K] ? K : never;
}[keyof VisualConfig];

type BooleanConfigKey = {
  [K in keyof VisualConfig]: VisualConfig[K] extends boolean ? K : never;
}[keyof VisualConfig];

export class ControlPanel {
  private readonly callbacks: ControlPanelCallbacks;
  private config: VisualConfig;
  private currentMode: AppMode;
  private isCollapsed = false;

  private readonly root: HTMLDivElement;
  private readonly drawer: HTMLElement;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly fpsBadge: HTMLSpanElement;
  private readonly modeButtons = new Map<AppMode, HTMLButtonElement>();
  private readonly hudContainer: HTMLDivElement;
  private readonly hudModeLabel: HTMLSpanElement;
  private readonly hudGestureLabel: HTMLSpanElement;

  private readonly cameraBtn: HTMLButtonElement;
  private readonly cameraStatusText: HTMLSpanElement;
  private readonly cameraPip: HTMLDivElement;
  private readonly cameraVideo: HTMLVideoElement;
  private readonly cameraOverlay: HTMLCanvasElement;
  private readonly pipGestureBadge: HTMLSpanElement;

  private readonly photoStatusText: HTMLSpanElement;
  private readonly fileInput: HTMLInputElement;

  private readonly syncControls: Array<(cfg: VisualConfig) => void> = [];

  constructor(
    container: HTMLElement,
    initialConfig: VisualConfig,
    initialMode: AppMode,
    callbacks: ControlPanelCallbacks
  ) {
    this.config = { ...initialConfig };
    this.currentMode = initialMode;
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'pointer-events-none fixed inset-0 z-20';
    container.appendChild(this.root);

    // 1. 左上角折叠/展开按钮
    this.toggleBtn = document.createElement('button');
    this.toggleBtn.type = 'button';
    this.toggleBtn.className =
      'pointer-events-auto fixed top-4 left-4 z-30 flex items-center gap-2 rounded-full ' +
      'border border-white/15 bg-slate-950/65 px-3.5 py-2 text-xs font-medium text-slate-100 ' +
      'shadow-lg backdrop-blur-xl transition hover:border-cyan-300/40 hover:bg-slate-900/80 cursor-pointer';
    this.toggleBtn.innerHTML = `<span class="inline-block h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]"></span><span>收起面板</span>`;
    this.toggleBtn.addEventListener('click', () => this.toggleCollapse());
    this.root.appendChild(this.toggleBtn);

    // 2. 左侧毛玻璃抽屉面板（内容自适应高度，收起自定义板块时更精巧通透）
    this.drawer = document.createElement('aside');
    this.drawer.className =
      'pointer-events-auto fixed top-16 left-4 z-20 flex max-h-[calc(100vh-5rem)] w-[320px] ' +
      'max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-white/15 ' +
      'bg-slate-950/62 text-slate-100 shadow-[0_20px_60px_rgba(0,0,0,0.55)] backdrop-blur-xl ' +
      'transition-all duration-300 ease-out';

    // 头部
    const header = document.createElement('div');
    header.className =
      'flex items-center justify-between border-b border-white/10 px-4 py-3 bg-white/[0.03]';
    const titleWrap = document.createElement('div');
    titleWrap.innerHTML = `
      <div class="text-sm font-semibold tracking-wide bg-gradient-to-r from-amber-200 via-emerald-200 to-sky-300 bg-clip-text text-transparent">
        极光圣诞 · 交互控制台
      </div>
      <div class="text-[11px] text-slate-400">实时着色器与手势参数调节</div>
    `;
    const headerRight = document.createElement('div');
    headerRight.className = 'flex items-center gap-2';

    this.fpsBadge = document.createElement('span');
    this.fpsBadge.className =
      'rounded-md border border-emerald-400/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300';
    this.fpsBadge.textContent = '60 FPS';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.title = '恢复所有默认视觉参数';
    resetBtn.className =
      'rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] text-slate-300 ' +
      'transition hover:bg-white/15 hover:text-white cursor-pointer';
    resetBtn.textContent = '重置';
    resetBtn.addEventListener('click', () => {
      this.config = { ...this.callbacks.onResetConfig() };
      for (const fn of this.syncControls) fn(this.config);
    });

    headerRight.append(this.fpsBadge, resetBtn);
    header.append(titleWrap, headerRight);
    this.drawer.appendChild(header);

    // 可滚动内容体
    const body = document.createElement('div');
    body.className = 'glass-scroll flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3 text-xs';
    this.drawer.appendChild(body);

    // --- 模块 1：形态与摄像头手势（核心交互默认展开，同样支持点击标题收起） ---
    const modeSection = this.createCollapsibleSection('形态切换与手势控制', true);
    const modeGrid = document.createElement('div');
    modeGrid.className = 'grid grid-cols-2 gap-2';

    const modeMeta: { mode: AppMode; key: string; icon: string }[] = [
      { mode: AppMode.SCATTER, key: '1', icon: '✦' },
      { mode: AppMode.TREE, key: '2', icon: '▲' },
      { mode: AppMode.RING, key: '3', icon: '◎' },
      { mode: AppMode.FOCUS, key: '4', icon: '◈' },
    ];

    for (const item of modeMeta) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'flex items-center justify-between rounded-xl border px-2.5 py-2 text-left transition cursor-pointer';
      btn.innerHTML = `
        <span class="flex items-center gap-1.5 font-medium">
          <span class="text-amber-300">${item.icon}</span>
          <span>${MODE_LABELS[item.mode]}</span>
        </span>
        <kbd class="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">${item.key}</kbd>
      `;
      btn.addEventListener('click', () => this.callbacks.onModeSelect(item.mode));
      this.modeButtons.set(item.mode, btn);
      modeGrid.appendChild(btn);
    }
    modeSection.content.appendChild(modeGrid);

    // 摄像头按钮 + 烟花按钮
    const actionRow = document.createElement('div');
    actionRow.className = 'mt-2.5 flex gap-2';

    this.cameraBtn = document.createElement('button');
    this.cameraBtn.type = 'button';
    this.cameraBtn.className =
      'flex-1 rounded-xl border border-cyan-400/35 bg-cyan-500/20 px-3 py-2 font-medium text-cyan-100 ' +
      'transition hover:bg-cyan-500/30 cursor-pointer';
    this.cameraBtn.textContent = '开启手势摄像头';

    const fireworkBtn = document.createElement('button');
    fireworkBtn.type = 'button';
    fireworkBtn.className =
      'rounded-xl border border-amber-300/35 bg-amber-500/15 px-3 py-2 font-medium text-amber-100 ' +
      'transition hover:bg-amber-500/25 cursor-pointer';
    fireworkBtn.textContent = '放烟花';
    fireworkBtn.addEventListener('click', () => this.callbacks.onTriggerFirework());

    actionRow.append(this.cameraBtn, fireworkBtn);
    modeSection.content.appendChild(actionRow);

    this.cameraStatusText = document.createElement('span');
    this.cameraStatusText.className = 'mt-1.5 block text-[11px] text-slate-400';
    this.cameraStatusText.textContent = '摄像头未开启（支持键鼠 1-4 / 拖拽 / 滚轮）';
    modeSection.content.appendChild(this.cameraStatusText);
    body.appendChild(modeSection.wrapper);

    // --- 模块 2：本地相册上传与浏览（默认收起） ---
    const photoSection = this.createCollapsibleSection('3D 相册与本地图片', false);
    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = 'image/*';
    this.fileInput.multiple = true;
    this.fileInput.className = 'hidden';

    const photoBtns = document.createElement('div');
    photoBtns.className = 'flex gap-2';

    const uploadBtn = document.createElement('button');
    uploadBtn.type = 'button';
    uploadBtn.className =
      'flex-1 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 font-medium text-emerald-100 ' +
      'transition hover:bg-emerald-500/25 cursor-pointer';
    uploadBtn.textContent = '上传本地照片';
    uploadBtn.addEventListener('click', () => this.fileInput.click());

    const restorePhotosBtn = document.createElement('button');
    restorePhotosBtn.type = 'button';
    restorePhotosBtn.className =
      'rounded-xl border border-white/15 bg-white/5 px-2.5 py-2 text-slate-200 ' +
      'transition hover:bg-white/15 cursor-pointer';
    restorePhotosBtn.textContent = '恢复默认';
    restorePhotosBtn.addEventListener('click', () => {
      this.callbacks.onResetPhotos();
      this.setPhotoStatus('当前：内置 20 张圣诞极光主题卡');
    });

    photoBtns.append(uploadBtn, restorePhotosBtn);
    photoSection.content.append(this.fileInput, photoBtns);

    // 照片切换按钮行
    const navRow = document.createElement('div');
    navRow.className = 'mt-2 flex items-center justify-between gap-2';
    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className =
      'flex-1 rounded-lg border border-white/10 bg-white/5 py-1.5 text-slate-200 hover:bg-white/15 cursor-pointer';
    prevBtn.textContent = '← 上一张';
    prevBtn.addEventListener('click', () => this.callbacks.onCyclePhoto(-1));

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className =
      'flex-1 rounded-lg border border-white/10 bg-white/5 py-1.5 text-slate-200 hover:bg-white/15 cursor-pointer';
    nextBtn.textContent = '下一张 →';
    nextBtn.addEventListener('click', () => this.callbacks.onCyclePhoto(1));

    navRow.append(prevBtn, nextBtn);
    photoSection.content.appendChild(navRow);

    this.photoStatusText = document.createElement('span');
    this.photoStatusText.className = 'mt-1.5 block text-[11px] text-slate-400';
    this.photoStatusText.textContent = '当前：内置 20 张圣诞极光主题卡（支持最多24张自动压缩）';
    photoSection.content.appendChild(this.photoStatusText);

    this.fileInput.addEventListener('change', async () => {
      if (!this.fileInput.files || this.fileInput.files.length === 0) return;
      this.setPhotoStatus('正在压缩并生成 GPU 纹理...');
      const loaded = await this.callbacks.onUploadPhotos(this.fileInput.files);
      if (loaded > 0) {
        this.setPhotoStatus(`已加载 ${loaded} 张本地压缩照片`);
      } else {
        this.setPhotoStatus('未读取到有效图片文件');
      }
      this.fileInput.value = '';
    });
    body.appendChild(photoSection.wrapper);

    // --- 模块 3：粒子与圣诞树（默认收起） ---
    const particleSection = this.createCollapsibleSection('粒子与圣诞树外观', false);
    particleSection.content.append(
      this.createSlider('粒子大小', 'particleSize', 0.45, 2.0, 0.05),
      this.createSlider('粒子光晕度', 'particleGlow', 0.4, 4.0, 0.05),
      this.createSlider('粒子亮度', 'particleBrightness', 0.5, 4.0, 0.05),
      this.createSlider('形态变形速度', 'morphSpeed', 1.2, 6.0, 0.1),
      this.createParticlePresetRow(),
      this.createColorRow([
        { label: '松针', key: 'treePrimaryColor' },
        { label: '彩球', key: 'treeAccentColor' },
        { label: '星金', key: 'treeGoldColor' },
      ])
    );
    body.appendChild(particleSection.wrapper);

    // --- 模块 4：极光、雪山与氛围（默认收起） ---
    const envSection = this.createCollapsibleSection('极光、雪地与指数雾', false);
    envSection.content.append(
      this.createSlider('极光强度', 'auroraIntensity', 0.1, 2.0, 0.05),
      this.createSlider('极光流动速度', 'auroraSpeed', 0.05, 1.4, 0.05),
      this.createSlider('指数雾浓度', 'fogDensity', 0.002, 0.022, 0.0005),
      this.createSlider('飘雪速度', 'snowFallSpeed', 0.0, 2.5, 0.1),
      this.createSlider('雪花数量', 'snowCount', 800, 5200, 200),
      this.createSlider('斜雪风力', 'snowWind', 0.0, 2.5, 0.05),
      this.createSlider('树底暖光', 'treeBaseGlow', 0.0, 2.2, 0.05),
      this.createColorRow([
        { label: '极光主色', key: 'auroraColor1' },
        { label: '极光辅色', key: 'auroraColor2' },
      ])
    );
    body.appendChild(envSection.wrapper);

    // --- 模块 5：相框材质预设、辉光与烟花（默认收起） ---
    const fxSection = this.createCollapsibleSection('相框预设、辉光与烟花', false);
    fxSection.content.append(
      this.createPhotoFramePresetRow(),
      this.createSlider('边框发光', 'photoFrameGlow', 0.2, 2.2, 0.05),
      this.createSlider('边框圆角', 'photoBorderRadius', 0.01, 0.2, 0.01),
      this.createSlider('相册自转速度', 'ringAutoRotateSpeed', 0.0, 0.8, 0.02),
      this.createColorRow([{ label: '边框色调', key: 'photoFrameColor' }]),
      this.createToggle('高阈值辉光后处理 (Bloom)', 'bloomEnabled'),
      this.createSlider('辉光强度', 'bloomStrength', 0.0, 1.4, 0.04),
      this.createSlider('辉光阈值', 'bloomThreshold', 0.45, 1.0, 0.02),
      this.createToggle('圣诞树聚合自动绽放烟花', 'fireworksEnabled'),
      this.createSlider('烟花亮度', 'fireworkIntensity', 0.4, 1.8, 0.05),
      this.createToggle('镜头自动缓慢环绕', 'autoRotateScene'),
      this.createFpsLimitSlider()
    );
    body.appendChild(fxSection.wrapper);

    this.root.appendChild(this.drawer);

    // 3. 右下角摄像头手势小窗（默认隐藏，开启摄像头后显示）
    this.cameraPip = document.createElement('div');
    this.cameraPip.className =
      'pointer-events-auto fixed right-4 bottom-4 z-30 hidden w-[216px] overflow-hidden ' +
      'rounded-2xl border border-white/15 bg-slate-950/75 shadow-2xl backdrop-blur-xl';

    const pipVideoWrap = document.createElement('div');
    pipVideoWrap.className = 'relative aspect-[4/3] w-full bg-slate-900';

    this.cameraVideo = document.createElement('video');
    this.cameraVideo.playsInline = true;
    this.cameraVideo.muted = true;
    this.cameraVideo.className = 'h-full w-full -scale-x-100 object-cover opacity-85';

    this.cameraOverlay = document.createElement('canvas');
    this.cameraOverlay.width = 216;
    this.cameraOverlay.height = 162;
    this.cameraOverlay.className = 'pointer-events-none absolute inset-0 h-full w-full';

    pipVideoWrap.append(this.cameraVideo, this.cameraOverlay);

    const pipFooter = document.createElement('div');
    pipFooter.className =
      'flex items-center justify-between border-t border-white/10 px-2.5 py-1.5 text-[11px]';

    this.pipGestureBadge = document.createElement('span');
    this.pipGestureBadge.className = 'truncate font-medium text-cyan-200';
    this.pipGestureBadge.textContent = GESTURE_LABELS[GestureType.NONE];

    const closeCamMini = document.createElement('button');
    closeCamMini.type = 'button';
    closeCamMini.className = 'ml-2 text-slate-400 hover:text-white cursor-pointer';
    closeCamMini.textContent = '✕';
    closeCamMini.title = '关闭摄像头';
    closeCamMini.addEventListener('click', () => {
      void this.callbacks.onToggleCamera(this.cameraVideo, this.cameraOverlay);
    });

    pipFooter.append(this.pipGestureBadge, closeCamMini);
    this.cameraPip.append(pipVideoWrap, pipFooter);
    this.root.appendChild(this.cameraPip);

    this.cameraBtn.addEventListener('click', () => {
      void this.callbacks.onToggleCamera(this.cameraVideo, this.cameraOverlay);
    });

    // 4. 底部极简状态提示条（根据左侧抽屉开合自动居中于可视 3D 区域，永不重叠）
    this.hudContainer = document.createElement('div');
    this.hudContainer.className =
      'pointer-events-none fixed inset-x-0 bottom-4 z-10 hidden justify-center px-4 ' +
      'pl-[348px] transition-[padding] duration-300 ease-out md:flex';

    const bottomHud = document.createElement('div');
    bottomHud.className =
      'flex max-w-full items-center gap-2.5 truncate rounded-full border border-white/12 ' +
      'bg-slate-950/60 px-4 py-1.5 text-[11px] text-slate-200 shadow-lg backdrop-blur-lg';

    this.hudModeLabel = document.createElement('span');
    this.hudModeLabel.className = 'shrink-0 font-semibold text-amber-200';

    const divider = document.createElement('span');
    divider.className = 'h-3 w-px shrink-0 bg-white/20';

    this.hudGestureLabel = document.createElement('span');
    this.hudGestureLabel.className = 'truncate text-slate-300';
    this.hudGestureLabel.textContent =
      '张掌:散开 · 握拳:圣诞树 · 比耶:相册 · 捏合:聚焦(张开再捏切图) | 键鼠: 1-4 / 点击照片 / 滚轮 / Space烟花';

    bottomHud.append(this.hudModeLabel, divider, this.hudGestureLabel);
    this.hudContainer.appendChild(bottomHud);
    this.root.appendChild(this.hudContainer);

    this.setActiveMode(initialMode);
  }

  private createCollapsibleSection(
    title: string,
    defaultOpen: boolean
  ): { wrapper: HTMLDivElement; content: HTMLDivElement } {
    const wrapper = document.createElement('div');
    wrapper.className =
      'overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] transition-colors';

    let expanded = defaultOpen;

    const headerBtn = document.createElement('button');
    headerBtn.type = 'button';
    headerBtn.setAttribute('aria-expanded', String(expanded));
    headerBtn.className =
      'flex w-full items-center justify-between px-3 py-2.5 text-left transition ' +
      'hover:bg-white/[0.06] cursor-pointer';

    const titleEl = document.createElement('span');
    titleEl.className = 'text-[11px] font-semibold tracking-wide text-slate-200';
    titleEl.textContent = title;

    const chevron = document.createElement('span');
    chevron.className =
      'text-[11px] text-slate-400 transition-transform duration-200 ' +
      (expanded ? 'rotate-90' : 'rotate-0');
    chevron.textContent = '▸';

    headerBtn.append(titleEl, chevron);

    const content = document.createElement('div');
    content.className =
      'space-y-2.5 border-t border-white/8 px-3 py-3' + (expanded ? '' : ' hidden');

    headerBtn.addEventListener('click', () => {
      expanded = !expanded;
      headerBtn.setAttribute('aria-expanded', String(expanded));
      content.classList.toggle('hidden', !expanded);
      chevron.classList.toggle('rotate-90', expanded);
      chevron.classList.toggle('rotate-0', !expanded);
    });

    wrapper.append(headerBtn, content);
    return { wrapper, content };
  }

  private createPhotoFramePresetRow(): HTMLDivElement {
    const container = document.createElement('div');
    container.className = 'space-y-1.5';

    const label = document.createElement('div');
    label.className = 'text-[11px] text-slate-300';
    label.textContent = '相框材质预设';
    container.appendChild(label);

    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-3 gap-1.5';

    const buttons: { id: PhotoFramePresetId; btn: HTMLButtonElement }[] = [];

    const updateActiveStyles = (cfg: VisualConfig) => {
      for (const item of buttons) {
        const active = cfg.photoFramePreset === item.id;
        item.btn.className = active
          ? 'flex items-center justify-center gap-1.5 rounded-lg border border-amber-300/70 bg-amber-400/20 px-2 py-2 text-[11px] font-medium text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.2)] transition cursor-pointer'
          : 'flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-2 text-[11px] font-medium text-slate-300 transition hover:border-white/25 hover:bg-white/10 cursor-pointer';
      }
    };

    for (const preset of PHOTO_FRAME_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const swatchStyle =
        preset.id === 'metal'
          ? 'background:linear-gradient(135deg,#fff6d1,#e8b954,#9b7223)'
          : preset.id === 'wood'
            ? 'background:linear-gradient(135deg,#d39359,#8f5328,#5b3216)'
            : 'background:linear-gradient(135deg,#f8fafc,#94a3b8,#e2e8f0,#475569)';
      btn.innerHTML = `
        <span class="h-3 w-3 shrink-0 rounded-sm border border-white/35 shadow-inner" style="${swatchStyle}"></span>
        <span class="whitespace-nowrap">${preset.name}</span>
      `;

      btn.addEventListener('click', () => {
        this.config.photoFramePreset = preset.id;
        this.config.photoFrameColor = preset.photoFrameColor;
        this.config.photoFrameGlow = preset.photoFrameGlow;
        this.config.photoBorderRadius = preset.photoBorderRadius;
        for (const fn of this.syncControls) fn(this.config);
        this.callbacks.onConfigChange({ ...this.config });
      });

      buttons.push({ id: preset.id, btn });
      grid.appendChild(btn);
    }

    this.syncControls.push(updateActiveStyles);
    updateActiveStyles(this.config);

    container.appendChild(grid);
    return container;
  }

  private createSlider(
    label: string,
    key: NumericConfigKey,
    min: number,
    max: number,
    step: number
  ): HTMLDivElement {
    const row = document.createElement('div');
    row.className = 'space-y-1';

    const top = document.createElement('div');
    top.className = 'flex items-center justify-between text-[11px]';

    const labelEl = document.createElement('span');
    labelEl.className = 'text-slate-300';
    labelEl.textContent = label;

    const valEl = document.createElement('span');
    valEl.className = 'font-mono text-sky-200';
    const formatVal = (v: number) =>
      step >= 1 ? String(Math.round(v)) : step < 0.01 ? v.toFixed(4) : v.toFixed(2);
    valEl.textContent = formatVal(this.config[key]);

    top.append(labelEl, valEl);

    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'glass-slider';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(this.config[key]);

    input.addEventListener('input', () => {
      const next = parseFloat(input.value);
      this.config[key] = next;
      valEl.textContent = formatVal(next);
      this.callbacks.onConfigChange({ ...this.config });
    });

    this.syncControls.push((cfg) => {
      input.value = String(cfg[key]);
      valEl.textContent = formatVal(cfg[key]);
    });

    row.append(top, input);
    return row;
  }

  private createFpsLimitSlider(): HTMLDivElement {
    const row = document.createElement('div');
    row.className = 'space-y-1.5';

    const top = document.createElement('div');
    top.className = 'flex items-center justify-between text-[11px]';

    const labelEl = document.createElement('span');
    labelEl.className = 'text-slate-300';
    labelEl.textContent = '帧率上限';

    const valEl = document.createElement('span');
    valEl.className = 'font-mono text-sky-200';
    valEl.textContent = `${this.config.fpsLimit} FPS`;

    top.append(labelEl, valEl);

    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'glass-slider';
    input.min = '0';
    input.max = String(FPS_LIMIT_OPTIONS.length - 1);
    input.step = '1';

    const getIdx = (fps: number) => {
      const idx = FPS_LIMIT_OPTIONS.indexOf(fps as (typeof FPS_LIMIT_OPTIONS)[number]);
      return idx >= 0 ? idx : 1;
    };
    input.value = String(getIdx(this.config.fpsLimit));

    const ticksRow = document.createElement('div');
    ticksRow.className = 'flex items-center justify-between px-0.5 font-mono text-[10px]';
    const tickEls: HTMLSpanElement[] = [];

    for (const fps of FPS_LIMIT_OPTIONS) {
      const tick = document.createElement('span');
      tick.textContent = String(fps);
      tickEls.push(tick);
      ticksRow.appendChild(tick);
    }

    const updateUI = (fps: number) => {
      const idx = getIdx(fps);
      input.value = String(idx);
      valEl.textContent = `${FPS_LIMIT_OPTIONS[idx]} FPS`;
      tickEls.forEach((el, i) => {
        el.className =
          i === idx
            ? 'font-semibold text-amber-200'
            : 'text-slate-400';
      });
    };

    updateUI(this.config.fpsLimit);

    input.addEventListener('input', () => {
      const idx = Math.min(
        FPS_LIMIT_OPTIONS.length - 1,
        Math.max(0, Math.round(parseFloat(input.value)))
      );
      const nextFps = FPS_LIMIT_OPTIONS[idx];
      this.config.fpsLimit = nextFps;
      updateUI(nextFps);
      this.callbacks.onConfigChange({ ...this.config });
    });

    this.syncControls.push((cfg) => {
      updateUI(cfg.fpsLimit);
    });

    row.append(top, input, ticksRow);
    return row;
  }

  private createParticlePresetRow(): HTMLDivElement {
    const container = document.createElement('div');
    container.className = 'space-y-1.5 pt-1';

    const label = document.createElement('div');
    label.className = 'text-[11px] text-slate-300';
    label.textContent = '粒子配色预设';
    container.appendChild(label);

    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-5 gap-1.5';

    const buttons: { id: string; btn: HTMLButtonElement }[] = [];

    const updateActiveStyles = (cfg: VisualConfig) => {
      const p = cfg.treePrimaryColor.toLowerCase();
      const a = cfg.treeAccentColor.toLowerCase();
      const g = cfg.treeGoldColor.toLowerCase();

      for (const item of buttons) {
        const preset = PARTICLE_COLOR_PRESETS.find((x) => x.id === item.id)!;
        const matched =
          preset.treePrimaryColor.toLowerCase() === p &&
          preset.treeAccentColor.toLowerCase() === a &&
          preset.treeGoldColor.toLowerCase() === g;

        item.btn.className = matched
          ? 'flex flex-col items-center gap-1 rounded-lg border border-amber-300/70 bg-amber-400/20 px-1 py-1.5 text-[10px] text-amber-100 shadow-[0_0_10px_rgba(251,191,36,0.22)] transition cursor-pointer'
          : 'flex flex-col items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-1 py-1.5 text-[10px] text-slate-300 transition hover:border-white/25 hover:bg-white/10 cursor-pointer';
      }
    };

    for (const preset of PARTICLE_COLOR_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = `${preset.name}（${preset.treePrimaryColor} / ${preset.treeAccentColor} / ${preset.treeGoldColor}）`;
      btn.innerHTML = `
        <span class="flex items-center gap-0.5">
          <span class="h-2.5 w-2.5 rounded-full border border-white/30" style="background:${preset.treePrimaryColor}"></span>
          <span class="h-2.5 w-2.5 rounded-full border border-white/30" style="background:${preset.treeAccentColor}"></span>
          <span class="h-2.5 w-2.5 rounded-full border border-white/30" style="background:${preset.treeGoldColor}"></span>
        </span>
        <span class="truncate max-w-full leading-tight">${preset.name}</span>
      `;

      btn.addEventListener('click', () => {
        this.config.treePrimaryColor = preset.treePrimaryColor;
        this.config.treeAccentColor = preset.treeAccentColor;
        this.config.treeGoldColor = preset.treeGoldColor;
        for (const fn of this.syncControls) fn(this.config);
        this.callbacks.onConfigChange({ ...this.config });
      });

      buttons.push({ id: preset.id, btn });
      grid.appendChild(btn);
    }

    this.syncControls.push(updateActiveStyles);
    updateActiveStyles(this.config);

    container.appendChild(grid);
    return container;
  }

  private createColorRow(items: { label: string; key: ColorConfigKey }[]): HTMLDivElement {
    const row = document.createElement('div');
    row.className = 'grid gap-2 pt-0.5';
    row.style.gridTemplateColumns = `repeat(${items.length}, minmax(0, 1fr))`;

    for (const item of items) {
      const wrap = document.createElement('label');
      wrap.className =
        'flex items-center justify-between gap-1.5 rounded-lg border border-white/10 ' +
        'bg-white/[0.04] px-2 py-1.5 cursor-pointer hover:border-white/25';

      const text = document.createElement('span');
      text.className = 'truncate text-[11px] text-slate-300';
      text.textContent = item.label;

      const picker = document.createElement('input');
      picker.type = 'color';
      picker.value = this.config[item.key];
      picker.className =
        'h-5 w-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0';

      picker.addEventListener('input', () => {
        this.config[item.key] = picker.value;
        for (const fn of this.syncControls) fn(this.config);
        this.callbacks.onConfigChange({ ...this.config });
      });

      this.syncControls.push((cfg) => {
        picker.value = cfg[item.key];
      });

      wrap.append(text, picker);
      row.appendChild(wrap);
    }

    return row;
  }

  private createToggle(label: string, key: BooleanConfigKey): HTMLLabelElement {
    const row = document.createElement('label');
    row.className =
      'flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] ' +
      'px-2.5 py-1.5 cursor-pointer hover:bg-white/[0.07]';

    const text = document.createElement('span');
    text.className = 'text-[11px] text-slate-200';
    text.textContent = label;

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = this.config[key];
    checkbox.className = 'h-3.5 w-3.5 accent-emerald-400 cursor-pointer';

    checkbox.addEventListener('change', () => {
      this.config[key] = checkbox.checked;
      this.callbacks.onConfigChange({ ...this.config });
    });

    this.syncControls.push((cfg) => {
      checkbox.checked = cfg[key];
    });

    row.append(text, checkbox);
    return row;
  }

  public toggleCollapse(): void {
    this.isCollapsed = !this.isCollapsed;
    if (this.isCollapsed) {
      this.drawer.classList.add('-translate-x-[120%]', 'opacity-0', 'pointer-events-none');
      this.drawer.classList.remove('pointer-events-auto');
      this.hudContainer.classList.remove('pl-[348px]');
      this.toggleBtn.innerHTML = `<span class="inline-block h-2 w-2 rounded-full bg-amber-300 shadow-[0_0_8px_#fcd34d]"></span><span>展开调节面板</span>`;
    } else {
      this.drawer.classList.remove('-translate-x-[120%]', 'opacity-0', 'pointer-events-none');
      this.drawer.classList.add('pointer-events-auto');
      this.hudContainer.classList.add('pl-[348px]');
      this.toggleBtn.innerHTML = `<span class="inline-block h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]"></span><span>收起面板</span>`;
    }
    this.callbacks.onCollapseChange?.(this.isCollapsed);
  }

  public setActiveMode(mode: AppMode): void {
    this.currentMode = mode;
    this.hudModeLabel.textContent = `当前形态：${MODE_LABELS[mode]}`;

    for (const [btnMode, btn] of this.modeButtons.entries()) {
      const active = btnMode === this.currentMode;
      btn.className = active
        ? 'flex items-center justify-between rounded-xl border border-amber-300/60 bg-amber-400/20 px-2.5 py-2 text-left text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.2)] transition cursor-pointer'
        : 'flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2 text-left text-slate-200 transition hover:border-white/25 hover:bg-white/10 cursor-pointer';
    }
  }

  public setCameraStatus(status: CameraStatus, message: string): void {
    this.cameraStatusText.textContent = message;

    if (status === 'active') {
      this.cameraBtn.textContent = '关闭手势摄像头';
      this.cameraBtn.className =
        'flex-1 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 py-2 font-medium text-rose-100 transition hover:bg-rose-500/30 cursor-pointer';
      this.cameraPip.classList.remove('hidden');
    } else if (status === 'loading') {
      this.cameraBtn.textContent = '正在加载手势模型...';
      this.cameraBtn.className =
        'flex-1 rounded-xl border border-amber-400/35 bg-amber-500/20 px-3 py-2 font-medium text-amber-100 cursor-wait';
      this.cameraPip.classList.remove('hidden');
    } else {
      this.cameraBtn.textContent = '开启手势摄像头';
      this.cameraBtn.className =
        'flex-1 rounded-xl border border-cyan-400/35 bg-cyan-500/20 px-3 py-2 font-medium text-cyan-100 transition hover:bg-cyan-500/30 cursor-pointer';
      this.cameraPip.classList.add('hidden');
    }
  }

  public setDetectedGesture(gesture: GestureType): void {
    this.pipGestureBadge.textContent = GESTURE_LABELS[gesture];
  }

  public setPhotoStatus(text: string): void {
    this.photoStatusText.textContent = text;
  }

  public updateFps(fps: number): void {
    this.fpsBadge.textContent = `${Math.round(fps)} FPS`;
  }

  public dispose(): void {
    this.root.remove();
  }
}
