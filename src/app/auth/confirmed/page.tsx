import AuthCard from "@/components/auth/AuthCard";
import LinkLanding from "@/components/auth/LinkLanding";

export const metadata = { title: "Confirming your email · TabCrate Dig" };

export default function ConfirmedPage() {
  return (
    <AuthCard title="Confirming your email">
      <LinkLanding mode="confirmed" />
    </AuthCard>
  );
}
