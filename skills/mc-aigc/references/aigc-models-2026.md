# 2026 AIGC 图像与音画视频模型选型及规格表

> last_verified: 2026-11-30
> 归属技能：`mc-aigc`（每 180 天由 `scripts/check-compliance-refs.mjs --freshness` 巡检保鲜）。

---

## 一、2026 主流图像模型选型（按商业任务路由）

| 模型 / 平台 | 2026 核心强项 | 一致性 / 排版能力 | 提示词要点 |
|------------|-------------|------------------|-----------|
| **Midjourney V7** [1] | 电影级审美、材质光影、品牌大片 | `--sref` 锁风格；**`--oref` + `--ow`（Omni Reference，已取代旧版 `--cref`）** 锁人物/产品主体 | 英文摄影/材质语言为主，精炼构图与留白，勿堆 SD 负面词袋 |
| **Flux（Pro / Kontext）** [2] | 物理光影逼真、局部精准编辑、电商白底/场景替换 | 图生图上下文一致性强，支持品牌 LoRA | 自然语言英文描述，直接说清光影与物体位置（不吃负面词袋） |
| **GPT-Image / Gemini Nano Banana / Seedream（即梦）** [3][4][5] | **原生精准中英文海报排版直出**、强指令遵循、多轮改图 | 可直接在图内渲染清晰标题/卖点/多图风格统一 | 结构化自然语言（中英文皆可），**明确写出要渲染的字面文案与位置，不再一刀切禁用 `text overlay`** |

---

## 二、2026 主流视频模型选型（含原生音画同出）

| 模型 / 平台 | 核心强项 | 音画同步能力 | 适用场景 |
|------------|---------|-------------|---------|
| **Seedance 2.0 / 2.5（即梦 / 字节）** [5] | 多镜头连续叙事、中文语境与人物微表情自然、物理运动稳定 | 支持原生音画与口播节奏对齐 | 国内信息流种草、短剧切片、产品多镜头演示 |
| **Google Veo 3 / 3.1** [6] | 电影级物理真实感、复杂运镜与光线连贯 | **原生同步生成环境音效、配乐与口播对白** | 品牌形象大片、出海高质感广告素材 |
| **Gemini Omni 1.2 Flash** [4] | 视频参考编辑、首尾帧转场、多轮对话改视频、原生音频重生 | 支持同步生成人声、拟音与氛围音 | 现有实拍素材二次创意改版、系列化视频延展 |
| **Kling（可灵）/ 海螺（MiniMax）/ Wan 2.x（通义万相）/ Vidu** [7] | 中文语义理解强、人物与电商展示动作稳、高性价比批量出片 | 多数已支持原生音效/口型驱动 | 电商主图视频、批量测试素材工厂 |
| **Runway Gen-4 / 4.5** [8] | 角色/场景跨镜一致性、影视级运镜控制（已全面替代 Gen-3） | 支持音频/对白工具链衔接 | 品牌视觉叙事、高端广告片 |
| **Sora（现行版）** [3] | 复杂叙事分镜、人物与场景物理模拟（早已突破早期无人物限制） | 配合音画/分镜工作流 | 概念大片、创意视觉实验 |

### 音画同出视频 Prompt 结构（2026 标配）

`[镜头与构图] + [主体与连续动作] + [场景光线与材质] + [摄影机运动] + [同步音频层：人声台词/语速 + 环境拟音 SFX + 配乐氛围]`
- 仅在必须兼容旧式 SD 管线时才使用精简负向词；现代 Flux / MJ V7 / Veo 3 / Seedance / GPT-Image 用**正向明确约束**效果显著优于旧式负面词袋。

---

## 三、2026 平台素材画幅与时长规格

| 平台 | 图片主规格 | 视频规格与时长 | 关键适配 |
|------|-----------|--------------|---------|
| 小红书 | 封面 `3:4` (`1080×1440`) / 详图 `1:1` [10] | `9:16` / `3:4`，15–60s | 留白适配封面大字，禁放站外微信/二维码 |
| 抖音 / TikTok | 封面 `9:16` (`1080×1920`) [11] | `9:16`，15–60s（前 3s 强钩子） | 核心画面避开底部 25% 操作栏 |
| YouTube Shorts | 竖版 `9:16` | `9:16`，**最长支持 3 分钟（推荐 15–60s）** [9] | 高信息密度、静音字幕友好 |
| Instagram | `4:5` (`1080×1350`) / `1:1` [12] | Reels `9:16`，15–45s | 强视觉一致性 |
| 淘宝/天猫 & Amazon | 手淘主推 `3:4` 竖版 + `1:1`；Amazon `1:1` (`2000×2000` 白底占 85%) [13] | 15–30s 卖点演示 | 实测功效对比必须实拍，严禁 AI 伪造效果 |

---

## 来源

[1] Midjourney Docs: V7 & Omni Reference (`--oref`) — https://docs.midjourney.com/hc/en-us/articles/36285124473997-Omni-Reference
[2] Black Forest Labs: FLUX Models & Kontext Documentation — https://docs.bfl.ai/
[3] OpenAI Platform Docs: Image Generation & Sora Video — https://platform.openai.com/docs/guides/image-generation
[4] Google AI for Developers: Gemini Image Generation & Multimodal Docs — https://ai.google.dev/gemini-api/docs/image-generation
[5] 火山引擎 / 即梦 Seedream & Seedance 模型文档 — https://www.volcengine.com/docs/82379
[6] Google DeepMind: Veo Video Generation with Native Audio — https://deepmind.google/models/veo/
[7] 可灵 AI / 通义万相 / MiniMax 开放平台文档 — https://platform.minimaxi.com/
[8] Runway Research: Introducing Runway Gen-4 — https://runwayml.com/research/introducing-runway-gen-4
[9] YouTube Help: Understand Three-Minute YouTube Shorts — https://support.google.com/youtube/answer/15424877
[10] 小红书商业化 / 蒲公英内容创作与封面尺寸规范 — https://pgy.xiaohongshu.com/
[11] TikTok Business Help Center: Video & Image Ad Specifications — https://ads.tiktok.com/help/article/tiktok-in-feed-ads
[12] Meta Business Help Center: Instagram Feed & Reels Ad Specs — https://www.facebook.com/business/ads-guide/update/image/instagram-feed
[13] Amazon Seller Central: Product Image Requirements — https://sellercentral.amazon.com/help/hub/reference/external/G1881
