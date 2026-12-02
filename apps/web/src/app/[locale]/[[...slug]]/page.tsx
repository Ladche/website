import { notFound } from "next/navigation";
import { Site } from "@/components/Site";
import { getVisiblePageSlugs } from "@/config/visibility.mjs";

const pages = getVisiblePageSlugs();
const titles: Record<"en" | "cs", Record<string, string>> = {
  en: {
    "": "Home",
    about: "About",
    cv: "Curriculum Vitae",
    projects: "Projects",
    resources: "Resources",
    contact: "Contact",
    tools: "Tools",
    "tools/qr": "QR code generator",
    "tools/loyalty": "Loyalty card wallet",
    "tools/pomodoro": "Pomodoro timer",
    "tools/lists": "Shopping lists",
    "tools/anki": "Anki flashcard generator",
    "tools/scratchpad": "Markdown & TeX scratchpad",
    privacy: "Privacy and local data",
  },
  cs: {
    "": "Domů",
    about: "O mně",
    cv: "Životopis (CV)",
    projects: "Projekty",
    resources: "Zdroje",
    contact: "Kontakt",
    tools: "Nástroje",
    "tools/qr": "Generátor QR kódů",
    "tools/loyalty": "Peněženka věrnostních karet",
    "tools/pomodoro": "Pomodoro časovač",
    "tools/lists": "Nákupní seznamy",
    "tools/anki": "Generátor kartiček Anki",
    "tools/scratchpad": "Markdown a TeX zápisník",
    privacy: "Soukromí a místní data",
  },
};

export function generateStaticParams() {
  return ["en", "cs"].flatMap((locale) =>
    pages.map((path) => ({ locale, slug: path ? path.split("/") : [] })),
  );
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug?: string[] }> }) {
  const { locale, slug = [] } = await params;
  const language = locale === "cs" ? "cs" : "en";
  const slugKey = slug.join("/");
  if ((locale !== "en" && locale !== "cs") || !pages.includes(slugKey)) return {};
  const pageTitle = titles[language][slugKey] ?? titles[language][""];
  const path = `${language}/${slug.length ? `${slug.join("/")}/` : ""}`;
  const translatedPath = `${language === "en" ? "cs" : "en"}/${slug.length ? `${slug.join("/")}/` : ""}`;
  const alternates = { canonical: path, languages: { en: language === "en" ? path : translatedPath, cs: language === "cs" ? path : translatedPath } };
  const base = process.env.NEXT_PUBLIC_SITE_URL ? new URL(`${process.env.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, "")}/`) : undefined;
  return {
    title: pageTitle,
    alternates: base ? alternates : undefined,
    openGraph: { title: pageTitle, url: base ? new URL(path, base) : undefined },
  };
}

export default async function LocalePage({ params }: { params: Promise<{ locale: string; slug?: string[] }> }) {
  const { locale, slug = [] } = await params;
  if ((locale !== "en" && locale !== "cs") || !pages.includes(slug.join("/"))) notFound();
  return <Site locale={locale} slug={slug} />;
}
