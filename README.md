# KODŌ Studio — 鼓动工坊

> **Web 端 3D 动漫风架子鼓乐谱动画创作与离线渲染工作台**  
> 基于 **Blender 5.1 + Three.js + Remotion + React 19 + Fastify + Python (Demucs/Librosa)** 构建，将架子鼓谱面与音频转化为兼具 **90 年代日式动画背景美术质感** 与 **电影级流光五线谱（Rhythm Flow）** 的 16:9 1080p60 / 4K60 演奏动画。

![KODŌ Studio Rhythm Flow — Chorus 1](docs/images/rhythm_flow_chorus.jpg)

---

## 核心特性

### 1. 90 年代日式动画 3D 场景重建（Blender Cycles 烘焙 → Three.js）
以《灌篮高手》湘北高中体育馆为视觉基准，构建完整建筑构造与光照管线，而非程序化低模几何占位：
- **真实建筑与陈设**：灰蓝工字钢屋顶桁架与节点连接板、木质屋顶条板、复古青绿墙裙与暖米白墙面、带立体窗框与红褐窗帘的高窗（投射真实斜向窗格光影）、二层环形看台栏杆、红幕布舞台与黑色三角钢琴、带自然褶皱的「全国制霸」横幅、`68 / 04:25 / 64` 计分板、屋顶吊挂透明玻璃篮球架、场边折叠椅与篮球收纳车。
- **手绘 PBR + Cycles UV2 光照烘焙**：程序化生成手绘木纹/墙板/皮革/布料贴图并烘焙 `2048×2048` 间接光与环境遮蔽贴图（`shohoku_lightmap.png`），在 Three.js 端显式绑定 `UV2 lightMap`。
- **单通道 AgX + 选择性辉光 + 克制 NPR 描线**：统一使用 `OutputPass` 执行单次 `AgX` 色调映射，搭配高阈值 `UnrealBloomPass`（`threshold = 1.26`，确保体育馆窗户与建筑零过曝）和 `#3A3530` 细微建筑轮廓描线。
- **360° 无遮挡环绕运镜与小节末节奏微震**：相机沿椭圆安全轨道平滑环绕体育馆，仅在每个小节末尾触发克制的节拍镜头震动，并内置 **Environment Preview Mode** 及 4 机位美术验收视角。

| 吉他独奏 · 流光五线谱与战术镲片卡 | 湘北体育馆 3D 场景（二层看台俯瞰 / 场边平视） |
| :---: | :---: |
| ![Rhythm Flow Guitar Solo](docs/images/rhythm_flow_solo.jpg) | ![Shohoku Gym Balcony](docs/images/gym_env_balcony.jpg) |

### 2. Rhythm Flow 流光五线谱与篮球音符视觉系统
- **统一空间曲线映射（`RhythmPathMapping`）**：流光五线谱、篮球音符、拖尾、长音光带、战术镲片卡与命中涟漪严格共享同一套相机局部 S 曲线坐标与切线/法线计算，零脱轨。
- **4 层香槟金丝绸光带（`FlowingStaff`）**：移除厚重黑底板，改用自定义 GLSL 着色器渲染暖白核心线（`#FFF0CE`）、香槟金光带（`#E9BA73`）、暖橙柔辉（`#FFAD55`）与流动光纹。
- **日式动画质感篮球音符（`BasketballNoteLayer`）**：保留饱满暖橙色皮革与深棕分割线、暖金菲涅耳边缘轮廓光（绝不过曝纯白），具备 `upcoming / approaching / triggered / released` 四态动画、确定性自旋与弧形流光拖尾。
- **战术板风格辅助符号（`TacticalMarkerLayer`）**：以极薄半透明教练战术板线框呈现踩镲/吊镲/叮叮镲记号（`×` / `○` / `⊗` / `◇`）。
- **轻量化运动动漫 HUD & 三套视觉预设**：左上角丝带标题 + BPM/段落胶囊、右上角实时真实击打计数、底部极细进度条与 24 段确定性微频谱；支持 `CLEAN`、`CINEMATIC`（默认）、`ENERGETIC` 一键切换，且完全不改变音乐时序。

