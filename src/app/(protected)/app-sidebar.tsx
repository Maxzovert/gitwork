"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useUser } from "@auth0/nextjs-auth0";
import {
  BookOpen,
  Bot,
  Coins,
  Gift,
  GitPullRequestArrow,
  LayoutDashboard,
  Lock,
  Network,
  Presentation,
  Settings,
  Tag,
  Users,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { BuyCreditsDialog } from "@/components/buy-credits-dialog";
import { PromoClaimDialog } from "@/components/promo-claim-dialog";
import { GitworkLogo } from "@/components/gitwork-logo";
import { planAllows } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { api } from "@/trpc/react";

function Appsidebar() {
  const pathname = usePathname();
  const { open } = useSidebar();
  const { user: auth0User } = useUser();
  const [buyOpen, setBuyOpen] = useState(false);
  const [promoOpen, setPromoOpen] = useState(false);
  const profile = api.settings.getProfile.useQuery(undefined, {
    staleTime: 60_000,
  });
  const promo = api.promo.getEligibility.useQuery(undefined, {
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
  const credits = api.settings.getCredits.useQuery(undefined, {
    staleTime: 15_000,
  });

  const displayName =
    auth0User?.name ?? profile.data?.name ?? profile.data?.email ?? "Account";
  const email = auth0User?.email ?? profile.data?.email ?? null;
  const picture = auth0User?.picture ?? profile.data?.picture ?? null;
  const balance =
    typeof credits.data?.balance === "number"
      ? credits.data.balance
      : typeof profile.data?.credits === "number"
        ? profile.data.credits
        : null;
  const planLabel =
    credits.data?.entitlements?.label ??
    (typeof credits.data?.plan === "string"
      ? credits.data.plan.charAt(0) + credits.data.plan.slice(1).toLowerCase()
      : null);

  const entitlements = credits.data?.entitlements;
  const items = [
    { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard, locked: false },
    { title: "Overview", url: "/overview", icon: BookOpen, locked: false },
    { title: "Q&A", url: "/qa", icon: Bot, locked: false },
    {
      title: "Architecture",
      url: "/architecture",
      icon: Network,
      locked: entitlements ? !planAllows(entitlements.architecture) : false,
    },
    {
      title: "Meetings",
      url: "/meetings",
      icon: Presentation,
      locked: entitlements ? !planAllows(entitlements.meetings) : false,
    },
    {
      title: "PR Digests",
      url: "/pr-digests",
      icon: GitPullRequestArrow,
      locked: entitlements ? !planAllows(entitlements.prDigest) : false,
    },
    { title: "Releases", url: "/releases", icon: Tag, locked: false },
    {
      title: "Team",
      url: "/team",
      icon: Users,
      locked: entitlements ? entitlements.seats <= 1 : false,
    },
    { title: "Settings", url: "/settings", icon: Settings, locked: false },
  ];

  return (
    <>
      <Sidebar
        collapsible="icon"
        variant="sidebar"
        className={cn(
          "border-r border-[#d1cdc7]",
          "[&_[data-slot=sidebar-inner]]:bg-[#f3f0ee]",
          "[&_[data-slot=sidebar-inner]]:text-[#141413]",
        )}
      >
        <SidebarHeader className="bg-[#f3f0ee] px-4 pt-5 pb-4">
          <Link href="/dashboard" className="flex items-center">
            <GitworkLogo size={28} withWordmark={open} />
          </Link>
        </SidebarHeader>

        <SidebarContent className="bg-[#f3f0ee] px-3 pb-4">
          <SidebarGroup className="p-0">
            {open ? (
              <SidebarGroupLabel className="mb-2 h-auto px-2 py-0 text-[11px] font-bold tracking-[0.08em] text-[#696969] uppercase">
                <span className="inline-flex items-center gap-2">
                  <span className="size-1.5 rounded-full bg-[#cf4500]" />
                  Application
                </span>
              </SidebarGroupLabel>
            ) : null}
            <SidebarGroupContent>
              <SidebarMenu className="gap-1">
                {items.map((item) => {
                  const isActive =
                    pathname === item.url ||
                    (item.url !== "/dashboard" &&
                      pathname.startsWith(`${item.url}/`));
                  return (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton
                        asChild
                        isActive={isActive}
                        tooltip={item.title}
                        className={cn(
                          "h-10 rounded-xl px-3 font-medium tracking-[-0.02em]",
                          "text-[#141413] hover:bg-white hover:text-[#141413]",
                          "data-[active=true]:bg-[#141413] data-[active=true]:text-[#f3f0ee]",
                          "data-[active=true]:hover:bg-[#141413] data-[active=true]:hover:text-[#f3f0ee]",
                        )}
                      >
                        <Link href={item.url}>
                          <item.icon />
                          <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                            <span className="truncate">{item.title}</span>
                            {item.locked && open ? (
                              <Lock
                                className="size-3.5 shrink-0 opacity-60"
                                aria-label="Upgrade required"
                              />
                            ) : null}
                          </span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="space-y-2 border-t border-[#d1cdc7] bg-[#f3f0ee] p-3">
          {promo.data?.eligible && promo.data.public.showDashboard ? (
            <button
              type="button"
              onClick={() => setPromoOpen(true)}
              title={open ? undefined : "1 Month FREE Pro"}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl border border-[#f3cfc9] bg-[#fff8f4] p-2.5 text-left transition-colors hover:bg-[#ffefe6]",
                !open && "justify-center border-0 bg-transparent p-1.5 hover:bg-[#fff8f4]",
              )}
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#cf4500]/15 text-[#cf4500]">
                <Gift className="size-4" />
              </span>
              {open ? (
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium tracking-[-0.02em] text-[#141413]">
                    {promo.data.public.badgeLabel ?? "1 Month FREE Pro"}
                  </span>
                  <span className="block text-xs text-[#cf4500]">
                    Limited offer — {promo.data.public.remaining} left · Claim
                    now
                  </span>
                </span>
              ) : null}
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setBuyOpen(true)}
            title={
              open
                ? undefined
                : `${balance ?? "—"} credits — buy more`
            }
            className={cn(
              "flex w-full items-center gap-3 rounded-xl border border-[#d1cdc7] bg-white p-2.5 text-left transition-colors hover:bg-[#faf8f6]",
              !open && "justify-center border-0 bg-transparent p-1.5 hover:bg-white",
            )}
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#cf4500]/12 text-[#cf4500]">
              <Coins className="size-4" />
            </span>
            {open ? (
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium tracking-[-0.02em] text-[#141413]">
                  {balance === null
                    ? "…"
                    : `${balance.toLocaleString()} credits`}
                  {planLabel ? (
                    <span className="ml-1.5 text-xs font-normal text-[#696969]">
                      · {planLabel}
                    </span>
                  ) : null}
                </span>
                <span className="block text-xs text-[#cf4500]">
                  Upgrade / top up
                </span>
              </span>
            ) : null}
          </button>

          <Link
            href="/settings"
            title={open ? undefined : displayName}
            className={cn(
              "flex items-center gap-3 rounded-xl border border-[#d1cdc7] bg-white p-2.5 transition-colors hover:bg-[#faf8f6]",
              !open && "justify-center border-0 bg-transparent p-1.5 hover:bg-white",
            )}
          >
            {picture ? (
              <Image
                src={picture}
                alt=""
                width={36}
                height={36}
                className="size-9 shrink-0 rounded-full ring-1 ring-[#d1cdc7]"
              />
            ) : (
              <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#141413] text-xs font-semibold text-[#f3f0ee] ring-1 ring-[#d1cdc7]">
                {displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
            {open ? (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium tracking-[-0.02em] text-[#141413]">
                  {displayName}
                </p>
                {email && email !== displayName ? (
                  <p className="truncate text-xs text-[#696969]">{email}</p>
                ) : null}
              </div>
            ) : null}
          </Link>
        </SidebarFooter>

        <SidebarRail className="hover:after:bg-[#d1cdc7]" />
      </Sidebar>

      <BuyCreditsDialog open={buyOpen} onOpenChange={setBuyOpen} />
      <PromoClaimDialog open={promoOpen} onOpenChange={setPromoOpen} />
    </>
  );
}

export default Appsidebar;
