import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/telegram-server";
import { syncConnecteamStaffSchedule } from "@/lib/connecteam-staff-sync";

export const runtime = "nodejs";
export const maxDuration = 60;

function isCronRequest(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  return Boolean(secret) && request.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(request: Request) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const month = new URL(request.url).searchParams.get("month") || undefined;
    return NextResponse.json(await syncConnecteamStaffSchedule(month));
  } catch (error) {
    console.error("Connecteam staff sync failed", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Connecteam sync failed." }, { status: 500 });
  }
}

export async function POST() {
  const user = await getAuthenticatedUser();
  if ((user?.email || "").trim().toLowerCase() !== "admin@gmail.com") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await syncConnecteamStaffSchedule());
  } catch (error) {
    console.error("Connecteam staff sync failed", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Connecteam sync failed." }, { status: 500 });
  }
}
