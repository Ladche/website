import type { MetadataRoute } from "next";

export const dynamic = "force-static";

// Relative URLs keep the manifest valid for both root and repository-base-path deployments.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Portfolio & Tools",
    short_name: "Tools",
    description: "Portfolio and browser-only tools.",
    id: "./",
    start_url: "./",
    scope: "./",
    display: "standalone",
    background_color: "#151620",
    theme_color: "#151620",
    icons: [
      { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
