export interface PortfolioProject {
  title: string;
  description: string;
  technologies: string[];
  href?: string;
  hrefLabel?: string;
  image?: string;
  imageAlt?: string;
  context?: string;
  bullets?: string[];
}

export interface PortfolioResource {
  title: string;
  subject: string;
  format: "markdown" | "tex" | "pdf";
  href?: string;
  summary?: string;
  content?: string;
}

export interface ExperienceEntry {
  role: string;
  company: string;
  period: string;
  bullets: string[];
}

export interface EducationEntry {
  institution: string;
  program: string;
  period: string;
  notes: string[];
}

export interface SkillGroup {
  label: string;
  items: string;
}

export interface ActivityEntry {
  title: string;
  organization: string;
  period: string;
  description: string;
}

const projects: Record<"en" | "cs", PortfolioProject[]> = {
  en: [
    {
      title: "Application of Linear Programming for Winter Road Maintenance",
      context: "Bachelor's thesis · Charles University (MFF UK)",
      description:
        "Optimization framework in Julia for capacitated winter road-maintenance routing with multiple depots and time windows.",
      bullets: [
        "Built an optimization framework in Julia for capacitated winter road-maintenance routing with multiple depots and time windows.",
        "Implemented a mixed-integer linear programming model with Gurobi, custom branch-and-bound, greedy and local search methods, evolutionary algorithms, and ant colony optimization.",
        "Benchmarked algorithms on road-network datasets and generated instances; ran computational experiments on MetaCentrum.",
      ],
      technologies: ["Julia", "Gurobi", "MILP", "MetaCentrum"],
    },
    {
      title: "PondAI — AI Agents for the Rest of Us (1st place)",
      context: "AI Tinkerers Prague Hackathon",
      description: "First-place team project built at the interdisciplinary AI Agents for the Rest of Us hackathon by AI Tinkerers Prague.",
      technologies: ["AI Agents", "Hackathon"],
      href: "https://github.com/tyrannulet/PondAI",
      hrefLabel: "Open on GitHub",
    },
    {
      title: "CASSINI Hackathon Czech Republic (4th place)",
      context: "Czech national round",
      description: "Team project awarded 4th place in the Czech national round of CASSINI Hackathon.",
      technologies: ["CASSINI", "Hackathon"],
      href: "https://www.cassini.eu/hackathons/czechrepublic",
      hrefLabel: "Open CASSINI website",
    },
  ],
  cs: [
    {
      title: "Aplikace lineárního programování pro zimní údržbu silnic",
      context: "Bakalářská práce · Univerzita Karlova (MFF UK)",
      description:
        "Optimalizační framework v jazyce Julia pro kapacitní plánování zimní údržby silnic s více depy a časovými okny.",
      bullets: [
        "Návrh a implementace optimalizačního frameworku v jazyce Julia pro kapacitní plánování zimní údržby silnic s více depy a časovými okny.",
        "Implementace MILP modelu v Gurobi, vlastního algoritmu branch-and-bound, hladových a lokálních metod, evolučních algoritmů a ant colony optimization.",
        "Srovnání algoritmů na datech silničních sítí i generovaných instancích; výpočetní experimenty na MetaCentru.",
      ],
      technologies: ["Julia", "Gurobi", "MILP", "MetaCentrum"],
    },
    {
      title: "PondAI — AI Agents for the Rest of Us (1. místo)",
      context: "Hackathon AI Tinkerers Prague",
      description: "Vítězný týmový projekt na interdisciplinárním hackathonu AI Agents for the Rest of Us od AI Tinkerers Prague.",
      technologies: ["AI Agents", "Hackathon"],
      href: "https://github.com/tyrannulet/PondAI",
      hrefLabel: "Otevřít na GitHubu",
    },
    {
      title: "CASSINI Hackathon Česká republika (4. místo)",
      context: "České národní kolo",
      description: "Týmový projekt oceněný 4. místem v českém národním kole hackathonu CASSINI.",
      technologies: ["CASSINI", "Hackathon"],
      href: "https://www.cassini.eu/hackathons/czechrepublic",
      hrefLabel: "Otevřít web CASSINI",
    },
  ],
};

