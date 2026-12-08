"use client";

import { useState, useTransition } from "react";
import { Star } from "lucide-react";
import { toggleStarAction } from "@/features/wa/actions";
import { cn } from "@/lib/utils";

/** Star / un-star a chat (shows the change at once). */
export function StarButton({ contactId, starred, size = "sm" }: { contactId: string; starred: boolean; size?: "sm" | "lg" }) {
  const [on, setOn] = useState(starred);
  const [, start] = useTransition();
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? "Remove star" : "Star this chat"}
      title={on ? "Starred" : "Star"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const next = !on;
        setOn(next);
        start(async () => {
          const r = await toggleStarAction(contactId, next);
          if (!r.ok) setOn(!next);
        });
      }}
      className={cn("relative z-10 grid shrink-0 place-items-center rounded-lg hover:bg-gold-50", size === "lg" ? "size-11 border bg-white" : "size-8")}
    >
      <Star className={cn(size === "lg" ? "size-5" : "size-4", on ? "fill-gold-400 text-gold-500" : "text-muted-foreground")} />
    </button>
  );
}
