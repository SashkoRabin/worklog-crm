"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { parseISO } from "date-fns";
import { Award, BarChart3, CalendarDays, CheckCircle2, Clock3, Flame, Globe2, Moon, RefreshCw, Settings2, Sun, Trophy, UserRound } from "lucide-react";
import { loadUserShifts } from "@/lib/connecteam-client";
import type { Shift, Lang } from "@/lib/worklog";
import { isWorkedShift, copy } from "@/lib/worklog";
import { supabase } from "@/lib/supabase";
import { MobileNav } from "@/components/mobile-nav";
import { PageHeader } from "@/components/ui/page-header";
import { PageState } from "@/components/ui/page-state";
import { useWorklogPreferences } from "@/hooks/use-worklog-preferences";

const messages = {
  en: {
    eyebrow:"YOUR MILESTONES", title:"Achievements", description:"A lifetime record of your work. Progress never resets at the end of the month.",
    load:"Loading achievements…", error:"Could not load your achievements", retry:"Try again", login:"Sign in to see your achievements", signIn:"Sign in",
    earned:"Unlocked", hours:"Lifetime hours", streak:"Best work streak", days:"days in a row", progress:"Progress", unlocked:"Achievement unlocked",
    categoryHours:"Lifetime hours", categoryStreak:"Consistency", hours100:"100 hours worked", hours200:"200 hours worked", hours300:"300 hours worked",
    streak5:"5 days without a break", streak7:"7 days without a break",
    hours100Desc:"Complete 100 hours across all recorded shifts.", hours200Desc:"Complete 200 hours across all recorded shifts.", hours300Desc:"Complete 300 hours across all recorded shifts.",
    streak5Desc:"Work at least once on 5 consecutive calendar days.", streak7Desc:"Work at least once on 7 consecutive calendar days.",
    calendar:"Calendar", analytics:"Analytics", achievements:"Achievements", profile:"Profile", settings:"Settings",
  },
  ru: {
    eyebrow:"ТВОИ ДОСТИЖЕНИЯ", title:"Достижения", description:"История твоих рабочих результатов. Прогресс не сбрасывается в конце месяца.",
    load:"Загружаем достижения…", error:"Не удалось загрузить достижения", retry:"Повторить", login:"Войди в аккаунт, чтобы увидеть достижения", signIn:"Войти",
    earned:"Получено", hours:"Часов за всё время", streak:"Лучшая серия", days:"дней подряд", progress:"Прогресс", unlocked:"Достижение получено",
    categoryHours:"Общее количество часов", categoryStreak:"Регулярность", hours100:"Отработать 100 ч", hours200:"Отработать 200 ч", hours300:"Отработать 300 ч",
    streak5:"5 дней без перерывов", streak7:"7 дней без перерывов",
    hours100Desc:"Набери 100 часов за всё время работы.", hours200Desc:"Набери 200 часов за всё время работы.", hours300Desc:"Набери 300 часов за всё время работы.",
    streak5Desc:"Отработай хотя бы одну смену 5 календарных дней подряд.", streak7Desc:"Отработай хотя бы одну смену 7 календарных дней подряд.",
    calendar:"Календарь", analytics:"Аналитика", achievements:"Достижения", profile:"Профиль", settings:"Настройки",
  },
  cs: {
    eyebrow:"VAŠE ÚSPĚCHY", title:"Úspěchy", description:"Celoživotní přehled pracovních výsledků. Pokrok se na konci měsíce neresetuje.",
    load:"Načítání úspěchů…", error:"Úspěchy se nepodařilo načíst", retry:"Zkusit znovu", login:"Přihlaste se pro zobrazení úspěchů", signIn:"Přihlásit se",
    earned:"Odemčeno", hours:"Hodin celkem", streak:"Nejdelší série", days:"dní v řadě", progress:"Pokrok", unlocked:"Úspěch odemčen",
    categoryHours:"Celkový počet hodin", categoryStreak:"Pravidelnost", hours100:"Odpracovat 100 h", hours200:"Odpracovat 200 h", hours300:"Odpracovat 300 h",
    streak5:"5 dní bez přestávky", streak7:"7 dní bez přestávky",
    hours100Desc:"Odpracujte celkem 100 hodin.", hours200Desc:"Odpracujte celkem 200 hodin.", hours300Desc:"Odpracujte celkem 300 hodin.",
    streak5Desc:"Odpracujte alespoň jednu směnu 5 kalendářních dní po sobě.", streak7Desc:"Odpracujte alespoň jednu směnu 7 kalendářních dní po sobě.",
    calendar:"Kalendář", analytics:"Analytika", achievements:"Úspěchy", profile:"Profil", settings:"Nastavení",
  },
} as const;

