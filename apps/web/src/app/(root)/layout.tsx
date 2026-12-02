import type { ReactNode } from "react";
import "../styles.css";
import { themeInitScript } from "@/components/theme-script";
import { pwaMetadata, siteViewport } from "@/app/viewport";

import { portfolio } from "@/content/portfolio";

export const viewport = siteViewport;

const rootTitle = portfolio.fullName.trim() || "Portfolio";

export const metadata = {
  title: rootTitle,
  description: "Portfolio and browser-only tools.",
  robots: { index: true, follow: true },
  ...pwaMetadata,
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        {children}
      </body>
    </html>
  );
}
