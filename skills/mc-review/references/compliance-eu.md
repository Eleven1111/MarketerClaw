# 合规审查 — 欧盟市场

> last_verified: 2026-11-30 · 复核周期 180 天（CI 每周检查，超期报警）
> 审查参考，不构成法律意见。指令需经成员国转化，执行细节以目标国国内法为准。

## 数据与隐私

| 检查项 | 风险 | 说明 | 依据 |
|--------|------|------|------|
| Cookie / 像素同意 | 高 | 在用户设备上存取非必要信息（分析、再营销像素等）须事先取得同意 | ePrivacy Directive 第 5(3) 条 [1] |
| 同意的有效性 | 高 | 同意须自由、具体、知情、明确；沉默、预勾选或不作为不构成同意 | GDPR 第 4(11)、7 条及鉴于条款 32 [2] |
| 数据跨境 | 高 | 向欧盟外传输个人数据须有合法机制（充分性认定、标准合同条款等） | GDPR 第五章 [2] |

## 广告与消费者保护

| 检查项 | 风险 | 说明 | 依据 |
|--------|------|------|------|
| 商业传播可识别 / 网红披露 | 高 | 商业传播须清楚标明（除非语境已明显）；在编辑内容中付费推广而不披露、商家冒充消费者，属于任何情况下都不公平的行为；品牌须尽专业注意义务，对网红内容负责 | UCPD 第 7(2) 条、附件 I 第 11、22 项 [3] |
| 平台商业内容声明 | 中 | 平台须提供"含商业传播"声明功能并实时标示；发布方应主动使用 | DSA 第 26(2) 条 [4] |
| 虚假评价 | 高 | 声称评价来自真实买家却未采取合理核验、提交或委托虚假评价、歪曲评价（如只展示好评）均属一律禁止的行为；须说明评价的来源与处理方式 | UCPD 附件 I 第 23b、23c 项及第 7(6) 条（Omnibus 指令，2022-05-28 起）[3][5] |
| 降价公告 | 高 | 宣布降价须标明降价前至少 30 天内的最低价作为原价；欧盟法院 ALDI SÜD 案（2024-09-26）确认折扣须以该价格计算 | 价格标示指令第 6a 条（经 Omnibus 指令加入）[5][6] |
| 环保声明（2026-09-27 起适用） | 高 | 禁止无公认卓越环境表现支撑的泛泛环保声明（如 "eco-friendly""green""sustainable"）；禁止基于碳抵消宣称产品对环境中性或减少影响；可持续标签须基于认证体系或公权机构设立；未来环境表现声明须有经独立第三方核查的实施计划 | Directive (EU) 2024/825（ECGT）[7] |
| Green Claims Directive | 信息 | 仍为提案（2025-06 委员会表示拟撤回，但未正式撤回），**不是现行法**，不要据此审查 | 欧洲议会立法进度 [8] |
| 比较广告 | 中 | 允许比较，但须客观、可核实、不误导，不得贬损竞争对手 | Directive 2006/114/EC [9] |
| AI 生成内容 | 高 | 2026-08-02 起 deepfake 须披露为人工生成或操纵；细则见 `ai-content.md` | AI Act 第 50 条 [10] |
| 网站无障碍 | 中 | 面向欧盟消费者的电商服务须满足无障碍要求并发布无障碍声明（2025-06-28 起；微型企业豁免） | European Accessibility Act, Directive (EU) 2019/882 [11] |
| 通用产品安全（EU GPSR，2024-12-13 起适用） | 高 | 面向欧盟消费者在线销售的非食品消费品，商品页与包装须显著标明**欧盟负责人（欧代）名称/邮寄地址/电子联系方式**、制造商信息、产品识别追溯码及目标国当地语言的安全警告；缺项将触发平台直接下架 | Regulation (EU) 2023/988 (GPSR) 第 16、19 条 [12] |

特殊品类（酒精、烟草、赌博、药品等）在各成员国另有限制，按品类加载 `sensitive-categories.md` 并查目标国法规。

## 来源

[1] Directive 2002/58/EC (ePrivacy) — https://eur-lex.europa.eu/eli/dir/2002/58/oj/eng
[2] Regulation (EU) 2016/679 (GDPR) — https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng
[3] European Commission: Unfair Commercial Practices Directive — https://commission.europa.eu/law/law-topic/consumer-protection-law/unfair-commercial-practices-and-price-indication/unfair-commercial-practices-directive_en
[4] Regulation (EU) 2022/2065 (Digital Services Act) — https://eur-lex.europa.eu/eli/reg/2022/2065/oj/eng
[5] Directive (EU) 2019/2161 (Omnibus) — https://eur-lex.europa.eu/eli/dir/2019/2161/oj/eng
[6] European Commission: Price Indication Directive — https://commission.europa.eu/law/law-topic/consumer-protection-law/unfair-commercial-practices-and-price-indication/price-indication-directive_en
[7] Directive (EU) 2024/825 (Empowering Consumers for the Green Transition) — https://eur-lex.europa.eu/eli/dir/2024/825/oj/eng
[8] European Parliament Legislative Train: Substantiating green claims — https://www.europarl.europa.eu/legislative-train/theme-a-european-green-deal/file-substantiating-green-claims
[9] Directive 2006/114/EC (misleading and comparative advertising) — https://eur-lex.europa.eu/eli/dir/2006/114/oj/eng
[10] European Commission: Quick facts — transparency rules for AI systems — https://digital-strategy.ec.europa.eu/en/factpages/quick-facts-transparency-rules-ai-systems
[11] Directive (EU) 2019/882 (European Accessibility Act) — https://eur-lex.europa.eu/eli/dir/2019/882/oj/eng
[12] Regulation (EU) 2023/988 (General Product Safety Regulation, GPSR) — https://eur-lex.europa.eu/eli/reg/2023/988/oj/eng
