import { SidebarProvider } from "@/components/ui/sidebar";
import React, { Suspense } from "react";
import Appsidebar from "./app-sidebar";
import { AppTopBar } from "@/components/app-top-bar";
import { AppBootGate } from "@/components/app-boot-gate";
import { PromoClaimHost } from "@/components/promo-claim-host";
import { requireSignedInMfa } from "@/lib/mfa-gate";

export const dynamic = "force-dynamic";

type Props = {
  children: React.ReactNode;
};

const SidebarLayout = async ({ children }: Props) => {
  await requireSignedInMfa("/dashboard");

  return (
    <SidebarProvider>
      <AppBootGate>
        <div className="flex min-h-svh w-full bg-[#f3f0ee]">
          <Appsidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <AppTopBar />
            <main className="relative flex-1 overflow-y-auto">
              <div className="relative mx-auto w-full max-w-6xl px-4 py-6 sm:px-5 sm:py-7 lg:px-6">
                {children}
              </div>
            </main>
          </div>
        </div>
        <Suspense fallback={null}>
          <PromoClaimHost />
        </Suspense>
      </AppBootGate>
    </SidebarProvider>
  );
};

export default SidebarLayout;
