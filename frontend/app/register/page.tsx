"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { registerUser } from "@/lib/api";

export default function RegisterPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      await registerUser({
        email,
        password,
        first_name: firstName || undefined,
      });

      router.push("/login?registered=1");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen flex w-full items-center justify-center p-4 sm:p-8">
      <form onSubmit={handleSubmit} className="card w-full max-w-md space-y-4 p-5 sm:p-8">
        <h1 className="text-2xl font-bold">Create Aequitas Account</h1>

        {error && (
          <p className="rounded-lg border border-danger bg-danger-surface p-3 text-danger">
            {error}
          </p>
        )}

        <label className="field-label">
          <span>First name (optional)</span>
          <input
            className="field"
            autoComplete="given-name"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
          />
        </label>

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
          <span>Password (at least 8 characters)</span>
          <input
            className="field"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>

        <button
          disabled={submitting}
          className="button button-primary w-full"
        >
          {submitting ? "Creating account..." : "Register"}
        </button>

        <p className="text-sm text-muted">
          Already have an account?{" "}
          <Link href="/login" className="underline">
            Log in
          </Link>
        </p>
      </form>
    </main>
  );
}
