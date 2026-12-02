import Link from "next/link";
import "./styles.css";
import { themeInitScript } from "@/components/theme-script";
import { pwaMetadata, siteViewport } from "@/app/viewport";

export const viewport = siteViewport;

export const metadata = {
  title: "Page not found · Stránka nebyla nalezena",
  ...pwaMetadata,
};

// GitHub Pages serves this exported 404.html for every unknown URL, in both languages.
export default function GlobalNotFound() {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <main className="site-shell" id="main">
          <section className="hero">
            <p className="eyebrow">404</p>
            <h1>Page not found <span lang="cs">· Stránka nebyla nalezena</span></h1>
            <p className="lede">The link may be outdated. <span lang="cs">Odkaz může být zastaralý.</span></p>
            <div className="actions">
              <Link className="button" href="/en/">English home</Link>
              <Link className="button secondary" href="/cs/" lang="cs">Český úvod</Link>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
