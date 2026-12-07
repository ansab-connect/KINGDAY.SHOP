import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { Empty, timeAgo, daysAgoIso } from "@/components/admin/wa/shared";
import { getAllProducts } from "@/features/catalog/queries";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatPaise } from "@/lib/format";
import { toWaId } from "@/lib/whatsapp-cloud";

export const metadata: Metadata = { title: "Abandoned Cart" };

async function Content() {
  // Carts belong to customers (RLS: own rows only), so this staff-only page reads them server-side.
  const admin = createAdminClient();
  const since = daysAgoIso(14);
  const { data: carts } = await admin.from("cart_items").select("user_id, variant_id, quantity, updated_at").gt("updated_at", since).order("updated_at", { ascending: false }).limit(500);
  const items = (carts ?? []) as { user_id: string; variant_id: string; quantity: number; updated_at: string }[];
  const users = [...new Set(items.map((i) => i.user_id))].slice(0, 100);
  const [products, { data: profiles }, { data: orders }, { data: contacts }, { data: jobs }] = await Promise.all([
    getAllProducts(),
    users.length ? admin.from("profiles").select("id, full_name, phone").in("id", users) : Promise.resolve({ data: [] }),
    users.length ? admin.from("orders").select("user_id, placed_at").in("user_id", users).gt("placed_at", since) : Promise.resolve({ data: [] }),
    admin.from("wa_contacts").select("id, wa_id, user_id, opted_in, last_inbound_at"),
    admin.from("wa_jobs").select("dedupe_key, status, last_error").like("dedupe_key", "auto:abandoned_cart:%").gt("created_at", since),
  ]);
  const prof = new Map(((profiles ?? []) as { id: string; full_name: string | null; phone: string | null }[]).map((p) => [p.id, p]));
  const ordered = (orders ?? []) as { user_id: string; placed_at: string }[];
  const cs = (contacts ?? []) as { id: string; wa_id: string; user_id: string | null; opted_in: boolean }[];
  const variant = (id: string) => {
    for (const p of products) {
      const v = p.variants.find((x) => x.id === id);
      if (v) return { p, v };
    }
    return null;
  };
  const rows = users.map((u) => {
    const mine = items.filter((i) => i.user_id === u);
    const last = mine[0].updated_at;
    const p = prof.get(u);
    const wa = toWaId(p?.phone);
    const c = cs.find((x) => x.user_id === u || (wa && x.wa_id === wa));
    const value = mine.reduce((a, i) => a + (variant(i.variant_id)?.v.price ?? 0) * i.quantity, 0);
    const job = ((jobs ?? []) as { dedupe_key: string; status: string; last_error: string | null }[]).find((j) => j.dedupe_key.startsWith(`auto:abandoned_cart:${u}:`));
    return { u, p, mine, last, value, c, recovered: ordered.some((o) => o.user_id === u && o.placed_at > last), job };
  });
  return (
    <>
      <PageHeader title="Abandoned Cart" description="Website carts from the last 14 days. A WhatsApp reminder is sent only to customers who have chatted with the AI number (opt-in) — switch it on in Automation Center." />
      {rows.length === 0 ? <Empty>No recent carts.</Empty> : (
        <div className="overflow-x-auto rounded-2xl border bg-white shadow-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground uppercase"><tr><th className="px-4 py-2">Customer</th><th className="px-3 py-2">Cart</th><th className="px-3 py-2 text-right">Value</th><th className="px-3 py-2">Updated</th><th className="px-3 py-2">WhatsApp</th><th className="px-3 py-2">Status</th></tr></thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.u}>
                  <td className="px-4 py-2"><p className="font-medium text-deep">{r.p?.full_name ?? "Customer"}</p><p className="text-xs text-muted-foreground">{r.p?.phone ?? "no phone"}</p></td>
                  <td className="max-w-72 px-3 py-2 text-xs">{r.mine.map((i) => `${variant(i.variant_id)?.p.name ?? "Item"} ×${i.quantity}`).join(", ")}</td>
                  <td className="px-3 py-2 text-right text-xs font-semibold">{formatPaise(r.value)}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{timeAgo(r.last)}</td>
                  <td className="px-3 py-2 text-xs">{r.c ? <Link className="text-royal hover:underline" href={`/admin/ai-management/inbox/${r.c.id}`}>{r.c.opted_in ? "chat" : "STOP"}</Link> : "no chat"}</td>
                  <td className="px-3 py-2 text-xs">{r.recovered ? <b className="text-success">Ordered</b> : r.job ? `${r.job.status}${r.job.last_error ? ` · ${r.job.last_error}` : ""}` : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export default function Page() {
  return (
    <StaffOnly module="whatsapp">
      <Content />
    </StaffOnly>
  );
}
