import { AuthForm } from "@/components/auth/auth-form";
export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const { notice } = await searchParams;
  const message =
    notice === "expired"
      ? "Your session expired. Sign in again."
      : notice === "unavailable"
        ? "Your application account is unavailable."
        : notice === "confirmation"
          ? "This verification link is invalid or expired."
          : undefined;
  return <AuthForm notice={message} />;
}
