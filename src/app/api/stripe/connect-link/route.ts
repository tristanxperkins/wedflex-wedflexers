import { NextResponse, type NextRequest } from "next/server";
import Stripe from "stripe";
import { createUserClient, requireAuth, rateLimitKey, errStr } from "@/app/lib/api-helpers";
import { checkRateLimit, RATE_LIMITS } from "@/app/lib/rate-limit";

export async function POST(req: NextRequest) {
  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
    const supabase = await createUserClient();
    const { user, response } = await requireAuth(supabase);
    if (!user) return response!;

    const rl = checkRateLimit(rateLimitKey(req, user.id), RATE_LIMITS.sensitive);
    if (rl) return rl;

    const { data: profile, error: pErr } = await supabase
      .from("profiles")
      .select("id, stripe_account_id")
      .eq("id", user.id)
      .single();

    if (pErr) {
      return NextResponse.json({ ok: false, error: pErr.message }, { status: 400 });
    }

    let accountId = profile?.stripe_account_id as string | null;

    // Create an Express connected account if the user doesn't have one yet
    if (!accountId) {
      const account = await stripe.accounts.create({
        type: "express",
        email: user.email ?? undefined,
        business_type: "individual",
        capabilities: {
          card_payments: { requested: true },
          transfers: { requested: true },
        },
        business_profile: {
          mcc: "7299",
          product_description: "I provide wedding-related services to couples via WedFlex.",
          url: "https://wedflex.com",
        },
        metadata: {
          supabase_user_id: user.id,
        },
      });

      accountId = account.id;

      const { error: uErr } = await supabase
        .from("profiles")
        .update({ stripe_account_id: accountId })
        .eq("id", user.id);

      if (uErr) {
        return NextResponse.json({ ok: false, error: uErr.message }, { status: 500 });
      }
    }

    const origin = req.headers.get("origin") ?? process.env.NEXT_PUBLIC_APP_ORIGIN ?? "";

    const link = await stripe.accountLinks.create({
      account: accountId,
      type: "account_onboarding",
      refresh_url: `${origin}/earn-money?step=2`,
      return_url: `${origin}/earn-money?step=3`,
    });

    return NextResponse.json({ ok: true, url: link.url });
  } catch (e) {
    return NextResponse.json({ ok: false, error: errStr(e) }, { status: 500 });
  }
}
