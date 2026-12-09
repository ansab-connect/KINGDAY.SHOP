"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { assertCan } from "@/features/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";

const schema = z.object({
  orderId: z.uuid(),
  items: z
    .array(
      z.object({
        id: z.uuid(),
        /** Empty label = no warranty on this item. */
        label: z.string().trim().max(120),
        months: z.coerce.number().int().min(0).max(120),
        start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the warranty start date."),
      }),
    )
    .min(1)
    .max(100),
});

/** Issue (or correct) the warranty of each delivered order line: what it covers, start day and length. */
export async function issueWarrantyAction(input: z.input<typeof schema>): Promise<{ ok: boolean; message: string }> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Please check the warranty." };
  try {
    await assertCan("orders", "edit");
  } catch {
    return { ok: false, message: "Only order editors can issue warranties." };
  }
  const db = createAdminClient();
  for (const i of parsed.data.items) {
    const snapshot = i.label && i.months ? [{ label: i.label, months: i.months, start: i.start }] : [];
    const { error } = await db
      .from("order_items")
      .update({ warranty_snapshot: snapshot, warranty: i.label && i.months ? i.label : null })
      .eq("id", i.id)
      .eq("order_id", parsed.data.orderId);
    if (error) return { ok: false, message: "Couldn't save the warranty. Please try again." };
  }
  refresh();
  return { ok: true, message: "Warranty issued. The customer sees the start and end dates in My Orders." };
}
