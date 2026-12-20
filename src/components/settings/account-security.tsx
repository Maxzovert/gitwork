"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import { api } from "@/trpc/react";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/password-input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  SettingsCard,
  SettingsField,
  SettingsInput,
} from "@/components/settings/settings-ui";
import { cn } from "@/lib/utils";

type SetupStep = "choose" | "setup" | "verify" | "backup";
type TwoFaMethod = "authenticator" | "email";

function MethodBadge({
  connected,
  label,
}: {
  connected: boolean;
  label: string;
}) {
  return (
    <span
      className={
        connected
          ? "inline-flex items-center rounded-md bg-[#e8f3ec] px-2 py-0.5 text-[11px] font-semibold text-[#1f6b3a]"
          : "inline-flex items-center rounded-md bg-[#f3f0ee] px-2 py-0.5 text-[11px] font-semibold text-[#696969]"
      }
    >
      {connected ? "Connected" : "Not connected"} · {label}
    </span>
  );
}

function Toggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-7 w-11 shrink-0 rounded-full transition-colors duration-150",
        checked ? "bg-[#171717]" : "bg-[#E2E0DC]",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow-sm transition-transform duration-150",
          checked && "translate-x-4",
        )}
      />
    </button>
  );
}

export function AccountSecurityPanel() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const utils = api.useUtils();
  const { data, isLoading } = api.security.getAccountSecurity.useQuery();

  const [password, setPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");

  const [setupOpen, setSetupOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [setupStep, setSetupStep] = useState<SetupStep>("choose");
  const [selectedMethod, setSelectedMethod] =
    useState<TwoFaMethod>("authenticator");
  const [totpCode, setTotpCode] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [setupSecret, setSetupSecret] = useState<string | null>(null);
  const [setupQr, setSetupQr] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenCode, setRegenCode] = useState("");

  useEffect(() => {
    const google = searchParams.get("google");
    const error = searchParams.get("error");
    if (google === "linked") {
      toast.success("Google is connected. You can use it to sign in.");
      void utils.security.getAccountSecurity.invalidate();
      void utils.settings.getProfile.invalidate();
    } else if (google === "already") {
      toast.message("Google is already connected on this account.");
    } else if (error) {
      toast.error(error);
    }
  }, [searchParams, utils.security.getAccountSecurity, utils.settings.getProfile]);

  const setPasswordMutation = api.security.setPassword.useMutation({
    onSuccess: async (result) => {
      setPassword("");
      setCurrentPassword("");
      await utils.security.getAccountSecurity.invalidate();
      await utils.settings.getProfile.invalidate();
      toast.success(
        result.added
          ? "Password added. You can also sign in with email."
          : "Password updated.",
      );
    },
    onError: (err) => toast.error(err.message),
  });

  const beginTotp = api.security.beginTotpSetup.useMutation({
    onSuccess: (result) => {
      setSetupSecret(result.secret);
      setSetupQr(result.qrDataUrl);
      setTotpCode("");
      setSetupStep("setup");
    },
    onError: (err) => toast.error(err.message),
  });

  const confirmTotp = api.security.confirmTotpSetup.useMutation({
    onSuccess: async (result) => {
      setBackupCodes(result.backupCodes);
      setSetupStep("backup");
      await utils.security.getAccountSecurity.invalidate();
      router.refresh();
      toast.success("Two-factor authentication is on.");
    },
    onError: (err) => toast.error(err.message),
  });

  const disableTotp = api.security.disableTotp.useMutation({
    onSuccess: async () => {
      setDisableCode("");
      setDisablePassword("");
      setBackupCodes(null);
      setDisableOpen(false);
      await utils.security.getAccountSecurity.invalidate();
      router.refresh();
      toast.success("Two-factor authentication is off.");
    },
    onError: (err) => toast.error(err.message),
  });

  const regenerateBackup = api.security.regenerateBackupCodes.useMutation({
    onSuccess: (result) => {
      setBackupCodes(result.backupCodes);
      setRegenCode("");
      setRegenOpen(false);
      setSetupOpen(true);
      setSetupStep("backup");
      toast.success("New backup codes ready. Store them somewhere safe.");
    },
    onError: (err) => toast.error(err.message),
  });

  function resetSetupState() {
    setSetupStep("choose");
    setSelectedMethod("authenticator");
    setSetupSecret(null);
    setSetupQr(null);
    setTotpCode("");
    setCopied(false);
  }

  function closeSetupModal(force = false) {
    if (!force && setupStep === "backup") {
      // Still allow close after success; codes are one-time shown.
    }
    setSetupOpen(false);
    if (setupStep !== "backup") {
      resetSetupState();
    } else {
      setSetupSecret(null);
      setSetupQr(null);
      setTotpCode("");
      setSetupStep("choose");
    }
  }

  function onToggleTwoFa(next: boolean) {
    if (!data) return;
    if (next && !data.totpEnabled) {
      resetSetupState();
      setBackupCodes(null);
      setSetupOpen(true);
      return;
    }
    if (!next && data.totpEnabled) {
      setDisableCode("");
      setDisablePassword("");
      setDisableOpen(true);
    }
  }

  function continueWithMethod() {
    if (selectedMethod !== "authenticator") {
      toast.message("Email one-time codes are coming soon.");
      return;
    }
    beginTotp.mutate();
  }

  async function copyBackupCodes() {
    if (!backupCodes?.length) return;
    await navigator.clipboard.writeText(backupCodes.join("\n"));
    setCopied(true);
    toast.success("Backup codes copied");
    window.setTimeout(() => setCopied(false), 1500);
  }

  if (isLoading || !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SettingsCard
        title="Sign-in methods"
        description="Connect Google or add a password so you can sign in more than one way."
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#E2E0DC] bg-white px-4 py-3">
            <div>
              <p className="text-sm font-medium text-[#171717]">Google</p>
              <p className="mt-1 text-xs text-[#737373]">
                {data.googleConnected
                  ? "This account was linked with Google. You can keep using Continue with Google on the sign-in page."
                  : "Connect the Google account that matches this email to use it as a sign-in method."}
              </p>
              <div className="mt-2">
                <MethodBadge
                  connected={data.googleConnected}
                  label={data.googleConnected ? "Google login" : "Google"}
                />
              </div>
            </div>
            {!data.googleConnected ? (
              <Button
                type="button"
                className="h-9 rounded-lg bg-[#171717] px-3 text-sm text-white hover:bg-[#303030]"
                asChild
              >
                <a href="/api/auth/google/connect">Connect Google</a>
              </Button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-sm text-[#1f6b3a]">
                <Check className="size-4" />
                Ready for login
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#E2E0DC] bg-white px-4 py-3">
            <div>
              <p className="text-sm font-medium text-[#171717]">GitHub</p>
              <p className="mt-1 text-xs text-[#737373]">
                Used for repository access and optional sign-in.
              </p>
              <div className="mt-2">
                <MethodBadge
                  connected={data.githubConnected}
                  label="GitHub"
                />
              </div>
            </div>
            {!data.githubConnected ? (
              <Button
                type="button"
                variant="outline"
                className="h-9 rounded-lg border-[#E2E0DC] bg-white px-3 text-sm"
                asChild
              >
                <a href="/api/auth/github?intent=connect&returnTo=/settings?tab=security">
                  Connect GitHub
                </a>
              </Button>
            ) : null}
          </div>
        </div>
      </SettingsCard>

      <SettingsCard
        title={data.hasPassword ? "Password" : "Add a password"}
        description={
          data.hasPassword
            ? "Change the password used for email sign-in."
            : data.googleConnected
              ? "This account was created with Google. Add a password if you also want email sign-in."
              : "Create a password so you can sign in with email."
        }
        footer={
          <Button
            type="button"
            className="h-9 rounded-lg bg-[#171717] px-3 text-sm text-white hover:bg-[#303030] disabled:opacity-40"
            disabled={
              password.length < 8 ||
              setPasswordMutation.isPending ||
              (data.hasPassword && !currentPassword)
            }
            onClick={() =>
              setPasswordMutation.mutate({
                password,
                currentPassword: data.hasPassword
                  ? currentPassword
                  : undefined,
              })
            }
          >
            {setPasswordMutation.isPending ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Saving…
              </>
            ) : data.hasPassword ? (
              "Update password"
            ) : (
              "Add password"
            )}
          </Button>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {data.hasPassword ? (
            <SettingsField label="Current password" htmlFor="current-password">
              <PasswordInput
                id="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                className="h-10 rounded-lg border-[#E2E0DC] bg-white"
              />
            </SettingsField>
          ) : null}
          <SettingsField
            label={data.hasPassword ? "New password" : "Password"}
            htmlFor="new-password"
            hint="At least 8 characters."
          >
            <PasswordInput
              id="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              className="h-10 rounded-lg border-[#E2E0DC] bg-white"
            />
          </SettingsField>
        </div>
      </SettingsCard>

      <SettingsCard
        title="Two-factor authentication"
        description="Add a second step after your password or Google sign-in."
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E2E0DC] bg-white px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#171717]">
                Require a second factor
              </p>
              <p className="mt-1 text-xs text-[#737373]">
                {data.totpEnabled
                  ? `On · authenticator app · ${data.backupCodesRemaining} backup code${data.backupCodesRemaining === 1 ? "" : "s"} left`
                  : "Off · turn on to choose an authenticator or email OTP"}
              </p>
            </div>
            <Toggle
              checked={data.totpEnabled}
              onChange={onToggleTwoFa}
              disabled={beginTotp.isPending || disableTotp.isPending}
            />
          </div>

          {data.totpEnabled ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-9 rounded-lg border-[#E2E0DC] px-3 text-sm"
                onClick={() => {
                  setRegenCode("");
                  setRegenOpen(true);
                }}
              >
                <KeyRound className="size-4" />
                New backup codes
              </Button>
            </div>
          ) : null}
        </div>
      </SettingsCard>

      {/* Enable 2FA modal */}
      <Dialog
        open={setupOpen}
        onOpenChange={(open) => {
          if (!open) closeSetupModal();
          else setSetupOpen(true);
        }}
      >
        <DialogContent
          showCloseButton={setupStep !== "backup"}
          className="max-h-[min(90vh,720px)] gap-0 overflow-hidden border-[#d1cdc7] bg-[#fcfbfa] p-0 sm:max-w-lg"
          onInteractOutside={(event) => {
            if (setupStep === "backup") event.preventDefault();
          }}
          onEscapeKeyDown={(event) => {
            if (setupStep === "backup") event.preventDefault();
          }}
        >
          <DialogHeader className="border-b border-[#d1cdc7] bg-[#f3f0ee] px-5 py-4 pr-12 text-left">
            <DialogTitle className="font-display text-lg tracking-[-0.02em] text-[#141413]">
              {setupStep === "choose"
                ? "Choose a 2FA method"
                : setupStep === "setup"
                  ? "Set up authenticator"
                  : setupStep === "verify"
                    ? "Confirm authenticator"
                    : "Save your backup codes"}
            </DialogTitle>
            <DialogDescription className="text-sm text-[#696969]">
              {setupStep === "choose"
                ? "Pick how you want to receive one-time codes at sign-in."
                : setupStep === "setup"
                  ? "Scan the QR code with your authenticator app, then continue."
                  : setupStep === "verify"
                    ? "Enter the 6-digit code from your app to finish."
                    : "Each code works once. Store them somewhere safe, then close."}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[min(60vh,480px)] overflow-y-auto px-5 py-5">
            {setupStep === "choose" ? (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => setSelectedMethod("authenticator")}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition",
                    selectedMethod === "authenticator"
                      ? "border-[#141413] bg-white shadow-[0_8px_24px_-18px_rgba(20,20,19,0.45)]"
                      : "border-[#E2E0DC] bg-white hover:border-[#141413]/30",
                  )}
                >
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#141413] text-[#f3f0ee]">
                    <Smartphone className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[#171717]">
                        Authenticator app
                      </span>
                      <span className="rounded-md bg-[#e8f3ec] px-1.5 py-0.5 text-[10px] font-semibold text-[#1f6b3a]">
                        Recommended
                      </span>
                    </span>
                    <span className="mt-1 block text-xs text-[#737373]">
                      Google Authenticator, 1Password, Authy, or any TOTP app.
                      Works offline.
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedMethod("email")}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition",
                    selectedMethod === "email"
                      ? "border-[#141413] bg-white"
                      : "border-[#E2E0DC] bg-white hover:border-[#141413]/30",
                  )}
                >
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#f3f0ee] text-[#141413]">
                    <Mail className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[#171717]">
                        Email one-time code
                      </span>
                      <span className="rounded-md bg-[#f3f0ee] px-1.5 py-0.5 text-[10px] font-semibold text-[#696969]">
                        Soon
                      </span>
                    </span>
                    <span className="mt-1 block text-xs text-[#737373]">
                      Send a code to {data.email}. Not available yet — choose
                      authenticator for now.
                    </span>
                  </span>
                </button>
              </div>
            ) : null}

            {setupStep === "setup" && setupQr && setupSecret ? (
              <div className="space-y-4">
                <div className="flex justify-center">
                  <Image
                    src={setupQr}
                    alt="Authenticator QR code"
                    width={200}
                    height={200}
                    unoptimized
                    className="size-[200px] rounded-xl border border-[#E2E0DC] bg-white"
                  />
                </div>
                <div>
                  <p className="text-xs font-medium text-[#696969]">
                    Or enter this key manually
                  </p>
                  <code className="mt-1.5 block break-all rounded-lg bg-[#f3f0ee] px-3 py-2 font-mono text-xs text-[#171717]">
                    {setupSecret}
                  </code>
                </div>
              </div>
            ) : null}

            {setupStep === "verify" ? (
              <SettingsField label="6-digit code" htmlFor="totp-confirm-modal">
                <SettingsInput
                  id="totp-confirm-modal"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  className="tracking-[0.2em]"
                />
              </SettingsField>
            ) : null}

            {setupStep === "backup" && backupCodes?.length ? (
              <div className="space-y-3">
                <ul className="grid gap-1.5 sm:grid-cols-2">
                  {backupCodes.map((code) => (
                    <li
                      key={code}
                      className="rounded-md bg-[#f3f0ee] px-3 py-1.5 font-mono text-sm text-[#171717]"
                    >
                      {code}
                    </li>
                  ))}
                </ul>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 w-full rounded-lg border-[#E2E0DC]"
                  onClick={() => void copyBackupCodes()}
                >
                  {copied ? (
                    <Check className="size-3.5" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                  {copied ? "Copied" : "Copy codes"}
                </Button>
              </div>
            ) : null}
          </div>

          <DialogFooter className="border-t border-[#d1cdc7] bg-white px-5 py-4 sm:justify-between">
            {setupStep === "choose" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 rounded-lg border-[#E2E0DC]"
                  onClick={() => closeSetupModal()}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  className="h-9 rounded-lg bg-[#171717] px-3 text-sm text-white hover:bg-[#303030]"
                  disabled={beginTotp.isPending}
                  onClick={continueWithMethod}
                >
                  {beginTotp.isPending ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Preparing…
                    </>
                  ) : (
                    "Continue"
                  )}
                </Button>
              </>
            ) : null}

            {setupStep === "setup" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 rounded-lg border-[#E2E0DC]"
                  onClick={() => setSetupStep("choose")}
                >
                  Back
                </Button>
                <Button
                  type="button"
                  className="h-9 rounded-lg bg-[#171717] px-3 text-sm text-white hover:bg-[#303030]"
                  onClick={() => setSetupStep("verify")}
                >
                  I scanned it
                </Button>
              </>
            ) : null}

            {setupStep === "verify" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 rounded-lg border-[#E2E0DC]"
                  onClick={() => setSetupStep("setup")}
                >
                  Back
                </Button>
                <Button
                  type="button"
                  className="h-9 rounded-lg bg-[#171717] px-3 text-sm text-white hover:bg-[#303030]"
                  disabled={
                    totpCode.trim().length < 6 || confirmTotp.isPending
                  }
                  onClick={() => confirmTotp.mutate({ code: totpCode })}
                >
                  {confirmTotp.isPending ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Enabling…
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="size-4" />
                      Enable 2FA
                    </>
                  )}
                </Button>
              </>
            ) : null}

            {setupStep === "backup" ? (
              <Button
                type="button"
                className="ml-auto h-9 rounded-lg bg-[#171717] px-3 text-sm text-white hover:bg-[#303030]"
                onClick={() => {
                  setBackupCodes(null);
                  closeSetupModal(true);
                  resetSetupState();
                }}
              >
                Done
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Disable 2FA modal */}
      <Dialog open={disableOpen} onOpenChange={setDisableOpen}>
        <DialogContent className="gap-0 overflow-hidden border-[#d1cdc7] bg-[#fcfbfa] p-0 sm:max-w-md">
          <DialogHeader className="border-b border-[#d1cdc7] bg-[#f3f0ee] px-5 py-4 pr-12 text-left">
            <DialogTitle className="font-display text-lg tracking-[-0.02em] text-[#141413]">
              Turn off two-factor authentication
            </DialogTitle>
            <DialogDescription className="text-sm text-[#696969]">
              Confirm with an authenticator or backup code
              {data.hasPassword ? " and your password" : ""}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 px-5 py-5">
            <SettingsField
              label="Authenticator or backup code"
              htmlFor="disable-code-modal"
            >
              <SettingsInput
                id="disable-code-modal"
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value)}
                placeholder="123456"
              />
            </SettingsField>
            {data.hasPassword ? (
              <SettingsField label="Password" htmlFor="disable-password-modal">
                <PasswordInput
                  id="disable-password-modal"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  className="h-10 rounded-lg border-[#E2E0DC] bg-white"
                />
              </SettingsField>
            ) : null}
          </div>
          <DialogFooter className="border-t border-[#d1cdc7] bg-white px-5 py-4">
            <Button
              type="button"
              variant="outline"
              className="h-9 rounded-lg border-[#E2E0DC]"
              onClick={() => setDisableOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="h-9 rounded-lg bg-[#8a1f11] px-3 text-sm text-white hover:bg-[#6e180e]"
              disabled={
                !disableCode ||
                disableTotp.isPending ||
                (data.hasPassword && !disablePassword)
              }
              onClick={() =>
                disableTotp.mutate({
                  code: disableCode,
                  password: data.hasPassword ? disablePassword : undefined,
                })
              }
            >
              {disableTotp.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : null}
              Turn off 2FA
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Regenerate backup codes */}
      <Dialog open={regenOpen} onOpenChange={setRegenOpen}>
        <DialogContent className="gap-0 overflow-hidden border-[#d1cdc7] bg-[#fcfbfa] p-0 sm:max-w-md">
          <DialogHeader className="border-b border-[#d1cdc7] bg-[#f3f0ee] px-5 py-4 pr-12 text-left">
            <DialogTitle className="font-display text-lg tracking-[-0.02em] text-[#141413]">
              Generate new backup codes
            </DialogTitle>
            <DialogDescription className="text-sm text-[#696969]">
              Enter a current authenticator code. Old backup codes stop working.
            </DialogDescription>
          </DialogHeader>
          <div className="px-5 py-5">
            <SettingsField label="Authenticator code" htmlFor="regen-code-modal">
              <SettingsInput
                id="regen-code-modal"
                value={regenCode}
                onChange={(e) => setRegenCode(e.target.value)}
                inputMode="numeric"
                placeholder="123456"
              />
            </SettingsField>
          </div>
          <DialogFooter className="border-t border-[#d1cdc7] bg-white px-5 py-4">
            <Button
              type="button"
              variant="outline"
              className="h-9 rounded-lg border-[#E2E0DC]"
              onClick={() => setRegenOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="h-9 rounded-lg bg-[#171717] px-3 text-sm text-white hover:bg-[#303030]"
              disabled={
                regenCode.trim().length < 6 || regenerateBackup.isPending
              }
              onClick={() => regenerateBackup.mutate({ code: regenCode })}
            >
              {regenerateBackup.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : null}
              Generate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
