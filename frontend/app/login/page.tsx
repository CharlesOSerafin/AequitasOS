"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { ApiError, loginUser } from "@/lib/api";
import { useRouter, useSearchParams } from "next/navigation";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const justRegistered = searchParams.get("registered") === "1";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      await loginUser(email, password);
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 400
          ? "That email and password don't match an account."
          : err instanceof ApiError && err.status === 429
            ? err.message
            : "Couldn't reach the server. Is the backend running?"
      );
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen flex w-full items-center justify-center p-4 sm:p-8">
      <form onSubmit={handleSubmit} className="card w-full max-w-md space-y-4 p-5 sm:p-8">
        <h1 className="text-2xl font-bold">Login to Aequitas</h1>

        {justRegistered && !error && (
          <p className="rounded-lg border border-success bg-success-surface p-3 text-success">
            Account created. Log in to get started.
          </p>
        )}

        {error && (
          <p className="rounded-lg border border-danger bg-danger-surface p-3 text-danger">
            {error}
          </p>
        )}

        <label className="field-label">
          <span>Email</span>
          <input
            className="field"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>

        <label className="field-label">
          <span>Password</span>
          <input
            className="field"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>

        <button
          disabled={submitting}
          className="button button-primary w-full"
        >
          {submitting ? "Logging in..." : "Login"}
        </button>

        <p className="text-sm text-muted">
          No account yet?{" "}
          <Link href="/register" className="underline">
            Register
          </Link>
        </p>
      </form>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
