import * as THREE from 'three';
import { AppMode, VisualConfig } from '../config/defaults';
import { photoFrameFragmentShader, photoFrameVertexShader } from '../shaders/photoFrame.glsl';

interface PhotoCard {
  root: THREE.Group;
  shaderCardMesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  stainlessGroup: THREE.Group;
  stainlessFrameMesh: THREE.Mesh;
  stainlessFrameMat: THREE.MeshPhysicalMaterial;
  stainlessPhotoMat: THREE.ShaderMaterial;
  stainlessBackMat: THREE.MeshStandardMaterial;
  texture: THREE.Texture;
  scatterPos: THREE.Vector3;
  scatterRot: THREE.Euler;
  treePos: THREE.Vector3;
  treeAngle: number;
  bobPhase: number;
  currentOpacity: number;
  currentFocus: number;
}

interface PresetTheme {
  title: string;
  subtitle: string;
  skyTop: string;
  skyBottom: string;
  accent: string;
  motif: 'aurora' | 'cabin' | 'ornament' | 'moon' | 'deer' | 'snowflake' | 'lantern' | 'tree';
}

const DEFAULT_CARD_THEMES: PresetTheme[] = [
  { title: 'AURORA EVE', subtitle: '极光平安夜', skyTop: '#061630', skyBottom: '#164d5c', accent: '#36f5c7', motif: 'aurora' },
  { title: 'WINTER CABIN', subtitle: '雪林暖灯木屋', skyTop: '#0a1530', skyBottom: '#26365e', accent: '#ffb85c', motif: 'cabin' },
  { title: 'GOLDEN WISH', subtitle: '金色祈愿挂饰', skyTop: '#1b102c', skyBottom: '#43204d', accent: '#ffd166', motif: 'ornament' },
  { title: 'CRESCENT FROST', subtitle: '弦月冰川之夜', skyTop: '#071426', skyBottom: '#1a385c', accent: '#a5f3fc', motif: 'moon' },
  { title: 'REINDEER STAR', subtitle: '星野驯鹿剪影', skyTop: '#0c1838', skyBottom: '#1d4c63', accent: '#fde68a', motif: 'deer' },
  { title: 'CRYSTAL SNOW', subtitle: '初雪六角冰晶', skyTop: '#091a38', skyBottom: '#1d4d82', accent: '#bae6fd', motif: 'snowflake' },
  { title: 'WARM LANTERN', subtitle: '冬夜祈福提灯', skyTop: '#1c1224', skyBottom: '#4a2335', accent: '#ff9f5a', motif: 'lantern' },
  { title: 'PINE HARMONY', subtitle: '星光雪松森林', skyTop: '#061a24', skyBottom: '#144a47', accent: '#5eead4', motif: 'tree' },
  { title: 'NORTHERN GLOW', subtitle: '北纬六十六度', skyTop: '#0b1033', skyBottom: '#2a2266', accent: '#34d399', motif: 'aurora' },
  { title: 'SILENT NIGHT', subtitle: '静谧冬日星辰', skyTop: '#071124', skyBottom: '#1e3554', accent: '#fcd34d', motif: 'moon' },
  { title: 'COZY HEARTH', subtitle: '雪夜壁炉微光', skyTop: '#1f1320', skyBottom: '#572838', accent: '#ffb366', motif: 'cabin' },
  { title: 'CRIMSON BELL', subtitle: '绯红圣诞铃铛', skyTop: '#240c1c', skyBottom: '#591a32', accent: '#ff6b8b', motif: 'ornament' },
  { title: 'SILVER DEER', subtitle: '银白极地麋鹿', skyTop: '#09182e', skyBottom: '#1d4466', accent: '#e0f2fe', motif: 'deer' },
  { title: 'FROST FLOWER', subtitle: '窗棂霜花物语', skyTop: '#0a1d3b', skyBottom: '#25537a', accent: '#7dd3fc', motif: 'snowflake' },
  { title: 'FESTIVE LIGHT', subtitle: '岁末流光溢彩', skyTop: '#19112e', skyBottom: '#3e235e', accent: '#fde047', motif: 'lantern' },
  { title: 'EVERGREEN', subtitle: '常青松柏祝愿', skyTop: '#051c20', skyBottom: '#124a42', accent: '#6ee7b7', motif: 'tree' },
  { title: 'POLAR DREAM', subtitle: '极夜绮梦星河', skyTop: '#0c0d2e', skyBottom: '#22336b', accent: '#67e8f9', motif: 'aurora' },
  { title: 'STARLIT PEAK', subtitle: '雪峰月色清辉', skyTop: '#081326', skyBottom: '#1f3a5c', accent: '#fef08a', motif: 'moon' },
  { title: 'HOLIDAY CHEER', subtitle: '挚友欢聚时光', skyTop: '#211226', skyBottom: '#522440', accent: '#fbbf24', motif: 'ornament' },
  { title: 'SNOWY TRAIL', subtitle: '林间落雪小径', skyTop: '#091b2b', skyBottom: '#1d4959', accent: '#99f6e4', motif: 'cabin' },
];

