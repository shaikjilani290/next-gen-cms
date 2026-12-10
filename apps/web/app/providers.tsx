"use client";

import { useEffect } from "react";
import { SessionProvider } from "@/lib/session";
import { ToastProvider } from "@/components/ui";

const THEME_KEY = "yourcms.theme";

function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
}

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const stored = window.localStorage.getItem(THEME_KEY);
    const dark = stored ? stored === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme(dark);
  }, []);

  return (
    <ToastProvider>
      <SessionProvider>{children}</SessionProvider>
    </ToastProvider>
  );
}

export function toggleTheme() {
  const dark = !document.documentElement.classList.contains("dark");
  applyTheme(dark);
  window.localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
  return dark;
}