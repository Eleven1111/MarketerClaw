import type { ResearchLevel } from "@/lib/task-types";
import { researchLevelNames } from "@/lib/types";

const hints: Record<ResearchLevel, string> = {
  quick: "一页快扫，可直接交付",
  standard: "2–3 轮核查，定稿需本地台账",
  deep: "4–6 轮核查，定稿需本地台账",
  exhaustive: "至少 6 轮，先约定检索上限并在本地建账",
};

export function ResearchLevelSelect({ value, onChange, disabled, locked }: {
  value: ResearchLevel;
  onChange: (level: ResearchLevel) => void;
  disabled?: boolean;
  locked?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-left">
      <label className="inline-flex shrink-0 items-center gap-2 text-[13px] font-medium text-ink">
        研究档位
        <select value={value} disabled={disabled || locked}
          onChange={e => onChange(e.target.value as ResearchLevel)}
          className="rounded-lg border border-hairline-strong bg-paper-card px-2.5 py-1.5 text-sm focus:border-verdigris disabled:opacity-75">
          {Object.entries(researchLevelNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <span className="text-xs leading-5 text-ink-soft">
        {locked ? "沿用本地研究台账，换档请另建项目" : hints[value]}
      </span>
    </div>
  );
}
