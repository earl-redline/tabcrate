import Link from "next/link";
import AuthCard from "@/components/auth/AuthCard";
import SignupForm from "@/components/auth/SignupForm";

export const metadata = { title: "Create an account · TabCrate Dig" };

export default function SignupPage() {
  return (
    <AuthCard title="Create your free account" footer={<>Already have one? <Link href="/login">Log in</Link></>}>
      <SignupForm />
    </AuthCard>
  );
}