const CARD_WIDTH = 1.65;
const CARD_HEIGHT = 2.15;
const CARD_ASPECT = CARD_WIDTH / CARD_HEIGHT;
const STAINLESS_BORDER_WIDTH = 0.085;
const STAINLESS_INNER_WIDTH = CARD_WIDTH - STAINLESS_BORDER_WIDTH * 2;
const STAINLESS_INNER_HEIGHT = CARD_HEIGHT - STAINLESS_BORDER_WIDTH * 2;
const STAINLESS_INNER_ASPECT = STAINLESS_INNER_WIDTH / STAINLESS_INNER_HEIGHT;
const RING_RADIUS = 10.6;
const MAX_UPLOAD_COUNT = 24;
const MAX_TEXTURE_DIM = 768;

const recessedPhotoVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const recessedPhotoFragmentShader = /* glsl */ `
  uniform sampler2D uTexture;
  uniform float uInnerAspect;
  uniform float uImageAspect;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    vec2 coverUv = vUv - 0.5;
    if (uImageAspect > uInnerAspect) {
      coverUv.x *= uInnerAspect / uImageAspect;
    } else {
      coverUv.y *= uImageAspect / uInnerAspect;
    }
    coverUv += 0.5;

    vec3 texColor = texture2D(uTexture, clamp(coverUv, 0.002, 0.998)).rgb;
    if (uOpacity < 0.01) discard;
    gl_FragColor = vec4(texColor, uOpacity);
  }
`;

export class PhotoGallery {
  public readonly group = new THREE.Group();

  private readonly cardGeometry: THREE.PlaneGeometry;
  private readonly recessedPlaneGeometry: THREE.PlaneGeometry;
  private stainlessFrameGeometry: THREE.ExtrudeGeometry;
  private currentStainlessRadius: number;
  private readonly brushedSteelTexture: THREE.CanvasTexture;
  private readonly stainlessEnvRT: THREE.WebGLRenderTarget;

  private cards: PhotoCard[] = [];
  private config: VisualConfig;
  private mode: AppMode;

  private ringRotation = 0;
  private ringAngularVelocity = 0;
  private focusedIndex = 0;
  private isCustomCollection = false;

  private readonly tmpTargetPos = new THREE.Vector3();
  private readonly tmpTargetScale = new THREE.Vector3();
  private readonly tmpTargetQuat = new THREE.Quaternion();
  private readonly tmpLookMatrix = new THREE.Matrix4();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpForward = new THREE.Vector3();

  constructor(
    config: VisualConfig,
    renderer: THREE.WebGLRenderer,
    initialMode: AppMode = AppMode.TREE
  ) {
    this.config = { ...config };
    this.mode = initialMode;
    this.cardGeometry = new THREE.PlaneGeometry(CARD_WIDTH, CARD_HEIGHT, 1, 1);
    // 略宽于内框洞口，贴合在金属内倒角后方，消除斜角缝隙
    this.recessedPlaneGeometry = new THREE.PlaneGeometry(1.5, 2.0, 1, 1);

    this.currentStainlessRadius = this.getStainlessOuterRadius(config.photoBorderRadius);
    this.stainlessFrameGeometry = this.createStainlessFrameGeometry(this.currentStainlessRadius);
    this.brushedSteelTexture = this.createBrushedSteelTexture();
    this.stainlessEnvRT = this.createStainlessEnvMap(renderer);

    this.loadDefaultCards();
  }

  /**
   * 使用 PMREMGenerator 程序化烘焙高对比度金属反射环境贴图（仅绑定给不锈钢相框，不污染全局夜空/雪山）
   */
  private createStainlessEnvMap(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#040812');

    const tempDisposables: Array<{ dispose: () => void }> = [];

    const addPanel = (
      w: number,
      h: number,
      pos: [number, number, number],
      lookTarget: [number, number, number],
      color: string,
      intensity: number
    ) => {
      const geo = new THREE.PlaneGeometry(w, h);
      const col = new THREE.Color(color).multiplyScalar(intensity);
      const mat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.lookAt(lookTarget[0], lookTarget[1], lookTarget[2]);
      envScene.add(mesh);
      tempDisposables.push(geo, mat);
    };

    const addOrb = (radius: number, pos: [number, number, number], color: string, intensity: number) => {
      const geo = new THREE.SphereGeometry(radius, 12, 12);
      const col = new THREE.Color(color).multiplyScalar(intensity);
      const mat = new THREE.MeshBasicMaterial({ color: col });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      envScene.add(mesh);
      tempDisposables.push(geo, mat);
    };

    // 顶部与斜侧冷白/冰蓝摄影棚高光条带（中间保留暗部间隔以产生锐利金属对比）
    addPanel(20, 3.2, [0, 14, 10], [0, 0, 0], '#ffffff', 3.4);
    addPanel(16, 2.8, [-14, 9, 12], [0, 0, 0], '#bfe9ff', 2.8);
    addPanel(14, 2.4, [15, 7, 11], [0, 0, 0], '#e0f2fe', 2.6);
    addPanel(22, 2.2, [0, -11, 14], [0, 0, 0], '#60a5fa', 1.6);

    // 极光青绿长条反射带
    addPanel(24, 3.6, [-12, 12, -14], [0, 0, 0], '#38f2c2', 2.4);
    addPanel(20, 3.0, [13, 11, -15], [0, 0, 0], '#38bdf8', 2.2);

    // 圣诞暖金灯带与星点光斑（在斜边倒角扫过时映出节日暖金高光）
    addPanel(10, 1.8, [12, -4, 13], [0, 0, 0], '#ffd166', 2.6);
    addPanel(9, 1.6, [-13, -3, -10], [0, 0, 0], '#ff9e44', 2.2);
    addOrb(1.6, [8, 5, 14], '#fff3c4', 4.0);
    addOrb(1.4, [-9, 4, 13], '#ffd166', 3.5);
    addOrb(1.8, [4, 10, -14], '#a5f3fc', 3.4);
    addOrb(1.5, [-10, -5, 11], '#fbbf24', 2.8);

    const rt = pmrem.fromScene(envScene, 0.02);
    pmrem.dispose();
    for (const item of tempDisposables) {
      item.dispose();
    }
    return rt;
  }

