"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SITE } from "@/config/site";

interface Props {
  favoriteCount: number;
  signedIn: boolean;
  onFavorites: () => void;
  filtersOpen: boolean;
  onToggleFilters: () => void;
}

export default function Header({ favoriteCount, signedIn, onFavorites, filtersOpen, onToggleFilters }: Props) {
  const [isAdmin, setIsAdmin] = useState(false);

  // Keep account-specific state out of the cached home page.
  useEffect(() => {
    let request: AbortController | undefined;
    function checkAccess() {
      request?.abort();
      setIsAdmin(false);
      if (document.hidden) return;
      request = new AbortController();
      const { signal } = request;
      fetch("/api/account", { cache: "no-store", signal })
        .then((res) => res.ok ? res.json() : null)
        .then((data) => {
          if (!signal.aborted) setIsAdmin(data?.ok === true && data.isAdmin === true);
        })
        .catch(() => { /* Keep the dashboard hidden on failure. */ });
    }
    checkAccess();
    document.addEventListener("visibilitychange", checkAccess);
    return () => {
      request?.abort();
      document.removeEventListener("visibilitychange", checkAccess);
    };
  }, []);

  return (
    <header className="site-header">
      <Link href="/" className="logo">Tab<span>Crate</span></Link>
      <div className="tag">{SITE.tagline}</div>
      {SITE.banner && <div className="banner">{SITE.banner}</div>}
      <div className={isAdmin ? "header-right has-dashboard" : "header-right"}>
        <button className="btn ghost mobile-only" aria-expanded={filtersOpen} onClick={onToggleFilters}>Filters</button>
        <button className="btn ghost fav" onClick={onFavorites}>♥ Favorites {favoriteCount}</button>
        {isAdmin && <Link href="/admin" prefetch={false} className="btn ghost dashboard">Dashboard</Link>}
        {signedIn ? (
          <Link href="/account" className="btn ghost" title="Your account">Account</Link>
        ) : (
          <Link href="/login" className="btn ghost" title="Log in or create an account">Log in</Link>
        )}
      </div>
    </header>
  );
}
