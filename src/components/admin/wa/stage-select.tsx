"use client";

import { updateLeadAction } from "@/features/wa/actions";
import { STAGE_LABEL, STAGES, type Stage } from "@/features/wa/settings";
import { useAction } from "@/components/admin/wa/ui";

/** Quick stage change on the Lead board (locks the stage against AI changes). */
export function StageSelect({ id, stage }: { id: string; stage: Stage }) {
  const { pending, msg, run } = useAction();
  return (
    <span className="flex items-center gap-1">
      <select aria-label="Move to" disabled={pending} defaultValue={stage} onChange={(e) => run(() => updateLeadAction(id, { stage: e.target.value as Stage }), "Moved.")} className="h-7 rounded-md border bg-white px-1 text-xs">
        {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
      </select>
      {msg && !msg.ok ? <span className="text-[11px] text-danger">{msg.text}</span> : null}
    </span>
  );
}
