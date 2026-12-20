import { requireSignedInMfa } from "@/lib/mfa-gate";

export const dynamic = "force-dynamic";

export default async function InviteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireSignedInMfa("/projects");
  return children;
}
