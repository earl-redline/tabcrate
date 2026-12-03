"use client";

import Link from "next/link";
import { SITE } from "@/config/site";

interface Props {
  favoriteCount: number;
  onFavorites: () => void;
  filtersOpen: boolean;
  onToggleFilters: () => void;
}

export default function Header({ favoriteCount, onFavorites, filtersOpen, onToggleFilters }: Props) {
  return (
    <header className="site-header">
      <Link href="/" className="logo">Tab<span>Crate</span></Link>
      <div className="tag">{SITE.tagline}</div>
      {SITE.banner && <div className="banner">{SITE.banner}</div>}
      <div className="header-right">
        <button className="btn ghost mobile-only" aria-expanded={filtersOpen} onClick={onToggleFilters}>Filters</button>
        <button className="btn ghost fav" onClick={onFavorites}>♥ Favorites {favoriteCount}</button>
        <Link href="/account" className="btn ghost" title="Your account">Account</Link>
      </div>
    </header>
  );
}
