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
      const data = await loginUser(email, password);
      localStorage.setItem("aequitas_token", data.access_token);
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 429
          ? err.message
          : "That email and password don't match an account."
      );
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-8">
      <form onSubmit={handleSubmit} className="w-full max-w-md space-y-4">
        <h1 className="text-3xl font-bold">Login to Aequitas</h1>

        {justRegistered && !error && (
          <p className="text-green-700 bg-green-50 border border-green-200 rounded p-3">
            Account created. Log in to get started.
          </p>
        )}

        {error && (
          <p className="text-red-700 bg-red-50 border border-red-200 rounded p-3">
            {error}
          </p>
        )}

        <input
          className="w-full border p-3 rounded"
          type="email"
          required
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <input
          className="w-full border p-3 rounded"
          type="password"
          required
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        <button
          disabled={submitting}
          className="w-full bg-black text-white p-3 rounded disabled:opacity-50"
        >
          {submitting ? "Logging in..." : "Login"}
        </button>

        <p className="text-sm text-gray-600">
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
