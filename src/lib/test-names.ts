// Checks for artist/label page addresses. Run with: npx tsx src/lib/test-names.ts
import { isGenericArtist, isGenericLabel, labelPath, nameSlug, readSlug, slugPattern } from "./names";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
};

check("plain name", nameSlug("The Meters") === "the-meters");
check("slash and punctuation", nameSlug("P/N") === "p-n" && nameSlug("AC/DC") === "ac-dc" && nameSlug("Lee \"Scratch\" Perry") === "lee-scratch-perry");
check("ampersand", nameSlug("Sly & The Family Stone") === "sly-and-the-family-stone");
check("accents and non-Latin kept", nameSlug("Jorge Ben Jor") === "jorge-ben-jor" && nameSlug("Café Tacvba") === "café-tacvba" && nameSlug("雪が降って") === "雪が降って", [nameSlug("Café Tacvba"), nameSlug("雪が降って")]);
check("Discogs number suffix", nameSlug("John Smith (3)") === "john-smith-3");
check("pattern finds the name", slugPattern("sly-and-the-family-stone") === "sly%%%the%family%stone" && slugPattern("p-n") === "p%n");
check("percent-encoded slug read back", readSlug("caf%C3%A9-tacvba") === "café-tacvba" && readSlug("the-meters") === "the-meters");
check("label path", labelPath("Blue Note") === "/labels/blue-note");
check("placeholders", isGenericArtist("Various") && isGenericArtist("Unknown artist") && isGenericArtist(" ") && !isGenericArtist("The Meters"));
check("label placeholders", isGenericLabel("Not On Label (The Meters Self-released)") && isGenericLabel("Unknown label") && !isGenericLabel("Josie"));

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nAll checks passed");
