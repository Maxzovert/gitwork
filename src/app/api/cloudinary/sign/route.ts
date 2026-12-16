import { createHash } from "crypto";
import { NextResponse } from "next/server";

import { getSessionUser } from "@/lib/auth0";
import { AccountBannedError, assertUserNotBanned } from "@/lib/user-access";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

/**
 * Short-lived signed Cloudinary upload params for authenticated users.
 * Prefer this over a public unsigned upload preset.
 */
export async function POST() {
  const session = await getSessionUser();
  if (!session?.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await assertUserNotBanned(session.userId);
  } catch (error) {
    if (error instanceof AccountBannedError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }

  const limited = await rateLimit({
    key: `cloudinary-sign:${session.userId}`,
    limit: 20,
    windowMs: 60_000,
  });
  if (!limited.ok) {
    return NextResponse.json({ error: "Too many upload requests" }, { status: 429 });
  }

  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  const folder =
    process.env.CLOUDINARY_FOLDER?.trim() ||
    process.env.NEXT_PUBLIC_CLOUDINARY_FOLDER?.trim() ||
    "gitwork/meetings";

  if (!cloudName || !apiKey || !apiSecret) {
    return NextResponse.json(
      {
        error:
          "Signed Cloudinary uploads are not configured. Set CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.",
      },
      { status: 503 },
    );
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const paramsToSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = createHash("sha1").update(paramsToSign).digest("hex");

  return NextResponse.json({
    cloudName,
    apiKey,
    timestamp,
    folder,
    signature,
  });
}
