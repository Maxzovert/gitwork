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
  if (firstParam(params.reset) === "success") {
    authError = null;
  }

  return (
    <AuthShell subtitle="Sign in to your workspace">
      {firstParam(params.reset) === "success" ? (
        <p className="mb-4 rounded-lg bg-[#eef6ee] px-3 py-2 text-sm text-[#1b5e20]">
          Password updated. You can sign in now.
        </p>
      ) : null}
      <AuthForm
        mode="sign-in"
        returnTo={returnTo}
        signedInEmail={session?.email}
        authError={authError}
      />
    </AuthShell>
  );
}