type Achievement = { id:string; title:string; description:string; target:number; value:number; icon:"clock"|"streak"; category:"hours"|"streak" };

function calculateBestStreak(shifts: Shift[]) {
  const dates = [...new Set(shifts.filter(isWorkedShift).map((shift) => shift.work_date))].sort();
  let best = 0, current = 0, previous: Date | null = null;
  for (const date of dates) {
    const parsed = parseISO(date);
    const consecutive = previous !== null && Math.round((parsed.getTime() - previous.getTime()) / 86400000) === 1;
    current = consecutive ? current + 1 : 1;
    best = Math.max(best, current);
    previous = parsed;
  }
  return best;
}

function AchievementCard({ item, lang, labels }: { item: Achievement; lang: Lang; labels: { unlocked:string; days:string } }) {
  const done = item.value >= item.target;
  const percent = Math.min(100, Math.round(item.value / item.target * 100));
  const formattedValue = item.category === "hours" ? Math.floor(item.value).toLocaleString(lang) : String(item.value);
  const icon = item.icon === "clock" ? <Clock3 size={23}/> : <Flame size={23}/>;
  return <article className={`achievement-card ${done ? "is-unlocked" : "is-locked"}`}>
    <div className="achievement-icon">{done ? <Trophy size={23}/> : icon}</div>
    <div className="achievement-copy">
      <h3>{item.title}</h3>
      <p>{item.description}</p>
      {done ? <div className="achievement-unlocked-label"><CheckCircle2 size={14}/>{labels.unlocked}</div> : <div className="achievement-progress"><div className="achievement-progress-track"><i style={{width:`${percent}%`}}/></div><small>{formattedValue} / {item.target}{item.category === "hours" ? " h" : ` ${labels.days}`}</small></div>}
    </div>
  </article>;
}

