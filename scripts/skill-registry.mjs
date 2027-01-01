export const SKILLS = {
  "mc-aigc": { files: ["aigc.md"], triggers: ["AIGC", "AI 生图", "AI 视频", "生图提示词", "视频提示词", "生成内容标识", "Midjourney", "Flux", "Seedream", "Seedance", "Veo", "Kling", "Runway", "素材矩阵"] },
  "mc-analytics": { files: ["analytics.md", "dashboard.md"], triggers: ["数据分析", "小样本决策", "边际获客成本", "保本 ROAS", "埋点方案", "埋点审计", "转化追踪", "转化跟踪", "订单重复上报", "订单漏报", "订单对账", "conversion tracking", "实验样本量", "A/B测试", "A/B实验", "A/B 测试", "AB 测试", "AB测试", "A/B 实验", "AB 实验", "显著性检验", "置信区间", "漏斗分析", "归因", "搭看板", "搭个看板", "健康度看板", "异常检测", "预警阈值", "dashboard"], ice: true, confidence: true },
  "mc-automation": { files: ["automation.md"], triggers: ["营销自动化", "自动化流程", "工作流", "邮件序列", "邮件流程", "弃购挽回", "购后跟进", "Lead Scoring", "生命周期触达", "企微 SCRM"] },
  "mc-brand": { files: ["brand.md", "storyteller.md"], triggers: ["品牌策略", "品牌定位", "一句话定位", "品牌架构", "多品牌隔离", "副牌隔离", "人格原型", "品牌语调", "品牌故事", "叙事体系", "老字号焕新", "storytelling"], memory: true },
  "mc-cmo": { files: [], triggers: [] },
  "mc-community": { files: ["community.md"], triggers: ["私域", "社群", "建群", "群活跃", "微信小店", "送礼物", "推客", "企微", "企业微信", "Discord", "WhatsApp", "会员分层", "会员等级"] },
  "mc-content": { files: ["content/{平台}.md"], triggers: ["帮我出内容", "内容矩阵", "平台选题", "口播脚本", "公众号文章", "内容排期", "小红书笔记", "种草笔记", "抖音脚本", "公众号长文", "B站脚本", "TikTok 脚本", "Reels 脚本"] },
  "mc-copy": { files: ["copy.md"], triggers: ["写文案", "朋友圈文案", "写朋友圈", "朋友圈短文", "文案写作", "copy", "标题", "slogan", "tagline", "详情页", "落地页文案", "广告文案", "软文", "品牌宣言", "种草文", "许舜英", "林桂枝", "李欣频", "小丰", "丰信东", "叶明桂", "东东枪", "小马宋", "Ogilvy"] },
  "mc-diagnose": { files: ["diagnose.md"], triggers: ["效果不好", "销量下滑", "销量下降", "订单骤减", "最近不行了", "全面诊断", "全面审计", "哪里出问题", "怎么回事", "流量下滑", "转化率下滑", "订单下滑", "掉了", "暴跌", "断崖", "紧急急救", "危机公关", "要不要发声明", "发声明辟谣"], memory: true, ice: true },
  "mc-dtc": { files: ["dtc.md"], triggers: ["独立站", "DTC", "Shopify", "出海建站", "海外官网", "转化率优化", "出海支付", "出海物流"], ice: true, confidence: true },
  "mc-geo": { files: ["geo.md"], triggers: ["GEO", "AI 搜索优化", "AI 可见性", "AI 爬虫", "llms.txt", "DeepSeek", "腾讯元宝", "ChatGPT Search", "Perplexity", "ACP"], ice: true, confidence: true },
  "mc-insight": { files: ["insight.md"], triggers: ["文化洞察", "人群洞察", "用户访谈洞察", "访谈", "顾客原话", "时代情绪", "人群文化密码", "表达领土", "踩雷预警"], memory: true },
  "mc-kol": { files: ["kol.md"], triggers: ["KOL", "KOC", "买手", "KOS", "达人合作", "达人筛选", "选达人", "达人简报", "达人背调", "博主投放", "种草推广", "防恶意切片", "influencer"], ice: true, confidence: true },
  "mc-livestream": { files: ["livestream.md"], triggers: ["直播", "直播间", "开播", "直播带货", "直播脚本", "选品排品", "排品表", "GPM", "直播切片", "千川全域"] },
  "mc-memory": { files: [], triggers: ["查看品牌记忆", "初始化品牌记忆", "记住这个洞察", "更新品牌记忆", "压缩品牌记忆", "brand memory"], memory: true },
  "mc-monitor": { files: ["monitor.md", "compete.md"], triggers: ["竞品分析", "对手动态", "竞品货盘", "竞品店铺", "竞品卖得怎么样", "品类爆款", "结构性反打", "舆情盯盘", "舆情监控", "负面发酵"], confidence: true },
  "mc-orchestrate": { files: ["brief.md", "strategy.md", "channel.md"], triggers: ["新品上市", "广告试投", "否定词", "投放预算", "付费投放", "上市计划", "战役策划", "作战计划", "客户旅程地图", "触点规划", "从头做品牌", "全链路", "完整 campaign", "一条龙"], ice: true },
  "mc-poster": { files: ["poster.md", "poster.html"], triggers: ["海报", "促销海报", "裂变海报", "课程海报", "活动海报", "HTML 海报", "poster"] },
  "mc-product": { files: ["product.md"], triggers: ["造品", "首次定价", "第一次定价", "首发定价", "怎么定价", "产品定义", "产品简报", "命名方向", "差异化造品", "轻改造", "产品命名", "包装方向", "产品线架构"] },
  "mc-report": { files: ["report.md"], triggers: ["复盘", "周报", "月报", "战役总结", "campaign 效果总结", "MER 复盘"], memory: true },
  "mc-research": { files: ["research.md"], triggers: ["市场调研", "行业分析", "赛道怎么样", "深度调研", "全面尽调", "商业机会", "产品选择", "市场进入", "市场机会", "创业方向", "市场规模", "品类机会"], confidence: true },
  "mc-retain": { files: ["retain.md"], triggers: ["复购率", "老客不回来", "补货提醒", "提高复购", "客户召回", "老客召回", "补货时机", "客单价", "AOV", "RFM", "Cohort", "LTV", "CLV", "订阅流失"], ice: true, confidence: true },
  "mc-review": { files: ["review.md"], triggers: ["合规审查", "审查文案", "品牌审核", "品牌审校", "广告法", "FTC", "EU GPSR", "能不能上线"] },
  "mc-selection": { files: ["selection.md"], triggers: ["选品", "选款", "选什么卖", "先测哪款", "试单顺序", "爆款产品", "亚文化切品", "Amazon 选品", "TikTok 选品", "小红书开店"], confidence: true },
  "mc-seo": { files: ["seo.md"], triggers: ["SEO", "自然搜索", "关键词研究", "关键词映射", "搜索意图", "Google 排名", "百度排名", "技术 SEO", "Core Web Vitals", "Amazon COSMO", "Rufus", "外链"], ice: true, confidence: true },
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

// A specific request selects an existing owner's delivery mode. Mixed owners still go to CMO.
const specializations = {
  "mc-aigc": ["video-research", /\bvideo-research\b|(?:爆款|成交导向的?)短视频|(?:拆解|分析|研究).{0,8}(?:视频链接|这(?:个|些|批|段)视频)|(?:拆解|研究|迁移).{0,12}(?:TikTok|Reels|Shorts)(?:视频|爆款|样本)|(?:筛选|挑选|精选)[^，。；\n]{0,20}短视频(?:案例|样本)|(?:爆款视频|短视频|视频创意|视频样本|参考视频).{0,10}(?:拆解|研究|比较|迁移|机制)|(?:拆解|研究|分析|对比).{0,10}(?:短视频|参考视频|视频样本|这条视频|竞品视频|爆款视频)|short[- ]form video research/i],
  "mc-dtc": ["landing", /落地页(?!文案).{0,8}(?:审计|诊断|优化|审核|体检|犹豫|卡点|流失)|(?:审计|诊断|优化|审核).{0,6}落地页(?!文案)|landing page audit/i],
  "mc-insight": ["voice", /用户原话|客户原话|购买阻力|切换动机|(?:用户|客户).{0,8}(?:不愿|不想|拒绝).{0,3}换(?:平台|供应商|品牌)|voice of customer/i],
  "mc-retain": ["activation", /首次价值|注册.{0,8}(?:激活|首份报告|第一个结果|首次完成)|新用户激活|激活漏斗|用户引导优化|onboarding audit/i],
  "mc-seo": ["alternatives", /竞品(?:替代|对比|替代方案)页|替代方案页|替代页策略|(?:一页|页面).{1,24}替代方案|竞品比较页|competitor alternatives/i],
  "mc-product": ["pricing", /(?:定价|价格|套餐)(?:与套餐|和套餐|方案|的)?(?:实验|测试|怎么测|如何测)|pricing experiment/i],
  "mc-orchestrate": ["free-tool", /免费(?:工具|计算器|测评|诊断器).{0,6}(?:获客|引流|增长)|(?:获客|引流)工具策划|free tool strategy/i],
};

export function explicitResearchLevel(request, researchContext = true) {
  const intent = positiveIntent(request);
  const named = intent.match(/(?:--mode(?:=|\s+)|^\s*\/mc-[a-z-]+\s+|研究档位\s*[:：]?\s*)(quick|standard|deep|full|exhaustive)(?![-\w])/i)?.[1]
    ?? intent.match(/(?<![-\w])(quick|exhaustive)(?![-\w])/i)?.[1]
    ?? intent.match(/(?<![-\w])(standard|deep|full)(?=\s*(?:research|survey|audit|mode|调研|研究|尽调|报告|模式|档位))/i)?.[1];
  if (named) return named.toLowerCase() === "full" ? "deep" : named.toLowerCase();
  if (/穷尽|全面尽调|全量调研/.test(intent)) return "exhaustive";
  if (/快扫|快速(?!消费品|增长|发展|扩张|崛起|充电|迭代|响应|交付|上手|入门|润色|修改|改写|优化|检查|排版|翻译|总结)/.test(intent)) return "quick";
  if (/标准调研/.test(intent)) return "standard";
  if (researchContext && /深入研究/.test(intent)) return "deep";
  if (/深度(?!清洁|学习|睡眠|烘焙|伪造|保湿|滋养|护理|修复|定制|绑定|合作|融合|集成|链接)|完整报告/.test(intent)) return "deep";
}

// “深入研究” sets depth, but only a market question makes it a routing signal.
function deepMarketResearch(intent) {
  return /深入研究/.test(intent) &&
    /市场|行业|赛道|商业机会|商业价值|品类机会|产品选择|创业方向|付费意愿|愿意付费|有没有(?:需求|销路)|能(?:不能)?卖|值得(?:卖|入局|入场|进入|做(?=[吗么，,。！？；;!?\s]|$))/.test(intent);
}

function dispatch(entry, skill, request) {
  const result = { entry, skill };
  const specialization = specializations[skill];
  if (specialization?.[1].test(request)) result.mode = specialization[0];
  const marketResearch = deepMarketResearch(request);
  const explicit = explicitResearchLevel(request, skill === "mc-research" || marketResearch);
  if (skill === "mc-research" ||
      (skill === "mc-selection" && (explicit || /市场调研/.test(request))) ||
      (skill === "mc-cmo" && (marketResearch || /市场调研|深度调研|市场进入|市场机会|创业方向|选品/.test(request)))) {
    result.researchLevel = explicit ?? (/商业机会|创业|赛道|市场进入|市场机会|品类机会|产品选择/.test(request) ? "deep" : "quick");
  }
  return result;
}

const routes = Object.entries(SKILLS).map(([id, { triggers }]) => [id,
  triggers.map(term => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const left = /^[a-z0-9]/i.test(term) ? "(?<![a-z0-9])" : "";
    const right = /[a-z0-9]$/i.test(term) ? "(?![a-z0-9])" : "";
    return new RegExp(left + escaped + right, "iu");
  }),
]);

