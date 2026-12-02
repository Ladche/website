"use client";

import Link from "next/link";
import { portfolio } from "@/content/portfolio";

type Locale = "en" | "cs";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

function safeExternalUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}

export function CvPage({ locale }: { locale: Locale }) {
  const cs = locale === "cs";
  const pdfHref = `${base}/cv/Ladislav-Vavra-CV-${locale}.pdf`;
  const pdfDownloadName = `Ladislav-Vavra-CV-${locale.toUpperCase()}.pdf`;

  const contactEntries = [
    portfolio.contact.location[locale]
      ? { label: cs ? "Místo" : "Location", value: portfolio.contact.location[locale], href: null }
      : null,
    portfolio.contact.email
      ? { label: "E-mail", value: portfolio.contact.email, href: `mailto:${portfolio.contact.email}` }
      : null,
    safeExternalUrl(portfolio.contact.github)
      ? { label: "GitHub", value: portfolio.contact.github, href: safeExternalUrl(portfolio.contact.github) }
      : null,
    safeExternalUrl(portfolio.contact.linkedin)
      ? { label: "LinkedIn", value: portfolio.contact.linkedin, href: safeExternalUrl(portfolio.contact.linkedin) }
      : null,
    safeExternalUrl(portfolio.contact.website)
      ? { label: cs ? "Web" : "Website", value: portfolio.contact.website, href: safeExternalUrl(portfolio.contact.website) }
      : null,
  ].filter((entry): entry is { label: string; value: string; href: string | null } => Boolean(entry));

  const education = portfolio.educationEntries[locale];
  const experience = portfolio.experienceEntries[locale];
  const projects = portfolio.projects[locale];
  const skillGroups = portfolio.skillGroups[locale];
  const featuredActivities = portfolio.featuredActivities[locale];
  const achievements = portfolio.achievements[locale];
  const languages = portfolio.languages[locale];

  return (
    <section className="cv-page">
      <div className="page-heading no-print">
        <h1>{cs ? "Životopis (CV)" : "Curriculum Vitae"}</h1>
        <div className="row">
          <a className="button" href={pdfHref} download={pdfDownloadName}>
            {cs ? "Stáhnout PDF" : "Download PDF"}
          </a>
          <button type="button" className="secondary" onClick={() => window.print()}>
            {cs ? "Vytisknout / Uložit jako PDF" : "Print / Save as PDF"}
          </button>
          <Link className="button secondary" href={`/${locale}/about/`}>
            {cs ? "Zpět na O mně" : "Back to About"}
          </Link>
        </div>
      </div>

      <article className="card cv-sheet" aria-label={cs ? "Náhled životopisu pro tisk" : "Printable CV sheet"}>
        <header className="cv-header">
          <div>
            <h2 className="cv-name">{portfolio.fullName}</h2>
            <p className="cv-headline">{portfolio.headline[locale]}</p>
          </div>
          {contactEntries.length > 0 && (
            <ul className="cv-contact">
              {contactEntries.map((entry) => (
                <li key={entry.label}>
                  {entry.href ? <a href={entry.href}>{entry.value}</a> : <span>{entry.value}</span>}
                </li>
              ))}
            </ul>
          )}
        </header>

        <section className="cv-section">
          <h3>{cs ? "Vzdělání" : "Education"}</h3>
          <div className="cv-entries">
            {education.map((entry) => (
              <div className="cv-entry" key={entry.institution}>
                <div className="cv-entry-head">
                  <strong>{entry.institution}</strong>
                  <span className="cv-period">{entry.period}</span>
                </div>
                <p className="cv-sub">{entry.program}</p>
                {entry.notes.length > 0 && (
                  <ul>
                    {entry.notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="cv-section">
          <h3>{cs ? "Praxe" : "Experience"}</h3>
          <div className="cv-entries">
            {experience.map((entry) => (
              <div className="cv-entry" key={`${entry.role}-${entry.period}`}>
                <div className="cv-entry-head">
                  <strong>
                    {entry.role} · {entry.company}
                  </strong>
                  <span className="cv-period">{entry.period}</span>
                </div>
                <ul>
                  {entry.bullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="cv-section">
          <h3>{cs ? "Projekty a hackathony" : "Academic Projects & Hackathons"}</h3>
          <div className="cv-entries">
            {projects.map((project) => {
              const external = project.href ? safeExternalUrl(project.href) : null;
              return (
                <div className="cv-entry" key={project.title}>
                  <div className="cv-entry-head">
                    <strong>{project.title}</strong>
                    {project.technologies.length > 0 && (
                      <span className="cv-period">{project.technologies.join(", ")}</span>
                    )}
                  </div>
                  {(project.context || external) && (
                    <p className="cv-sub">
                      {project.context}
                      {project.context && external ? " · " : ""}
                      {external && (
                        <a href={external} target="_blank" rel="noopener noreferrer">
                          {external.replace(/^https?:\/\//, "")}
                        </a>
                      )}
                    </p>
                  )}
                  {project.bullets && project.bullets.length > 0 ? (
                    <ul>
                      {project.bullets.map((bullet) => (
                        <li key={bullet}>{bullet}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="cv-desc">{project.description}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="cv-section">
          <h3>{cs ? "Technické dovednosti" : "Technical Skills"}</h3>
          <ul className="cv-skill-list">
            {skillGroups.map((group) => (
              <li key={group.label}>
                <strong>{group.label}:</strong> {group.items}
              </li>
            ))}
          </ul>
        </section>

        <section className="cv-section">
          <h3>{cs ? "Ocenění a aktivity" : "Selected Achievements & Activities"}</h3>
          {featuredActivities.length > 0 && (
            <div className="cv-entries">
              {featuredActivities.map((item) => (
                <div className="cv-entry" key={item.title}>
                  <div className="cv-entry-head">
                    <strong>{item.title}</strong>
                    <span className="cv-period">{item.period}</span>
                  </div>
                  <p className="cv-sub">{item.organization}</p>
                  <p className="cv-desc">{item.description}</p>
                </div>
              ))}
            </div>
          )}
          <ul>
            {achievements.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="cv-section">
          <h3>{cs ? "Jazyky" : "Languages"}</h3>
          <ul className="cv-skill-list">
            {languages.map((lang) => (
              <li key={lang}>{lang}</li>
            ))}
          </ul>
        </section>
      </article>
    </section>
  );
}
