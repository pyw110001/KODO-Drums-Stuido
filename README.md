<p align="right">
  <b>中文</b> | <a href="./README.en.md">English</a>
</p>

# KODŌ Studio — 鼓动工坊

[夏日手绘场景、音乐分镜与复测记录](docs/summer-scenes.md) · [大头像效果对照](docs/images/summer-avatars.png)

> **Web 端 2.5D 动漫风架子鼓乐谱动画创作与离线渲染工作台（支持中 / 英文即时切换）**  
> 基于 **Blender 5.1 + Three.js NPR + Remotion + React 19 + Fastify + Python (Demucs/Librosa)** 构建，将架子鼓谱面与音频转化为兼具 **90 年代日式动画手绘背景质感**、**多场景动态 3D 环境**、**电影级流光五线谱（Rhythm Flow）** 与 **分场景专属 Q 版动态镲片头像** 的 16:9 1080p60 / 4K60 演奏动画。

![KODŌ Studio Kamakura Crossing — Enoden Train & Kamakura 6 Chibi Cymbals](docs/images/kamakura_chibi_verse.jpg)

---

## 核心特性

### 1. 双《灌篮高手》2.5D 动漫 3D 场景 & 实时动态道口演出
两套场景统一使用夏日手绘材质。可按乐段切换镜头、连续运镜或手动取景。小节末和鼓点击打时，镜头保持平稳，击打效果由音符、表情和光圈表现。
- **湘北 · 午后球馆 (`shohoku_gym_summer.glb`)**：钢结构桁架、节点板、屋顶木板缝、午后高窗自然天光与柔和斜向窗格投影、吊挂篮球架与 UV2 烘焙光照图。
- **镰仓 · 海风道口 (`kamakura_crossing_summer.glb`)**：
  - 按三视角参考图统一建模：斜坡沥青路面与斑马线、石砌挡土墙与绣球花/树荫、日式瓦檐民居、橙框凸面镜、黄黑道口立柱与架空接触网、湘南碧海与远景江之岛海蜡烛、夏日积云天空穹顶。
  - **全确定性动态系统（`KamakuraCrossingAnimator`，16s 循环）**：**江之电 `356 + 305` 双节列车**沿铁轨平滑驶过（含车轮物理滚动与微幅减震律动）、**双侧红灯 `1.0 Hz` 交替闪烁**与红色 `←` 方向提示灯联动、**黄黑道口栏杆**提前降杆→通过保持→驶离抬杆、自定义 GLSL **湘南海面阳光波光闪烁**，以及绣球花/树冠微风摇曳与云层缓移。
  - 场景专属 **4 机位验证切换**：`坡道全景 / 道口正中 / 信号灯特写 / 演奏视角`（湘北馆保留 `二层看台 / 场边平视 / 底线仰拍 / 演奏运镜`）。

| 镰仓道口动态循环（降杆 → 列车 → 闪灯 → 抬杆） | 副歌实拍 · 晴子完美击打星光 & 湘南碧海 |
| :---: | :---: |
| ![Kamakura Crossing Dynamic Motion Cycle](docs/images/kamakura_motion_cycle.jpg) | ![Kamakura Chorus Haruko Perfect Hit](docs/images/kamakura_chibi_chorus.jpg) |

### 2. 2.5D 90 年代日式动画 NPR 渲染管线（Blender → Three.js）
- **双层无闪烁建筑线稿（`AnimeLinework`）**：结合 3D 几何结构边线提取（视图空间 `1–4.5 mm` 物理前移，零透视穿透）与环境层法线/深度边缘检测（`1–2px` 主轮廓 + `0.5–1px` 内部结构线，深蓝灰/暖棕灰墨色），自动排除透明树叶卡片与海天面片，连续运镜无闪烁（`CV = 0.1187%`）。
- **柔和 3–5 级 Cel 手绘材质（`AnimeEnvMaterials`）**：压低金属与塑料反光，采用平滑 3–5 级赛璐璐色阶、冷暖阴影分离、世界空间水粉笔触微变化，以及 AgX 色调映射下的明亮天空/窗光表现。
- **独立处理背景与谱面**。两套场景都使用夏日手绘材质。线稿、纸纹、色调分级和胶片颗粒仅作用于环境，舞台右侧可直接调整动漫风格参数。

