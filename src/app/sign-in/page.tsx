import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { getSessionUser } from "@/lib/auth0";
import { safeReturnTo } from "@/lib/safe-return-to";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstParam(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const returnTo = safeReturnTo(firstParam(params.redirect_url));
  const session = await getSessionUser();
  const rawError = firstParam(params.error);
  let authError: string | null = null;
  if (rawError) {
    try {
      authError = decodeURIComponent(rawError).replace(/\+/g, " ");
    } catch {
      authError = "Sign-in failed. Please try again.";
    }
  }

  return (
    <AuthShell subtitle="Sign in to your workspace">
      <AuthForm
        mode="sign-in"
        returnTo={returnTo}
        signedInEmail={session?.email}
        authError={authError}
      />
    </AuthShell>
  );
}
