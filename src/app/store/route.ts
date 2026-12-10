import { NextResponse, type NextRequest } from "next/server";
import { getStoreKey, sameKey, STORE_COOKIE, STORE_MODE_HOURS, STORE_UI_COOKIE } from "@/features/orders/store-mode";

/**
 * The counter QR opens /store?k=<store key>. A valid key turns store mode on for this
 * browser (see features/orders/store-mode.ts) and opens the shop; /store?off=1 turns it off.
 * A wrong or old key just opens the shop.
 */
export async function GET(req: NextRequest) {
  const res = NextResponse.redirect(new URL("/categories/toys", req.nextUrl.origin), 303);
  res.headers.set("Cache-Control", "no-store");
  if (req.nextUrl.searchParams.get("off") === "1") {
    res.cookies.delete(STORE_COOKIE);
    res.cookies.delete(STORE_UI_COOKIE);
    return res;
  }
  const typed = req.nextUrl.searchParams.get("k") ?? "";
  const key = typed ? await getStoreKey() : null;
  if (!key || !sameKey(typed, key)) return res;
  const maxAge = STORE_MODE_HOURS * 3600;
  const secure = req.nextUrl.protocol === "https:";
  res.cookies.set(STORE_COOKIE, key, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge });
  res.cookies.set(STORE_UI_COOKIE, "1", { httpOnly: false, sameSite: "lax", secure, path: "/", maxAge });
  return res;
}
