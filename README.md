<p align="right">
  <b>中文</b> | <a href="./README.en.md">English</a>
</p>

# KODŌ Studio — 鼓动工坊

> **Web 端 2.5D 动漫风架子鼓乐谱动画创作与离线渲染工作台（支持中 / 英文即时切换）**  
> 基于 **Blender 5.1 + Three.js NPR + Remotion + React 19 + Fastify + Python (Demucs/Librosa)** 构建，将架子鼓谱面与音频转化为兼具 **90 年代日式动画手绘背景质感**、**电影级流光五线谱（Rhythm Flow）** 与 **湘北五人 Q 版动态镲片头像** 的 16:9 1080p60 / 4K60 演奏动画。

![KODŌ Studio 2.5D Anime NPR & Shohoku Chibi Cymbals — Chorus](docs/images/rhythm_flow_chorus.jpg)

---

## 核心特性

### 1. 2.5D 90 年代日式动画体育馆 NPR 渲染管线（Blender → Three.js）
保留完整 3D 湘北高中体育馆建筑模型与自由三维运镜，通过自定义实时非真实感渲染管线呈现手绘赛璐璐动画背景质感：
- **双层无闪烁建筑线稿（`AnimeLinework`）**：结合 3D 几何结构边线提取（视图空间 `1–4.5 mm` 物理前移，零透视穿透）与环境层法线/深度边缘检测（`1–2px` 主轮廓 + `0.5–1px` 内部结构线，采用深蓝灰/暖棕灰墨色），完整勾勒钢结构桁架、节点板、屋顶木板缝、窗框栏杆、吊挂篮球架与墙板接缝，360° 运镜零闪烁。
- **柔和 3–5 级 Cel 手绘材质（`AnimeEnvMaterials`）**：压低金属与塑料反光，采用平滑 3–5 级赛璐璐色阶、冷青灰暗部与暖午后受光面分离、世界空间锁定的水粉笔触微变化，以及 AgX 下的明亮午后窗外自然天光与柔和斜向窗格投影。
- **环境与前景严格隔离的 8 阶段后期管线（`AnimePostPipeline`）**：线稿、纸纹、暖金色调分级与确定性胶片颗粒仅作用于 3D 场景层，绝不污染音符、角色头像或 HUD 清晰度；支持 **`Anime / Original` 一键实时对照** 与 **14 项实时参数调节**。

| 前奏实拍 · 湘北五人 Q 版完美击中星光 | 2.5D 动漫体育馆（二层看台俯瞰） |
| :---: | :---: |
| ![Intro Shohoku Chibi Perfect Hit](docs/images/rhythm_flow_solo.jpg) | ![2.5D Anime Gym Balcony](docs/images/gym_env_balcony.jpg) |

### 2. Rhythm Flow 流光五线谱 & 湘北五人 Q 版动态镲片系统
- **统一空间曲线映射（`RhythmPathMapping`）**：流光五线谱、篮球音符、拖尾、顶部镲片角色头像与命中涟漪共享同一套相机局部 S 曲线坐标，零脱轨、严格保留原谱时间戳。
- **湘北五人 Q 版动态头像（`ChibiHihatLayer`）**：无损透明抠图并对齐五人头心（樱木、流川、赤木、三井、宫城），移除旧版矩形底板，沿角色轮廓贴合暖金色细描边；支持默认 / 击中 / 完美击中三态表情，由 Remotion 逐帧确定性驱动弹性缩放、金色扩散光环与四角/五角星星粒子爆发（可在面板中一键切回教练战术板线框符号）。
- **4 层香槟金丝绸光带 + 暖金轮廓篮球音符**：自定义 GLSL 丝绸光带与暖橙色皮革质感篮球（菲涅耳金边轮廓，永不过曝泛白），内置 `CLEAN` / `CINEMATIC` / `ENERGETIC` 三套视觉预设。
- **轻量化运动动漫 HUD**：左上角丝带标题 + BPM/段落胶囊、右上角实时真实击打计数、底部极细进度条与 24 段确定性微频谱。