// A negative constraint must not select a skill or change the research budget.
// Keep the original request for the host. Only filter the matching surface.
export function positiveIntent(request) {
  return request
    .replace(/(?:(?<!要)不要|(?<!用)不用|无需|(?<!需要)不需要|别再|别做|[别不](?=深入研究)|(?<!做)不做|(?<!写)不写|跳过|不必)(?:(?!只要|只需|只做|改为|而是)(?:的(?=(?:全面|全量|深度|深入|标准|快速)?(?:市场|行业)?(?:尽调|调研|研究|报告)|市场(?:机会|进入|规模)|快扫|穷尽|完整报告)|[^，,。！？；;\n的]))*/gu, " ")
    .replace(/\b(?:do not|don't|skip)\b[^,.;!?\n]*/gi, " ");
}

export function dispatchRequest(request) {
  const intent = positiveIntent(request)
    .replace(/(?:DeepSeek|腾讯元宝|Perplexity)\s*的?(?=语气|口吻|文风)/gi, "")
    .replace(/写(?:一|两|[三四五六七八九十]|\d+)(?:条|篇)朋友圈/g, "写朋友圈")
    .replace(/竞品的店铺/g, "竞品店铺")
    .replace(/审查(?:这|那|该)?(?:一)?(?:页|份|段|条|版)文案/g, "审查文案");
  const direct = request.trim().match(/^\/(mc-[\w-]+)(?![\w-])/i);
  if (direct) {
    const id = direct[1].toLowerCase();
    if (!Object.hasOwn(SKILLS, id)) throw new Error(`Unknown skill: ${id}`);
    return dispatch(id, id, intent);
  }
  const matches = routes.filter(([id, patterns]) => (id === "mc-research" && deepMarketResearch(intent)) ||
    specializations[id]?.[1].test(intent) || patterns.some(pattern => pattern.test(intent)));
  if (!matches.length && /快扫|标准调研|全量调研|调研[^，。；\n]{0,24}市场/.test(intent)) return dispatch("mc-cmo", "mc-research", intent);
  return dispatch("mc-cmo", matches.length === 1 ? matches[0][0] : "mc-cmo", intent);
}

export function routeSkill(request) {
  return dispatchRequest(request).skill;
}
