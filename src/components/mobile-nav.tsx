"use client";

import Link from "next/link";
import { Award, BarChart3, CalendarDays, Settings2, UserRound } from "lucide-react";

type MobileNavProps = { active: "calendar" | "analytics" | "achievements" | "profile"; calendar: string; analytics: string; achievements: string; profile: string; settings: string; onSettings: () => void };

export function MobileNav({ active, calendar, analytics, achievements, profile, settings, onSettings }: MobileNavProps) {
  return <nav className="mobile-nav" aria-label="Primary navigation">
    <Link href="/" className={active === "calendar" ? "active" : ""}><CalendarDays/><span>{calendar}</span></Link>
    <Link href="/analytics" className={active === "analytics" ? "active" : ""}><BarChart3/><span>{analytics}</span></Link>
    <Link href="/achievements" className={active === "achievements" ? "active" : ""}><Award/><span>{achievements}</span></Link>
    <Link href="/profile" className={active === "profile" ? "active" : ""}><UserRound/><span>{profile}</span></Link>
    <button type="button" onClick={onSettings} aria-label={settings}><Settings2/><span>{settings}</span></button>
  </nav>;
}
