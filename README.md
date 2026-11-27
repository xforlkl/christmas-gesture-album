# 手势交互 3D 圣诞树与极光雪景相册 | Gesture 3D Christmas Tree & Aurora Photo Gallery

<p align="center">
  <a href="#中文说明">中文说明</a> · <a href="#english">English</a>
</p>

<p align="center">
  <strong>Vite · TypeScript · Three.js · Custom GLSL Shaders · Tailwind CSS · MediaPipe HandLandmarker</strong>
</p>

---

<a id="中文说明"></a>

## 中文说明

一个纯前端运行的实时 WebGL / Three.js 3D 圣诞交互展示应用。通过浏览器本地摄像头手势识别（MediaPipe `HandLandmarker`）或键鼠降级控制，在**「星空散开 / 圣诞树 / 3D 环形相册 / 单图聚焦」**四种形态之间丝滑穿梭，置身于流动极光、高山雪线、风雕雪丘、多层飘雪与后方绽放的极夜烟花之中。

### 核心特性

- **四种形态与 11,500 颗 GPU 螺旋变换粒子**
  - **星空散开 (`SCATTER`)**：三旋臂银河星云与球状散射星空。
  - **圣诞树 (`TREE`)**：分层松针轮廓、节日彩球、双螺旋金丝彩带与树顶星光五角星。
  - **3D 环形相册 (`RING`)**：双层金色星轨环绕 3D 旋转相册走廊。
  - **单图聚焦 (`FOCUS`)**：当前选中照片平顺拉近正对镜头，其余照片柔化退居外围背景。
  - 支持 **5 种粒子配色预设**（极光翡翠、经典红金、冰雪幻蓝、樱粉香槟、鎏金星夜）与自定义三色搭配。

- **高细节中心圣诞树、动态挂件与固定暖光**
  - 16 层雕塑感霜雪北欧云杉（9 层主枝 + 7 层交错副枝）与树皮纹树干。
  - **96 颗多色多尺寸圣诞球**与 **50 个立体挂件**（星星、铃铛、蝴蝶结、冰晶雪花、红白条纹拐杖糖，各 10 个），在圣诞树聚合态时精准挂于枝梢随树同向旋转，散开时随星云漂浮。
  - **18 个多色多尺寸圣诞礼盒**，聚合时稳稳摆放在树底雪地四周；**5 组固定摇曳蜡烛堆**常亮守护树底。
  - 一条**常驻流光丝绸环带**始终螺旋勾勒中心圣诞树轮廓；聚合时实体树顶星自动隐退，避免与粒子五角星重合。

- **逐笔书写花式 `Merry Christmas` 祝福**
  - 每次聚合为圣诞树时，顶部以花体 SVG 书法一笔一笔实时写出 `Merry Christmas`，配有金色发光笔尖星点引导书写，落笔停顿自然。

- **3D 相册、局部上传压缩与 3 种相框材质预设**
  - 开箱即用内置 **20 张程序化绘制的圣诞极光主题明信片**，支持一键多选本地图片（最多 24 张）自动压缩（`≤768px`）生成 GPU 纹理。
  - 提供 **金属**、**木质**（胡桃木年轮与 45° 斜接榫缝）、**不锈钢** 3 种相框预设。其中不锈钢相框采用 `ExtrudeGeometry` 3D 斜边倒角镂空结构、`MeshPhysicalMaterial` 物理拉丝纹理（`roughnessMap` + `bumpMap`）以及 `PMREMGenerator` 程序化高对比专属 `envMap`（不污染全局夜空），内部照片平面微微内嵌以彻底消除 Z-fighting。

- **极光雪景与零 GC 烟花系统**
  - 流动无硬边 FBM 极光帷幕、三层高山雪山（带锯齿状自然雪线与寒岩沟壑）、风雕雪浪起伏雪地（带圆形冰晶微闪与无缝树底暖光）。
  - 多层下雪系统：含细密雪粉、旋转六角冰晶雪花与强风斜着飞雪，支持实时调节**飘雪速度 / 雪花数量 / 斜雪风力**。
  - **3,800 槽位固定对象池烟花**：圣诞树聚合完成时自动在树后方夜空绽放 5 连发多形态烟花（菊花、星环、垂柳）。

