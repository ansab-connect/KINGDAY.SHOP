import "server-only";
import { createClient } from "@/lib/supabase/server";

/** A cash drawer or bank account, with its balance (opening + in − out; cancelled rows never count). */
export type MoneyAccount = {
  id: string;
  kind: "cash" | "bank";
  name: string;
  holder: string;
  bank_name: string;
  account_last4: string;
  upi_id: string;
  opening: number;
  is_default: boolean;
  is_active: boolean;
  balance: number;
  in: number;
  out: number;
};
export type MoneyTxn = {
  id: string;
  account_id: string;
  txn_date: string;
  direction: "in" | "out";
  amount: number;
  kind: string;
  method: string | null;
  party_kind: string | null;
  party_key: string | null;
  party_name: string | null;
  ref_type: string | null;
  ref_id: string | null;
  group_id: string | null;
  note: string | null;
  cancelled: boolean;
};

/** Short pick list for forms (no balances): id, label, kind. */
export type AccountPick = { id: string; label: string; kind: "cash" | "bank"; is_default: boolean };

export async function getAccountPicks(): Promise<AccountPick[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("money_accounts").select("id, kind, name, holder, account_last4, is_default").eq("is_active", true).order("kind").order("sort_order").order("created_at");
  if (error) return [];
  return (data ?? []).map((a) => ({
    id: a.id as string,
    kind: a.kind as "cash" | "bank",
    is_default: Boolean(a.is_default),
    label: [a.name, a.holder && a.holder !== a.name ? a.holder : "", a.account_last4 ? `··${a.account_last4}` : ""].filter(Boolean).join(" · "),
  }));
}

export async function getMoneyAccounts(): Promise<MoneyAccount[]> {
  const supabase = await createClient();
  const [acc, tx] = await Promise.all([
    supabase.from("money_accounts").select("*").order("kind").order("sort_order").order("created_at"),
    supabase.from("money_txns").select("account_id, direction, amount_paise").eq("cancelled", false).limit(50000),
  ]);
  const sums = new Map<string, { in: number; out: number }>();
  for (const t of (tx.data ?? []) as { account_id: string; direction: string; amount_paise: number }[]) {
    const s = sums.get(t.account_id) ?? { in: 0, out: 0 };
    if (t.direction === "in") s.in += t.amount_paise;
    else s.out += t.amount_paise;
    sums.set(t.account_id, s);
  }
  return ((acc.data ?? []) as Record<string, unknown>[]).map((a) => {
    const s = sums.get(a.id as string) ?? { in: 0, out: 0 };
    const opening = Number(a.opening_paise ?? 0);
    return {
      id: a.id as string,
      kind: a.kind as "cash" | "bank",
      name: a.name as string,
      holder: (a.holder as string) ?? "",
      bank_name: (a.bank_name as string) ?? "",
      account_last4: (a.account_last4 as string) ?? "",
      upi_id: (a.upi_id as string) ?? "",
      opening,
      is_default: Boolean(a.is_default),
      is_active: Boolean(a.is_active),
      in: s.in,
      out: s.out,
      balance: opening + s.in - s.out,
    };
  });
}

const toTxn = (t: Record<string, unknown>): MoneyTxn => ({
  id: t.id as string,
  account_id: t.account_id as string,
  txn_date: t.txn_date as string,
  direction: t.direction as "in" | "out",
  amount: Number(t.amount_paise),
  kind: t.kind as string,
  method: (t.method as string) ?? null,
  party_kind: (t.party_kind as string) ?? null,
  party_key: (t.party_key as string) ?? null,
  party_name: (t.party_name as string) ?? null,
  ref_type: (t.ref_type as string) ?? null,
  ref_id: (t.ref_id as string) ?? null,
  group_id: (t.group_id as string) ?? null,
  note: (t.note as string) ?? null,
  cancelled: Boolean(t.cancelled),
});

export async function getAccountTxns(accountId: string): Promise<MoneyTxn[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("money_txns").select("*").eq("account_id", accountId).order("txn_date", { ascending: false }).order("created_at", { ascending: false }).limit(1000);
  return ((data ?? []) as Record<string, unknown>[]).map(toTxn);
}

/** Receipts / payments recorded by hand against a party (from Party Accounts). */
export async function getPartyTxns(): Promise<MoneyTxn[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("money_txns").select("*").in("kind", ["party_in", "party_out"]).eq("cancelled", false).limit(20000);
  if (error) return [];
  return ((data ?? []) as Record<string, unknown>[]).map(toTxn);
}