### 3. Rhythm Flow 流光五线谱 & 分场景专属 Q 版动态镲片系统
- **统一空间曲线映射（`RhythmPathMapping`）**：流光五线谱、篮球音符、拖尾、顶部镲片角色头像与命中涟漪共享同一套相机局部 S 曲线坐标，零脱轨、严格保留原谱时间戳。
- **分场景 Q 版动态头像（`ChibiHihatLayer`）**。两套图集按角色和表情的可见高度校准，1080p 下头像主体高 75 像素，4K 下高 150 像素。密集节奏和同拍双镲上下错开，保持头像等高。击打用表情、金色光环和星点表现。可切换湘北五人、镰仓六人或战术线框。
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
  - 《好想大声说爱你》完整 133 小节 / 1,347 鼓点全曲版（18 组 `WarpMarker`，偏差标准差 `7.2 ms`）。
- **GPU 加速 + FFmpeg 无损封装**：支持 `--gl=angle` 硬件加速渲染 `1080p60` / `4K60` H.264 视频，并自动封装用户本地音频或内置合成鼓 WAV。

### 5. 暗黑极简双语 Web 创作台（中 / EN）& 本地音频提鼓节点
- **Web Studio（`apps/web`）**：支持顶栏 **`中 / EN` 一键即时切换**，涵盖工程大厅、导入/提鼓向导、16 分音符鼓谱与 `WarpMarker` 对轨编辑器、多场景 16:9 光轨舞台、**14 参数 Anime Style 面板**、AI 主题导演及 SSE 后台渲染队列。
- **Python 音频提鼓节点（`workers/audio-py`，可选）**：基于 Demucs v4 + Librosa 的 5 鼓多轨转录与 PDF/PNG 鼓谱去水印预处理。

### 工程大厅与连续播放

- 选中歌曲后，大厅静音循环预览最多 8 秒。可在封面右上角暂停。启用系统“减少动态效果”或浏览器省流量时，点击播放按钮再加载动画。
- **更换场景** 会单独保存这首歌的选择，刷新、舞台和新提交的渲染任务使用同一场景。**恢复原场景** 可撤销搭配。切换场景不改写音频、鼓点和对轨锚点。
- 曲库支持按作品、曲名、IP、场景或歌手筛选。点击爱心收藏。只有舞台开始播放时才更新最近播放。收藏、最近播放和播放模式保存在当前浏览器。
- 舞台默认单曲循环，也可选择连续播放或随机播放。从筛选结果进入舞台后，播放列表沿用当时的顺序，点击“已筛选”旁的 **×** 可切回全部曲目。随机播放每轮遍历列表一次，上一首可回听刚才的歌曲。按 **F** 打开影院模式，播放中静置约 2.6 秒后隐藏工具栏，移动指针、触摸或按键唤回，**Esc** 退出。
- 密集段会适当增加相邻音符的显示间距，提前安排镲片头像的位置。临近判定线时保持原有移速，和弦共用横坐标。预览和导出使用同一份布局。

### 草稿、版本和回收站

- 鼓谱编辑暂停约 0.5 秒后，自动把草稿写入当前浏览器的 IndexedDB。连续编辑时约每 4 秒保存一次。看到“草稿已存”后，可在同一浏览器和地址重新打开编辑器，选择恢复或丢弃。清除站点数据会移除草稿，临时音频链接只在当前页面有效。
- 点击 **保存谱面** 或按 **Ctrl / Cmd + S** 更新正式版本。提交渲染也会先保存当前工程。服务端为每个工程保留最近 10 个不同更改留下的旧谱面，重复保存相同内容不占名额。**历史版本** 载入旧鼓谱后可试听或撤销，保存时生效。当前场景和其他工程不受影响。
- 移除工程后，可从工程大厅的 **回收站** 恢复鼓谱、场景、音频关联及历史。回收站保留本地素材的引用。备份时请同时保留 `data/db.json` 和 `data/assets/`。未连接本地服务时，独立预览仅提供当前页面的场景选择和回收站。

### 两首快歌的音符移速

《Knights Errant》和《Beyond the Bounds》默认按木叶村场景的读谱速度自动调整。进入 **舞台设置 → 音符移速** 可以在 60% 到 100% 之间微调，100% 恢复原来的移速，点击 **自动** 重新按曲速换算。两首歌的自动值分别约为 65% 和 80%。设置按场景保存，预览和导出共用，原声、鼓点时间和背景节拍都保持不变。独立节拍练习沿用原速度。

