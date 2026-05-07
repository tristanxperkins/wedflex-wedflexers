import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient, errStr } from "@/app/lib/api-helpers";

const DEMO_ENABLED = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

/** POST /api/demo/create-user — create a fresh un-onboarded user for demo purposes.
 * Only available when NEXT_PUBLIC_DEMO_MODE=true. */
export async function POST(req: NextRequest) {
  if (!DEMO_ENABLED) {
    return NextResponse.json({ ok: false, error: "Demo mode is not enabled" }, { status: 403 });
  }

  try {
    const admin = createAdminClient();

    const randomSuffix = Math.random().toString(36).slice(2, 10);
    const email = `demo+${randomSuffix}@wedflexdemo.invalid`;

    const { data: userData, error: createError } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
    });

    if (createError || !userData.user) {
      return NextResponse.json(
        { ok: false, error: createError?.message ?? "Failed to create user" },
        { status: 500 }
      );
    }

    const origin = req.headers.get("origin") ?? process.env.NEXT_PUBLIC_APP_ORIGIN ?? "";
    const redirectTo = `${origin}/auth/callback?next=/earn-money`;

    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
      options: { redirectTo },
    });

    if (linkError || !linkData?.properties?.action_link) {
      return NextResponse.json(
        { ok: false, error: linkError?.message ?? "Failed to generate sign-in link" },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, url: linkData.properties.action_link });
  } catch (e) {
    return NextResponse.json({ ok: false, error: errStr(e) }, { status: 500 });
  }
}
