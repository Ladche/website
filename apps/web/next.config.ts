import type { NextConfig } from "next";

const repository = process.env.GITHUB_REPOSITORY?.split("/")[1] ?? "";
const owner = process.env.GITHUB_REPOSITORY?.split("/")[0] ?? "";
const defaultBasePath = process.env.GITHUB_PAGES === "true" && repository !== "" && repository !== `${owner}.github.io` ? `/${repository}` : "";
const basePath = process.env.GITHUB_PAGES_BASE_PATH !== undefined ? process.env.GITHUB_PAGES_BASE_PATH : defaultBasePath;
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || (process.env.GITHUB_PAGES === "true" && owner
  ? `https://${owner.toLowerCase()}.github.io${basePath}`
  : "");

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  assetPrefix: basePath || undefined,
  env: { NEXT_PUBLIC_BASE_PATH: basePath, NEXT_PUBLIC_SITE_URL: siteUrl },
  images: { unoptimized: true },
  transpilePackages: ["@site/core"],
  // Multiple root layouts ((root) and [locale]) mean only global-not-found can produce a styled, lang-tagged 404.html.
  experimental: { globalNotFound: true },
};

export default nextConfig;
