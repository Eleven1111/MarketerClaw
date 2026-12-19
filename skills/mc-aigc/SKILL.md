---
name: mc-aigc
description: AI 视觉与音画视频素材
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

**Research 2.0** 涉及调研或复用市场结论时读取 `$SCRIPTS_DIR/research-protocol.md`。生成示意不可充当用户或商品实测。

## 2026 模型目录查询与四条 AIGC 合规红线

- **模型选型与平台规格查询**：动笔前运行 `node "$SCRIPTS_DIR/check-compliance-refs.mjs" --show mc-aigc/aigc-models-2026` 获取最新图像模型（Midjourney V7 `--sref`+`--oref`/`--ow`、Flux、GPT-Image / Gemini Nano Banana / Seedream 原生中英文排版）与音画同出视频模型（Seedance 2.x、Veo 3、Gemini Omni、Kling、Runway Gen-4）能力与画幅参数。
- **每份 `aigc.md` 必写四条合规底线**：① **显隐式双标识**（中国境内遵守 GB 45438-2025 加显式标识并保留元数据隐式标识；海外勾选 YouTube Altered content / TikTok AI-generated / Meta AI info）；② **严禁将 AI 人物包装为真实买家秀或素人证言**；③ **严禁用 AI 生成护肤/减重/生发等功效对比 Before/After**（功效证明必须实拍，AI 仅做转场、包装特写与字幕板）；④ **严禁未经授权生成公众人物形象/声音**，数字人直播须全程持续显著提示。

## 品牌视觉母体与音画同出生产架构（`--mode matrix` / `video`）

1. **30% 不变量骨架 × 70% 可变量槽位**：继承 `brand.md` 的 `#HEX` 色彩与原型，锁死 **30% 识别骨架**（标志性留白、光影质地、容器轮廓、底色）与 **70% 可变槽位**（随 SKU/大促切换的道具、场景、画幅）；执行**单帧 4 维视觉编码**（角色神态、场景动作隐喻、构图光影张力、排斥元素 Negative Rules）并过「隐去文案与 Logo 1 秒辨识测试」，防运营追短期热梗稀释品牌资产。
2. **音画同出五要素视频 Prompt 公式**：统一按 `[镜头景别与构图] + [主体连续物理动作] + [光线与材质细节] + [运镜轨迹] + [同步人声口播 / 环境拟音 SFX / 配乐情绪]` 输出可直接投喂的视频提示词。
3. **测试矩阵规划**：每个核心广告位按「3 种前 2 秒视觉钩子 × 2 种光影色调 × 有人物/纯产品」规划 A/B 矩阵，逐条标明数量、模型、优先级与显式 `AI 标识` 方案。
