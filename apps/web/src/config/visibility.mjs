/**
 * Visibility configuration separating the public GitHub Pages release (`privateVersion = false`)
 * from local/private builds (`privateVersion = true`) without deleting existing features.
 *
 * Flip `DEFAULT_PRIVATE_VERSION` to `true` or build with `NEXT_PUBLIC_PRIVATE_VERSION=true`
 * to expose gated sections (such as Resources).
 */
const DEFAULT_PRIVATE_VERSION = false;

export const privateVersion =
  process.env.NEXT_PUBLIC_PRIVATE_VERSION === "true"
    ? true
    : process.env.NEXT_PUBLIC_PRIVATE_VERSION === "false"
      ? false
      : DEFAULT_PRIVATE_VERSION;

export const visibilityMode = privateVersion ? "private" : "public";

export const siteFeatures = {
  /** Zdroje / Resources tab and route: kept in source for future use, hidden in public builds. */
  resources: privateVersion,
};

export const PUBLIC_PAGE_SLUGS = [
  "",
  "about",
  "cv",
  "projects",
  "contact",
  "tools",
  "tools/qr",
  "tools/loyalty",
  "tools/pomodoro",
  "tools/lists",
  "tools/anki",
  "tools/scratchpad",
  "privacy",
];

export function getVisiblePageSlugs() {
  const slugs = [...PUBLIC_PAGE_SLUGS];
  if (siteFeatures.resources) {
    const projectsIndex = slugs.indexOf("projects");
    slugs.splice(projectsIndex + 1, 0, "resources");
  }
  return slugs;
}
