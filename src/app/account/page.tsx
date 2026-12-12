import AuthCard from "@/components/auth/AuthCard";
import AccountPanel from "@/components/auth/AccountPanel";

export const metadata = { title: "Your account · TabCrate Dig" };

export default function AccountPage() {
  return (
    <AuthCard title="Your account">
      <AccountPanel />
    </AuthCard>
  );
}
