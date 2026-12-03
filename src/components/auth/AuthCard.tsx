import Link from "next/link";
import { SITE } from "@/config/site";

export default function AuthCard({ title, children, footer }: { title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <main className="auth-page">
      <div className="auth-card">
        <Link href="/" className="logo">Tab<span>Crate</span></Link>
        <p className="tag">{SITE.tagline}</p>
        <h1>{title}</h1>
        {children}
        {footer && <div className="auth-footer">{footer}</div>}
      </div>
      <p className="auth-legal">
        <Link href="/privacy">Privacy</Link> · <Link href="/credits">Data credits</Link>
      </p>
    </main>
  );
}
