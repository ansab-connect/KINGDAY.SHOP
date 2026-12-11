"use client";

import { useState } from "react";
import { Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { deletePartnerAction, deleteRateAction, saveAffiliateAction, saveRateAction, setCommissionStatusAction, setPartnerActiveAction } from "@/features/affiliates/actions";
import { btnCls, btnOutline, Field, inputCls, Section, Spin, Status, Toggle, useAction } from "@/components/admin/wa/ui";
import { formatPaise } from "@/lib/format";

export type Aff = { id: string; code: string; name: string; phone: string | null; upi_id: string | null; default_percent: number; clicks: number; is_active: boolean; created_at: string; earn_on?: "all" | "category" | "product"; user_id?: string | null };
export type Rate = { id: string; affiliate_id: string | null; scope: "category" | "product"; ref_id: string; percent: number };
export type Commission = { id: string; affiliate_id: string; order_id: string; product_name: string; base: number; percent: number; commission: number; status: string; created_at: string };

const SITE = "https://www.kingday.in";
const blank = { code: "", name: "", phone: "", upi_id: "", default_percent: 5, is_active: true, earn_on: "all" as "all" | "category" | "product", password: "" };
const EARN = { all: "Whole website", category: "Chosen categories only", product: "Chosen products only" };

export function AffiliatesManager({ affiliates, rates, commissions, categories, products }: { affiliates: Aff[]; rates: Rate[]; commissions: Commission[]; categories: { id: string; name: string }[]; products: { id: string; name: string }[] }) {
  const [edit, setEdit] = useState<{ id: string | null; v: typeof blank } | null>(null);
  const [rate, setRate] = useState({ affiliate_id: "", scope: "category" as "category" | "product", ref_id: "", percent: 5 });
  const [copied, setCopied] = useState<string | null>(null);
  const { pending, msg, run } = useAction();
  const sum = (a: string, st: string[]) => commissions.filter((c) => c.affiliate_id === a && st.includes(c.status)).reduce((t, c) => t + c.commission, 0);
  const nameOf = (r: Rate) => (r.scope === "category" ? categories.find((c) => c.id === r.ref_id)?.name : products.find((p) => p.id === r.ref_id)?.name) ?? "(deleted)";
  const affName = (id: string | null) => (id ? affiliates.find((a) => a.id === id)?.code ?? "?" : "All affiliates");

  return (
    <div className="flex flex-col gap-4">
      <Section title="Partners" description="Each partner gets a code and a link (website or any product page + ?ref=CODE). Give a password to let them sign in to their Partner Store at kingday.in/partner with their mobile.">
        <div><button type="button" className={btnCls} onClick={() => setEdit({ id: null, v: blank })}><Plus className="size-4" /> New partner</button></div>
        {edit ? (
          <form className="grid gap-3 rounded-xl border bg-muted/30 p-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); run(() => saveAffiliateAction(edit.id, edit.v), "Saved.", (r) => r.ok && setEdit(null)); }}>
            <Field label="Affiliate ID / code"><input required className={inputCls} value={edit.v.code} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") } })} placeholder="ANU10" /></Field>
            <Field label="Name"><input required className={inputCls} value={edit.v.name} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, name: e.target.value } })} /></Field>
            <Field label="Phone"><input className={inputCls} value={edit.v.phone} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, phone: e.target.value } })} /></Field>
            <Field label="UPI ID (for payouts)"><input className={inputCls} value={edit.v.upi_id} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, upi_id: e.target.value } })} /></Field>
            <Field label="Default commission %"><input type="number" step="0.5" min={0} max={50} className={inputCls} value={edit.v.default_percent} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, default_percent: Number(e.target.value) || 0 } })} /></Field>
            <Field label="Commission on"><select className={inputCls} value={edit.v.earn_on} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, earn_on: e.target.value as typeof blank.earn_on } })}>{Object.entries(EARN).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field>
            <Field label="Portal password (sign in with the phone above)"><input type="password" autoComplete="new-password" className={inputCls} value={edit.v.password} placeholder={edit.id ? "Leave blank to keep" : "At least 6 characters"} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, password: e.target.value } })} /></Field>
            <div className="pt-6"><Toggle checked={edit.v.is_active} onChange={(v) => setEdit({ ...edit, v: { ...edit.v, is_active: v } })} label="Active" /></div>
            <div className="flex gap-2 sm:col-span-3">
              <button className={btnCls} disabled={pending}><Spin on={pending} /> Save</button>
              <button type="button" className={btnOutline} onClick={() => setEdit(null)}>Cancel</button>
            </div>
          </form>
        ) : null}
        <Status msg={msg} />
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left"><tr><th className="p-3">Affiliate</th><th className="p-3">Link</th><th className="p-3">Clicks</th><th className="p-3">Default %</th><th className="p-3">Earned (pending / approved)</th><th className="p-3">Paid</th><th className="p-3" /></tr></thead>
            <tbody>
              {affiliates.length ? affiliates.map((a) => {
                const link = `${SITE}/?ref=${a.code}`;
                const due = commissions.filter((c) => c.affiliate_id === a.id && c.status === "approved").map((c) => c.id);
                return (
                  <tr key={a.id} className="border-t align-top">
                    <td className="p-3"><b>{a.code}</b> {!a.is_active ? <span className="text-xs text-muted-foreground">(off)</span> : null}<div className="text-xs">{a.name}{a.phone ? ` · ${a.phone}` : ""}</div><div className="text-[11px] text-muted-foreground">{EARN[a.earn_on ?? "all"]}{a.user_id ? " · Portal login ✓" : ""}</div>{a.upi_id ? <div className="text-xs text-muted-foreground">UPI {a.upi_id}</div> : null}</td>
                    <td className="p-3"><button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-royal" onClick={() => { void navigator.clipboard.writeText(link); setCopied(a.id); }}><Copy className="size-3.5" /> {copied === a.id ? "Copied" : link.replace("https://", "")}</button><div className="text-[11px] text-muted-foreground">Any product page + ?ref={a.code} also works</div></td>
                    <td className="p-3">{a.clicks}</td>
                    <td className="p-3">{a.default_percent}%</td>
                    <td className="p-3">{formatPaise(sum(a.id, ["pending"]))} / {formatPaise(sum(a.id, ["approved"]))}</td>
                    <td className="p-3">{formatPaise(sum(a.id, ["paid"]))}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        <button type="button" aria-label="Edit" className="rounded-lg p-1.5 hover:bg-muted" onClick={() => setEdit({ id: a.id, v: { code: a.code, name: a.name, phone: a.phone ?? "", upi_id: a.upi_id ?? "", default_percent: Number(a.default_percent), is_active: a.is_active, earn_on: a.earn_on ?? "all", password: "" } })}><Pencil className="size-4" /></button>
                        <button type="button" className={btnOutline} disabled={pending} onClick={() => run(() => setPartnerActiveAction(a.id, !a.is_active), a.is_active ? "Deactivated." : "Activated.")}>{a.is_active ? "Deactivate" : "Activate"}</button>
                        <button type="button" aria-label="Delete partner" className="rounded-lg p-1.5 text-danger hover:bg-danger-soft" disabled={pending} onClick={() => confirm(`Delete partner ${a.code}? Their commission history is deleted too and can't be restored. To keep the history, Deactivate instead.`) && run(() => deletePartnerAction(a.id), "Partner deleted.")}><Trash2 className="size-4" /></button>
                        {due.length ? <button type="button" className={btnOutline} disabled={pending} onClick={() => confirm(`Mark ${formatPaise(sum(a.id, ["approved"]))} as paid to ${a.name}?`) && run(() => setCommissionStatusAction(due, "paid"), "Marked paid.")}>Pay approved</button> : null}
                      </div>
                    </td>
                  </tr>
                );
              }) : <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No affiliates yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Commission rules" description="Product rule beats category rule; a rule for one affiliate beats a rule for all. No rule = the affiliate's default %.">
        <form className="grid gap-3 sm:grid-cols-5" onSubmit={(e) => { e.preventDefault(); run(() => saveRateAction({ ...rate, affiliate_id: rate.affiliate_id || null }), "Rule saved."); }}>
          <Field label="For"><select className={inputCls} value={rate.affiliate_id} onChange={(e) => setRate({ ...rate, affiliate_id: e.target.value })}><option value="">All affiliates</option>{affiliates.map((a) => <option key={a.id} value={a.id}>{a.code}</option>)}</select></Field>
          <Field label="Type"><select className={inputCls} value={rate.scope} onChange={(e) => setRate({ ...rate, scope: e.target.value as "category" | "product", ref_id: "" })}><option value="category">Category</option><option value="product">Product</option></select></Field>
          <Field label={rate.scope === "category" ? "Category" : "Product"}>
            <select required className={inputCls} value={rate.ref_id} onChange={(e) => setRate({ ...rate, ref_id: e.target.value })}>
              <option value="">Choose…</option>
              {(rate.scope === "category" ? categories : products).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <Field label="Commission %"><input type="number" step="0.5" min={0} max={50} className={inputCls} value={rate.percent} onChange={(e) => setRate({ ...rate, percent: Number(e.target.value) || 0 })} /></Field>
          <div className="pt-6"><button className={btnCls} disabled={pending}><Plus className="size-4" /> Add rule</button></div>
        </form>
        <ul className="divide-y rounded-xl border text-sm">
          {rates.length ? rates.map((r) => (
            <li key={r.id} className="flex items-center gap-2 p-2.5"><span className="font-semibold">{r.percent}%</span><span>{r.scope === "category" ? "Category" : "Product"}: {nameOf(r)}</span><span className="text-xs text-muted-foreground">· {affName(r.affiliate_id)}</span>
              <button type="button" aria-label="Delete rule" className="ml-auto rounded-lg p-1.5 text-danger hover:bg-danger-soft" onClick={() => run(() => deleteRateAction(r.id), "Rule deleted.")}><Trash2 className="size-4" /></button></li>
          )) : <li className="p-3 text-muted-foreground">No rules — every product uses the affiliate&apos;s default %.</li>}
        </ul>
      </Section>

      <Section title="Commissions" description="Created automatically per order line. Approve after delivery, then pay.">
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left"><tr><th className="p-3">Date</th><th className="p-3">Affiliate</th><th className="p-3">Product</th><th className="p-3">Sale</th><th className="p-3">%</th><th className="p-3">Commission</th><th className="p-3">Status</th><th className="p-3" /></tr></thead>
            <tbody>
              {commissions.length ? commissions.map((c) => (
                <tr key={c.id} className="border-t">
                  <td className="p-3 text-xs">{c.created_at.slice(0, 10)}</td>
                  <td className="p-3">{affName(c.affiliate_id)}</td>
                  <td className="p-3">{c.product_name}</td>
                  <td className="p-3">{formatPaise(c.base)}</td>
                  <td className="p-3">{c.percent}%</td>
                  <td className="p-3 font-semibold">{formatPaise(c.commission)}</td>
                  <td className="p-3 capitalize">{c.status}</td>
                  <td className="p-3">
                    {c.status === "pending" ? (
                      <div className="flex gap-1">
                        <button type="button" className={btnOutline} disabled={pending} onClick={() => run(() => setCommissionStatusAction([c.id], "approved"), "Approved.")}>Approve</button>
                        <button type="button" className={btnOutline} disabled={pending} onClick={() => run(() => setCommissionStatusAction([c.id], "cancelled"), "Cancelled.")}>Cancel</button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              )) : <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">No commissions yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}
