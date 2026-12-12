"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { signInSchema, signUpSchema } from "@job-bid/shared";
import type { ApiSuccess, CurrentAccount } from "@job-bid/shared";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { ArrowRight, Eye, EyeOff, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button, Field, Input } from "@/components/ui/primitives";
import { ApiError, apiRequest } from "@/lib/api/client";
import { browserAuth } from "@/lib/supabase/browser";

const credentials = z.object({
  name: z.string(),
  email: z.string(),
  password: z.string(),
  confirmPassword: z.string(),
});
type Credentials = z.infer<typeof credentials>;
const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function AuthForm({
  signup = false,
  notice,
}: {
  signup?: boolean;
  notice?: string;
}) {
  const router = useRouter();
  const hydrated = useSyncExternalStore(
    subscribe,
    clientSnapshot,
    serverSnapshot,
  );
  const [visible, setVisible] = useState(false);
  const [failure, setFailure] = useState("");
  const [verification, setVerification] = useState(false);
  const schema = credentials.superRefine((fields, context) => {
    const parsed = signup
      ? signUpSchema.safeParse(fields)
      : signInSchema.safeParse({
          email: fields.email,
          password: fields.password,
        });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        context.addIssue({
          code: "custom",
          message: issue.message,
          path: issue.path,
        });
      }
    }
  });
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Credentials>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", password: "", confirmPassword: "" },
  });

  async function submit(input: Credentials) {
    setFailure("");
    let checkingAccount = false;
    try {
      const { auth } = browserAuth();
      const email = input.email.trim();
      const { data, error } = signup
        ? await auth.signUp({
            email,
            password: input.password,
            options: {
              data: { name: input.name.trim() },
              emailRedirectTo: `${window.location.origin}/auth/callback`,
            },
          })
        : await auth.signInWithPassword({ email, password: input.password });
      if (error) {
        setFailure(
          isAuthRetryableFetchError(error)
            ? "Supabase Auth could not be reached. Please try again."
            : error.status === 500 && signup
              ? "Registration is unavailable. Contact your administrator."
              : error.message,
        );
        return;
      }
      if (!data.session) {
        setVerification(true);
        return;
      }
      checkingAccount = true;
      try {
        await apiRequest<ApiSuccess<CurrentAccount>>(
          "/auth/me",
          data.session.access_token,
        );
      } catch (error) {
        if (
          error instanceof ApiError &&
          (error.status === 403 || error.status === 401)
        ) {
          await auth.signOut({ scope: "local" });
        }
        throw error;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      setFailure(
        error instanceof ApiError
          ? error.message
          : checkingAccount
            ? "Supabase accepted your sign-in. Job Bid could not reach its backend to check your account."
            : "Job Bid could not start the Supabase Auth request. Please try again.",
      );
    }
  }

  return (
    <div className="auth-content">
      <h1>{signup ? "Create an account" : "Sign in"}</h1>
      <p className="muted">
        {signup
          ? "Enter your details to join Job Bid."
          : "Enter your credentials to access Job Bid."}
      </p>
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      {verification ? (
        <div className="notice" role="status">
          Check your inbox for a confirmation link to finish setting up your
          account.
        </div>
      ) : (
        <form
          method="post"
          onSubmit={handleSubmit(submit)}
          className="auth-form"
          noValidate
        >
          <fieldset className="auth-fields" disabled={!hydrated}>
            {signup && (
              <Field label="Full name" error={errors.name?.message}>
                <Input
                  autoComplete="name"
                  placeholder="Alex Morgan"
                  {...register("name")}
                />
              </Field>
            )}
            <Field label="Email address" error={errors.email?.message}>
              <Input
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                {...register("email")}
              />
            </Field>
            <Field label="Password" error={errors.password?.message}>
              <span className="input-action">
                <Input
                  type={visible ? "text" : "password"}
                  autoComplete={signup ? "new-password" : "current-password"}
                  placeholder={
                    signup ? "At least 8 characters" : "Enter your password"
                  }
                  {...register("password")}
                />
                <Button
                  flavor="ghost"
                  type="button"
                  className="icon-button"
                  onClick={() => setVisible(!visible)}
                  aria-label={visible ? "Hide password" : "Show password"}
                >
                  {visible ? <EyeOff size={17} /> : <Eye size={17} />}
                </Button>
              </span>
            </Field>
            {signup && (
              <Field
                label="Confirm password"
                error={errors.confirmPassword?.message}
              >
                <Input
                  type={visible ? "text" : "password"}
                  autoComplete="new-password"
                  {...register("confirmPassword")}
                />
              </Field>
            )}
            {failure && (
              <p className="form-error" role="alert">
                {failure}
              </p>
            )}
            <Button
              type="submit"
              className="auth-submit"
              disabled={isSubmitting}
            >
              {signup ? "Sign up" : "Sign in"}{" "}
              {isSubmitting ? (
                <LoaderCircle className="animate-spin" size={17} />
              ) : (
                <ArrowRight size={17} />
              )}
            </Button>
          </fieldset>
        </form>
      )}
      <p className="auth-switch">
        {signup ? "Already have an account?" : "New to Job Bid?"}{" "}
        <Link href={signup ? "/signin" : "/signup"}>
          {signup ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}
