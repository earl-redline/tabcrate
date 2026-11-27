// ============================================================
//  SAMPLE CLEARANCE EMAIL TEMPLATES
//  Edit the wording here. {placeholders} are filled in from the record and the
//  producer's answers; anything left blank shows as [in brackets].
// ============================================================

export interface ClearanceFields {
  name: string;
  contact: string;
  track: string;
  portion: string;
  usage: string;
  release: string;
}

export const FIELD_LABELS: Record<keyof ClearanceFields, { label: string; placeholder: string }> = {
  name: { label: "Your name or artist name", placeholder: "e.g. Nick R." },
  contact: { label: "How to reach you", placeholder: "email or phone" },
  track: { label: "Your track title", placeholder: "e.g. Midnight Flip" },
  portion: { label: "How much you sampled", placeholder: "e.g. 4 bars, 0:42–0:50" },
  usage: { label: "How you used it", placeholder: "e.g. looped and pitched down" },
  release: { label: "How you'll release it", placeholder: "e.g. streaming, independent" },
};

/** Who the email is for. Recording rights belong to the label; composition rights to the publisher. */
export type Party = "master" | "publishing";

export const TEMPLATES: Record<Party, { button: string; subject: string; body: string }> = {
  master: {
    button: "Email the label (recording)",
    subject: 'Sample clearance request: "{title}" by {artist} ({year})',
    body: `Hello,

My name is {name}, and I'm a music producer. I'd like to request permission to sample the master recording of "{title}" by {artist}, released in {year} on {label}.

About the sample:
- Portion used: {portion}
- How it's used: {usage}

My track:
- Title: {track}
- Planned release: {release}

Could you let me know whether you control the rights to this recording, and if so, your terms for a sample license (a fee, a royalty share, or both)? If the rights are now held by someone else, I'd be grateful for a pointer to the right contact.

Reference: {link}

Thank you for your time,
{name}
{contact}`,
  },
  publishing: {
    button: "Email the publisher (composition)",
    subject: 'Sample clearance request (composition): "{title}" by {artist}',
    body: `Hello,

My name is {name}, and I'm a music producer. I'd like to request permission to use the composition "{title}" by {artist} ({year}) in a new track that samples it.

About the sample:
- Portion used: {portion}
- How it's used: {usage}

My track:
- Title: {track}
- Planned release: {release}

Could you confirm whether you administer the publishing for this song, and share your terms for a sample license (a share of the new track's publishing, a fee, or both)? If another publisher handles it, I'd appreciate knowing who to contact.

Reference: {link}

Thank you for your time,
{name}
{contact}`,
  },
};

/** Fill {placeholders}; blanks become [placeholder]. */
export function fillTemplate(text: string, values: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => values[key]?.trim() || `[${key}]`);
}
