---
name: mc-aigc
description: 需要生成图片或视频提示词、分镜、拆解短视频样本时使用。成品海报排版交给 mc-poster。
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

## 2026 模型目录查询与四条 AIGC 合规红线

- **模型选型与平台规格查询**：仅在确需生成素材时运行 `node "$SCRIPTS_DIR/check-compliance-refs.mjs" --show mc-aigc/aigc-models-2026` 查阅图像模型（Midjourney 按版本查参数，需 Omni Reference 时指定 `--v 7 --oref`、Flux、GPT-Image / Gemini Nano Banana / Seedream 原生中英文排版）与音画同出视频模型（Seedance 2.x、Veo 3、Gemini Omni、Kling、Runway Gen-4）能力与画幅参数。
- **每份 `aigc.md` 必写四条合规底线**：① **显隐式双标识**（中国境内遵守 GB 45438-2025 加显式标识并保留元数据隐式标识；海外勾选 YouTube Altered content / TikTok AI-generated / Meta AI info）；② **严禁将 AI 人物包装为真实买家秀或素人证言**；③ **严禁用 AI 生成护肤/减重/生发等功效对比 Before/After**（功效证明必须实拍，生成素材仅用于非证明性氛围或转场）；④ **严禁未经授权生成公众人物形象/声音**，数字人直播须全程持续显著提示。

## 品牌视觉母体与音画同出生产架构（`--mode matrix` / `video`）

1. **30% 不变量骨架 × 70% 可变量槽位**：继承 `brand.md` 的 `#HEX` 色彩与原型，锁死 **30% 识别骨架**（标志性留白、光影质地、容器轮廓、底色）与 **70% 可变槽位**（随 SKU/大促切换的道具、场景、画幅）；执行**单帧 4 维视觉编码**（角色神态、场景动作隐喻、构图光影张力、排斥元素 Negative Rules）并过「隐去文案与 Logo 1 秒辨识测试」，防运营追短期热梗稀释品牌资产。
2. **音画同出五要素视频 Prompt 公式**：统一按 `[镜头景别与构图] + [主体连续物理动作] + [光线与材质细节] + [运镜轨迹] + [同步人声口播 / 环境拟音 SFX / 配乐情绪]` 输出可直接投喂的视频提示词。
3. **测试矩阵规划**：先固定版位、报价和画面风格，比较 2–3 个购买理由。按流量分轮，理由获得成交支持后再依次测钩子、光影和人物。逐条标明数量、模型、优先级与显式 `AI 标识` 方案。用 `calc-marketing.mjs mde --baseline 0.02 --mde 0.20` 测算，双组从 2% 到 2.4% 每组约需 21,109 人。多组比较另校正，流量不足只初筛，预设损失上限小试，到限回退，不宣称判胜。

## 成交短视频研究（仅 --mode video-research）

优先读[样本、机制与验证](references/video-research.md)。有授权本地原片先用 `video-inspect.mjs` 抽帧，让多模态模型实际查看画面。打不开就列缺口，绝不编造观察。查同战役 history 的失败与反例，按 channels 核对目标平台。

默认 100% 低成本实拍、常规后期字幕与图文尾卡。按不同购买理由设计 2–3 版，证明镜头必须实拍。只有确需非证明性氛围或转场时才选生成模型并写五要素提示词。此模式不套用矩阵。

早期构思可直接起草。正式成稿写 aigc.md，以 video-research.json 关联样本、机制和对照计划。只拆解可不出创意。用 video-workflow.mjs pack 检查成片依据。仅按要求冻结计划和导入结果，未对账不判胜，不写品牌记忆，不自动发布或投放。