### 3. 全曲高精度节拍对齐 & Remotion 确定性离线渲染
- **逐帧确定性渲染**：严格基于 `useCurrentFrame()` 与确定性随机种子驱动，随机寻帧与连续渲染逐像素一致（`SSIM = 1.000000`）。
- **分段 `WarpMarker` 对轨**：内置《好想大声说爱你》完整 133 小节 / 1,347 鼓点全曲版（18 组实测瞬态校准 `WarpMarker`，偏差标准差 `7.2 ms`）与 32 小节示范版。
- **GPU 加速 + FFmpeg 无损封装**：支持 `--gl=angle` 硬件加速渲染 `1080p60` / `4K60` H.264 视频，并自动封装原曲音频或内置合成鼓 WAV。

### 4. 暗黑极简双语 Web 创作台（中 / EN）& 本地音频提鼓节点
- **Web Studio（`apps/web`）**：支持顶栏 **`中 / EN` 一键即时切换**（自动持久化至 `localStorage`），涵盖工程大厅、导入/提鼓向导、16 分音符鼓谱与 `WarpMarker` 对轨编辑器、16:9 光轨舞台、**14 参数 Anime Style 面板**、AI 主题导演及 SSE 后台渲染队列。
- **Python 音频提鼓节点（`workers/audio-py`，可选）**：基于 Demucs v4 + Librosa 的 5 鼓多轨转录与 PDF/PNG 鼓谱去水印预处理。

---

## 目录结构

```text
kodo-studio/
├── apps/
│   ├── web/                      # 暗黑极简双语 Web 创作台 (Vite + React 19 + Tailwind v4 + GSAP)
│   └── server/                   # Fastify API、SSE 后台渲染队列与 FFmpeg 音频封装服务
├── packages/
│   ├── shared/                   # 统一数据契约、AnimeStyleConfig、WarpMarker 与全曲/示范鼓谱
│   └── remotion-engine/          # Three.js 2.5D Anime NPR 引擎 + Rhythm Flow + Chibi 镲片 + Remotion 合成
├── workers/
│   ├── blender-assets/           # Blender 5.1 bpy 湘北体育馆建模、手绘贴图与 UV2 光照烘焙脚本
│   └── audio-py/                 # 可选 Python 音频提鼓与鼓谱图片预处理节点
├── docs/images/                  # 2.5D 动漫场馆与音游渲染实拍图
└── start-kodo.ps1                # Windows 一键启动脚本
```

---

## 快速开始

### 环境要求
- **Node.js** `>= 20` & **pnpm** `>= 10`
- **FFmpeg**（已加入系统 `PATH`）
- **GPU（推荐）**：支持 ANGLE / WebGL 硬件加速以获得高速 Remotion 3D 渲染
- **Blender 5.1 / 4.2** & **Python 3.10+**（可选，分别用于重建 `.glb` 资产与启用本地音频提鼓节点）

```powershell
# 1. 安装依赖
pnpm install

# 2. 启动 Web 创作台 (http://localhost:5173) + Fastify 渲染服务 (http://127.0.0.1:3080)
.\start-kodo.ps1
# 或使用 pnpm dev

# 3. 全量构建校验
pnpm build

# 4. Remotion CLI 离线渲染示例 (1080p60 GPU ANGLE)
pnpm --filter @kodo/remotion-engine exec remotion render src/index.ts KodoDrumScore16x9 out.mp4 `
  --gl=angle --codec=h264 --crf=18 --pixel-format=yuv420p --concurrency=4
```

---

## 2.5D 动漫体育馆实拍（场边平视 · 纯环境预览模式）

![2.5D Anime Gym Courtside](docs/images/gym_env_courtside.jpg)

---

## 声明

本项目仅包含软件代码、自建 3D 建筑资产脚本、贴图工具与鼓谱数据结构，**不包含**任何受版权保护的商业音频或完整渲染视频文件；如需渲染原曲成片，请在 Web Studio 中自行导入本地音频。
