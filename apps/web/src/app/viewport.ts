import type { Viewport } from "next";

export const siteViewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#151620" }, { media: "(prefers-color-scheme: light)", color: "#f5f2fa" }],
};

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

// Next metadata URLs are not base-path aware, so prefix them explicitly for project-path deployments.
export const pwaMetadata = {
  manifest: `${base}/manifest.webmanifest`,
  icons: { icon: `${base}/icons/icon-192.png`, apple: `${base}/icons/apple-touch-icon.png` },
  // "default" keeps an opaque iOS status bar with readable text in both light and dark site themes.
  appleWebApp: { capable: true, title: "Portfolio", statusBarStyle: "default" as const },
};
