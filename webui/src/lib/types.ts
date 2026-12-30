import type { ResearchLevel } from "./task-types";

export const researchLevelNames: Record<ResearchLevel, string> = {
  quick: "快速", standard: "标准", deep: "深度", exhaustive: "全面尽调",
};

// ── Workflow ──

export type StepStatus = "done" | "running" | "pending" | "error";

export type Tier = "A" | "B" | "C";

export interface WorkflowStep {
  /** Logical step identifier derived from deliverable filename (stateless). */
  id: string;
  name: string;
  nameCn: string;
  file: string;
  skill: string;
  /** mc-orchestrate tier that first includes this step; null = light-campaign only. */
  tier: Tier | null;
  /** Part of the Light Campaign flow (brief → strategy → content → channel → review). */
  manual?: boolean;
  /** Conditional step (may be skipped by project type / missing competitors). */
  optional?: boolean;
}

// Order and ids mirror mc-orchestrate's dependency tables (25-skill v3 roster).
export const WORKFLOW_STEPS: WorkflowStep[] = [
  { id: "brief", name: "Brief", nameCn: "项目简报", file: "brief.md", skill: "mc-orchestrate", tier: null, manual: true },
  { id: "brand", name: "Brand", nameCn: "品牌与叙事", file: "brand.md", skill: "mc-brand", tier: "A" },
  { id: "monitor", name: "Monitor", nameCn: "竞品与舆情", file: "monitor.md", skill: "mc-monitor", tier: "A", optional: true },
  { id: "insight", name: "Insight", nameCn: "文化洞察", file: "insight.md", skill: "mc-insight", tier: "A" },
  { id: "research", name: "Research", nameCn: "市场调研", file: "research.md", skill: "mc-research", tier: "A" },
  { id: "selection", name: "Selection", nameCn: "选品", file: "selection.md", skill: "mc-selection", tier: "B", optional: true },
  { id: "product", name: "Product", nameCn: "造品与定义", file: "product.md", skill: "mc-product", tier: "B", optional: true },
  { id: "strategy", name: "Strategy", nameCn: "推广策略", file: "strategy.md", skill: "mc-orchestrate", tier: "B", manual: true },
  { id: "content", name: "Content", nameCn: "内容生产", file: "content/", skill: "mc-content", tier: "B", manual: true },
  { id: "kol", name: "KOL", nameCn: "达人策略", file: "kol.md", skill: "mc-kol", tier: "B" },
  { id: "copy", name: "Copy", nameCn: "文案", file: "copy.md", skill: "mc-copy", tier: "B" },
  { id: "poster", name: "Poster", nameCn: "商业海报", file: "poster.md", skill: "mc-poster", tier: "B", optional: true },
  { id: "channel", name: "Channel", nameCn: "渠道安排", file: "channel.md", skill: "mc-orchestrate", tier: null, manual: true },
  { id: "seo", name: "SEO", nameCn: "SEO", file: "seo.md", skill: "mc-seo", tier: "C" },
  { id: "geo", name: "GEO", nameCn: "GEO 优化", file: "geo.md", skill: "mc-geo", tier: "C" },
  { id: "community", name: "Community", nameCn: "私域社群", file: "community.md", skill: "mc-community", tier: "C" },
  { id: "automation", name: "Automation", nameCn: "营销自动化", file: "automation.md", skill: "mc-automation", tier: "C" },
  { id: "retain", name: "Retain", nameCn: "留存与复购", file: "retain.md", skill: "mc-retain", tier: "C", optional: true },
  { id: "livestream", name: "Livestream", nameCn: "直播运营", file: "livestream.md", skill: "mc-livestream", tier: "C", optional: true },
  { id: "aigc", name: "AIGC", nameCn: "AIGC 素材", file: "aigc.md", skill: "mc-aigc", tier: "C" },
  { id: "dtc", name: "DTC", nameCn: "独立站蓝图", file: "dtc.md", skill: "mc-dtc", tier: "C", optional: true },
  { id: "review", name: "Review", nameCn: "品牌+合规双审", file: "review.md", skill: "mc-review", tier: "C", manual: true },
  { id: "analytics", name: "Analytics", nameCn: "分析与看板", file: "analytics.md", skill: "mc-analytics", tier: "C" },
  { id: "diagnose", name: "Diagnose", nameCn: "全链路诊断", file: "diagnose.md", skill: "mc-diagnose", tier: "C", optional: true },
  { id: "report", name: "Report", nameCn: "复盘报告", file: "report.md", skill: "mc-report", tier: "C" },
];

// ── Campaign ──

export interface CampaignMeta {
  slug: string;
  name: string;
  updatedAt: string;
  steps: Record<string, StepStatus>;
  platforms: string[];
  resumeStep?: string;
  activeSkill?: string;
  fileCount: number;
  hasPoster: boolean;
  reviewScore: number | null;
  reviewVerdict: string | null;
  excerpt: string | null;
}

export interface CampaignDetail extends CampaignMeta {
  files: CampaignFile[];
  researchLevel?: ResearchLevel;
  researchLevelWarning?: string;
  researchLevelLocked?: boolean;
}

export interface CampaignFile {
  draft?: boolean;
  name: string;
  path: string;
  stepId: string;
  size: number;
  updatedAt: string;
}