export default function AchievementsPage() {
  const { lang, setLang, theme, setTheme } = useWorklogPreferences("light");
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [state, setState] = useState<"loading"|"ready"|"error">("loading");
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [mobileMenu, setMobileMenu] = useState(false);
  const t = copy[lang], a = messages[lang];

  useEffect(() => {
    let active = true;
    const load = async () => {
      setState("loading"); setError("");
      try {
        if (!supabase) throw new Error(a.error);
        const { data, error: authError } = await supabase.auth.getSession();
        if (authError) throw authError;
        const user = data.session?.user;
        if (!user) { if (active) { setUserId(null); setShifts([]); setState("ready"); } return; }
        const rows = await loadUserShifts(user.id, { force: true });
        if (active) { setUserId(user.id); setShifts(rows); setState("ready"); }
      } catch (cause) {
        if (active) { setError(cause instanceof Error ? cause.message : a.error); setState("error"); }
      }
    };
    void load();
    return () => { active = false; };
  }, [reloadKey]);

  const worked = useMemo(() => shifts.filter(isWorkedShift), [shifts]);
  const lifetimeHours = worked.reduce((sum, shift) => sum + Number(shift.hours || 0), 0);
  const bestStreak = calculateBestStreak(worked);
  const items: Achievement[] = [
    {id:"hours-100",title:a.hours100,description:a.hours100Desc,target:100,value:lifetimeHours,icon:"clock",category:"hours"},
    {id:"hours-200",title:a.hours200,description:a.hours200Desc,target:200,value:lifetimeHours,icon:"clock",category:"hours"},
    {id:"hours-300",title:a.hours300,description:a.hours300Desc,target:300,value:lifetimeHours,icon:"clock",category:"hours"},
    {id:"streak-5",title:a.streak5,description:a.streak5Desc,target:5,value:bestStreak,icon:"streak",category:"streak"},
    {id:"streak-7",title:a.streak7,description:a.streak7Desc,target:7,value:bestStreak,icon:"streak",category:"streak"},
  ];
  const unlocked = items.filter((item) => item.value >= item.target).length;

  return <main className={`app-shell ${theme === "dark" ? "theme-dark" : ""}`}>
    <aside className="sidebar">
      <div className="brand"><Image className="brand-logo" src="/yk-logo.png" alt="YK" width={36} height={36} priority/><span className="brand-name">YK WorkLog</span></div>
      <nav>
        <Link href="/"><CalendarDays/>{a.calendar}</Link>
        <Link href="/analytics"><BarChart3/>{a.analytics}</Link>
        <a className="active" aria-current="page"><Award/>{a.achievements}</a>
        <Link href="/profile"><UserRound/>{a.profile}</Link>
      </nav>
      <div className="sidebar-bottom">
        <label className="language"><Globe2 size={15}/><select aria-label={t.language} value={lang} onChange={(event) => setLang(event.target.value as Lang)}><option value="en">English</option><option value="ru">Русский</option><option value="cs">Čeština</option></select></label>
        <button type="button" onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme === "light" ? <Moon/> : <Sun/>}{theme === "light" ? t.dark : t.light}</button>
        <Link href="/profile"><Settings2/>{t.settings}</Link>
      </div>
    </aside>
    <section className="content achievements-page">
      <PageHeader className="achievements-header" eyebrow={a.eyebrow} title={a.title} description={a.description}/>
      {state === "loading" ? <PageState kind="loading" title={a.load}/>
      : state === "error" ? <PageState kind="error" title={a.error} description={error} action={<button className="primary" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={16}/>{a.retry}</button>}/>
      : !userId ? <PageState kind="empty" title={a.login} action={<Link className="primary" href="/login">{a.signIn}</Link>}/>
      : <>
        <div className="achievements-summary">
          <div className="achievement-stat"><span>{a.earned}</span><strong>{unlocked} / {items.length}</strong></div>
          <div className="achievement-stat"><span>{a.hours}</span><strong>{Math.floor(lifetimeHours).toLocaleString(lang)} h</strong></div>
          <div className="achievement-stat"><span>{a.streak}</span><strong>{bestStreak} {a.days}</strong></div>
        </div>
        <div className="achievement-section-title"><h2>{a.categoryHours}</h2><span>{items.filter((item) => item.category === "hours" && item.value >= item.target).length} / 3</span></div>
        <div className="achievement-grid">{items.filter((item) => item.category === "hours").map((item) => <AchievementCard key={item.id} item={item} lang={lang} labels={a}/>)}</div>
        <div className="achievement-section-title"><h2>{a.categoryStreak}</h2><span>{items.filter((item) => item.category === "streak" && item.value >= item.target).length} / 2</span></div>
        <div className="achievement-grid">{items.filter((item) => item.category === "streak").map((item) => <AchievementCard key={item.id} item={item} lang={lang} labels={a}/>)}</div>
      </>}
    </section>
    <MobileNav active="achievements" calendar={a.calendar} analytics={a.analytics} achievements={a.achievements} profile={a.profile} settings={t.settings} onSettings={() => setMobileMenu(true)}/>
    {mobileMenu && <div className="overlay mobile-sheet-overlay" onMouseDown={() => setMobileMenu(false)}><section className="mobile-sheet" role="dialog" aria-modal="true" aria-label={t.settings} onMouseDown={(event) => event.stopPropagation()}><span className="sheet-handle"/><div className="mobile-sheet-head"><h2>{t.settings}</h2><button type="button" className="close" onClick={() => setMobileMenu(false)} aria-label={t.close}>×</button></div><div className="mobile-setting-row"><span>{t.theme}</span><button type="button" className="setting-action" onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme === "light" ? <Moon/> : <Sun/>}{theme === "light" ? t.dark : t.light}</button></div><div className="mobile-setting-row"><span>{t.language}</span><label className="language"><Globe2 size={15}/><select aria-label={t.language} value={lang} onChange={(event) => setLang(event.target.value as Lang)}><option value="en">English</option><option value="ru">Русский</option><option value="cs">Čeština</option></select></label></div></section></div>}
  </main>;
}
