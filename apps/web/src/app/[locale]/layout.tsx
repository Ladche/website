import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import "../styles.css";
import { themeInitScript } from "@/components/theme-script";
import { pwaMetadata, siteViewport } from "@/app/viewport";
import { portfolio } from "@/content/portfolio";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const isCzech = locale === "cs";
  const siteTitle = portfolio.fullName.trim() || "Portfolio";
  return {
    title: { default: siteTitle, template: `%s · ${siteTitle}` },
    description: isCzech ? "Portfolio a nástroje běžící v prohlížeči." : "Portfolio and private-by-default browser tools.",
    ...(process.env.NEXT_PUBLIC_SITE_URL ? { metadataBase: new URL(`${process.env.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, "")}/`) } : {}),
    ...pwaMetadata,
    openGraph: { locale: isCzech ? "cs_CZ" : "en_US", type: "website" },
  };
}

export const viewport = siteViewport;

export function generateStaticParams() {
  return [{ locale: "en" }, { locale: "cs" }];
}

export default async function LocaleLayout({ children, params }: Readonly<{ children: ReactNode; params: Promise<{ locale: string }> }>) {
  const { locale } = await params;
  if (locale !== "en" && locale !== "cs") notFound();
  return (
    <html lang={locale} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        {children}
      </body>
    </html>
  );
}