运行 `pnpm check:center` 可检查每个鼓点的过线时刻、移动速度和手动调速范围。

### 梦幻模拟战 2 重制版 · Knights Errant

原曲默认使用 **HD-2D 冲锋**。一名骑士在蓝旗下举剑，催马冲锋时身后依次浮现三道青蓝残影。首轮约在 1.78 秒撞上盾阵，只有本体触发剑光、扬尘和击退。马尾和披风越过最后一面盾后，骑士从远处回驰。左上角的骑士生命值固定显示 10，右上角显示仍站立的步兵人数。每四小节一轮，四种起跑动作交替出现。剑盾音符与头像仍按原谱过线，镜头震动只影响战场。

在 **舞台设置 → 战场风格** 可切回 **经典 3D**。大厅封面随选择更新。原声、鼓谱和音符移速独立于战场风格，节拍练习保留原有 3D 画面。

在工程大厅选择 **Knights Errant · 林间冲锋**，或直接[打开原曲舞台](http://127.0.0.1:5173/?project=langressia1#stage)。鼓谱按 161 BPM、4/4 拍编排，共 178 小节，包含从原声自动提取的 1,628 个打击事件。默认演奏模式显示剑盾鼓谱和六名角色的镲片头像。播放时可在右侧切换 **战斗栏预览**，查看双方头像与攻防数值。点击 **原曲冲锋 10 秒** 可导出从 6.23 秒开始的带谱原声片段。

- Web Studio 和导出队列使用本机的 `data/assets/knights-errant.m4a`。原声长 266.325 秒，未叠加合成鼓声或节拍器。录音不随 Git 仓库分发。
- Remotion Studio 的 `LionLangressia16x9` 使用同一录音在 `packages/remotion-engine/public/local-audio/knights-errant.m4a` 的副本。开启 `environmentOnly` 可预览战斗栏。
- 旧版工程沿用 `langressia1` 链接。首次安装新录音并重启服务后，旧版默认谱会切换为新曲。若旧谱、混音或工程名有修改，工程大厅会保留一份配旧录音的副本。
- 在 Remotion Studio 选择 `LionCharge16x9` 可打开独立节拍练习。练习无需原声，速度为 120 BPM，每四小节一轮。

运行 `pnpm check:lion` 可核对 44 轮冲锋的转身位置、两端图集、分段时钟、鼓点、旧工程迁移和渲染队列。运行 `pnpm check:center` 可核对两种风格下的音符过线时间。测试使用临时数据库。

### ZONE OF THE ENDERS 2 · 橙光对峙

本地录音位于 `data/assets/beyond-the-bounds.m4a` 时，启动工作台即可在工程大厅选择《Beyond the Bounds》，或直接[打开舞台](http://127.0.0.1:5173/?project=beyond-the-bounds#stage)。工程沿用 130 BPM、183 小节、24 个乐段和 2169 个鼓点。

在 **舞台设置 → 背景动态** 选择“微动”“流光”或默认的“随乐增强”。开启“纯环境”，从“鼓组过门”播放到“副歌 B”，可看到机甲眼部扫光、云层明暗和重镲火星随乐段变化。预览和视频导出共用同一套 Three.js 动画。运行 `pnpm check:zoe2` 可检查工程、动效、原声和渲染队列。

### 最终幻想 X · 扎纳尔坎德

![扎纳尔坎德水庭与三块召唤兽大屏](apps/web/public/previews/ff10-zanarkand.webp)

在 [FF10 · Battle Theme 舞台](http://127.0.0.1:5173/?project=ff10-battle-theme#stage) 选择“全奏 · 第一轮”，可以看到六位人物随镲声变换表情。巴哈姆特、伊弗利特和希瓦分别标记三组鼓点。喷泉随重音起伏，**广场大屏**每 12 秒轮播一轮，也可固定显示人物或召唤兽。

录音保留在本机。将与鼓谱匹配的 201.8985 秒录音放在 `data/assets/ff10-battle-theme.m4a`，重新启动服务即可载入工程。Remotion 的 `FF10BattleTheme16x9` 使用 `packages/remotion-engine/public/local-audio/ff10-battle-theme.m4a` 中的同一份录音副本。没有录音时仍可在 Remotion 中预览场景和谱面。

运行 `pnpm check:ff10` 可检查 765 个镲片音符、629 个鼓点和两端的模型与图集。装好两份录音后，测试还会核对音频内容和工程重新打开后的谱面。

### 罗德岛战记 · 云海终幕

![云海中的双骑与金龙](apps/web/public/previews/lodoss-clouds.webp)

打开[《炎と永遠》舞台](http://127.0.0.1:5173/?project=adesso-e-fortuna#stage)，选择“架子鼓独奏”可观看金龙从云层中升起。五色魔龙分别标记底鼓、军鼓和三种通鼓。六位人物的镲片头像沿弧形谱线倾斜。切到“跟骑”可近看白马的步态，每三拍完成两个步幅，合每分钟 88 个步幅。

鼓谱对应 132 BPM、约 3 分 43.33 秒的架子鼓展示版。将匹配的录音放在 `data/assets/adesso-e-fortuna-132.mp3`，重启本地服务即可载入工程。Remotion 的 `LodossAdesso16x9` 使用 `packages/remotion-engine/public/local-audio/adesso-e-fortuna-132.mp3` 中的同一份录音。两份录音均保留在本机。

无录音时可在 Remotion 中预览带谱画面，或选择 `LodossCloudSea16x9` 观看 28 秒无声循环。运行 `pnpm check:lodoss` 可检查 1,320 个鼓点、头像角度、马腿动作、模型同步和旧工程迁移。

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

# 3. 全仓类型校验、运行时回归与构建
pnpm -r typecheck
pnpm check:runtime
pnpm check:scenes
pnpm check:center
pnpm build

# 4. Remotion CLI 离线渲染示例 (1080p60 GPU ANGLE)
# 湘北篮球馆
pnpm --filter @kodo/remotion-engine exec remotion render src/index.ts KodoDrumScore16x9 shohoku_out.mp4 `
  --gl=angle --codec=h264 --crf=18 --pixel-format=yuv420p --concurrency=4

# 镰仓高校前海滨道口（动态列车 + 闪灯 + 栏杆 + 镰仓六人 Q 版）
pnpm --filter @kodo/remotion-engine exec remotion render src/index.ts KamakuraCrossing16x9 kamakura_out.mp4 `
  --gl=angle --codec=h264 --crf=18 --pixel-format=yuv420p --concurrency=4
```

工程大厅通过 `GET /api/projects?view=summary` 读取列表。仅选中并启用预览的曲目或进入编辑器、舞台的工程需要完整鼓谱。编辑器的播放、小节跳转和循环与舞台共用对轨锚点。

渲染队列可通过 `/api/renders/stream?updates=delta` 订阅单项进度。首次连接、重连和移除任务时返回完整列表。不带查询参数的工程列表和队列接口仍返回完整数据。`pnpm check:runtime` 使用临时数据库，校验新旧接口、保存顺序、时钟和长音边界，不会写入日常工程库。

---

### 同一局域网访问工作台

1. 在电脑上启动工作台。已有工作台在运行时可以直接进行下一步。只需要局域网入口时，先运行 `pnpm dev:server`。
2. 在仓库根目录另开终端，运行 `pnpm studio:lan`。如果电脑有多个网卡，按提示运行 `pnpm studio:lan <本机局域网 IPv4 地址>`，选择手机也能连接的网段。
3. 在同一网段的设备上打开终端显示的直达链接，或访问显示的首页地址并输入 8 位访问码。两种方式都无需 Cookie，刷新后仍可进入原工程。

常规启动使用本机端口 5173，局域网入口默认使用 5174。局域网使用 HTTP，**持有链接或访问码的人可以编辑工程**，请仅在可信网络和设备上使用。AI 设置保留在本机。按 Ctrl+C 停止共享，再次启动会生成新链接和访问码。运行 `pnpm check:lan` 可用模拟服务检查访问流程。

---

## 声明

本项目仅包含软件代码、自建 3D 建筑资产脚本、贴图工具、精灵图集与鼓谱数据结构，**不包含**任何受版权保护的商业音频或完整渲染视频文件；如需渲染原曲成片，请在 Web Studio 中自行导入本地音频。
