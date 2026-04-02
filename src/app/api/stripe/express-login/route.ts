import { NextResponse, type NextRequest } from "next/server";
import Stripe from "stripe";
import { createUserClient, createAdminClient, requireAuth, rateLimitKey, errStr } from "@/app/lib/api-helpers";
import { checkRateLimit, RATE_LIMITS } from "@/app/lib/rate-limit";

export async function POST(req: NextRequest) {
  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
    const supabase = await createUserClient();
    const { user, response } = await requireAuth(supabase);
    if (!user) return response!;

    const rl = checkRateLimit(rateLimitKey(req, user.id), RATE_LIMITS.sensitive);
    if (rl) return rl;

    // Service-role client to get Stripe account id
    const adminSb = createAdminClient();

    const { data: profile, error: pErr } = await adminSb
      .from("profiles")
      .select("stripe_account_id")
      .eq("id", user.id)
      .single();

    if (pErr) {
      return NextResponse.json({ ok: false, error: pErr.message }, { status: 400 });
    }
    if (!profile?.stripe_account_id) {
      return NextResponse.json(
        { ok: false, error: "No Stripe account linked yet" },
        { status: 400 },
      );
    }

    const loginLink = await stripe.accounts.createLoginLink(
      profile.stripe_account_id
    );

    return NextResponse.json({ ok: true, url: loginLink.url });
  } catch (e) {
    return NextResponse.json({ ok: false, error: errStr(e) }, { status: 500 });
  }
}
