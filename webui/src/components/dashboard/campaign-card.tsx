import Link from "next/link";
import { WORKFLOW_STEPS, type CampaignMeta } from "@/lib/types";
import { cn, relativeTime } from "@/lib/utils";

interface CampaignCardProps {
  campaign: CampaignMeta;
  index: number;
}

function getStepLabel(stepId: string): string {
  return WORKFLOW_STEPS.find((s) => s.id === stepId)?.nameCn ?? stepId;
}

function getNextBestAction(campaign: CampaignMeta): {
  label: string;
  href: string;
  accent: "vermilion" | "verdigris" | "ink";
} {
  const entries = Object.entries(campaign.steps);
  const doneIds = new Set(
    entries.filter(([, st]) => st === "done").map(([id]) => id)
  );
  const isPass = campaign.reviewVerdict?.toUpperCase() === "PASS";

  if (campaign.resumeStep) {
    return {
      label: "继续编辑" + getStepLabel(campaign.resumeStep) + "草稿",
      href: `/campaigns/${campaign.slug}?step=${campaign.resumeStep}`,
      accent: "vermilion",
    };
  }
  if (campaign.hasPoster && isPass) {
    return {
      label: "查看海报",
      href: `/campaigns/${campaign.slug}?step=poster`,
      accent: "verdigris",
    };
  }
  if (isPass && !campaign.hasPoster) {
    return {
      label: "准备配套海报",
      href: `/campaigns/${campaign.slug}?step=poster`,
      accent: "vermilion",
    };
  }
  if ((doneIds.has("content") || doneIds.has("copy")) && !doneIds.has("review")) {
    return {
      label: "检查文案",
      href: `/campaigns/${campaign.slug}?step=review`,
      accent: "vermilion",
    };
  }
  if (campaign.hasPoster) {
    return {
      label: "编辑海报",
      href: `/campaigns/${campaign.slug}?step=poster`,
      accent: "ink",
    };
  }
  const firstPending = entries.find(([, st]) => st !== "done");
  if (firstPending) {
    return {
      label: `继续：${getStepLabel(firstPending[0])}`,
      href: `/campaigns/${campaign.slug}?step=${firstPending[0]}`,
      accent: "ink",
    };
  }
  return {
    label: "进入工作室",
    href: `/campaigns/${campaign.slug}`,
    accent: "ink",
  };
}

export function CampaignCard({ campaign, index }: CampaignCardProps) {
  const stepEntries = WORKFLOW_STEPS.filter(step => step.id in campaign.steps)
    .map(step => [step.id, campaign.steps[step.id]] as const);
  const totalSteps = stepEntries.length;
  const completedSteps = stepEntries.filter(([, st]) => st === "done").length;
  const pct = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;

  const isPass = campaign.reviewVerdict?.toUpperCase() === "PASS";
  const isFail = campaign.reviewVerdict?.toUpperCase() === "FAIL";
  const nba = getNextBestAction(campaign);

  return (
    <div className="editorial-card group relative flex flex-col justify-between overflow-hidden p-5">
      <Link href={`/campaigns/${campaign.slug}`} className="block">
        {/* Top Index Strip */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-medium text-ink-faint">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="text-hairline-strong">·</span>
            <span className="font-mono text-[11px] text-ink-muted">
              {relativeTime(campaign.updatedAt)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {campaign.hasPoster && (
              <span className="rounded-full border border-ochre/30 bg-ochre-soft px-2 py-0.5 font-mono text-[10px] font-medium text-ochre">
                HTML 海报
              </span>
            )}
            {campaign.reviewScore !== null ? (
              <span
                className={cn(
                  "rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold",
                  isPass
                    ? "border-verdigris/30 bg-verdigris-soft text-verdigris"
                    : isFail
                      ? "border-vermilion/30 bg-vermilion-soft text-vermilion"
                      : "border-ochre/30 bg-ochre-soft text-ochre"
                )}
              >
                {campaign.reviewScore} · {campaign.reviewVerdict?.toUpperCase() ?? "REVIEW"}
              </span>
            ) : (
              <span className="rounded-full border border-hairline bg-paper-warm px-2 py-0.5 font-mono text-[10px] text-ink-muted">
                {campaign.fileCount} 份文件
              </span>
            )}
          </div>
        </div>

        {/* Title & Excerpt */}
        <div className="mt-3.5">
          <h3 className="line-clamp-2 break-words font-serif text-[21px] font-semibold leading-snug tracking-tight text-ink transition-colors group-hover:text-vermilion">
            {campaign.name}
          </h3>
          {campaign.excerpt && (
            <p className="mt-2 line-clamp-2 text-[12.5px] leading-relaxed text-ink-muted">
              {campaign.excerpt}
            </p>
          )}
        </div>

        {/* Progress Bar */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="font-medium text-ink-muted">
              已完成 <span className="font-mono text-ink">{completedSteps}</span> /{" "}
              <span className="font-mono">{totalSteps}</span> 环节
            </span>
            <span className="font-mono text-[10.5px] text-ink-faint">{pct}%</span>
          </div>
          <div className="flex gap-1">
            {stepEntries.map(([id, st]) => (
              <div
                key={id}
                title={`${getStepLabel(id)} (${campaign.resumeStep === id ? "有草稿" : st === "done" ? "已完成" : "待开始"})`}
                className={cn(
                  "h-1.5 flex-1 rounded-full transition-colors",
                  st === "done"
                    ? "bg-verdigris"
                    : st === "running" || campaign.resumeStep === id
                      ? "bg-vermilion"
                      : "bg-paper-warm"
                )}
              />
            ))}
          </div>
        </div>
      </Link>

      {/* Bottom Next Best Action Footer */}
      <div className="mt-4 flex items-center justify-between border-t border-hairline pt-3.5">
        <span className="font-mono text-[10.5px] text-ink-faint">
          下一步建议
        </span>
        <Link
          href={nba.href}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-all",
            nba.accent === "vermilion"
              ? "bg-vermilion text-white hover:bg-vermilion-deep"
              : nba.accent === "verdigris"
                ? "bg-verdigris text-white hover:opacity-90"
                : "bg-ink text-paper-card hover:bg-obsidian-soft"
          )}
        >
          <span>{nba.label}</span>
          <span>→</span>
        </Link>
      </div>
    </div>
  );
}
