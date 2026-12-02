import type { Metadata } from "next";
import { BfPage, Panel } from "@/components/best-fit/ui";
import { BestFitStatsEditor } from "@/components/admin/best-fit-stats-editor";
import { parseStats, STATS_SETTING } from "@/features/best-fit/site-config";
import { getBestFitStats } from "@/features/best-fit/site";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Website Statistics" };

async function Content() {
  const supabase = await createClient();
  const [{ data, error }, live] = await Promise.all([
    supabase.from("store_settings").select("value").eq("key", STATS_SETTING).maybeSingle(),
    getBestFitStats(),
  ]);
  const counts = Object.fromEntries(live.items.filter((i) => i.source === "auto").map((i) => [i.key, i.shown]));
  return (
    <>
      {!data && !error ? <p role="alert" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">No statistics saved yet (database update 0057 adds the demo set). You can add them here and save.</p> : null}
      <Panel title="Statistics on the BEST FIT website" description="Shown on the BEST FIT home page. Typed-in values can be marked Demo (the site then shows a note that they are illustrative). “Counted automatically” uses real bookings, centres and technicians.">
        <BestFitStatsEditor initial={parseStats((data as { value?: unknown } | null)?.value ?? null)} counts={counts} />
      </Panel>
    </>
  );
}

export default function Page() {
  return (
    <BfPage title="Website Statistics" description="BEST FIT website numbers: services completed, customers, centres, technicians, satisfaction." module="best_fit">
      <Content />
    </BfPage>
  );
}
