import { cookies } from "next/headers";
import Link from "next/link";
import Logo from "@/components/Logo";
import { redirect } from "next/navigation";

const FEATURES = [
  {
    title: "Log every session",
    text: "Record rows, runs, rides and lifts with time, distance, effort and notes. Forgot one? Give it the right date later.",
  },
  {
    title: "See your training load",
    text: "Compare your last 7 days with your 28 day average, and check load and distance week by week.",
  },
  {
    title: "Set goals that fill themselves in",
    text: "Pick a distance, time or load target and your logged workouts count toward it.",
  },
];

export default async function Home() {
  // Someone who is already signed in goes straight to their training.
  if ((await cookies()).has("aequitas_session")) redirect("/dashboard");

  return (
    <main className="brand-page on-brand mx-auto flex min-h-screen w-full max-w-4xl flex-col justify-center gap-12 px-4 py-12 text-white sm:px-8">
      <div className="space-y-6">
        <Logo className="size-20" />
        <h1 className="text-4xl font-bold sm:text-5xl">Aequitas</h1>
        <p className="max-w-xl text-lg text-white/80">
          A training log for rowers, runners, cyclists and lifters. Record what
          you did and see how this week compares with your usual.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/register" className="button border-white bg-white text-[#0e3a5a]">
            Create an account
          </Link>
          <Link href="/login" className="button border-white/50 bg-transparent text-white">
            Log in
          </Link>
        </div>
      </div>

      <ul className="grid gap-6 border-t border-white/25 pt-8 sm:grid-cols-3">
        {FEATURES.map((feature) => (
          <li key={feature.title} className="space-y-2">
            <h2 className="font-semibold">{feature.title}</h2>
            <p className="text-white/80">{feature.text}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
