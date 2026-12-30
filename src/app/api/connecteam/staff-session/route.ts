import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/telegram-server";
import { getConnecteamStaffSessionStatus, saveConnecteamStaffSession } from "@/lib/connecteam-staff-sync";

export const runtime = "nodejs";

async function isAdmin() {
  const user = await getAuthenticatedUser();
  return (user?.email || "").trim().toLowerCase() === "admin@gmail.com";
}

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(await getConnecteamStaffSessionStatus());
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to read session status." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json() as { cookie?: unknown; csrf?: unknown };
    if (typeof body.cookie !== "string" || typeof body.csrf !== "string") {
      return NextResponse.json({ error: "Provide both Cookie and CSRF token." }, { status: 400 });
    }
    await saveConnecteamStaffSession(body.cookie, body.csrf);
    return NextResponse.json({ ok: true, message: "Connecteam session verified and saved securely." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to save Connecteam session." }, { status: 400 });
  }
}
