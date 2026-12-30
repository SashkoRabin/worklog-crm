import { NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { createAdminClient, getAuthenticatedUser } from "@/lib/telegram-server";
import { saveConnecteamStaffSession } from "@/lib/connecteam-staff-sync";

export const runtime = "nodejs";
const ADMIN_EMAIL = "admin@gmail.com";
const hashCode = (code: string) => createHash("sha256").update(code.trim().toUpperCase()).digest("hex");

async function isAdmin() {
  const user = await getAuthenticatedUser();
  return (user?.email || "").trim().toLowerCase() === ADMIN_EMAIL;
}

export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const code = randomBytes(5).toString("hex").toUpperCase();
  const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
  const { error } = await createAdminClient().from("connecteam_session_pairings").upsert({
    id: "active", code_hash: hashCode(code), expires_at: expiresAt, used_at: null, created_at: new Date().toISOString(),
  }, { onConflict: "id" });
  if (error) return NextResponse.json({ error: "Unable to create pairing code. Apply the extension pairing migration first." }, { status: 500 });
  return NextResponse.json({ code, expiresAt });
}

export async function PUT(request: Request) {
  try {
    const body = await request.json() as { code?: unknown; cookie?: unknown; csrf?: unknown };
    if (typeof body.code !== "string" || typeof body.cookie !== "string" || typeof body.csrf !== "string") {
      return NextResponse.json({ error: "Pairing code or captured session data is missing." }, { status: 400 });
    }
    const db = createAdminClient();
    const now = new Date().toISOString();
    const { data: pairing, error: lookupError } = await db.from("connecteam_session_pairings")
      .select("id,expires_at,used_at").eq("id", "active").eq("code_hash", hashCode(body.code)).maybeSingle();
    if (lookupError || !pairing || pairing.used_at || pairing.expires_at <= now) {
      return NextResponse.json({ error: "Pairing code is invalid, expired, or already used. Generate a new code in WorkLog." }, { status: 401 });
    }
    const { data: claimed, error: claimError } = await db.from("connecteam_session_pairings")
      .update({ used_at: now }).eq("id", "active").eq("code_hash", hashCode(body.code)).is("used_at", null)
      .gt("expires_at", now).select("id").maybeSingle();
    if (claimError || !claimed) return NextResponse.json({ error: "Pairing code was already used or expired." }, { status: 409 });
    try {
      await saveConnecteamStaffSession(body.cookie, body.csrf);
      return NextResponse.json({ ok: true, message: "Connecteam session verified and saved." });
    } catch (error) {
      console.error("Connecteam extension session validation failed", error);
      return NextResponse.json({ error: "Connecteam rejected the captured session. Open Connecteam, reload it, and pair again." }, { status: 422 });
    }
  } catch (error) {
    console.error("Connecteam extension pairing failed", error);
    return NextResponse.json({ error: "Unable to complete Connecteam pairing." }, { status: 500 });
  }
}
