import Link from "next/link";
import Logo from "@/components/Logo";
import { NAME, TAGLINE } from "@/lib/brand";

const OTHER = {
  login: { text: "New here?", href: "/register", label: "Sign up" },
  register: { text: "Have an account?", href: "/login", label: "Log in" },
};

// The page around the login and register forms.
export default function AuthLayout({
  current,
  children,
}: {
  current: "login" | "register";
  children: React.ReactNode;
}) {
  const other = OTHER[current];

  return (
    <main className="fade-page flex min-h-dvh flex-col items-center px-6 pt-10 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:justify-center">
      <div className="flex w-full max-w-sm flex-1 flex-col gap-8 sm:flex-none">
        <Link href="/" className="flex flex-col items-center gap-3 text-center">
          <Logo className="size-16" />
          <span className="text-2xl font-bold">{NAME}</span>
          <span className="-mt-2 text-sm text-muted">{TAGLINE}</span>
        </Link>

        {children}

        <p className="text-center">
          {other.text}{" "}
          <Link
            href={other.href}
            className="inline-flex min-h-11 items-center font-semibold underline"
          >
            {other.label}
          </Link>
        </p>
      </div>
    </main>
  );
}
