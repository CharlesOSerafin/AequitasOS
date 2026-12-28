"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// The dashboard sends visitors without a saved login on to /login.
export default function Home() {
  const router = useRouter();

  useEffect(() => {
    router.replace(
      localStorage.getItem("aequitas_token") ? "/dashboard" : "/login"
    );
  }, [router]);

  return null;
}
