// /artists/[slug]: every record in Dig by one artist (or speaker). See src/components/NamePage.tsx.
import NamePage, { nameMetadata } from "@/components/NamePage";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return nameMetadata("artist", (await params).slug);
}

export default async function ArtistPage({ params }: Props) {
  return <NamePage kind="artist" rawSlug={(await params).slug} />;
}
