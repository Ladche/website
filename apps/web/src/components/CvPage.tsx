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

function ContactIcon({ kind }: { kind: "email" | "location" | "link" }) {
  if (kind === "email") {
    return (
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="4" width="20" height="16" rx="2" />
        <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
      </svg>
    );
  }
  if (kind === "location") {
    return (
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
        <circle cx="12" cy="10" r="3" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

export function CvPage({ locale }: { locale: Locale }) {
  const cs = locale === "cs";
  const pdfHref = `${base}/cv/Ladislav-Vavra-CV-${locale}.pdf`;
  const pdfDownloadName = `Ladislav-Vavra-CV-${locale.toUpperCase()}.pdf`;

  type ContactEntry = { label: string; kind: "email" | "location" | "link"; value: string; href: string | null };
  const rawContactEntries: (ContactEntry | null)[] = [
    portfolio.contact.email
      ? { label: "E-mail", kind: "email", value: portfolio.contact.email, href: `mailto:${portfolio.contact.email}` }
      : null,
    portfolio.contact.location[locale]
      ? { label: cs ? "Místo" : "Location", kind: "location", value: portfolio.contact.location[locale], href: null }
      : null,
    safeExternalUrl(portfolio.contact.github)
      ? { label: "GitHub", kind: "link", value: portfolio.contact.github, href: safeExternalUrl(portfolio.contact.github) }
      : null,
    safeExternalUrl(portfolio.contact.linkedin)
      ? { label: "LinkedIn", kind: "link", value: portfolio.contact.linkedin, href: safeExternalUrl(portfolio.contact.linkedin) }
      : null,
    safeExternalUrl(portfolio.contact.website)
      ? { label: cs ? "Web" : "Website", kind: "link", value: portfolio.contact.website, href: safeExternalUrl(portfolio.contact.website) }
      : null,
  ];
  const contactEntries = rawContactEntries.filter((entry): entry is ContactEntry => Boolean(entry));

  const education = portfolio.educationEntries[locale];
  const experience = portfolio.experienceEntries[locale];
  const projects = portfolio.projects[locale];
  const cvSkills = portfolio.cvSkills[locale];
  const certifications = portfolio.certifications[locale];
  const featuredActivities = portfolio.featuredActivities[locale];
  const achievements = portfolio.achievements[locale];
  const languages = portfolio.languages[locale];
  const volunteering = portfolio.volunteering[locale];
  const interests = portfolio.interests[locale];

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
        <div className="cv-print-frame">
          <div className="cv-print-head" aria-hidden="true">
            <div className="cv-print-spacer" />
          </div>
          <div className="cv-print-body">
            <div className="cv-columns">
              <aside className="cv-sidebar" aria-label={cs ? "Kontakt a dovednosti" : "Contact and skills"}>
                {contactEntries.length > 0 && (
                  <section className="cv-side-section cv-side-contact">
                    <ul className="cv-contact">
                      {contactEntries.map((entry) => (
                        <li key={entry.label}>
                          <ContactIcon kind={entry.kind} />
                          {entry.href ? <a href={entry.href}>{entry.value}</a> : <span>{entry.value}</span>}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                <section className="cv-side-section">
                  <h3>{cs ? "IT dovednosti" : "IT Skills"}</h3>
                  <ul className="cv-side-list">
                    {cvSkills.map((skill) => (
                      <li key={skill}>{skill}</li>
                    ))}
                  </ul>
                </section>

                <section className="cv-side-section">
                  <h3>{cs ? "Jazyky" : "Languages"}</h3>
                  <ul className="cv-side-list">
                    {languages.map((lang) => (
                      <li key={lang}>{lang}</li>
                    ))}
                  </ul>
                </section>

                {certifications.length > 0 && (
                  <section className="cv-side-section">
                    <h3>{cs ? "Certifikáty" : "Certifications"}</h3>
                    <ul className="cv-side-list">
                      {certifications.map((cert) => (
                        <li key={cert}>{cert}</li>
                      ))}
                    </ul>
                  </section>
                )}
              </aside>

              <div className="cv-main">
                <header className="cv-header">
                  <h2 className="cv-name">{portfolio.fullName}</h2>
                  <p className="cv-headline">{portfolio.headline[locale]}</p>
                </header>

                <section className="cv-section">
                  <h3>{cs ? "Pracovní zkušenosti" : "Work Experience"}</h3>
                  <div className="cv-timeline">
                    {experience.map((entry) => (
                      <div className="cv-entry cv-timeline-item" key={`${entry.role}-${entry.period}`}>
                        <span className="cv-timeline-dot" aria-hidden="true" />
                        <div className="cv-entry-head">
                          <strong>{entry.role}</strong>
                          <span className="cv-period">{entry.period}</span>
                        </div>
                        <p className="cv-accent-sub">{entry.company}</p>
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
                  <h3>{cs ? "Vzdělání" : "Education"}</h3>
                  <div className="cv-entries">
                    {education.map((entry) => (
                      <div className="cv-entry" key={entry.institution}>
                        <div className="cv-entry-head">
                          <strong>{entry.program}</strong>
                          <span className="cv-period">{entry.period}</span>
                        </div>
                        <p className="cv-accent-sub">{entry.institution}</p>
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
                  <h3>{cs ? "Akademické projekty a hackathony" : "Academic Projects & Hackathons"}</h3>
                  <div className="cv-entries">
                    {projects.map((project) => {
                      const external = project.href ? safeExternalUrl(project.href) : null;
                      const metaParts = [
                        project.context,
                        project.technologies.length > 0 ? project.technologies.join(", ") : "",
                      ].filter(Boolean);
                      return (
                        <div className="cv-entry" key={project.title}>
                          <div className="cv-entry-head">
                            <strong>{project.title}</strong>
                          </div>
                          {(metaParts.length > 0 || external) && (
                            <p className="cv-accent-sub">
                              {metaParts.join(" | ")}
                              {metaParts.length > 0 && external ? " | " : ""}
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
                  <h3>{cs ? "Ocenění a aktivity" : "Selected Achievements & Activities"}</h3>
                  {featuredActivities.length > 0 && (
                    <div className="cv-entries">
                      {featuredActivities.map((item) => (
                        <div className="cv-entry" key={item.title}>
                          <div className="cv-entry-head">
                            <strong>{item.title}</strong>
                            <span className="cv-period">{item.period}</span>
                          </div>
                          <p className="cv-accent-sub">{item.organization}</p>
                          <p className="cv-desc">{item.description}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  <ul className="cv-achievements">
                    {achievements.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </section>

                <section className="cv-section">
                  <h3>{cs ? "Dobrovolnictví a záliby" : "Volunteering & Interests"}</h3>
                  <div className="cv-extra-grid">
                    <div className="cv-entry">
                      <strong>{cs ? "Dobrovolnictví" : "Volunteering"}</strong>
                      <ul>
                        {volunteering.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="cv-entry">
                      <strong>{cs ? "Záliby" : "Interests"}</strong>
                      <ul>
                        {interests.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </div>
          <div className="cv-print-foot" aria-hidden="true">
            <div className="cv-print-spacer" />
          </div>
        </div>
      </article>
    </section>
  );
}
