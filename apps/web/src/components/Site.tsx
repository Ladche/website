"use client";

import katex from "katex";
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { renderSafeMarkdown, type DataExport, type ImportConflictSummary, type StoreName } from "@site/core";
import { syncThemeFromStorage, nextProfile, useMode, useProfile, type Profile } from "./theme";
import { WoodlandThemeControl } from "./ThemeControls";
import { siteFeatures } from "@/config/visibility.mjs";
import { portfolio } from "@/content/portfolio";
import { CvPage } from "./CvPage";
import { AnkiTool } from "./tools/AnkiTool";
import { LoyaltyTool } from "./tools/LoyaltyTool";
import { PomodoroTool } from "./tools/PomodoroTool";
import { QRTool } from "./tools/QRTool";
import { ScratchpadTool } from "./tools/ScratchpadTool";
import { ShoppingTool } from "./tools/ShoppingTool";

let hasNavigated = false;

type Locale = "en" | "cs";
type PageKey =
  | ""
  | "about"
  | "cv"
  | "projects"
  | "resources"
  | "contact"
  | "tools"
  | "tools/qr"
  | "tools/loyalty"
  | "tools/pomodoro"
  | "tools/lists"
  | "tools/anki"
  | "tools/scratchpad"
  | "privacy";

const copy = {
  en: {
    homeLabel: "Home",
    nav: [["", "Home"], ["about", "About"], ["projects", "Projects"], ["resources", "Resources"], ["tools", "Tools"], ["contact", "Contact"]] as [PageKey, string][],
    explore: "Open tools",
    projects: "Projects",
    resources: "Resources",
    resourceText: "Add only learning resources and documents you own or are authorized to publish. No private study material is included by default.",
    contact: "Contact",
    contactText: "Contact details have not been provided.",
    tools: "Tools for everyday work",
    privacy: "Privacy & local data",
    mode: "Appearance",
    dark: "Dark",
    light: "Light",
    profile: "Color profile",
    save: "Preferences are saved on this device",
  },
  cs: {
    homeLabel: "Domů",
    nav: [["", "Domů"], ["about", "O mně"], ["projects", "Projekty"], ["resources", "Zdroje"], ["tools", "Nástroje"], ["contact", "Kontakt"]] as [PageKey, string][],
    explore: "Otevřít nástroje",
    projects: "Projekty",
    resources: "Zdroje",
    resourceText: "Přidávejte pouze studijní zdroje a dokumenty, které vlastníte nebo smíte zveřejnit. Soukromé studijní materiály nejsou ve výchozím stavu zahrnuty.",
    contact: "Kontakt",
    contactText: "Kontaktní údaje nebyly zadány.",
    tools: "Nástroje pro každý den",
    privacy: "Soukromí a místní data",
    mode: "Vzhled",
    dark: "Tmavý",
    light: "Světlý",
    profile: "Barevný profil",
    save: "Nastavení se ukládá na tomto zařízení",
  },
} satisfies Record<Locale, Record<string, string | [PageKey, string][]>>;

const tools = {
  en: [
    ["tools/qr", "QR codes", "PNG/SVG QR codes for links, Wi-Fi or text."],
    ["tools/loyalty", "Loyalty cards", "Store barcodes and QR passes in your browser."],
    ["tools/pomodoro", "Pomodoro timer", "Focus and break timer with session history."],
    ["tools/lists", "Shopping & bills", "Lists, unit-price comparator, and bill splitting."],
    ["tools/anki", "Anki flashcards", "Notes or PDF to .apkg and TSV flashcards."],
    ["tools/scratchpad", "Notes (Markdown / TeX)", "Markdown notes with KaTeX math preview."],
  ] as [PageKey, string, string][],
  cs: [
    ["tools/qr", "QR kódy", "PNG/SVG QR kódy pro odkaz, Wi-Fi nebo text."],
    ["tools/loyalty", "Věrnostní karty", "Čárové a QR kódy z obchodů vždy po ruce."],
    ["tools/pomodoro", "Pomodoro", "Časovač pro bloky soustředění a pauzy."],
    ["tools/lists", "Nákupy a účty", "Nákupní seznamy, srovnání cen a rozpočítání účtu."],
    ["tools/anki", "Anki kartičky", "Kartičky z poznámek nebo PDF do .apkg a TSV."],
    ["tools/scratchpad", "Poznámky (Markdown / TeX)", "Poznámky v Markdownu s KaTeX matematikou."],
  ] as [PageKey, string, string][],
};