  /**
   * 离屏 Canvas 程序化生成单向拉丝不锈钢纹理（同步驱动 roughnessMap 与 bumpMap）
   */
  private createBrushedSteelTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    // 2800 条水平精细单向金属拉丝发丝纹
    let seed = 48271;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 2800; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 40 + rand() * 320;
      const lum = Math.floor(92 + rand() * 88);
      const alpha = 0.08 + rand() * 0.22;
      ctx.strokeStyle = `rgba(${lum},${lum},${lum},${alpha.toFixed(3)})`;
      ctx.lineWidth = 0.5 + rand() * 1.1;

      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y);
      ctx.stroke();

      // 水平环绕无缝拼接
      if (x + len > size) {
        ctx.beginPath();
        ctx.moveTo(x - size, y);
        ctx.lineTo(x + len - size, y);
        ctx.stroke();
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 2);
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
  }

  private getStainlessOuterRadius(borderRadius: number): number {
    return THREE.MathUtils.clamp(borderRadius * 1.4, 0.025, 0.2);
  }

  private appendRoundedRect(
    target: THREE.Path,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    clockwise: boolean
  ): void {
    const rad = Math.min(r, w * 0.45, h * 0.45);
    if (!clockwise) {
      target.moveTo(x + rad, y);
      target.lineTo(x + w - rad, y);
      target.quadraticCurveTo(x + w, y, x + w, y + rad);
      target.lineTo(x + w, y + h - rad);
      target.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
      target.lineTo(x + rad, y + h);
      target.quadraticCurveTo(x, y + h, x, y + h - rad);
      target.lineTo(x, y + rad);
      target.quadraticCurveTo(x, y, x + rad, y);
    } else {
      target.moveTo(x + rad, y);
      target.quadraticCurveTo(x, y, x, y + rad);
      target.lineTo(x, y + h - rad);
      target.quadraticCurveTo(x, y + h, x + rad, y + h);
      target.lineTo(x + w - rad, y + h);
      target.quadraticCurveTo(x + w, y + h, x + w, y + h - rad);
      target.lineTo(x + w, y + rad);
      target.quadraticCurveTo(x + w, y, x + w - rad, y);
      target.lineTo(x + rad, y);
    }
  }

  /**
   * 构建带中部镂空与 3D 精细斜边倒角的立体不锈钢相框几何体
   */
  private createStainlessFrameGeometry(outerRadius: number): THREE.ExtrudeGeometry {
    const outerShape = new THREE.Shape();
    this.appendRoundedRect(
      outerShape,
      -CARD_WIDTH * 0.5,
      -CARD_HEIGHT * 0.5,
      CARD_WIDTH,
      CARD_HEIGHT,
      outerRadius,
      false
    );

    const innerHole = new THREE.Path();
    const innerRadius = Math.max(0.01, outerRadius * 0.58);
    this.appendRoundedRect(
      innerHole,
      -STAINLESS_INNER_WIDTH * 0.5,
      -STAINLESS_INNER_HEIGHT * 0.5,
      STAINLESS_INNER_WIDTH,
      STAINLESS_INNER_HEIGHT,
      innerRadius,
      true
    );
    outerShape.holes.push(innerHole);

    const geometry = new THREE.ExtrudeGeometry(outerShape, {
      depth: 0.056,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.022,
      bevelSegments: 4,
      curveSegments: 16,
    });
    geometry.center();

    // 缩放 ExtrudeGeometry UV 使其匹配拉丝纹密度
    const uvAttr = geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, uvAttr.getX(i) * 0.55, uvAttr.getY(i) * 0.55);
    }
    uvAttr.needsUpdate = true;

    return geometry;
  }

  /**
   * 程序化绘制 20 张高质量圣诞极光主题占位明信片，开箱即用
   */
  public loadDefaultCards(): void {
    this.clearCards();
    this.isCustomCollection = false;

    const textures: { texture: THREE.CanvasTexture; aspect: number }[] = DEFAULT_CARD_THEMES.map(
      (theme, index) => ({
        texture: this.generateProceduralCardTexture(theme, index),
        aspect: 512 / 640,
      })
    );

    this.buildCardsFromTextures(textures);
  }

  /**
   * 批量上传本地图片，自动压缩至合适纹理尺寸以保障 60 FPS
   */
  public async uploadLocalFiles(files: FileList | File[]): Promise<number> {
    const fileArray = Array.from(files)
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, MAX_UPLOAD_COUNT);

    if (fileArray.length === 0) return 0;

    const loadedTextures: { texture: THREE.CanvasTexture; aspect: number }[] = [];

    for (const file of fileArray) {
      try {
        const compressed = await this.compressImageToTexture(file);
        loadedTextures.push(compressed);
      } catch {
        // 跳过损坏文件，继续处理其余图片
      }
    }

    if (loadedTextures.length === 0) return 0;

    this.clearCards();
    this.isCustomCollection = true;
    this.buildCardsFromTextures(loadedTextures);
    this.focusedIndex = 0;

    return loadedTextures.length;
  }

  private compressImageToTexture(
    file: File
  ): Promise<{ texture: THREE.CanvasTexture; aspect: number }> {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.decoding = 'async';

      img.onload = () => {
        try {
          const srcW = img.naturalWidth || img.width;
          const srcH = img.naturalHeight || img.height;
          const aspect = srcW / Math.max(1, srcH);

          let targetW = srcW;
          let targetH = srcH;
          if (Math.max(srcW, srcH) > MAX_TEXTURE_DIM) {
            if (srcW >= srcH) {
              targetW = MAX_TEXTURE_DIM;
              targetH = Math.round(MAX_TEXTURE_DIM / aspect);
            } else {
              targetH = MAX_TEXTURE_DIM;
              targetW = Math.round(MAX_TEXTURE_DIM * aspect);
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(2, targetW);
          canvas.height = Math.max(2, targetH);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas 2D context unavailable'));
            return;
          }

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          const texture = new THREE.CanvasTexture(canvas);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.generateMipmaps = true;
          texture.minFilter = THREE.LinearMipmapLinearFilter;
          texture.magFilter = THREE.LinearFilter;
          texture.needsUpdate = true;

          resolve({ texture, aspect });
        } finally {
          URL.revokeObjectURL(url);
        }
      };

      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };

      img.src = url;
    });
  }

  private generateProceduralCardTexture(theme: PresetTheme, index: number): THREE.CanvasTexture {
    const w = 512;
    const h = 640;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    // 1. 极夜渐变背景
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, theme.skyTop);
    bgGrad.addColorStop(0.68, theme.skyBottom);
    bgGrad.addColorStop(1, '#081120');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // 2. 柔光晕染
    const glowGrad = ctx.createRadialGradient(w * 0.5, h * 0.36, 15, w * 0.5, h * 0.36, 260);
    glowGrad.addColorStop(0, `${theme.accent}55`);
    glowGrad.addColorStop(0.55, `${theme.accent}16`);
    glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, w, h);

    // 3. 点点繁星
    let seed = (index + 1) * 9301 + 49297;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let s = 0; s < 55; s++) {
      const sx = rand() * w;
      const sy = rand() * h * 0.65;
      const sr = 0.7 + rand() * 2.1;
      ctx.fillStyle = `rgba(255, 250, 235, ${0.35 + rand() * 0.65})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. 远山轮廓 + 雪地地平线
    ctx.fillStyle = 'rgba(9, 20, 38, 0.72)';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.74);
    ctx.lineTo(w * 0.24, h * 0.57);
    ctx.lineTo(w * 0.48, h * 0.68);
    ctx.lineTo(w * 0.76, h * 0.53);
    ctx.lineTo(w, h * 0.7);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // 5. 主题特色插画元素
    this.drawCardMotif(ctx, w, h, theme);

    // 6. 底部雪丘前景
    const snowGrad = ctx.createLinearGradient(0, h * 0.72, 0, h);
    snowGrad.addColorStop(0, 'rgba(186, 218, 250, 0.22)');
    snowGrad.addColorStop(1, 'rgba(10, 19, 36, 0.92)');
    ctx.fillStyle = snowGrad;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.78);
    ctx.quadraticCurveTo(w * 0.3, h * 0.72, w * 0.62, h * 0.79);
    ctx.quadraticCurveTo(w * 0.85, h * 0.83, w, h * 0.76);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // 7. 精致明信片文字排版
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.font = '600 26px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(theme.title, w * 0.5, h * 0.875);

    ctx.fillStyle = theme.accent;
    ctx.font = '400 19px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(theme.subtitle, w * 0.5, h * 0.925);

    // 编号水印
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.font = '500 13px monospace';
    ctx.fillText(`NO.${String(index + 1).padStart(2, '0')} · WINTER MEMORY`, w * 0.5, h * 0.962);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    return texture;
  }

  private drawCardMotif(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    theme: PresetTheme
  ): void {
    ctx.save();
    const cx = w * 0.5;
    const cy = h * 0.42;

    switch (theme.motif) {
      case 'aurora': {
        for (let band = 0; band < 3; band++) {
          const grad = ctx.createLinearGradient(0, h * 0.14, w, h * 0.46);
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(0.35, `${theme.accent}aa`);
          grad.addColorStop(0.7, 'rgba(139, 92, 246, 0.65)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 34 - band * 7;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(w * 0.05, h * (0.28 + band * 0.06));
          ctx.bezierCurveTo(
            w * 0.35,
            h * (0.12 + band * 0.05),
            w * 0.68,
            h * (0.42 - band * 0.04),
            w * 0.95,
            h * (0.22 + band * 0.05)
          );
          ctx.stroke();
        }
        break;
      }
      case 'cabin': {
        // 温暖森林木屋
        ctx.fillStyle = '#1b1626';
        ctx.fillRect(cx - 72, cy + 44, 144, 88);
        ctx.beginPath();
        ctx.moveTo(cx - 94, cy + 48);
        ctx.lineTo(cx, cy - 22);
        ctx.lineTo(cx + 94, cy + 48);
        ctx.closePath();
        ctx.fill();
        // 屋顶积雪
        ctx.strokeStyle = '#e2f1ff';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(cx - 90, cy + 46);
        ctx.lineTo(cx, cy - 20);
        ctx.lineTo(cx + 90, cy + 46);
        ctx.stroke();
        // 暖色窗户与灯光晕
        ctx.shadowColor = theme.accent;
        ctx.shadowBlur = 28;
        ctx.fillStyle = theme.accent;
        ctx.fillRect(cx - 42, cy + 68, 32, 34);
        ctx.fillRect(cx + 12, cy + 68, 32, 34);
        ctx.shadowBlur = 0;
        break;
      }
      case 'ornament': {
        // 圣诞玻璃吊球
        ctx.strokeStyle = 'rgba(255, 232, 165, 0.8)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx, 0);
        ctx.lineTo(cx, cy - 82);
        ctx.stroke();
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(cx - 18, cy - 84, 36, 18);

        const orbGrad = ctx.createRadialGradient(cx - 28, cy - 24, 12, cx, cy, 86);
        orbGrad.addColorStop(0, '#fff7ed');
        orbGrad.addColorStop(0.35, theme.accent);
        orbGrad.addColorStop(1, '#2c0b22');
        ctx.fillStyle = orbGrad;
        ctx.beginPath();
        ctx.arc(cx, cy + 8, 80, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'moon': {
        // 发光弯月
        ctx.shadowColor = theme.accent;
        ctx.shadowBlur = 32;
        ctx.fillStyle = '#fff9db';
        ctx.beginPath();
        ctx.arc(cx, cy - 20, 68, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = theme.skyTop;
        ctx.beginPath();
        ctx.arc(cx + 26, cy - 32, 58, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'deer': {
        // 剪影驯鹿 + 金色星环
        ctx.strokeStyle = `${theme.accent}88`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, cy + 12, 92, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#070f1f';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 44, 48, 22, -0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(cx + 38, cy + 2, 18, 12, -0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 7;
        ctx.strokeStyle = '#070f1f';
        ctx.beginPath();
        ctx.moveTo(cx + 24, cy + 36);
        ctx.lineTo(cx + 34, cy + 6);
        ctx.moveTo(cx - 26, cy + 56);
        ctx.lineTo(cx - 32, cy + 106);
        ctx.moveTo(cx + 22, cy + 56);
        ctx.lineTo(cx + 30, cy + 106);
        ctx.stroke();
        // 发光鹿角
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx + 34, cy - 8);
        ctx.lineTo(cx + 24, cy - 42);
        ctx.moveTo(cx + 30, cy - 24);
        ctx.lineTo(cx + 12, cy - 32);
        ctx.moveTo(cx + 42, cy - 8);
        ctx.lineTo(cx + 56, cy - 40);
        ctx.stroke();
        break;
      }
      case 'snowflake': {
        ctx.translate(cx, cy);
        ctx.strokeStyle = theme.accent;
        ctx.shadowColor = theme.accent;
        ctx.shadowBlur = 18;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        for (let a = 0; a < 6; a++) {
          ctx.rotate(Math.PI / 3);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, -88);
          ctx.moveTo(0, -45);
          ctx.lineTo(-20, -64);
          ctx.moveTo(0, -45);
          ctx.lineTo(20, -64);
          ctx.moveTo(0, -68);
          ctx.lineTo(-14, -80);
          ctx.moveTo(0, -68);
          ctx.lineTo(14, -80);
          ctx.stroke();
        }
        break;
      }
      case 'lantern': {
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 4;
        ctx.strokeRect(cx - 44, cy - 48, 88, 118);
        ctx.beginPath();
        ctx.moveTo(cx - 56, cy - 48);
        ctx.lineTo(cx, cy - 84);
        ctx.lineTo(cx + 56, cy - 48);
        ctx.stroke();

        const flame = ctx.createRadialGradient(cx, cy + 14, 6, cx, cy + 14, 52);
        flame.addColorStop(0, '#fffbeb');
        flame.addColorStop(0.4, theme.accent);
        flame.addColorStop(1, 'rgba(255,140,60,0)');
        ctx.fillStyle = flame;
        ctx.beginPath();
        ctx.arc(cx, cy + 14, 52, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'tree': {
        // 发光圣诞树插画
        ctx.fillStyle = '#0d2b2a';
        for (let tier = 0; tier < 4; tier++) {
          const ty = cy - 75 + tier * 42;
          const tw = 38 + tier * 26;
          ctx.beginPath();
          ctx.moveTo(cx, ty);
          ctx.lineTo(cx - tw, ty + 62);
          ctx.lineTo(cx + tw, ty + 62);
          ctx.closePath();
          ctx.fill();
        }
        // 树顶星
        ctx.fillStyle = '#fde68a';
        ctx.shadowColor = '#fde68a';
        ctx.shadowBlur = 22;
        ctx.beginPath();
        ctx.arc(cx, cy - 82, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        // 树上彩点
        const dots = [
          [-18, -22], [20, -14], [-34, 24], [8, 30], [36, 46],
          [-48, 72], [0, 76], [46, 86], [-22, 102], [24, 104],
        ];
        ctx.fillStyle = theme.accent;
        for (const [dx, dy] of dots) {
          ctx.beginPath();
          ctx.arc(cx + dx, cy + dy, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
    }

    ctx.restore();
  }

  private buildCardsFromTextures(
    entries: { texture: THREE.CanvasTexture; aspect: number }[]
  ): void {
    const count = entries.length;
    const isStainless = this.config.photoFramePreset === 'stainless';
    const stainlessEnvIntensity = THREE.MathUtils.clamp(
      1.8 + this.config.photoFrameGlow * 0.65,
      1.8,
      2.5
    );

    for (let i = 0; i < count; i++) {
      const { texture, aspect } = entries[i];
      const root = new THREE.Group();
      root.userData.cardIndex = i;

      // 1) 金属 / 木质着色器平面相框
      const material = new THREE.ShaderMaterial({
        vertexShader: photoFrameVertexShader,
        fragmentShader: photoFrameFragmentShader,
        uniforms: {
          uTexture: { value: texture },
          uTime: { value: 0 },
          uCardAspect: { value: CARD_ASPECT },
          uImageAspect: { value: aspect },
          uBorderRadius: { value: this.config.photoBorderRadius },
          uFrameGlow: { value: this.config.photoFrameGlow },
          uFocusFactor: { value: 0 },
          uOpacity: { value: 1 },
          uFrameStyle: { value: this.getFrameStyleValue(this.config.photoFramePreset) },
          uFrameColor: { value: new THREE.Color(this.config.photoFrameColor) },
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: true,
      });

      const shaderCardMesh = new THREE.Mesh(this.cardGeometry, material);
      shaderCardMesh.userData.cardIndex = i;
      shaderCardMesh.visible = !isStainless;
      root.add(shaderCardMesh);

      // 2) 3D 倒角 PBR 拉丝不锈钢相框组（专属 PMREM envMap + 内嵌无反光干扰照片 + 拉丝钢背板）
      const stainlessGroup = new THREE.Group();
      stainlessGroup.userData.cardIndex = i;
      stainlessGroup.visible = isStainless;

      const stainlessFrameMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(this.config.photoFrameColor),
        metalness: 0.95,
        roughness: 0.22,
        clearcoat: 0.3,
        clearcoatRoughness: 0.15,
        roughnessMap: this.brushedSteelTexture,
        bumpMap: this.brushedSteelTexture,
        bumpScale: 0.005,
        envMap: this.stainlessEnvRT.texture,
        envMapIntensity: stainlessEnvIntensity,
        transparent: true,
        opacity: 1,
      });

      const stainlessFrameMesh = new THREE.Mesh(this.stainlessFrameGeometry, stainlessFrameMat);
      stainlessFrameMesh.userData.cardIndex = i;
      stainlessGroup.add(stainlessFrameMesh);

      // 照片平面微微内嵌在金属边框内侧（金属正面 z=+0.05，照片 z=+0.012），消除 Z-fighting 且保持原色不受金属反光干扰
      const stainlessPhotoMat = new THREE.ShaderMaterial({
        vertexShader: recessedPhotoVertexShader,
        fragmentShader: recessedPhotoFragmentShader,
        uniforms: {
          uTexture: { value: texture },
          uInnerAspect: { value: STAINLESS_INNER_ASPECT },
          uImageAspect: { value: aspect },
          uOpacity: { value: 1 },
        },
        transparent: true,
        depthWrite: true,
      });
      const stainlessPhotoMesh = new THREE.Mesh(this.recessedPlaneGeometry, stainlessPhotoMat);
      stainlessPhotoMesh.position.z = 0.012;
      stainlessPhotoMesh.userData.cardIndex = i;
      stainlessGroup.add(stainlessPhotoMesh);

      // 独立拉丝暗钢背板（沿 Z 轴错开至 z=-0.014，朝向 -Z）
      const stainlessBackMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#505a68'),
        metalness: 0.85,
        roughness: 0.38,
        roughnessMap: this.brushedSteelTexture,
        bumpMap: this.brushedSteelTexture,
        bumpScale: 0.004,
        envMap: this.stainlessEnvRT.texture,
        envMapIntensity: 1.0,
        transparent: true,
        opacity: 1,
      });
      const stainlessBackMesh = new THREE.Mesh(this.recessedPlaneGeometry, stainlessBackMat);
      stainlessBackMesh.position.z = -0.014;
      stainlessBackMesh.rotation.y = Math.PI;
      stainlessBackMesh.userData.cardIndex = i;
      stainlessGroup.add(stainlessBackMesh);

      root.add(stainlessGroup);

      // 星空散开坐标（球形均衡分布）
      const goldenAngle = i * 2.3999632;
      const scatterR = 10.5 + (i % 4) * 2.3;
      const scatterY = 2.6 + ((i * 1.73) % 9.2);
      const scatterPos = new THREE.Vector3(
        Math.cos(goldenAngle) * scatterR,
        scatterY,
        Math.sin(goldenAngle) * scatterR
      );
      const scatterRot = new THREE.Euler(
        Math.sin(i * 1.3) * 0.22,
        -goldenAngle + Math.PI / 2,
        Math.cos(i * 1.9) * 0.12
      );

      // 圣诞树螺旋镶嵌坐标（略微悬浮于树冠外层，呈现清晰立体的相片挂件效果）
      const t = (i + 0.5) / Math.max(1, count);
      const treeY = 1.45 + t * 8.15;
      const hNorm = (treeY - 0.25) / 11.2;
      const coneR = (1.0 - hNorm) * 4.85 + 0.82;
      const treeAngle = t * Math.PI * 2 * 3.2;
      const treePos = new THREE.Vector3(
        Math.cos(treeAngle) * coneR,
        treeY,
        Math.sin(treeAngle) * coneR
      );

      root.position.copy(scatterPos);
      this.group.add(root);

      this.cards.push({
        root,
        shaderCardMesh,
        material,
        stainlessGroup,
        stainlessFrameMesh,
        stainlessFrameMat,
        stainlessPhotoMat,
        stainlessBackMat,
        texture,
        scatterPos,
        scatterRot,
        treePos,
        treeAngle,
        bobPhase: i * 0.65,
        currentOpacity: 1,
        currentFocus: 0,
      });
    }
  }

  private clearCards(): void {
    for (const card of this.cards) {
      this.group.remove(card.root);
      card.material.dispose();
      card.stainlessFrameMat.dispose();
      card.stainlessPhotoMat.dispose();
      card.stainlessBackMat.dispose();
      card.texture.dispose();
    }
    this.cards = [];
  }

  public setMode(newMode: AppMode, camera?: THREE.Camera): void {
    const prevMode = this.mode;
    this.mode = newMode;

    // 切入单图聚焦时，优先自动选中离相机视野中心最近的那张卡片
    if (newMode === AppMode.FOCUS && prevMode !== AppMode.FOCUS && camera && this.cards.length > 0) {
      this.focusedIndex = this.findClosestCardToCamera(camera);
    }
  }

  private findClosestCardToCamera(camera: THREE.Camera): number {
    let bestIdx = this.focusedIndex % this.cards.length;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.cards.length; i++) {
      const distSq = this.cards[i].root.position.distanceToSquared(camera.position);
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  public cycleFocus(step: number): void {
    if (this.cards.length === 0) return;
    this.focusedIndex = (this.focusedIndex + step + this.cards.length) % this.cards.length;
  }

  public setFocusedIndex(index: number): void {
    if (this.cards.length === 0) return;
    this.focusedIndex = ((index % this.cards.length) + this.cards.length) % this.cards.length;
  }

  public spinRing(impulse: number): void {
    this.ringAngularVelocity += impulse;
  }

  public pickCard(ndc: THREE.Vector2, camera: THREE.Camera): number | null {
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const roots = this.cards.map((c) => c.root);
    const hits = raycaster.intersectObjects(roots, true);
    for (const hit of hits) {
      if (!hit.object.visible) continue;
      let parentVisible = true;
      let cur: THREE.Object3D | null = hit.object.parent;
      while (cur && cur !== this.group) {
        if (!cur.visible) {
          parentVisible = false;
          break;
        }
        cur = cur.parent;
      }
      if (!parentVisible) continue;
      const idx = hit.object.userData.cardIndex as number | undefined;
      if (typeof idx === 'number') return idx;
    }
    return null;
  }

  public getCardCount(): number {
    return this.cards.length;
  }

  public isUsingCustomPhotos(): boolean {
    return this.isCustomCollection;
  }

  private getFrameStyleValue(preset: VisualConfig['photoFramePreset']): number {
    if (preset === 'wood') return 1.0;
    if (preset === 'stainless') return 2.0;
    return 0.0;
  }

  public applyConfig(config: VisualConfig): void {
    this.config = { ...config };
    const color = new THREE.Color(config.photoFrameColor);
    const frameStyle = this.getFrameStyleValue(config.photoFramePreset);
    const isStainless = config.photoFramePreset === 'stainless';
    const stainlessEnvIntensity = THREE.MathUtils.clamp(
      1.8 + config.photoFrameGlow * 0.65,
      1.8,
      2.5
    );

    const nextOuterRadius = this.getStainlessOuterRadius(config.photoBorderRadius);
    if (Math.abs(nextOuterRadius - this.currentStainlessRadius) > 0.002) {
      const nextGeo = this.createStainlessFrameGeometry(nextOuterRadius);
      const oldGeo = this.stainlessFrameGeometry;
      this.stainlessFrameGeometry = nextGeo;
      this.currentStainlessRadius = nextOuterRadius;
      for (const card of this.cards) {
        card.stainlessFrameMesh.geometry = nextGeo;
      }
      oldGeo.dispose();
    }

    for (const card of this.cards) {
      card.shaderCardMesh.visible = !isStainless;
      card.stainlessGroup.visible = isStainless;

      card.material.uniforms.uFrameColor.value.copy(color);
      card.material.uniforms.uFrameGlow.value = config.photoFrameGlow;
      card.material.uniforms.uBorderRadius.value = config.photoBorderRadius;
      card.material.uniforms.uFrameStyle.value = frameStyle;

      card.stainlessFrameMat.color.copy(color);
      card.stainlessFrameMat.envMapIntensity = stainlessEnvIntensity;
    }
  }

  public update(elapsedTime: number, delta: number, camera: THREE.Camera): void {
    const count = this.cards.length;
    if (count === 0) return;

    // 环形相册自转 + 手势/鼠标惯性滑动阻尼
    if (this.mode === AppMode.RING) {
      this.ringRotation += (this.config.ringAutoRotateSpeed + this.ringAngularVelocity) * delta;
    } else if (this.mode === AppMode.TREE) {
      this.ringRotation += 0.14 * delta;
    }
    this.ringAngularVelocity *= Math.exp(-delta * 4.2);

    const posLerp = 1 - Math.exp(-delta * (2.6 + this.config.morphSpeed * 0.75));
    const rotLerp = 1 - Math.exp(-delta * 5.2);

    // 计算聚焦点：固定在相机前方正中央，随视角丝滑正对用户
    camera.getWorldDirection(this.tmpForward);
    const focusCenter = new THREE.Vector3()
      .copy(camera.position)
      .addScaledVector(this.tmpForward, 6.2);

    for (let i = 0; i < count; i++) {
      const card = this.cards[i];
      const isFocused = this.mode === AppMode.FOCUS && i === this.focusedIndex;

      let targetOpacity = 1.0;
      let targetFocus = 0.0;

      if (this.mode === AppMode.SCATTER) {
        const bob = Math.sin(elapsedTime * 0.9 + card.bobPhase) * 0.45;
        this.tmpTargetPos.set(card.scatterPos.x, card.scatterPos.y + bob, card.scatterPos.z);
        this.tmpTargetScale.setScalar(0.86);
        this.tmpTargetQuat.setFromEuler(
          new THREE.Euler(
            card.scatterRot.x + Math.sin(elapsedTime * 0.5 + card.bobPhase) * 0.06,
            card.scatterRot.y + elapsedTime * 0.06,
            card.scatterRot.z
          )
        );
        targetOpacity = 0.88;
      } else if (this.mode === AppMode.TREE) {
        const angle = card.treeAngle - this.ringRotation;
        const r = Math.hypot(card.treePos.x, card.treePos.z);
        const bob = Math.sin(elapsedTime * 1.4 + card.bobPhase) * 0.08;
        this.tmpTargetPos.set(Math.cos(angle) * r, card.treePos.y + bob, Math.sin(angle) * r);
        this.tmpTargetScale.setScalar(0.54);

        // 让照片像圣诞挂件一样朝向外侧并微仰贴合树冠斜度
        const outward = new THREE.Vector3(
          this.tmpTargetPos.x * 2,
          this.tmpTargetPos.y + 0.35,
          this.tmpTargetPos.z * 2
        );
        this.tmpLookMatrix.lookAt(outward, this.tmpTargetPos, this.tmpUp);
        this.tmpTargetQuat.setFromRotationMatrix(this.tmpLookMatrix);
        targetOpacity = 0.96;
      } else if (this.mode === AppMode.RING) {
        const angle = (i / count) * Math.PI * 2 + this.ringRotation;
        const bob = Math.sin(elapsedTime * 1.2 + card.bobPhase) * 0.2;
        const adaptiveRadius = count < 8 ? Math.max(7.2, RING_RADIUS * (count / 10)) : RING_RADIUS;
        this.tmpTargetPos.set(
          Math.cos(angle) * adaptiveRadius,
          4.6 + bob,
          Math.sin(angle) * adaptiveRadius
        );
        this.tmpTargetScale.setScalar(1.08);

        // 面向圆环外侧，便于环绕浏览
        const outward = new THREE.Vector3(
          Math.cos(angle) * (adaptiveRadius + 5),
          4.6 + bob,
          Math.sin(angle) * (adaptiveRadius + 5)
        );
        this.tmpLookMatrix.lookAt(outward, this.tmpTargetPos, this.tmpUp);
        this.tmpTargetQuat.setFromRotationMatrix(this.tmpLookMatrix);
        targetOpacity = 1.0;
      } else {
        // FOCUS 模式
        if (isFocused) {
          this.tmpTargetPos.copy(focusCenter);
          this.tmpTargetScale.setScalar(1.92);
          this.tmpLookMatrix.lookAt(camera.position, focusCenter, this.tmpUp);
          this.tmpTargetQuat.setFromRotationMatrix(this.tmpLookMatrix);
          targetOpacity = 1.0;
          targetFocus = 1.0;
        } else {
          // 其余卡片柔化退居外围背景环
          const angle = (i / count) * Math.PI * 2 + this.ringRotation * 0.5;
          const r = 13.5;
          this.tmpTargetPos.set(
            Math.cos(angle) * r,
            4.8 + Math.sin(elapsedTime * 0.7 + card.bobPhase) * 0.5,
            Math.sin(angle) * r
          );
          this.tmpTargetScale.setScalar(0.68);
          this.tmpLookMatrix.lookAt(camera.position, this.tmpTargetPos, this.tmpUp);
          this.tmpTargetQuat.setFromRotationMatrix(this.tmpLookMatrix);
          targetOpacity = 0.22;
        }
      }

      card.root.position.lerp(this.tmpTargetPos, posLerp);
      card.root.scale.lerp(this.tmpTargetScale, posLerp);
      card.root.quaternion.slerp(this.tmpTargetQuat, rotLerp);

      card.currentOpacity += (targetOpacity - card.currentOpacity) * rotLerp;
      card.currentFocus += (targetFocus - card.currentFocus) * rotLerp;

      const writeDepth = card.currentOpacity > 0.65;
      card.material.uniforms.uTime.value = elapsedTime;
      card.material.uniforms.uOpacity.value = card.currentOpacity;
      card.material.uniforms.uFocusFactor.value = card.currentFocus;
      // 聚焦态关闭非聚焦卡片的 depthWrite 避免半透明遮挡闪烁
      card.material.depthWrite = writeDepth;

      card.stainlessFrameMat.opacity = card.currentOpacity;
      card.stainlessFrameMat.depthWrite = writeDepth;
      card.stainlessPhotoMat.uniforms.uOpacity.value = card.currentOpacity;
      card.stainlessPhotoMat.depthWrite = writeDepth;
      card.stainlessBackMat.opacity = card.currentOpacity;
      card.stainlessBackMat.depthWrite = writeDepth;
    }
  }

  public dispose(): void {
    this.clearCards();
    this.cardGeometry.dispose();
    this.recessedPlaneGeometry.dispose();
    this.stainlessFrameGeometry.dispose();
    this.brushedSteelTexture.dispose();
    this.stainlessEnvRT.dispose();
  }
}
