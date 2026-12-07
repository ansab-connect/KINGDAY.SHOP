import { NextResponse } from "next/server";
import { publicEnv } from "@/lib/env";

/**
 * WhatsApp image messages accept only JPEG/PNG, but product photos are stored as WebP.
 * This converts ONE of our own product images to JPEG (max 1080 px) for Meta to fetch.
 * Only paths inside the public product-images bucket are allowed (not an open proxy).
 * The result is cached by the CDN for a week.
 */
export async function GET(req: Request) {
  const path = new URL(req.url).searchParams.get("p") ?? "";
  if (!/^[\w\-./%]{3,300}$/.test(path) || path.includes("..")) return new NextResponse("Bad path", { status: 400 });
  if (!publicEnv.supabaseUrl) return new NextResponse("Not configured", { status: 503 });
  const src = `${publicEnv.supabaseUrl}/storage/v1/object/public/product-images/${path}`;
  try {
    const res = await fetch(src, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return new NextResponse("Not found", { status: 404 });
    const input = Buffer.from(await res.arrayBuffer());
    if (input.length > 15_000_000) return new NextResponse("Too large", { status: 413 });
    const sharp = (await import("sharp")).default;
    const jpeg = await sharp(input).rotate().resize({ width: 1080, height: 1080, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
    return new NextResponse(new Uint8Array(jpeg), {
      headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=604800, s-maxage=604800, immutable" },
    });
  } catch {
    return new NextResponse("Conversion failed", { status: 500 });
  }
}

