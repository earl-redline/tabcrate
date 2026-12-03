import AuthCard from "@/components/auth/AuthCard";
import LinkLanding from "@/components/auth/LinkLanding";

export const metadata = { title: "Set a new password · TabCrate Dig" };

export default function ResetPage() {
  return (
    <AuthCard title="Set a new password">
      <LinkLanding mode="reset" />
    </AuthCard>
  );
}
