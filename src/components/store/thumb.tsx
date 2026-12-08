import Image from "next/image";
import { publicEnv } from "@/lib/env";

/**
 * A small fixed-size photo (cart line, search suggestion, category chip).
 * Our own Storage photos go through the image optimizer, so a 48 px thumbnail downloads
 * a few KB instead of the full 1600 px original. Any other address falls back to a plain <img>.
 */
export function Thumb({ src, px, className, eager = false, alt = "" }: { src: string; px: number; className?: string; eager?: boolean; alt?: string }) {
  const ours = src.startsWith("/") || (Boolean(publicEnv.supabaseUrl) && src.startsWith(`${publicEnv.supabaseUrl}/storage/v1/object/public/`));
  const optimizable = ours && !/\.svg($|\?)/i.test(src);
  if (!optimizable) {
    // eslint-disable-next-line @next/next/no-img-element -- address outside the optimizer's allow-list
    return <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} className={className} />;
  }
  return <Image src={src} alt={alt} width={px} height={px} loading={eager ? "eager" : "lazy"} className={className} />;
}
