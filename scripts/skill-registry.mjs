export const SKILLS = {
  "mc-aigc": { files: ["aigc.md"], triggers: ["AIGC", "AI 生图", "AI 视频", "Midjourney", "Flux", "Seedance", "Veo", "素材矩阵"] },
  "mc-analytics": { files: ["analytics.md", "dashboard.md"], triggers: ["数据分析", "A/B 测试", "归因", "搭看板", "健康度看板", "异常检测", "预警", "dashboard"], ice: true, confidence: true },
  "mc-automation": { files: ["automation.md"], triggers: ["营销自动化", "工作流", "邮件序列", "Lead Scoring", "生命周期触达"] },
  "mc-brand": { files: ["brand.md", "storyteller.md"], triggers: ["品牌策略", "定位", "人格", "语调", "品牌故事", "叙事体系", "storytelling"], memory: true },
  "mc-cmo": { files: [], triggers: [] },
  "mc-community": { files: ["community.md"], triggers: ["私域", "社群", "微信小店", "送礼物", "推客", "企微", "Discord", "WhatsApp", "会员"] },
  "mc-content": { files: ["content/{平台}.md"], triggers: ["帮我出内容", "平台选题", "小红书笔记矩阵", "TikTok 脚本框架"] },
  "mc-copy": { files: ["copy.md"], triggers: ["写文案", "copy", "标题", "slogan", "tagline", "详情页", "软文", "品牌宣言", "种草文"] },
  "mc-diagnose": { files: ["diagnose.md"], triggers: ["效果不好", "最近不行了", "全面诊断", "哪里出问题", "紧急急救"], memory: true, ice: true },
  "mc-dtc": { files: ["dtc.md"], triggers: ["独立站", "DTC 建站", "Shopify", "转化率优化", "出海支付物流"], ice: true, confidence: true },
  "mc-geo": { files: ["geo.md"], triggers: ["GEO", "AI 搜索优化", "DeepSeek", "腾讯元宝", "ChatGPT", "Perplexity", "ACP"], ice: true, confidence: true },
  "mc-insight": { files: ["insight.md"], triggers: ["文化洞察", "时代情绪", "人群文化密码", "表达领土", "踩雷预警"], memory: true },
  "mc-kol": { files: ["kol.md"], triggers: ["KOL", "KOC", "买手", "KOS", "达人合作", "种草推广", "influencer"], ice: true, confidence: true },
  "mc-livestream": { files: ["livestream.md"], triggers: ["直播", "直播间", "直播带货", "直播脚本", "选品排品", "GPM", "切片", "千川全域"] },
  "mc-memory": { files: [], triggers: ["查看品牌记忆", "记住这个洞察", "更新品牌记忆", "brand memory"], memory: true },
  "mc-monitor": { files: ["monitor.md", "compete.md"], triggers: ["竞品分析", "对手动态", "竞品卖得怎么样", "品类爆款", "舆情盯盘", "负面发酵"], confidence: true },
  "mc-orchestrate": { files: ["brief.md", "strategy.md", "channel.md"], triggers: ["新品上市", "战役策划", "作战计划", "客户旅程地图", "触点规划", "从头做品牌", "全链路", "完整 campaign", "一条龙"], ice: true },
  "mc-poster": { files: ["poster.md", "poster.html"], triggers: ["海报", "促销海报", "裂变海报", "课程海报", "活动海报", "HTML 海报", "poster"] },
  "mc-product": { files: ["product.md"], triggers: ["造品", "产品定义", "差异化", "产品命名", "包装方向", "产品线架构"] },
  "mc-report": { files: ["report.md"], triggers: ["复盘", "周报", "月报", "campaign 效果总结", "MER 复盘"], memory: true },
  "mc-research": { files: ["research.md"], triggers: ["市场调研", "行业分析", "赛道怎么样", "品类机会"], confidence: true },
  "mc-retain": { files: ["retain.md"], triggers: ["复购率低", "客户召回", "客单价", "AOV", "RFM 分群", "LTV", "订阅流失"], ice: true, confidence: true },
  "mc-review": { files: ["review.md"], triggers: ["合规审查", "品牌审核", "广告法", "FTC", "EU GPSR", "能不能上线"] },
  "mc-selection": { files: ["selection.md"], triggers: ["选品", "选什么卖", "爆款产品", "Amazon 选品", "TikTok 选品", "小红书开店"], confidence: true },
  "mc-seo": { files: ["seo.md"], triggers: ["SEO", "自然搜索", "关键词", "Google 排名", "百度", "Amazon COSMO·Rufus", "外链"], ice: true, confidence: true },
};

export function ownerFor(file) {
  for (const [skill, { files }] of Object.entries(SKILLS)) {
    for (const output of files) {
      if (output === file) return skill;
      if (output === "content/{平台}.md" && /^content\/[^./\\][^/\\]*\.md$/u.test(file)) return skill;
    }
  }
  return null;
}

export function dispatchRequest(request) {
  const direct = request.trim().match(/^\/(mc-[\w-]+)(?![\w-])/i);
  if (direct) {
    const id = direct[1].toLowerCase();
    if (!Object.hasOwn(SKILLS, id)) throw new Error(`Unknown skill: ${id}`);
    return { entry: id, skill: id };
  }
  const matches = Object.entries(SKILLS).filter(([, { triggers }]) => triggers.some(term => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const left = /^[a-z0-9]/i.test(term) ? "(?<![a-z0-9])" : "";
    const right = /[a-z0-9]$/i.test(term) ? "(?![a-z0-9])" : "";
    return new RegExp(left + escaped + right, "iu").test(request);
  }));
  return { entry: "mc-cmo", skill: matches.length === 1 ? matches[0][0] : "mc-cmo" };
}

export function routeSkill(request) {
  return dispatchRequest(request).skill;
}