- **可折叠控制台、限帧与本地持久化**
  - 左侧可折叠毛玻璃手风琴面板（自定义板块默认全部收起），支持 **30 / 60 / 90 / 120 / 240 FPS** 五档帧率上限调节、实时 FPS 监控与 `localStorage` 参数持久化。

### 交互控制指南

| 控制方式 | 动作 | 效果 |
| :--- | :--- | :--- |
| **摄像头手势** | 张开手掌 (`OPEN_PALM`) | 切换至 **星空散开** |
| **摄像头手势** | 握拳 (`CLOSED_FIST`) | 聚合为 **圣诞树**（自动书写祝福 + 绽放烟花） |
| **摄像头手势** | 比耶 / 剪刀手 (`VICTORY`) | 切换至 **3D 环形相册**（移动手部可拨动旋转） |
| **摄像头手势** | 捏合 (`PINCH`) | 进入 **单图聚焦**；聚焦状态下**张开再捏合**切换下一张 |
| **摄像头手势** | 左右快速挥手 / 移动手掌 | 聚焦态切图 / 旋转观察视角 |
| **键盘快捷键** | `1` / `2` / `3` / `4` | 分别切换 星空散开 / 圣诞树 / 3D 环形相册 / 单图聚焦 |
| **键盘快捷键** | `←` `→` 或 `A` `D` | 聚焦态切换上/下一张照片，环形态拨动旋转 |
| **键盘快捷键** | `Space` / `R` | 手动发射单发烟花 / 重置观察视角 |
| **鼠标操作** | 左键拖拽 / 滚轮 / 点击照片 | 旋转视角 / 缩放景深 / 点击任意照片直接聚焦 |

### 快速开始

> **环境要求**：Node.js `>= 18` 与支持 WebGL2 的现代浏览器（如需使用手势识别，请在 `localhost` 或 `HTTPS` 环境下授权摄像头）。

```bash
# 1. 安装依赖
npm install

# 2. 启动本地开发服务器（默认 http://localhost:5173）
npm run dev

# 3. TypeScript 类型检查与生产构建
npm run build

# 4. 本地预览生产构建产物
npm run preview
```

### 目录结构

```text
src/
├── main.ts                      # 应用入口、主渲染循环与五档限帧调度
├── style.css                    # Tailwind CSS 样式与毛玻璃滑块外观
├── config/
│   └── defaults.ts              # 状态枚举、视觉默认参数、配色/相框预设与 localStorage 读写
├── scene/
│   ├── SceneManager.ts          # 场景、轨道相机、渲染器、指数雾与高阈值 UnrealBloomPass
│   ├── Environment.ts           # 星空、三层雪山、极光帷幕、起伏雪地与多层飘雪/斜雪引擎
│   ├── ChristmasCenterpiece.ts  # 中心松树、轮廓流光环带、96颗彩球、50件挂件、礼盒与蜡烛堆
│   ├── ParticleSystem.ts        # 11,500 粒子四形态坐标生成与错峰螺旋插值
│   ├── PhotoGallery.ts          # 20张内置主题卡、本地上传压缩、3D倒角不锈钢框与射线聚焦
│   └── Fireworks.ts             # 3,800 槽位零 GC 烟花对象池与物理轨迹
├── interaction/
│   ├── GestureController.ts     # MediaPipe HandLandmarker 推理、20Hz 节流与防抖/再捏合状态机
│   └── InputFallback.ts         # 键盘快捷键与鼠标拖拽/滚轮/点击降级控制
├── shaders/
│   ├── aurora.glsl.ts           # 无硬边 FBM 极光着色器
│   ├── particle.glsl.ts         # 粒子光晕、亮度与星芒着色器
│   ├── photoFrame.glsl.ts       # 金属/木质程序化圆角相框着色器
│   ├── snow.glsl.ts             # 雪粉/旋转六角冰晶/斜风飞雪着色器
│   ├── snowGround.glsl.ts       # 风雕雪纹、冰晶微闪与无缝树底暖光雪地着色器
│   └── snowMountain.glsl.ts     # 高山岩壁、锯齿雪线与峰顶微光着色器
└── ui/
    ├── ControlPanel.ts          # 左侧可折叠毛玻璃调节面板、FPS 仪表与摄像头画中画小窗
    └── ChristmasGreeting.ts     # 逐笔手写花式 Merry Christmas SVG 动画组件
```

