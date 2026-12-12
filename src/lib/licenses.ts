// Plain names for the licences we accept from Internet Archive (shared by the clearance panel and /public-domain).
// The label is what the source states, read from its licence link. Never a promise that something is cleared.

export interface LicenseInfo {
  /** Plain-words name, e.g. "CC0 (public domain dedication)". */
  name: string;
  /** Short label as the source states it, with the version, e.g. "CC0 1.0" or "Public Domain Mark 1.0". */
  label: string;
  /** CC BY: credit the artist. */
  credit: boolean;
  /** Public domain or CC0 (no credit needed, as labelled). */
  publicDomain: boolean;
}

export function licenseInfo(url: string): LicenseInfo {
  const u = url.toLowerCase();
  const version = u.match(/\/(\d\.\d)/)?.[1];
  const v = version ? ` ${version}` : "";
  if (u.includes("publicdomain/zero")) return { name: "CC0 (public domain dedication)", label: `CC0${v}`, credit: false, publicDomain: true };
  if (u.includes("publicdomain/mark")) return { name: "Public Domain Mark", label: `Public Domain Mark${v}`, credit: false, publicDomain: true };
  return { name: `Creative Commons Attribution${v} (CC BY)`, label: `CC BY${v}`, credit: true, publicDomain: false };
}
