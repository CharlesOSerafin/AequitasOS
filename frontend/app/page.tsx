import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import Logo from "@/components/Logo";
import { NAME, TAGLINE } from "@/lib/brand";

export default async function Home() {
  // Someone who is already signed in goes straight to their training.
  if ((await cookies()).has("aequitas_session")) redirect("/today");

  return (
    <main className="fade-page flex min-h-dvh flex-col items-center px-6 pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
      <div className="flex flex-1 flex-col items-center justify-center gap-4 pt-10 text-center">
        <Logo className="size-24" />
        <h1 className="text-4xl font-bold">{NAME}</h1>
        <p className="max-w-64 text-lg text-balance text-muted">{TAGLINE}</p>
      </div>
      <div className="flex w-full max-w-sm flex-col gap-3">
        <Link href="/login" className="button button-round button-strong">
          Log in
        </Link>
        <Link href="/register" className="button button-round">
          Sign up
        </Link>
      </div>
    </main>
  );
}