### 3. 全曲高精度节拍对齐 & Remotion 确定性离线渲染
- **逐帧确定性渲染**：严格基于 `useCurrentFrame()`、`interpolate()` 与确定性随机种子驱动，随机寻帧与连续渲染逐像素一致（`SSIM = 1.000000`）。
- **分段 `WarpMarker` 对轨**：支持实测音频节拍网格并写入分段 `WarpMarker`（含完整 133 小节 / 1,347 鼓点版与 32 小节示范版《好想大声说爱你》），保证整曲 3 分 47 秒零漂移同步。
- **GPU 渲染 + FFmpeg 混音封装**：支持 `--gl=angle` 硬件加速渲染 `1080p60` / `4K60` H.264 视频，自动通过 FFmpeg 封装原曲音轨或内置合成鼓 WAV。

### 4. 暗黑极简 Web 创作台 & 本地音频提鼓工作节点
- **Web Studio（`apps/web`）**：暗黑美学界面（React 19 + Tailwind v4 + GSAP），集成 Remotion Player 实时预览、小节级鼓谱编辑与声谱对轨、主题与视觉预设切换、`.glb` 场景上传、Web Audio 鼓声试听及后台渲染队列监控。
- **本地 Fastify 服务（`apps/server`）**：管理项目持久化、MIDI/MusicXML/PDF 识谱接入、SSE 实时渲染进度推送及 FFmpeg 音视频合成。
- **Python 音频提鼓节点（`workers/audio-py`，可选）**：基于 Demucs v4 + Librosa 的 5 鼓多轨转录与 PDF/PNG 鼓谱去水印预处理。

---

## 目录结构

```text
kodo-studio/
├── apps/
│   ├── web/                      # 暗黑极简 Web 创作台 (Vite + React 19 + Tailwind v4 + GSAP)
│   └── server/                   # Fastify API、SSE 后台渲染队列与 FFmpeg 音频封装服务
├── packages/
│   ├── shared/                   # 统一数据契约、WarpMarker 时间插值、RhythmTheme 与全曲/示范鼓谱
│   └── remotion-engine/          # Three.js 3D 场景引擎 + Rhythm Flow 着色器 + Remotion 合成入口
├── workers/
│   ├── blender-assets/           # Blender 5.1 bpy 湘北体育馆建模、手绘贴图与 UV2 光照烘焙脚本
│   └── audio-py/                 # 可选 Python 音频提鼓与鼓谱图片预处理节点
├── docs/images/                  # 渲染实拍展示图
└── start-kodo.ps1                # Windows 一键启动脚本
```

---

## 快速开始

### 环境要求
- **Node.js** `>= 20` & **pnpm** `>= 10`
- **FFmpeg**（已加入系统 `PATH`，用于音视频封装）
- **GPU（推荐）**：支持 ANGLE / WebGL 硬件加速以获得高速 Remotion 3D 渲染
- **Blender 5.1 / 4.2**（可选，仅在需要重新生成或修改 `.glb` 场馆模型与烘焙光照贴图时使用）
- **Python 3.10+**（可选，仅在启用本地音频提鼓节点时使用）

### 1. 安装依赖

```powershell
pnpm install
```

### 2. 启动 Web 创作台与后台渲染服务

```powershell
# 启动 Web 创作台 (http://localhost:5173) + Fastify 渲染服务 (http://127.0.0.1:3080)
.\start-kodo.ps1

# 或使用 pnpm 脚本分别启动
pnpm dev
```

如需同时启用本地 Python 音频提鼓节点（`http://127.0.0.1:3081`）：

```powershell
cd workers/audio-py
.\setup_venv.ps1
cd ../..
.\start-kodo.ps1 -WithPythonWorker
```

### 3. 全量构建检查

```powershell
pnpm build
```

### 4. Remotion CLI 离线渲染示例

```powershell
# 渲染默认示范短片（1080p60，启用 GPU ANGLE 加速）
pnpm --filter @kodo/remotion-engine exec remotion render src/index.ts KodoDrumScore16x9 out.mp4 `
  --gl=angle --codec=h264 --crf=18 --pixel-format=yuv420p --concurrency=4
```

### 5. 重建 Blender 湘北体育馆资产与光照贴图（可选）

```powershell
cd workers/blender-assets
python generate_anime_textures.py
blender --background --python build_shohoku_gym_v3.py
blender --background shohoku_gym_v3.blend --python bake_and_export_v3.py
```

---

## 视觉展示（场边平视 · 烘培光照基准）

![Shohoku Gym Courtside](docs/images/gym_env_courtside.jpg)

---

## 声明

本项目仅包含软件代码、自建 3D 建筑资产脚本与鼓谱数据结构，**不包含**任何受版权保护的商业音频或完整渲染视频文件；如需渲染原曲成片，请在 Web Studio 中自行导入本地音频文件。
