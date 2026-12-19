<p align="right">
  <b>中文</b> | <a href="./README.en.md">English</a>
</p>

# KODŌ Studio — 鼓动工坊

> **Web 端 2.5D 动漫风架子鼓乐谱动画创作与离线渲染工作台（支持中 / 英文即时切换）**  
> 基于 **Blender 5.1 + Three.js NPR + Remotion + React 19 + Fastify + Python (Demucs/Librosa)** 构建，将架子鼓谱面与音频转化为兼具 **90 年代日式动画手绘背景质感**、**多场景动态 3D 环境**、**电影级流光五线谱（Rhythm Flow）** 与 **分场景专属 Q 版动态镲片头像** 的 16:9 1080p60 / 4K60 演奏动画。

![KODŌ Studio Kamakura Crossing — Enoden Train & Kamakura 6 Chibi Cymbals](docs/images/kamakura_chibi_verse.jpg)

---

## 核心特性

### 1. 双《灌篮高手》2.5D 动漫 3D 场景 & 实时动态道口演出
保留完整 Blender 建筑级 3D 模型与自由运镜，通过自定义实时非真实感渲染管线呈现 90 年代日式动画手绘背景质感：
- **湘北高中篮球馆 (`shohoku_gym`)**：钢结构桁架、节点板、屋顶木板缝、午后高窗自然天光与柔和斜向窗格投影、吊挂篮球架与 UV2 烘焙光照图。
- **镰仓高校前 · 湘南海滨电铁道口 (`kamakura_crossing`)**：
  - 按三视角参考图统一建模：斜坡沥青路面与斑马线、石砌挡土墙与绣球花/树荫、日式瓦檐民居、橙框凸面镜、黄黑道口立柱与架空接触网、湘南碧海与远景江之岛海蜡烛、夏日积云天空穹顶。
  - **全确定性动态系统（`KamakuraCrossingAnimator`，16s 循环）**：**江之电 `356 + 305` 双节列车**沿铁轨平滑驶过（含车轮物理滚动与微幅减震律动）、**双侧红灯 `1.0 Hz` 交替闪烁**与红色 `←` 方向提示灯联动、**黄黑道口栏杆**提前降杆→通过保持→驶离抬杆、自定义 GLSL **湘南海面阳光波光闪烁**，以及绣球花/树冠微风摇曳与云层缓移。
  - 场景专属 **4 机位验证切换**：`坡道全景 / 道口正中 / 信号灯特写 / 演奏视角`（湘北馆保留 `二层看台 / 场边平视 / 底线仰拍 / 演奏运镜`）。

| 镰仓道口动态循环（降杆 → 列车 → 闪灯 → 抬杆） | 副歌实拍 · 晴子完美击打星光 & 湘南碧海 |
| :---: | :---: |
| ![Kamakura Crossing Dynamic Motion Cycle](docs/images/kamakura_motion_cycle.jpg) | ![Kamakura Chorus Haruko Perfect Hit](docs/images/kamakura_chibi_chorus.jpg) |

### 2. 2.5D 90 年代日式动画 NPR 渲染管线（Blender → Three.js）
- **双层无闪烁建筑线稿（`AnimeLinework`）**：结合 3D 几何结构边线提取（视图空间 `1–4.5 mm` 物理前移，零透视穿透）与环境层法线/深度边缘检测（`1–2px` 主轮廓 + `0.5–1px` 内部结构线，深蓝灰/暖棕灰墨色），自动排除透明树叶卡片与海天面片，连续运镜无闪烁（`CV = 0.1187%`）。
- **柔和 3–5 级 Cel 手绘材质（`AnimeEnvMaterials`）**：压低金属与塑料反光，采用平滑 3–5 级赛璐璐色阶、冷暖阴影分离、世界空间水粉笔触微变化，以及 AgX 色调映射下的明亮天空/窗光表现。
- **环境与前景严格隔离的 8 阶段后期管线（`AnimePostPipeline`）**：线稿、纸纹、色调分级与确定性胶片颗粒仅作用于 3D 场景层，绝不污染音符、角色头像或 HUD 清晰度；支持 **`Anime / Original` 一键实时对照** 与 **14 项实时参数调节**。

![Kamakura Crossing Original vs Anime A/B](docs/images/kamakura_env_ab.jpg)

### 3. Rhythm Flow 流光五线谱 & 分场景专属 Q 版动态镲片系统
- **统一空间曲线映射（`RhythmPathMapping`）**：流光五线谱、篮球音符、拖尾、顶部镲片角色头像与命中涟漪共享同一套相机局部 S 曲线坐标，零脱轨、严格保留原谱时间戳。
- **分场景 Q 版动态头像（`ChibiHihatLayer`）**：无损透明抠图并对齐头心，移除旧版矩形底板，沿角色轮廓贴合暖金色细描边；支持默认 / 击中 / 完美击中三态表情、弹性缩放、金色扩散光环与四角/五角星星粒子爆发（可一键切换 **湘北五人 / 镰仓六人 / 战术线框**）：
  - **湘北馆默认 (`chibi_shohoku`，3×5)**：樱木花道、流川枫、赤木刚宪、三井寿、宫城良田。
  - **镰仓道口默认 (`chibi_kamakura`，3×6)**：赤木晴子、仙道彰、卷发少年、牧绅一、花形透、藤真健司。
