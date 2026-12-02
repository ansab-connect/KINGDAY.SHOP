import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api", "/cart", "/checkout", "/account", "/my", "/wishlist", "/staff", "/super-admin", "/order-invoice", "/service-invoice", "/service-cart", "/login", "/register", "/forgot-password", "/reset-password", "/launch", "/offline", "/auth", "/shop?q=", "/shop?*&q=", "/api/search"] }],
    sitemap: `${siteConfig.url}/sitemap.xml`,
    host: siteConfig.url,
  };
}
