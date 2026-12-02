import type { MetadataRoute } from "next";
import { getVisiblePageSlugs } from "@/config/visibility.mjs";

export const dynamic = "force-static";

const pages = getVisiblePageSlugs();

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  if (!origin) return [];
  return ["en", "cs"].flatMap((locale) => pages.map((path) => ({
    url: `${origin}/${locale}/${path ? `${path}/` : ""}`,
    changeFrequency: "monthly" as const,
  })));
}
