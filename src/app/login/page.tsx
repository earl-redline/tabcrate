import Link from "next/link";
import AuthCard from "@/components/auth/AuthCard";
import LoginForm from "@/components/auth/LoginForm";

export const metadata = { title: "Log in · TabCrate Dig" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <AuthCard
      title="Log in"
      footer={<>New to TabCrate? <Link href="/signup">Create a free account</Link></>}
    >
      <LoginForm next={next} notice={next ? "Log in to keep digging." : undefined} />
    </AuthCard>
  );
}