export const portfolio = {
  fullName: "Ladislav Vávra",
  headline: {
    en: "Software Development Intern · Computer Science Student",
    cs: "Software Development Intern · Student informatiky",
  },
  biography: {
    en: "Computer Science undergraduate at the Faculty of Mathematics and Physics, Charles University, and Software Development Intern at Onsemi. Focused on React and TypeScript web applications, distributed data systems, and optimization.",
    cs: "Student bakalářského oboru Informatika na Matematicko-fyzikální fakultě Univerzity Karlovy a Software Development Intern ve společnosti Onsemi. Věnuji se vývoji webových aplikací v Reactu a TypeScriptu, distribuovaným datovým systémům a optimalizaci.",
  },
  contact: {
    email: "noreflection@atomicmail.io",
    github: "",
    linkedin: "",
    website: "",
    location: {
      en: "",
      cs: "",
    },
  },
  projects,
  educationEntries: {
    en: [
      {
        institution: "Charles University · Faculty of Mathematics and Physics",
        program: "BSc in Computer Science · Prague, Czechia",
        period: "Oct 2023 – Expected Jul 2027",
        notes: ["Admitted without entrance exams; Master's studies planned after BSc completion."],
      },
      {
        institution: "Gymnázium Rožnov pod Radhoštěm",
        program: "Eight-year grammar school (Graduation May 2023)",
        period: "2015 – May 2023",
        notes: ["Consistently achieved honors throughout the entire 8-year program."],
      },
    ] as EducationEntry[],
    cs: [
      {
        institution: "Univerzita Karlova · Matematicko-fyzikální fakulta",
        program: "Bakalářské studium, obor Informatika · Praha",
        period: "10/2023 – předpoklad 07/2027",
        notes: ["Přijetí bez přijímacích zkoušek; navazující magisterské studium plánováno po dokončení Bc."],
      },
      {
        institution: "Gymnázium Rožnov pod Radhoštěm",
        program: "Osmileté gymnázium (maturitní zkouška 05/2023)",
        period: "2015 – 05/2023",
        notes: ["Vyznamenání po celou dobu osmiletého studia."],
      },
    ] as EducationEntry[],
  },
  experienceEntries: {
    en: [
      {
        role: "Software Development Intern",
        company: "Onsemi",
        period: "Jul 2025 – Present",
        bullets: [
          "Develop and extend a React web application using TypeScript and JavaScript as part of a development team.",
          "Implement frontend features and investigate, debug, and fix application defects.",
          "Verify changes against automated tests and perform manual code reviews.",
        ],
      },
      {
        role: "Data Architecture and Governance Intern",
        company: "Onsemi",
        period: "Jul 2024 – Jul 2025",
        bullets: [
          "Analyzed the behavior and performance of Apache Kafka distributed systems and built Grafana dashboards for operational metrics.",
          "Queried and analyzed data in Snowflake using SQL and worked with REST APIs.",
          "Monitored Kubernetes clusters, investigated issues, and assisted with troubleshooting.",
        ],
      },
    ] as ExperienceEntry[],
    cs: [
      {
        role: "Software Development Intern",
        company: "Onsemi",
        period: "07/2025 – současnost",
        bullets: [
          "Vývoj a rozšiřování webové aplikace v Reactu, TypeScriptu a JavaScriptu v týmu vývojářů.",
          "Implementace nových frontendových funkcí, analýza a opravy chyb v aplikaci.",
          "Ověřování změn automatickými testy a vzájemné code review.",
        ],
      },
      {
        role: "Data Architecture and Governance Intern",
        company: "Onsemi",
        period: "07/2024 – 07/2025",
        bullets: [
          "Analýza chování a výkonu distribuovaných systémů nad Apache Kafka a tvorba dashboardů v Grafaně.",
          "Dotazování a analýza dat ve Snowflake pomocí SQL a práce s REST API.",
          "Monitoring Kubernetes clusterů, analýza problémů a součinnost při jejich řešení.",
        ],
      },
    ] as ExperienceEntry[],
  },
  skillGroups: {
    en: [
      { label: "Languages", items: "TypeScript, JavaScript, SQL; Julia (thesis); Python; C# (introductory coursework)" },
      { label: "Frontend & tools", items: "React, Git, Docker, Jira" },
      { label: "Systems & data", items: "Apache Kafka, Kubernetes, Grafana, Snowflake, REST APIs" },
    ] as SkillGroup[],
    cs: [
      { label: "Programovací jazyky", items: "TypeScript, JavaScript, SQL; Julia (bakalářská práce); Python; C# (úvodní předmět)" },
      { label: "Frontend a nástroje", items: "React, Git, Docker, Jira" },
      { label: "Systémy a data", items: "Apache Kafka, Kubernetes, Grafana, Snowflake, REST API" },
    ] as SkillGroup[],
  },
  cvSkills: {
    en: [
      "TypeScript",
      "JavaScript",
      "SQL",
      "Julia (Thesis)",
      "Python",
      "C# (Introductory coursework)",
      "React",
      "Git",
      "Docker",
      "Jira",
      "Apache Kafka (monitoring and analysis)",
      "Kubernetes (monitoring and troubleshooting)",
      "Grafana",
      "Snowflake",
      "REST APIs",
    ],
    cs: [
      "TypeScript",
      "JavaScript",
      "SQL",
      "Julia (bakalářská práce)",
      "Python",
      "C# (úvodní předmět)",
      "React",
      "Git",
      "Docker",
      "Jira",
      "Apache Kafka (monitoring a analýza)",
      "Kubernetes (monitoring a řešení problémů)",
      "Grafana",
      "Snowflake",
      "REST API",
    ],
  },
  certifications: {
    en: ["Cambridge C1 Advanced (CAE), Mar 2024"],
    cs: ["Cambridge C1 Advanced (CAE), 03/2024"],
  },
  featuredActivities: {
    en: [
      {
        title: "Selected Youth Participant | EU Directors General for Youth Meeting",
        organization: "Czech Presidency of the Council of the European Union",
        period: "Prague, September 2022",
        description:
          "Selected to participate in discussions with European policymakers on youth policy, educational innovation, cooperation between formal and nonformal education, and educational challenges arising from the COVID pandemic and the war in Ukraine.",
      },
    ] as ActivityEntry[],
    cs: [
      {
        title: "Vybraný účastník za mládež | EU Directors General for Youth Meeting",
        organization: "České předsednictví v Radě Evropské unie",
        period: "Praha, září 2022",
        description:
          "Vybrán k účasti na jednáních s evropskými tvůrci politik o politice mládeže, inovacích ve vzdělávání, spolupráci mezi formálním a neformálním vzděláváním a vzdělávacích výzvách vyplývajících z pandemie covidu a války na Ukrajině.",
      },
    ] as ActivityEntry[],
  },
  achievements: {
    en: [
      "1st place at AI Agents for the Rest of Us (AI Tinkerers Prague) — PondAI.",
      "4th place in the Czech national round of CASSINI Hackathon.",
      "Top 65 in Středoškolák roku 2022 (Czech award recognizing extracurricular engagement).",
      "Mathematics and physics competitions & university camps: MaM, FYKOS, Fyziklání, Physics Náboj, ÚLET.",
    ],
    cs: [
      "1. místo na hackathonu AI Agents for the Rest of Us (AI Tinkerers Prague) — projekt PondAI.",
      "4. místo v českém národním kole hackathonu CASSINI.",
      "Umístění mezi top 65 nejaktivnějšími studenty v ČR — Středoškolák roku 2022.",
      "Matematické a fyzikální soutěže a odborná soustředění VŠ: MaM, FYKOS, Fyziklání, Fyzikální náboj, ÚLET.",
    ],
  },
  skills: {
    en: ["TypeScript", "JavaScript", "React", "SQL", "Julia", "Python", "C#", "Git", "Docker", "Jira", "Apache Kafka", "Kubernetes", "Grafana", "Snowflake", "REST APIs"],
    cs: ["TypeScript", "JavaScript", "React", "SQL", "Julia", "Python", "C#", "Git", "Docker", "Jira", "Apache Kafka", "Kubernetes", "Grafana", "Snowflake", "REST API"],
  },
  education: {
    en: [
      "Charles University (MFF UK) — BSc in Computer Science (Oct 2023 – Expected Jul 2027)",
      "Gymnázium Rožnov pod Radhoštěm — Eight-year grammar school with honors (2015 – May 2023)",
    ],
    cs: [
      "Univerzita Karlova (MFF UK) — Bakalářské studium, obor Informatika (10/2023 – předpoklad 07/2027)",
      "Gymnázium Rožnov pod Radhoštěm — Osmileté gymnázium s vyznamenáním (2015 – 05/2023)",
    ],
  },
  experience: {
    en: [
      "Software Development Intern · Onsemi (Jul 2025 – Present)",
      "Data Architecture and Governance Intern · Onsemi (Jul 2024 – Jul 2025)",
    ],
    cs: [
      "Software Development Intern · Onsemi (07/2025 – současnost)",
      "Data Architecture and Governance Intern · Onsemi (07/2024 – 07/2025)",
    ],
  },
  languages: {
    en: ["English — CEFR C1 (Cambridge C1 Advanced, Mar 2024)", "Spanish — A2–B1 (not certified)"],
    cs: ["Angličtina — CEFR C1 (Cambridge C1 Advanced, 03/2024)", "Španělština — A2–B1 (bez certifikátu)"],
  },
  volunteering: {
    en: [
      "ADRA — Czech language tutoring for Ukrainian refugees",
      "Ukliďme svět & individual clean-ups — nature and litter collection (~5 years)",
      "Valašské Kilo — helping organize the children's program (4 years)",
    ],
    cs: [
      "ADRA — výuka češtiny pro ukrajinské uprchlíky",
      "Ukliďme svět a individuálně — úklid přírody a sběr odpadků (~5 let)",
      "Valašské Kilo — pomoc s organizací dětské části programu (4 roky)",
    ],
  },
  interests: {
    en: ["Hiking and cycling", "Ballroom dancing and swing", "CORO VALACCO choir (former member)", "Photography"],
    cs: ["Turistika a cyklistika", "Společenský tanec a swing", "Pěvecký sbor CORO VALACCO (bývalý člen)", "Fotografování"],
  },
  resources: [] as PortfolioResource[],
};
