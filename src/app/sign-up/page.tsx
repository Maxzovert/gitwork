import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { getSessionUser } from "@/lib/auth0";
import { safeReturnTo } from "@/lib/safe-return-to";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstParam(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const returnTo = safeReturnTo(firstParam(params.redirect_url));
  const session = await getSessionUser();

  return (
    <AuthShell subtitle="Create your workspace">
      <AuthForm
        mode="sign-up"
        returnTo={returnTo}
        signedInEmail={session?.email}
      />
    </AuthShell>
  );
}