---

<a id="english"></a>

## English

A pure front-end, real-time WebGL / Three.js 3D interactive Christmas Tree & Aurora Snowscape Photo Gallery. Using local in-browser hand tracking via MediaPipe `HandLandmarker` (with full keyboard & mouse fallback), you can smoothly morph 11,500 glowing particles and 3D photo cards across **Scatter**, **Christmas Tree**, **3D Ring Gallery**, and **Single-Photo Focus** modes—set inside an arctic valley of flowing aurora borealis, snow-capped alpine peaks, wind-carved snowdrifts, multi-layered snowfall, and celebratory fireworks.

### Key Features

- **4 Morphing Modes & 11,500 GPU-Interpolated Particles**
  - **Scatter (`SCATTER`)**: Three-arm spiral galaxy combined with spherical starlight bokeh.
  - **Christmas Tree (`TREE`)**: Tiered spruce silhouette, glowing ornaments, double-helix golden garland, and a sparkling star topper.
  - **3D Ring Gallery (`RING`)**: Dual orbital stardust tracks framing a rotating 3D photo carousel.
  - **Single-Photo Focus (`FOCUS`)**: Smoothly brings the active card front-and-center while softly fading surrounding cards.
  - Includes **5 Particle Color Presets** (*Aurora Emerald*, *Classic Crimson*, *Frozen Crystal*, *Sakura Champagne*, *Gilded Starlight*) plus custom color pickers.

- **Detailed 3D Christmas Centerpiece & Dynamic Ornaments**
  - 16-tier sculpted frosted spruce (9 main tiers + 7 interleaved sub-tiers) with ribbed bark trunk.
  - **96 glossy multi-colored baubles** and **50 sculpted 3D holiday ornaments** (stars, bells with ribbons, velvet bows, ice-crystal snowflakes, and striped candy canes — 10 each) that fly in and hang along the outer boughs rotating in sync with the tree.
  - **18 varied-size gift boxes** that settle neatly on the snow clearing when aggregated, **5 fixed flickering candle clusters** around the base, and a **persistent glowing silhouette ribbon** outlining the tree across all modes.

- **Stroke-by-Stroke `Merry Christmas` Calligraphy**
  - Triggers an ornate SVG cursive handwriting animation with a glowing golden pen-tip sparkle whenever the scene aggregates into the Christmas Tree.

- **3D Photo Gallery, Local Upload Compression & 3 Frame Presets**
  - Ships ready-to-run with **20 procedural Christmas postcard artworks**, plus multi-image local upload (up to 24 images) with automatic offscreen-canvas compression (`≤768px`).
  - **3 Frame Presets**:
    - **Metal (`metal`)** & **Wood (`wood`)** via procedural SDF rounded-box GLSL shaders (with walnut rings and 45° miter seams).
    - **Brushed Stainless Steel (`stainless`)**: Constructed with hollow `ExtrudeGeometry` 3D beveled edges, `MeshPhysicalMaterial` (`metalness: 0.95`, `roughness: 0.22`, `clearcoat: 0.3`, unidirectional brushed `roughnessMap` + `bumpMap`), and a dedicated high-contrast procedural `PMREMGenerator` `envMap` (isolated from `scene.environment` so the night sky stays dark), paired with a recessed unlit photo plane to prevent Z-fighting.

- **Arctic Snowscape & Zero-GC Fireworks**
  - Seamless FBM aurora ribbons, 3-layer alpine mountains with natural jagged snowlines, and an undulating snow ground with wind-carved sastrugi ripples, circular diamond glints, and seamless tree-base warm glow.
  - Multi-layer snowfall mixing fine powder, rotating 6-arm crystal flakes, and wind-driven diagonal snow streaks (with live **Snow Speed / Snow Count / Wind** sliders).
  - **3,800-slot pooled fireworks** automatically launching behind the tree upon tree assembly completion.