// ── Agent ──

export interface AgentStatus {
  campaignSlug: string | null;
  currentSkill: string | null;
  currentStep: string | null;
  status: "idle" | "running" | "done" | "error";
  log: AgentLogEntry[];
}

export interface AgentLogEntry {
  time: string;
  level: "info" | "step" | "warn" | "error" | "done";
  message: string;
}

// ── Chat / Dispatch ──

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
  skill?: string;
  entry?: string;
  command?: string;
}

export interface DispatchResult {
  mode?: string;
  researchLevel?: ResearchLevel;
  entry: string;
  skill: string;
  skillInfo?: SkillInfo;
  entryInfo?: SkillInfo;
  command: string;
  prompt: string;
}

export interface BrandMemoryData {
  content: string;
  updatedAt: string | null;
  exists: boolean;
}

// ── Skills ──

export type SkillCategory = "command" | "strategy" | "creative" | "growth" | "ops";

export interface SkillCategoryMeta {
  id: SkillCategory;
  label: string;
  labelEn: string;
  tagline: string;
}

export const SKILL_CATEGORIES: SkillCategoryMeta[] = [
  { id: "command", label: "指挥中枢", labelEn: "COMMAND", tagline: "分诊、编排与品牌记忆" },
  { id: "strategy", label: "洞察与造品", labelEn: "STRATEGY", tagline: "品牌、人群、调研、竞品与选品" },
  { id: "creative", label: "内容与创意", labelEn: "CREATIVE", tagline: "单平台内容、高转化文案、海报与 AIGC" },
  { id: "growth", label: "增长与渠道", labelEn: "GROWTH", tagline: "达人、直播、SEO/GEO、私域与独立站" },
  { id: "ops", label: "审计与复盘", labelEn: "TELEMETRY", tagline: "双审门禁、数据看板、诊断与复盘" },
];

export interface SkillInfo {
  id: string;
  name: string;
  description: string;
  standalone: boolean;
  category: SkillCategory;
}

// Every skill under skills/ (25 high-cohesion skills). tests/webui-skills.test.mjs
// fails when a skill is added or removed without updating this list.
export const SKILLS: SkillInfo[] = [
  { id: "mc-cmo", name: "CMO", description: "判断请求、路由到技能", standalone: true, category: "command" },
  { id: "mc-orchestrate", name: "Orchestrate", description: "战役策划与全链路编排", standalone: true, category: "command" },
  { id: "mc-brand", name: "Brand", description: "品牌策略、定位与叙事体系", standalone: true, category: "strategy" },
  { id: "mc-insight", name: "Insight", description: "文化与人群洞察", standalone: true, category: "strategy" },
  { id: "mc-research", name: "Research", description: "市场调研", standalone: true, category: "strategy" },
  { id: "mc-monitor", name: "Monitor", description: "竞品情报、货盘与舆情危机监控", standalone: true, category: "strategy" },
  { id: "mc-selection", name: "Selection", description: "选品与利润护栏", standalone: true, category: "strategy" },
  { id: "mc-product", name: "Product", description: "造品与产品定义", standalone: true, category: "strategy" },
  { id: "mc-content", name: "Content", description: "单平台内容生产", standalone: true, category: "creative" },
  { id: "mc-copy", name: "Copy", description: "高转化文案写作", standalone: true, category: "creative" },
  { id: "mc-poster", name: "Poster", description: "商业海报与 HTML 直出", standalone: true, category: "creative" },
  { id: "mc-aigc", name: "AIGC", description: "AI 视觉与音画视频素材", standalone: true, category: "creative" },
  { id: "mc-kol", name: "KOL", description: "达人、买手与 KOS 策略", standalone: true, category: "growth" },
  { id: "mc-livestream", name: "Livestream", description: "直播运营与全域投流", standalone: true, category: "growth" },
  { id: "mc-seo", name: "SEO", description: "SEO、Amazon COSMO 对比页", standalone: true, category: "growth" },
  { id: "mc-geo", name: "GEO", description: "AI 搜索可见性与 GEO 优化", standalone: true, category: "growth" },
  { id: "mc-community", name: "Community", description: "微信小店、私域与社群运营", standalone: true, category: "growth" },
  { id: "mc-automation", name: "Automation", description: "营销自动化与生命周期序列", standalone: true, category: "growth" },
  { id: "mc-retain", name: "Retain", description: "RFM 留存、注册激活与客单价提升", standalone: true, category: "growth" },
  { id: "mc-dtc", name: "DTC", description: "海外独立站全栈增长与落地页转化审计", standalone: true, category: "growth" },
  { id: "mc-analytics", name: "Analytics", description: "数据分析、三层看板与异常预警", standalone: true, category: "ops" },
  { id: "mc-diagnose", name: "Diagnose", description: "营销全链路诊断", standalone: true, category: "ops" },
  { id: "mc-report", name: "Report", description: "Campaign 复盘与 MER 周报", standalone: true, category: "ops" },
  { id: "mc-review", name: "Review", description: "品牌调性+合规双审与增量复核", standalone: true, category: "ops" },
  { id: "mc-memory", name: "Memory", description: "品牌记忆读写与预算维护", standalone: true, category: "command" },
];
