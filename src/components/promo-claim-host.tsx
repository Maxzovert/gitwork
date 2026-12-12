"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { PromoClaimDialog } from "@/components/promo-claim-dialog";

/**
 * Opens the Pro promo claim dialog when arriving with ?promo=claim
 * (e.g. after landing → sign-up/sign-in).
 */
export function PromoClaimHost() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (searchParams.get("promo") !== "claim") return;
    setOpen(true);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("promo");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [searchParams, pathname, router]);

  return <PromoClaimDialog open={open} onOpenChange={setOpen} />;
}