- **Collapsible Glassmorphic Panel & Performance Controls**
  - Compact left frosted-glass accordion panel (customization sections collapsed by default), **5-step FPS Cap slider** (`30 / 60 / 90 / 120 / 240 FPS`), live FPS badge, and `localStorage` persistence.

### Controls & Interactions

| Input | Action | Behavior |
| :--- | :--- | :--- |
| **Hand Gesture** | Open Palm (`OPEN_PALM`) | Morph to **Scatter** |
| **Hand Gesture** | Closed Fist (`CLOSED_FIST`) | Assemble **Christmas Tree** (greeting + fireworks) |
| **Hand Gesture** | Victory / Peace (`VICTORY`) | Enter **3D Ring Gallery** (move hand to spin) |
| **Hand Gesture** | Pinch (`PINCH`) | Enter **Focus**; in Focus mode, **open & re-pinch** to advance to the next photo |
| **Hand Gesture** | Quick Swipe / Hand Move | Cycle photo / Orbit camera |
| **Keyboard** | `1` / `2` / `3` / `4` | Switch between Scatter / Tree / Ring / Focus |
| **Keyboard** | `←` `→` or `A` `D` | Previous / Next photo (Focus) or spin carousel (Ring) |
| **Keyboard** | `Space` / `R` | Launch a firework / Reset camera view |
| **Mouse** | Drag / Scroll Wheel / Click Card | Orbit / Zoom / Click any photo card to focus directly |

### Quick Start

> **Requirements**: Node.js `>= 18` and a WebGL2-capable browser (camera gestures require `localhost` or `HTTPS` with camera permission granted).

```bash
# 1. Install dependencies
npm install

# 2. Start Vite dev server (http://localhost:5173)
npm run dev

# 3. Type-check and build for production
npm run build

# 4. Preview production build
npm run preview
```

### Project Structure

```text
src/
├── main.ts                      # Entry point, render loop, and 5-step FPS limiter
├── style.css                    # Tailwind CSS & glassmorphic range slider styles
├── config/
│   └── defaults.ts              # Modes, gesture labels, color/frame presets & localStorage helpers
├── scene/
│   ├── SceneManager.ts          # Scene, orbit camera, renderer, FogExp2 & UnrealBloomPass
│   ├── Environment.ts           # Starfield, 3-layer snow mountains, aurora, snow ground & snowfall
│   ├── ChristmasCenterpiece.ts  # Sculpted tree, outline ribbon, 96 baubles, 50 ornaments, gifts & candles
│   ├── ParticleSystem.ts        # 11,500-particle 4-mode coordinate targets & spiral GPU morphing
│   ├── PhotoGallery.ts          # 20 preset cards, local image compression, 3D stainless frames & picking
│   └── Fireworks.ts             # 3,800-slot zero-GC firework particle pool & physics
├── interaction/
│   ├── GestureController.ts     # MediaPipe HandLandmarker, 20Hz throttling & debounce/re-pinch state machine
│   └── InputFallback.ts         # Keyboard shortcuts & mouse orbit/zoom/click fallback
├── shaders/
│   ├── aurora.glsl.ts           # Soft-edged FBM aurora shader
│   ├── particle.glsl.ts         # Particle halo, brightness & star-flare shader
│   ├── photoFrame.glsl.ts       # Procedural SDF metal & walnut wood photo frame shader
│   ├── snow.glsl.ts             # Powder, rotating 6-arm crystal & diagonal wind-streak snow shader
│   ├── snowGround.glsl.ts       # Sastrugi snow ripples, circular diamond sparkles & warm ground glow shader
│   └── snowMountain.glsl.ts     # Alpine rock gullies, jagged snowline & summit rim-glow shader
└── ui/
    ├── ControlPanel.ts          # Collapsible frosted-glass accordion panel, FPS badge & camera PiP
    └── ChristmasGreeting.ts     # Stroke-by-stroke cursive Merry Christmas SVG animation
```
