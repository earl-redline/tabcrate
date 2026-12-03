import Link from "next/link";
import AuthCard from "@/components/auth/AuthCard";
import ForgotForm from "@/components/auth/ForgotForm";

export const metadata = { title: "Reset your password · TabCrate Dig" };

export default function ForgotPage() {
  return (
    <AuthCard title="Reset your password" footer={<Link href="/login">Back to log in</Link>}>
      <ForgotForm />
    </AuthCard>
  );
}
