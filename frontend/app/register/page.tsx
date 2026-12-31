"use client";

import { useState } from "react";
import AuthLayout from "@/components/AuthLayout";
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
    <AuthLayout current="register">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <h1 className="text-xl font-bold">Create your account</h1>
          <p className="text-muted">Your workouts and goals are private to your account.</p>
        </div>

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
          className="button button-round button-strong w-full"
        >
          {submitting ? "Creating account…" : "Create account"}
        </button>
      </form>
    </AuthLayout>
  );
}