- **4 层香槟金丝绸光带 + 暖金轮廓篮球音符**：内置 `CLEAN` / `CINEMATIC` / `ENERGETIC` 三套视觉预设与轻量化运动动漫 HUD。

| 湘北馆实拍 · 湘北五人 Q 版镲片 | 2.5D 动漫体育馆（二层看台俯瞰） |
| :---: | :---: |
| ![Shohoku Chorus Chibi Cymbals](docs/images/rhythm_flow_chorus.jpg) | ![2.5D Anime Gym Balcony](docs/images/gym_env_balcony.jpg) |

### 4. 全曲高精度节拍对齐 & Remotion 确定性离线渲染
- **逐帧确定性渲染**：严格基于 `useCurrentFrame()` 与确定性随机种子驱动，随机寻帧与连续渲染逐像素一致（`SSIM = 1.000000`）。
- **内置分段 `WarpMarker` 全曲鼓谱预设**（不含受版权保护的音频文件）：
  - 《捕捉闪耀的瞬间（煌めく瞬間に捕われて）》完整 138 小节 / **1,961 鼓点** / 13 段落（`128 BPM`，18 组瞬态校准 `WarpMarker`，中位误差 `5.84 ms`）。
  - 《好想大声说爱你》完整 133 小节 / 1,347 鼓点全曲版（18 组 `WarpMarker`，偏差标准差 `7.2 ms`）与 32 小节示范版。
- **GPU 加速 + FFmpeg 无损封装**：支持 `--gl=angle` 硬件加速渲染 `1080p60` / `4K60` H.264 视频，并自动封装用户本地音频或内置合成鼓 WAV。

### 5. 暗黑极简双语 Web 创作台（中 / EN）& 本地音频提鼓节点
- **Web Studio（`apps/web`）**：支持顶栏 **`中 / EN` 一键即时切换**，涵盖工程大厅、导入/提鼓向导、16 分音符鼓谱与 `WarpMarker` 对轨编辑器、多场景 16:9 光轨舞台、**14 参数 Anime Style 面板**、AI 主题导演及 SSE 后台渲染队列。
- **Python 音频提鼓节点（`workers/audio-py`，可选）**：基于 Demucs v4 + Librosa 的 5 鼓多轨转录与 PDF/PNG 鼓谱去水印预处理。

---

## 目录结构

```text
kodo-studio/
├── apps/
│   ├── web/                      # 暗黑极简双语 Web 创作台 (Vite + React 19 + Tailwind v4 + GSAP)
│   └── server/                   # Fastify API、SSE 后台渲染队列与 FFmpeg 音频封装服务
├── packages/
│   ├── shared/                   # 统一数据契约、Scene3DId、AnimeStyleConfig、WarpMarker 与全曲鼓谱
│   └── remotion-engine/          # Three.js NPR 引擎 + Kamakura 动态控制器 + 分场景 Q 版镲片 + Remotion 合成
├── workers/
│   ├── blender-assets/           # 湘北馆 & 镰仓道口建模、手绘贴图、UV2 光照烘焙及 Q 版图集提取脚本
│   └── audio-py/                 # 可选 Python 音频提鼓与鼓谱图片预处理节点
├── docs/images/                  # 2.5D 动漫双场景、动态循环与 A/B 验收实拍图
└── start-kodo.ps1                # Windows 一键启动脚本
```

---

## 快速开始

### 环境要求
- **Node.js** `>= 20` & **pnpm** `>= 10`
- **FFmpeg**（已加入系统 `PATH`）
- **GPU（推荐）**：支持 ANGLE / WebGL 硬件加速以获得高速 Remotion 3D 渲染
- **Blender 5.1 / 4.2** & **Python 3.10+**（可选，分别用于重建 `.glb` 资产 / Q 版图集与启用本地音频提鼓节点）

```powershell
# 1. 安装依赖
pnpm install

# 2. 启动 Web 创作台 (http://localhost:5173) + Fastify 渲染服务 (http://127.0.0.1:3080)
.\start-kodo.ps1
# 或使用 pnpm dev

# 3. 全仓类型校验与构建
pnpm -r typecheck
pnpm build

# 4. Remotion CLI 离线渲染示例 (1080p60 GPU ANGLE)
# 湘北篮球馆
pnpm --filter @kodo/remotion-engine exec remotion render src/index.ts KodoDrumScore16x9 shohoku_out.mp4 `
  --gl=angle --codec=h264 --crf=18 --pixel-format=yuv420p --concurrency=4

# 镰仓高校前海滨道口（动态列车 + 闪灯 + 栏杆 + 镰仓六人 Q 版）
pnpm --filter @kodo/remotion-engine exec remotion render src/index.ts KamakuraCrossing16x9 kamakura_out.mp4 `
  --gl=angle --codec=h264 --crf=18 --pixel-format=yuv420p --concurrency=4
```

---

## 声明

本项目仅包含软件代码、自建 3D 建筑资产脚本、贴图工具、精灵图集与鼓谱数据结构，**不包含**任何受版权保护的商业音频或完整渲染视频文件；如需渲染原曲成片，请在 Web Studio 中自行导入本地音频。