const pageTitles: Record<Locale, Partial<Record<PageKey, string>>> = {
  en: {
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

export function Site({ locale, slug }: { locale: Locale; slug: string[] }) {
  const t = copy[locale];
  const page = slug.join("/") as PageKey;
  const title = pageTitles[locale][page];
  const suffix = slug.length ? `/${slug.join("/")}/` : "/";
  const [mode, changeMode] = useMode();
  const [profile, changeProfile] = useProfile();
  const [menuOpen, setMenuOpen] = useState(false);
  const cz = locale === "cs";
  const profileNames: Record<Profile, string> = cz
    ? { lavender: "Levandule", forest: "Les", amber: "Jantar" }
    : { lavender: "Lavender", forest: "Forest", amber: "Amber" };
  const nextModeName = mode === "dark" ? (t.light as string) : (t.dark as string);
  const currentModeName = mode === "dark" ? (t.dark as string) : (t.light as string);
  const upcomingProfile = nextProfile(profile);
  const modeLabel = cz
    ? `${t.mode as string}: ${currentModeName} (přepnout na ${nextModeName})`
    : `${t.mode as string}: ${currentModeName} (switch to ${nextModeName})`;
  const profileLabel = cz
    ? `${t.profile as string}: ${profileNames[profile]} (přepnout na ${profileNames[upcomingProfile]})`
    : `${t.profile as string}: ${profileNames[profile]} (switch to ${profileNames[upcomingProfile]})`;

  useLayoutEffect(() => {
    // React reconciles the localized <html> and removes attributes set by the initial inline script.
    syncThemeFromStorage();
  }, [locale]);

  useEffect(() => {
    // After client-side navigation (not the first load), move focus to the new content so keyboard and screen-reader users land on it.
    if (hasNavigated) document.getElementById("main")?.focus({ preventScroll: true });
    hasNavigated = true;
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    const timer = window.setTimeout(() => {
      void navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => undefined);
    }, 900);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <main className="site-shell">
      <a className="skip-link" href="#main">{locale === "en" ? "Skip to content" : "Přeskočit na obsah"}</a>
      <header className="topbar">
        <Link className="brand" href={`/${locale}/`} aria-label={t.homeLabel as string} title={t.homeLabel as string}>
          <svg
            aria-hidden="true"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 10.5 12 3l9 7.5" />
            <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
          </svg>
        </Link>
        <button type="button" className="menu-button" aria-expanded={menuOpen} aria-controls="site-nav" onClick={() => setMenuOpen((open) => !open)}>
          <span aria-hidden="true" className="menu-icon">{menuOpen ? "✕" : "☰"}</span>Menu
        </button>
        <div className="toolbar">
          <WoodlandThemeControl
            mode={mode}
            profile={profile}
            groupLabel={cz ? "Vzhled a barevný motiv" : "Appearance and theme"}
            modeLabel={modeLabel}
            profileLabel={profileLabel}
            onToggleMode={() => changeMode(mode === "dark" ? "light" : "dark")}
            onCycleProfile={() => changeProfile(upcomingProfile)}
          />
          <div className="locale-toggle" role="group" aria-label={cz ? "Jazyk" : "Language"}>
            <Link href={`/en${suffix}`} hrefLang="en" lang="en" title="English" aria-current={locale === "en" ? "true" : undefined}>EN</Link>
            <span aria-hidden="true">|</span>
            <Link href={`/cs${suffix}`} hrefLang="cs" lang="cs" title="Čeština" aria-current={locale === "cs" ? "true" : undefined}>CZ</Link>
          </div>
        </div>
        <nav id="site-nav" className="nav-links" data-open={menuOpen} aria-label={cz ? "Hlavní navigace" : "Main navigation"}>
          {(t.nav as [PageKey, string][])
            .filter(([path]) => path !== "resources" || siteFeatures.resources)
            .map(([path, label]) => (
              <Link key={path || "home"} href={`/${locale}${path ? `/${path}/` : "/"}`} aria-current={path === page ? "page" : undefined} onClick={() => setMenuOpen(false)}>
                {label}
              </Link>
            ))}
        </nav>
      </header>
      <div id="main" tabIndex={-1}>
        {page === "" && <HomeContent locale={locale} />}
        {page === "about" && <AboutPage locale={locale} />}
        {page === "cv" && <CvPage locale={locale} />}
        {page === "projects" && <Projects locale={locale} />}
        {page === "resources" && siteFeatures.resources && <ResourcesPage locale={locale} />}
        {page === "contact" && <ContactPage title={title!} intro={t.contactText as string} locale={locale} />}
        {page === "tools" && <ToolsOverview locale={locale} />}
        {page === "tools/qr" && <QRTool locale={locale} />}
        {page === "tools/loyalty" && <LoyaltyTool locale={locale} />}
        {page === "tools/pomodoro" && <PomodoroTool locale={locale} />}
        {page === "tools/lists" && <ShoppingTool locale={locale} />}
        {page === "tools/anki" && <AnkiTool locale={locale} />}
        {page === "tools/scratchpad" && <ScratchpadTool locale={locale} />}
        {page === "privacy" && <PrivacyPage locale={locale} />}
      </div>
      <footer className="site-footer">
        <div className="row">
          <Link href={`/${locale}/cv/`}>{cz ? "CV (PDF)" : "CV (PDF)"}</Link>
          <Link href={`/${locale}/privacy/`}>{t.privacy as string}</Link>
        </div>
      </footer>
    </main>
  );
}

function HomeContent({ locale }: { locale: Locale }) {
  const t = copy[locale];
  const cs = locale === "cs";
  const ownerName = portfolio.fullName.trim();
  const headline = portfolio.headline[locale].trim();
  const featuredProjects = portfolio.projects[locale];

  return (
    <>
      {ownerName && (
        <section className="hero">
          <h1>{ownerName}</h1>
          {headline && <p className="lede">{headline}</p>}
          <div className="actions">
            <Link className="button" href={`/${locale}/projects/`}>{cs ? "Prohlédnout projekty" : "View projects"}</Link>
            <Link className="button secondary" href={`/${locale}/tools/`}>{t.explore as string}</Link>
          </div>
        </section>
      )}
      <ToolsOverview locale={locale} compact isHomePrimary={!ownerName} />
      <section className="section">
        <h2>{t.projects as string}</h2>
        <div className="grid">
          {featuredProjects.map((project) => {
            const safeHref = project.href ? safeContactLink(project.href) : null;
            return (
              <article className="card stack" key={project.title}>
                <h3>{project.title}</h3>
                {project.context && <small className="muted">{project.context}</small>}
                <p>{project.description}</p>
                {project.technologies.length > 0 && <small className="muted">{project.technologies.join(" · ")}</small>}
                {safeHref ? (
                  <a href={safeHref} target="_blank" rel="noopener noreferrer">
                    {project.hrefLabel ?? (cs ? "Otevřít projekt" : "Open project")}
                  </a>
                ) : (
                  <Link href={`/${locale}/projects/`}>{cs ? "Detail v projektech" : "Details in projects"}</Link>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}

function Projects({ locale }: { locale: Locale }) {
  const cs = locale === "cs";
  const all = portfolio.projects[locale];
  const [selectedTech, setSelectedTech] = useState("ALL");
  const allTechs = useMemo(
    () => [...new Set(all.flatMap((p) => p.technologies).filter(Boolean))],
    [all],
  );
  const visible = selectedTech === "ALL" ? all : all.filter((p) => p.technologies.includes(selectedTech));

  return (
    <section className="page-heading">
      <h1>{pageTitles[locale].projects}</h1>
      {allTechs.length > 0 && (
        <div className="row section" role="group" aria-label={cs ? "Filtrovat podle technologie" : "Filter by technology"}>
          <button type="button" className={selectedTech === "ALL" ? "primary" : "secondary"} onClick={() => setSelectedTech("ALL")}>
            {cs ? "Vše" : "All"}
          </button>
          {allTechs.map((tech) => (
            <button key={tech} type="button" className={selectedTech === tech ? "primary" : "secondary"} onClick={() => setSelectedTech(tech)}>
              {tech}
            </button>
          ))}
        </div>
      )}
      <div className="grid section">
        {visible.map((project) => {
          const safeHref = project.href ? safeContactLink(project.href) : null;
          return (
            <article className="card stack" key={project.title}>
              {project.image && <img className="project-thumb" src={project.image} alt={project.imageAlt || project.title} />}
              <h2>{project.title}</h2>
              {project.context && <small className="muted">{project.context}</small>}
              {project.bullets && project.bullets.length > 0 ? (
                <ul>
                  {project.bullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              ) : (
                <p>{project.description}</p>
              )}
              {project.technologies.length > 0 && <small className="muted">{project.technologies.join(" · ")}</small>}
              {safeHref && (
                <a href={safeHref} target="_blank" rel="noopener noreferrer">
                  {project.hrefLabel ?? (cs ? "Otevřít projekt" : "Open project")}
                </a>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function safeContactLink(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}

function ContactPage({ title, intro, locale }: { title: string; intro: string; locale: Locale }) {
  const cs = locale === "cs";
  const items = [
    portfolio.contact.location[locale] ? { label: cs ? "Místo" : "Location", value: portfolio.contact.location[locale], href: null } : null,
    portfolio.contact.email ? { label: "E-mail", value: portfolio.contact.email, href: `mailto:${portfolio.contact.email}` } : null,
    safeContactLink(portfolio.contact.github) ? { label: "GitHub", value: portfolio.contact.github, href: safeContactLink(portfolio.contact.github) } : null,
    safeContactLink(portfolio.contact.linkedin) ? { label: "LinkedIn", value: portfolio.contact.linkedin, href: safeContactLink(portfolio.contact.linkedin) } : null,
    safeContactLink(portfolio.contact.website) ? { label: cs ? "Web" : "Website", value: portfolio.contact.website, href: safeContactLink(portfolio.contact.website) } : null,
  ].filter((entry): entry is { label: string; value: string; href: string | null } => Boolean(entry));

  return (
    <section className="page-heading prose">
      <h1>{title}</h1>
      {items.length === 0 && <p className="lede">{intro}</p>}
      {items.length > 0 ? (
        <ul className="card stack" style={{ listStyle: "none" }}>
          {items.map((item) => (
            <li key={item.label}>
              <strong>{item.label}:</strong>{" "}
              {item.href ? <a href={item.href}>{item.value}</a> : item.value}
            </li>
          ))}
        </ul>
      ) : (
        <p>{cs ? "Kontaktní údaje nejsou nastaveny." : "Contact details are not configured."}</p>
      )}
    </section>
  );
}

function AboutPage({ locale }: { locale: Locale }) {
  const cs = locale === "cs";
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const pdfHref = `${base}/cv/Ladislav-Vavra-CV-${locale}.pdf`;
  const experience = portfolio.experienceEntries[locale];
  const education = portfolio.educationEntries[locale];
  const skillGroups = portfolio.skillGroups[locale];
  const featuredActivities = portfolio.featuredActivities[locale];
  const achievements = portfolio.achievements[locale];
  const languages = portfolio.languages[locale];
  const volunteering = portfolio.volunteering[locale];
  const interests = portfolio.interests[locale];

  return (
    <section className="page-heading">
      <h1>{pageTitles[locale].about}</h1>
      <p className="lede">{portfolio.biography[locale]}</p>
      <div className="row">
        <a className="button" href={pdfHref} download={`Ladislav-Vavra-CV-${locale.toUpperCase()}.pdf`}>
          {cs ? "Stáhnout CV (PDF)" : "Download CV (PDF)"}
        </a>
        <Link className="button secondary" href={`/${locale}/cv/`}>
          {cs ? "Zobrazit / vytisknout CV" : "View / print CV"}
        </Link>
      </div>

      <div className="grid section">
        <article className="card stack">
          <h2>{cs ? "Praxe" : "Experience"}</h2>
          {experience.map((item) => (
            <div key={`${item.role}-${item.period}`}>
              <strong>{item.role} · {item.company}</strong>
              <p style={{ margin: ".1rem 0 .25rem" }}><small>{item.period}</small></p>
              <ul style={{ margin: 0, paddingLeft: "1.15rem" }}>
                {item.bullets.map((b) => <li key={b}>{b}</li>)}
              </ul>
            </div>
          ))}
        </article>

        <article className="card stack">
          <h2>{cs ? "Vzdělání" : "Education"}</h2>
          {education.map((item) => (
            <div key={item.institution}>
              <strong>{item.institution}</strong>
              <p style={{ margin: ".1rem 0 .2rem" }}><small>{item.program} · {item.period}</small></p>
              {item.notes.length > 0 && (
                <ul style={{ margin: 0, paddingLeft: "1.15rem" }}>
                  {item.notes.map((n) => <li key={n}>{n}</li>)}
                </ul>
              )}
            </div>
          ))}
        </article>

        <article className="card stack">
          <h2>{cs ? "Technické dovednosti" : "Technical skills"}</h2>
          <ul style={{ margin: 0, paddingLeft: "1.15rem" }}>
            {skillGroups.map((group) => (
              <li key={group.label}>
                <strong>{group.label}:</strong> {group.items}
              </li>
            ))}
          </ul>
          <h3 style={{ margin: ".4rem 0 .1rem" }}>{cs ? "Jazyky" : "Languages"}</h3>
          <ul style={{ margin: 0, paddingLeft: "1.15rem" }}>
            {languages.map((lang) => <li key={lang}>{lang}</li>)}
          </ul>
        </article>

        <article className="card stack">
          <h2>{cs ? "Ocenění a aktivity" : "Achievements & activities"}</h2>
          {featuredActivities.map((item) => (
            <div key={item.title}>
              <strong>{item.title}</strong>
              <p style={{ margin: ".1rem 0 .25rem" }}><small>{item.organization} · {item.period}</small></p>
              <p style={{ margin: 0 }}>{item.description}</p>
            </div>
          ))}
          <ul style={{ margin: 0, paddingLeft: "1.15rem" }}>
            {achievements.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </article>

        <article className="card stack">
          <h2>{cs ? "Dobrovolnictví" : "Volunteering"}</h2>
          <ul style={{ margin: 0, paddingLeft: "1.15rem" }}>
            {volunteering.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </article>

        <article className="card stack">
          <h2>{cs ? "Záliby" : "Interests"}</h2>
          <ul style={{ margin: 0, paddingLeft: "1.15rem" }}>
            {interests.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </article>
      </div>
    </section>
  );
}

function renderResourceKaTeX(tex: string, displayMode: boolean): string {
  return katex.renderToString(tex, { displayMode, throwOnError: false, trust: false, strict: "ignore" });
}

function ResourcesPage({ locale }: { locale: Locale }) {
  const cs = locale === "cs";
  const [query, setQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState<"all" | "markdown" | "tex" | "pdf">("all");
  const visible = portfolio.resources.filter((item) => {
    const matchesFormat = formatFilter === "all" || item.format === formatFilter;
    const matchesQuery = `${item.title} ${item.subject} ${item.format} ${item.summary ?? ""}`.toLowerCase().includes(query.toLowerCase());
    return matchesFormat && matchesQuery;
  });

  return (
    <section className="page-heading">
      <p className="eyebrow">{cs ? "Veřejné studijní materiály" : "Public learning material"}</p>
      <h1>{pageTitles[locale].resources}</h1>
      <p className="lede">{cs ? "Přidávejte pouze materiály, které vlastníte nebo smíte zveřejnit. Soukromé soubory zde nejsou." : "Add only learning resources you own or are authorized to publish. Private files are not included."}</p>
      <p className="muted">{cs ? "Veřejné materiály upravte v apps/web/src/content/portfolio.ts." : "Edit public entries in apps/web/src/content/portfolio.ts."}</p>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="resource-search">{cs ? "Hledat podle názvu, předmětu nebo formátu" : "Search by title, subject or format"}</label>
          <input id="resource-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="resource-format">{cs ? "Formát" : "Format"}</label>
          <select id="resource-format" value={formatFilter} onChange={(event) => setFormatFilter(event.target.value as typeof formatFilter)}>
            <option value="all">{cs ? "Všechny" : "All"}</option>
            <option value="markdown">Markdown</option>
            <option value="tex">TeX</option>
            <option value="pdf">PDF</option>
          </select>
        </div>
      </div>
      <div className="grid section">
        {visible.map((item) => (
          <article className="card stack" key={`${item.title}-${item.href ?? "inline"}`}>
            <h2>{item.title}</h2>
            <p style={{ margin: 0 }}>{item.subject} · {item.format.toUpperCase()}</p>
            {item.summary && <p style={{ margin: 0 }}>{item.summary}</p>}
            {item.content && (
              <details>
                <summary>{cs ? "Zobrazit poznámky" : "Read notes"}</summary>
                <div className="preview math-preview md-rendered" dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(item.content, renderResourceKaTeX) }} />
              </details>
            )}
            {item.href && <Link href={item.href}>{cs ? "Otevřít zdroj" : "Open resource"}</Link>}
          </article>
        ))}
      </div>
      {visible.length === 0 && <p className="notice">{cs ? "Zatím nejsou přidány žádné veřejné zdroje." : "No public resources have been added yet."}</p>}
    </section>
  );
}

function ToolsOverview({ locale, compact = false, isHomePrimary = false }: { locale: Locale; compact?: boolean; isHomePrimary?: boolean }) {
  const t = copy[locale];
  const useH1 = !compact || isHomePrimary;
  const headingText = isHomePrimary ? (t.tools as string) : compact ? (t.tools as string) : pageTitles[locale].tools;
  return (
    <section className={isHomePrimary ? "page-heading" : compact ? "section" : "section page-heading"}>
      {useH1 ? <h1>{headingText}</h1> : <h2>{headingText}</h2>}
      <div className="grid">
        {tools[locale].map(([path, title, text]) => (
          <Card key={path} href={`/${locale}/${path}/`} title={title} text={text} headingLevel={useH1 ? "h2" : "h3"} />
        ))}
      </div>
    </section>
  );
}

function Card({ title, text, href, headingLevel = "h3" }: { title: string; text: string; href?: string; headingLevel?: "h2" | "h3" }) {
  const body = (
    <article className="card">
      {headingLevel === "h2" ? <h2>{title}</h2> : <h3>{title}</h3>}
      <p>{text}</p>
    </article>
  );
  return href ? <Link href={href} style={{ textDecoration: "none", color: "inherit" }}>{body}</Link> : body;
}

const STORE_LABELS: Record<StoreName, { en: string; cs: string }> = {
  loyaltyCards: { en: "Loyalty cards", cs: "Věrnostní karty" },
  shoppingLists: { en: "Shopping lists", cs: "Nákupní seznamy" },
  pomodoroSessions: { en: "Pomodoro history", cs: "Historie Pomodora" },
  ankiDrafts: { en: "Anki drafts", cs: "Koncepty Anki" },
  scratchpadNotes: { en: "Scratchpad notes", cs: "Poznámky ze zápisníku" },
};

function PrivacyPage({ locale }: { locale: Locale }) {
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [importKey, setImportKey] = useState(0);
  const [pendingImport, setPendingImport] = useState<{
    data: DataExport;
    preview: Record<StoreName, ImportConflictSummary>;
    confirmReplace: boolean;
  } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const english = locale === "en";

  async function exportData() {
    try {
      const { exportGuestData } = await import("@site/core");
      const data = await exportGuestData();
      downloadFile(JSON.stringify(data, null, 2), "guest-data.json", "application/json");
      setIsError(false);
      setMessage(english ? "Export downloaded." : "Export byl stažen.");
    } catch (error) {
      setIsError(true);
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  async function readBackup(file: File | undefined) {
    setImportKey((key) => key + 1);
    if (!file) return;
    try {
      const { parseGuestImport, previewImportConflicts } = await import("@site/core");
      const data = parseGuestImport(await file.text());
      const preview = await previewImportConflicts(data);
      setPendingImport({ data, preview, confirmReplace: false });
      setConfirmClear(false);
      setIsError(false);
      setMessage("");
    } catch (error) {
      setIsError(true);
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  function cancelImport() {
    flushSync(() => setPendingImport(null));
    document.getElementById("privacy-import")?.focus();
  }

  async function applyImport(mode: "merge" | "replace") {
    if (!pendingImport) return;
    try {
      const { importGuestData } = await import("@site/core");
      await importGuestData(pendingImport.data, mode);
      setPendingImport(null);
      setIsError(false);
      setMessage(
        english
          ? `Backup imported (${mode === "merge" ? "merged" : "replaced"}).`
          : `Záloha byla importována (${mode === "merge" ? "sloučeno" : "nahrazeno"}).`,
      );
      statusRef.current?.focus();
    } catch (error) {
      setIsError(true);
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  async function confirmClearData() {
    try {
      const { clearGuestData } = await import("@site/core");
      await clearGuestData();
      setConfirmClear(false);
      setPendingImport(null);
      setIsError(false);
      setMessage(english ? "Local data deleted." : "Místní data byla smazána.");
      statusRef.current?.focus();
    } catch (error) {
      setIsError(true);
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <section className="page-heading prose">
      <p className="eyebrow">{english ? "Your browser, your data" : "Váš prohlížeč, vaše data"}</p>
      <h1>{english ? "Privacy and local data" : "Soukromí a místní data"}</h1>
      <p className="lede">
        {english
          ? "Tools store data locally in this browser. Export a JSON backup before clearing site data."
          : "Nástroje ukládají data lokálně v prohlížeči. Před vymazáním dat si exportujte zálohu v JSON."}
      </p>
      <div className="stack">
        <button type="button" className="secondary" onClick={() => void exportData()}>
          {english ? "Export all local data" : "Exportovat všechna místní data"}
        </button>
        <label className="field">
          {english ? "Import a JSON backup (choose merge or replace)" : "Importovat JSON zálohu (zvolte sloučení nebo nahrazení)"}
          <input
            key={importKey}
            id="privacy-import"
            type="file"
            accept="application/json,.json"
            onChange={(event) => void readBackup(event.target.files?.[0])}
          />
        </label>

        {pendingImport && (
          <div className="ls-confirm" role="group" aria-label={english ? "Import confirmation" : "Potvrzení importu"}>
            <p style={{ margin: 0 }}>
              <strong>{english ? "Import preview:" : "Náhled importu:"}</strong>
            </p>
            <ul style={{ margin: 0, paddingLeft: "1.2rem" }}>
              {(Object.entries(pendingImport.preview) as [StoreName, ImportConflictSummary][]).map(([store, counts]) => (
                <li key={store}>
                  {STORE_LABELS[store][english ? "en" : "cs"]}: {counts.incoming}{" "}
                  {english ? "incoming" : "příchozích"}, {counts.conflicts} {english ? "conflicts" : "konfliktů"}
                </li>
              ))}
            </ul>
            {pendingImport.confirmReplace ? (
              <>
                <p className="error" style={{ margin: 0 }}>
                  {english
                    ? "Replace permanently deletes all current guest records before importing. Continue?"
                    : "Nahrazení trvale smaže všechna současná data hosta před importem. Pokračovat?"}
                </p>
                <div className="row">
                  <button type="button" className="primary" onClick={() => void applyImport("replace")}>
                    {english ? "Yes, replace" : "Ano, nahradit"}
                  </button>
                  <button type="button" className="secondary" autoFocus onClick={cancelImport}>
                    {english ? "Cancel" : "Zrušit"}
                  </button>
                </div>
              </>
            ) : (
              <div className="row">
                <button type="button" className="primary" onClick={() => void applyImport("merge")}>
                  {english ? "Merge (keep existing)" : "Sloučit (ponechat stávající)"}
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setPendingImport({ ...pendingImport, confirmReplace: true })}
                >
                  {english ? "Replace all" : "Nahradit vše"}
                </button>
                <button type="button" className="secondary" onClick={cancelImport}>
                  {english ? "Cancel" : "Zrušit"}
                </button>
              </div>
            )}
          </div>
        )}

        {!confirmClear && (
          <button type="button" id="privacy-clear-btn" className="secondary" onClick={() => setConfirmClear(true)}>
            {english ? "Delete all local data" : "Smazat všechna místní data"}
          </button>
        )}

        {confirmClear && (
          <div className="ls-confirm" role="group" aria-label={english ? "Confirm data deletion" : "Potvrzení smazání dat"}>
            <p className="error" style={{ margin: 0 }}>
              {english
                ? "Permanently delete all guest data stored in this browser?"
                : "Trvale smazat všechna data hosta uložená v tomto prohlížeči?"}
            </p>
            <div className="row">
              <button type="button" className="primary" onClick={() => void confirmClearData()}>
                {english ? "Yes, delete all" : "Ano, smazat vše"}
              </button>
              <button
                type="button"
                className="secondary"
                autoFocus
                onClick={() => {
                  flushSync(() => setConfirmClear(false));
                  document.getElementById("privacy-clear-btn")?.focus();
                }}
              >
                {english ? "Cancel" : "Zrušit"}
              </button>
            </div>
          </div>
        )}

        <p ref={statusRef} tabIndex={-1} role="status" aria-live="polite" className={isError ? "error" : "muted"}>
          {message}
        </p>
      </div>
    </section>
  );
}

function downloadFile(text: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function PageHeading({ locale, title, subtitle, children }: { locale: "en" | "cs"; title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <section className="page-heading">
      <p className="eyebrow">{locale === "cs" ? "Nástroj" : "Tool"}</p>
      <h1>{title}</h1>
      {subtitle && <p className="lede">{subtitle}</p>}
      {children}
    </section>
  );
}
