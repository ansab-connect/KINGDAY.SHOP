"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/forms/action-form";
import { cancelMoneyTxnAction, moveMoneyAction, partyPaymentAction, saveMoneyAccountAction } from "@/features/banks/actions";
import type { AccountPick } from "@/features/banks/queries";
import { cn } from "@/lib/utils";

const input = "h-10 w-full rounded-lg border bg-white px-3 text-sm outline-none focus:border-royal-300";
const today = () => new Date().toISOString().slice(0, 10);
export const PAY_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
] as const;

/** Add (or edit) a cash drawer or a bank account. */
export function MoneyAccountForm({ initial }: { initial?: { id: string; kind: "cash" | "bank"; name: string; holder: string; bank_name: string; account_last4: string; upi_id: string; opening: number; is_default: boolean } }) {
  const [kind, setKind] = useState<"cash" | "bank">(initial?.kind ?? "bank");
  return (
    <ActionForm action={saveMoneyAccountAction} submitLabel={initial ? "Save" : "Add account"} resetOnSuccess={!initial}>
      <input type="hidden" name="id" value={initial?.id ?? ""} />
      <input type="hidden" name="kind" value={kind} />
      <div className="flex gap-2">
        {(["bank", "cash"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={cn("h-9 rounded-lg border px-4 text-sm font-semibold", kind === k ? "border-royal bg-royal text-white" : "bg-white")}>{k === "bank" ? "Bank account" : "Cash"}</button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Name *<input name="name" required defaultValue={initial?.name} placeholder={kind === "bank" ? "e.g. My SBI current" : "e.g. Counter cash"} className={input} /></label>
        {kind === "bank" ? (
          <>
            <label className="text-sm">Account holder<input name="holder" defaultValue={initial?.holder} placeholder="Whose account" className={input} /></label>
            <label className="text-sm">Bank<input name="bank_name" defaultValue={initial?.bank_name} placeholder="SBI, HDFC…" className={input} /></label>
            <label className="text-sm">Account no. last 4<input name="account_last4" inputMode="numeric" maxLength={4} defaultValue={initial?.account_last4} className={input} /></label>
            <label className="text-sm">UPI ID<input name="upi_id" defaultValue={initial?.upi_id} placeholder="name@okhdfc" className={input} /></label>
          </>
        ) : null}
        <label className="text-sm">Opening balance ₹<input name="opening" inputMode="decimal" defaultValue={initial ? String(initial.opening / 100) : ""} placeholder="0" className={input} /></label>
      </div>
      {kind === "bank" ? (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_default" defaultChecked={initial?.is_default} /> Default bank for UPI / card payments</label>
      ) : null}
    </ActionForm>
  );
}

/** Deposit, withdraw, or move money between two accounts. */
export function MoveMoneyForm({ accounts, fixed }: { accounts: AccountPick[]; fixed?: string }) {
  const [type, setType] = useState<"deposit" | "withdraw" | "transfer">("transfer");
  return (
    <ActionForm action={moveMoneyAction} submitLabel="Save" resetOnSuccess>
      <input type="hidden" name="type" value={type} />
      <div className="flex flex-wrap gap-2">
        {([["transfer", "Transfer"], ["deposit", "Deposit (money in)"], ["withdraw", "Withdraw (money out)"]] as const).map(([v, t]) => (
          <button key={v} type="button" onClick={() => setType(v)} className={cn("h-9 rounded-lg border px-3 text-sm font-semibold", type === v ? "border-royal bg-royal text-white" : "bg-white")}>{t}</button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">{type === "transfer" ? "From" : "Account"}
          <select name="account_id" defaultValue={fixed ?? accounts[0]?.id} className={input}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
        </label>
        {type === "transfer" ? (
          <label className="text-sm">To
            <select name="to_account_id" defaultValue={accounts.find((a) => a.id !== (fixed ?? accounts[0]?.id))?.id} className={input}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
          </label>
        ) : null}
        <label className="text-sm">Amount ₹ *<input name="amount" required inputMode="decimal" className={input} /></label>
        <label className="text-sm">Date<input type="date" name="date" defaultValue={today()} className={input} /></label>
        <label className="text-sm sm:col-span-2">Note<input name="note" maxLength={300} placeholder={type === "transfer" ? "e.g. Cash deposited in SBI" : ""} className={input} /></label>
      </div>
    </ActionForm>
  );
}

/** Money received from a customer / paid to a supplier, split across cash and banks. */
export function PartyPaymentForm({ accounts, party }: { accounts: AccountPick[]; party: { key: string; kind: "customer" | "supplier"; name: string; balance: number } }) {
  const cash = accounts.find((a) => a.kind === "cash");
  const bank = accounts.find((a) => a.kind === "bank" && a.is_default) ?? accounts.find((a) => a.kind === "bank");
  const [rows, setRows] = useState([{ k: 0, method: "cash", account: cash?.id ?? accounts[0]?.id ?? "" }]);
  const setRow = (k: number, patch: Partial<{ method: string; account: string }>) =>
    setRows((rs) => rs.map((r) => {
      if (r.k !== k) return r;
      const n = { ...r, ...patch };
      // Picking a method picks the matching account: cash → Cash, others → the default bank.
      if (patch.method && !patch.account) n.account = (patch.method === "cash" ? cash?.id : bank?.id) ?? n.account;
      return n;
    }));
  return (
    <ActionForm action={partyPaymentAction} submitLabel={party.kind === "customer" ? "Save receipt" : "Save payment"} resetOnSuccess>
      <input type="hidden" name="party_key" value={party.key} />
      <input type="hidden" name="party_kind" value={party.kind} />
      <input type="hidden" name="party_name" value={party.name} />
      <ul className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <li key={r.k} className="grid gap-2 rounded-xl border p-2 sm:grid-cols-[9rem_1fr_8rem_auto]">
            <select name="method" value={r.method} onChange={(e) => setRow(r.k, { method: e.target.value })} className={input} aria-label="Method">
              {PAY_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
            <select name="account_id" value={r.account} onChange={(e) => setRow(r.k, { account: e.target.value })} className={input} aria-label="Into account">
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </select>
            <input name="amount" inputMode="decimal" placeholder={i === 0 && party.balance > 0 ? String(party.balance / 100) : "₹"} className={input} aria-label="Amount" required={i === 0} />
            {rows.length > 1 ? <button type="button" aria-label="Remove" onClick={() => setRows((rs) => rs.filter((x) => x.k !== r.k))} className="grid size-10 place-items-center rounded-lg text-danger hover:bg-danger-soft"><Trash2 className="size-4" /></button> : <span />}
          </li>
        ))}
      </ul>
      {rows.length < 6 ? (
        <button type="button" onClick={() => setRows((rs) => [...rs, { k: Date.now(), method: "upi", account: bank?.id ?? accounts[0]?.id ?? "" }])} className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-royal hover:underline">
          <Plus className="size-4" /> Split (add cash / UPI part)
        </button>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Date<input type="date" name="date" defaultValue={today()} className={input} /></label>
        <label className="text-sm">Note<input name="note" maxLength={300} className={input} /></label>
      </div>
    </ActionForm>
  );
}

export function CancelTxnButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => { if (confirm("Cancel this entry? (A transfer or split cancels all its parts.)")) start(async () => { const r = await cancelMoneyTxnAction(id); if (!r.ok) alert(r.error); router.refresh(); }); }} className="text-xs font-semibold text-danger hover:underline disabled:opacity-50">
      Cancel
    </button>
  );
}
