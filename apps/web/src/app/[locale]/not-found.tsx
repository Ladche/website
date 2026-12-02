import Link from "next/link";

export default function NotFound() {
  return <main className="site-shell"><section className="hero"><p className="eyebrow">404</p><h1>Page not found · Stránka nebyla nalezena</h1><p className="lede">The link may be outdated. Odkaz může být zastaralý.</p><div className="actions"><Link className="button" href="/en/">English home</Link><Link className="button secondary" href="/cs/">Český úvod</Link></div></section></main>;
}
