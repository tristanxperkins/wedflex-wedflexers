import { NextResponse, type NextRequest } from "next/server";
import { UpdatePaymentStatusSchema, zodError } from "@/app/lib/validation";
import { createUserClient, requireAuth, rateLimitKey, errStr } from "@/app/lib/api-helpers";
import { checkRateLimit, RATE_LIMITS } from "@/app/lib/rate-limit";

export async function GET() {
  return NextResponse.json({ ok: true });
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await ctx.params;

    const json = await req.json();
    const parsed = UpdatePaymentStatusSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(zodError(parsed), { status: 400 });
    }

    const { status } = parsed.data;

    const sb = await createUserClient();
    const { user, response } = await requireAuth(sb);
    if (!user) return response!;

    const rl = checkRateLimit(rateLimitKey(req, user.id), RATE_LIMITS.sensitive);
    if (rl) return rl;

    // Ensure payment belongs to this couple and is currently escrowed
    const { data: pay, error: pErr } = await sb
      .from("payments")
      .select("id, couple_id, status")
      .eq("id", id)
      .single();

    if (pErr || !pay) return NextResponse.json({ ok: false, error: "Payment not found" }, { status: 404 });
    if (pay.couple_id !== user.id) return NextResponse.json({ ok: false, error: "Not authorized" }, { status: 403 });
    if (pay.status !== "escrowed") return NextResponse.json({ ok: false, error: "Only escrowed payments can be updated" }, { status: 400 });

    const stamp = status === "released"
      ? { released_at: new Date().toISOString() }
      : { refunded_at: new Date().toISOString() };

    const { error: updErr } = await sb
      .from("payments")
      .update({ status, ...stamp })
      .eq("id", id);

    if (updErr) return NextResponse.json({ ok: false, error: updErr.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: errStr(e) }, { status: 500 });
  }
}
