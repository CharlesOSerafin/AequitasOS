import { cookies } from "next/headers";
import Link from "next/link";
import Logo from "@/components/Logo";
import { NAME, TAGLINE } from "@/lib/brand";
import { redirect } from "next/navigation";

const FEATURES = [
  {
    title: "Know what to do today",
    text: "Get one workout that fits your week, with a target and the reason for it. Change it if you'd rather do something else.",
  },
  {
    title: "Plan around your practices",
    text: "Add team practices and races, and the app fills in the days between them.",
  },
  {
    title: "See your progress",
    text: "Log rows, runs, rides and lifts, or bring them in from Concept2 and Garmin. Follow your load, best lifts and goals.",
  },
];

export default async function Home() {
  // Someone who is already signed in goes straight to their training.
  if ((await cookies()).has("aequitas_session")) redirect("/today");

  return (
    <main className="brand-page on-brand mx-auto flex min-h-screen w-full max-w-4xl flex-col justify-center gap-12 px-4 py-12 text-white sm:px-8">
      <div className="space-y-6">
        <Logo className="size-20" />
        <h1 className="text-4xl font-bold sm:text-5xl">{NAME}</h1>
        <p className="max-w-xl text-lg text-white/80">
          {TAGLINE}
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
