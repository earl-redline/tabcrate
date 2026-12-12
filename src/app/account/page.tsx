import AuthCard from "@/components/auth/AuthCard";
import AccountPanel from "@/components/auth/AccountPanel";

export const metadata = { title: "Your account" };

export default function AccountPage() {
  return (
    <AuthCard title="Your account">
      <AccountPanel />
    </AuthCard>
  );
}
