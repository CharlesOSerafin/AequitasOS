import Link from "next/link";
import Logo from "@/components/Logo";

const TABS = [
  { name: "login", href: "/login", label: "Log in" },
  { name: "register", href: "/register", label: "Create account" },
];

// The page around the login and register forms.
export default function AuthLayout({
  current,
  children,
}: {
  current: "login" | "register";
  children: React.ReactNode;
}) {
  return (
    <main className="brand-page on-brand mx-auto flex min-h-screen w-full max-w-5xl flex-col items-center justify-center gap-8 px-4 py-8 text-white md:flex-row md:justify-between md:gap-16 md:px-8">
      <div className="flex max-w-md flex-col items-center gap-4 text-center md:items-start md:text-left">
        <Logo className="size-20 md:size-24" />
        <p className="text-3xl font-bold md:text-5xl">Aequitas</p>
        <p className="hidden text-lg text-white/80 md:block">
          Record what you did and see how this week compares with your usual.
        </p>
      </div>

      <div className="card w-full max-w-md space-y-6 p-5 text-foreground sm:p-8">
        <nav
          aria-label="Account"
          className="flex rounded-lg bg-track p-1 text-center"
        >
          {TABS.map((tab) => (
            <Link
              key={tab.name}
              href={tab.href}
              aria-current={tab.name === current ? "page" : undefined}
              className={`flex min-h-11 flex-1 items-center justify-center rounded-md px-2 ${
                tab.name === current
                  ? "bg-surface font-bold"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
        {children}
      </div>
    </main>
  );
}
