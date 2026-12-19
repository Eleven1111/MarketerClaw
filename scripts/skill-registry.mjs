export const SKILLS = {
  "mc-aigc": { files: ["aigc.md"], triggers: ["AIGC", "AI 生图", "AI 视频", "生图提示词", "视频提示词", "Midjourney", "Flux", "Seedream", "Seedance", "Veo", "Kling", "Runway", "素材矩阵"] },
  "mc-analytics": { files: ["analytics.md", "dashboard.md"], triggers: ["数据分析", "A/B 测试", "AB 测试", "AB测试", "A/B 实验", "AB 实验", "显著性检验", "漏斗分析", "归因", "搭看板", "搭个看板", "健康度看板", "异常检测", "预警阈值", "dashboard"], ice: true, confidence: true },
  "mc-automation": { files: ["automation.md"], triggers: ["营销自动化", "自动化流程", "工作流", "邮件序列", "弃购挽回", "购后跟进", "Lead Scoring", "生命周期触达", "企微 SCRM"] },
  "mc-brand": { files: ["brand.md", "storyteller.md"], triggers: ["品牌策略", "品牌定位", "一句话定位", "品牌架构", "多品牌隔离", "副牌隔离", "人格原型", "品牌语调", "品牌故事", "叙事体系", "老字号焕新", "storytelling"], memory: true },
  "mc-cmo": { files: [], triggers: [] },
  "mc-community": { files: ["community.md"], triggers: ["私域", "社群", "建群", "群活跃", "微信小店", "送礼物", "推客", "企微", "企业微信", "Discord", "WhatsApp", "会员分层", "会员等级"] },
  "mc-content": { files: ["content/{平台}.md"], triggers: ["帮我出内容", "内容矩阵", "平台选题", "小红书笔记", "种草笔记", "抖音脚本", "公众号长文", "B站脚本", "TikTok 脚本", "Reels 脚本"] },
  "mc-copy": { files: ["copy.md"], triggers: ["写文案", "文案写作", "copy", "标题备选", "slogan", "tagline", "详情页", "落地页文案", "广告文案", "软文", "品牌宣言", "种草文", "许舜英", "林桂枝", "李欣频", "小丰", "丰信东", "叶明桂", "东东枪", "小马宋", "Ogilvy"] },
  "mc-diagnose": { files: ["diagnose.md"], triggers: ["效果不好", "最近不行了", "全面诊断", "全面审计", "哪里出问题", "怎么回事", "流量下滑", "转化率下滑", "订单下滑", "掉了", "暴跌", "断崖", "紧急急救", "危机公关", "要不要发声明", "发声明辟谣"], memory: true, ice: true },
  "mc-dtc": { files: ["dtc.md"], triggers: ["独立站", "DTC", "Shopify", "出海建站", "海外官网", "转化率优化", "出海支付", "出海物流"], ice: true, confidence: true },
  "mc-geo": { files: ["geo.md"], triggers: ["GEO", "AI 搜索优化", "AI 可见性", "AI 爬虫", "llms.txt", "DeepSeek", "腾讯元宝", "ChatGPT Search", "Perplexity", "ACP"], ice: true, confidence: true },
  "mc-insight": { files: ["insight.md"], triggers: ["文化洞察", "人群洞察", "用户访谈洞察", "时代情绪", "人群文化密码", "表达领土", "踩雷预警"], memory: true },
  "mc-kol": { files: ["kol.md"], triggers: ["KOL", "KOC", "买手", "KOS", "达人合作", "达人筛选", "达人简报", "达人背调", "博主投放", "种草推广", "防恶意切片", "influencer"], ice: true, confidence: true },
  "mc-livestream": { files: ["livestream.md"], triggers: ["直播", "直播间", "开播", "直播带货", "直播脚本", "选品排品", "排品表", "GPM", "直播切片", "千川全域"] },
  "mc-memory": { files: [], triggers: ["查看品牌记忆", "初始化品牌记忆", "记住这个洞察", "更新品牌记忆", "压缩品牌记忆", "brand memory"], memory: true },
  "mc-monitor": { files: ["monitor.md", "compete.md"], triggers: ["竞品分析", "对手动态", "竞品货盘", "竞品卖得怎么样", "品类爆款", "结构性反打", "舆情盯盘", "舆情监控", "负面发酵"], confidence: true },
  "mc-orchestrate": { files: ["brief.md", "strategy.md", "channel.md"], triggers: ["新品上市", "上市计划", "战役策划", "作战计划", "客户旅程地图", "触点规划", "从头做品牌", "全链路", "完整 campaign", "一条龙"], ice: true },
  "mc-poster": { files: ["poster.md", "poster.html"], triggers: ["海报", "促销海报", "裂变海报", "课程海报", "活动海报", "HTML 海报", "poster"] },
  "mc-product": { files: ["product.md"], triggers: ["造品", "产品定义", "产品简报", "差异化造品", "轻改造", "产品命名", "包装方向", "产品线架构"] },
  "mc-report": { files: ["report.md"], triggers: ["复盘", "周报", "月报", "战役总结", "campaign 效果总结", "MER 复盘"], memory: true },
  "mc-research": { files: ["research.md"], triggers: ["市场调研", "行业分析", "赛道怎么样", "深度调研", "全面尽调", "商业机会", "产品选择", "市场进入", "市场机会", "创业方向", "市场规模", "品类机会"], confidence: true },
  "mc-retain": { files: ["retain.md"], triggers: ["复购率", "提高复购", "客户召回", "老客召回", "客单价", "AOV", "RFM", "Cohort", "LTV", "CLV", "订阅流失"], ice: true, confidence: true },
  "mc-review": { files: ["review.md"], triggers: ["合规审查", "审查文案", "品牌审核", "品牌审校", "广告法", "FTC", "EU GPSR", "能不能上线"] },
  "mc-selection": { files: ["selection.md"], triggers: ["选品", "选款", "选什么卖", "先测哪款", "试单顺序", "爆款产品", "亚文化切品", "Amazon 选品", "TikTok 选品", "小红书开店"], confidence: true },
  "mc-seo": { files: ["seo.md"], triggers: ["SEO", "自然搜索", "关键词研究", "关键词映射", "Google 排名", "百度排名", "技术 SEO", "Core Web Vitals", "Amazon COSMO", "Rufus", "外链"], ice: true, confidence: true },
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

function dispatch(entry, skill, request) {
  const result = { entry, skill };
  if (["mc-research", "mc-selection"].includes(skill) ||
      (skill === "mc-cmo" && /市场调研|深度调研|市场进入|市场机会|创业方向|选品/.test(request))) {
    result.researchLevel = /穷尽|全面尽调|全量调研|\bexhaustive\b/i.test(request) ? "exhaustive"
      : /快扫|快速|\bquick\b/i.test(request) ? "quick"
      : /标准调研|\bstandard\b/i.test(request) ? "standard"
      : /深度|商业机会|完整报告|创业|赛道|市场进入|市场机会|品类机会|选品|产品选择|\bdeep\b/i.test(request) || skill === "mc-selection" ? "deep"
      : "standard";
  }
  return result;
}

export function dispatchRequest(request) {
  const direct = request.trim().match(/^\/(mc-[\w-]+)(?![\w-])/i);
  if (direct) {
    const id = direct[1].toLowerCase();
    if (!Object.hasOwn(SKILLS, id)) throw new Error(`Unknown skill: ${id}`);
    return dispatch(id, id, request);
  }
  const matches = Object.entries(SKILLS).filter(([, { triggers }]) => triggers.some(term => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const left = /^[a-z0-9]/i.test(term) ? "(?<![a-z0-9])" : "";
    const right = /[a-z0-9]$/i.test(term) ? "(?![a-z0-9])" : "";
    return new RegExp(left + escaped + right, "iu").test(request);
  }));
  return dispatch("mc-cmo", matches.length === 1 ? matches[0][0] : "mc-cmo", request);
}

export function routeSkill(request) {
  return dispatchRequest(request).skill;
}
