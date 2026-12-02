import { siteConfig } from "@/config/site";

/**
 * BEST FIT public website. Today it lives at www.kingday.in/best-fit. When a dedicated domain is
 * ready (e.g. bestfit.kingday.in), set NEXT_PUBLIC_BESTFIT_URL=https://bestfit.kingday.in and point
 * the domain at this app: next.config rewrites that host to /best-fit and canonical URLs follow.
 */
export const BEST_FIT_HOST = process.env.NEXT_PUBLIC_BESTFIT_HOST ?? "bestfit.kingday.in";
export const bestFitBase = (process.env.NEXT_PUBLIC_BESTFIT_URL ?? `${siteConfig.url}/best-fit`).replace(/\/$/, "");
/** Absolute URL of a BEST FIT page, given its path under /best-fit ("" = home). */
export const bfUrl = (path = "") => `${bestFitBase}${path ? `/${path.replace(/^\//, "")}` : ""}`;

export const bestFitSite = {
  name: "BEST FIT",
  tagline: "Electric vehicle & bicycle service",
  description: "BEST FIT, service by MOTHERBITS Technologies: service and repair for electric jeeps, ride-on cars, electric bikes, scooters and bicycles (all ages) in Calicut (Kozhikode), Kerala. Official service centre and home service.",
  keywords: [
    "Electric Jeep Service Calicut",
    "Electric Bike Repair Calicut",
    "Electric Scooter Service Calicut",
    "Ride-On Car Repair",
    "Bicycle Repair Calicut",
    "Cycle Service Kozhikode",
    "Service Centre Near Me Calicut",
    "BEST FIT service Kozhikode",
  ],
} as const;
