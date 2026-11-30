"use client";

import { useEffect, useState } from "react";
import type { Lang } from "@/lib/worklog";

type Theme = "light" | "dark";

function readSavedTheme(): Theme | null {
  if (typeof document === "undefined") return null;
  const cookie = document.cookie.match(/(?:^|; )worklog-theme=(light|dark)(?:;|$)/)?.[1];
  if (cookie === "light" || cookie === "dark") return cookie;
  const stored = localStorage.getItem("worklog-theme");
  return stored === "light" || stored === "dark" ? stored : null;
}

export function useWorklogPreferences(initialTheme: Theme = "light") {
  const [lang, setLang] = useState<Lang>("en");
  const [theme, setTheme] = useState<Theme>(initialTheme);

  useEffect(() => {
    const savedLang = localStorage.getItem("worklog-lang");
    if (savedLang === "en" || savedLang === "ru" || savedLang === "cs") setLang(savedLang);
    const savedTheme = readSavedTheme();
    if (savedTheme) setTheme(savedTheme);
  }, []);

  useEffect(() => {
    localStorage.setItem("worklog-lang", lang);
  }, [lang]);

  useEffect(() => {
    localStorage.setItem("worklog-theme", theme);
    document.cookie = `worklog-theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return { lang, setLang, theme, setTheme };
}
