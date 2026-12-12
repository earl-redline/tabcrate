// /labels/[slug]: every record in Dig on one label. See src/components/NamePage.tsx.
import NamePage, { nameMetadata } from "@/components/NamePage";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return nameMetadata("label", (await params).slug);
}

export default async function LabelPage({ params }: Props) {
  return <NamePage kind="label" rawSlug={(await params).slug} />;
}
