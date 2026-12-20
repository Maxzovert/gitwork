"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { Check, ChevronsUpDown, Search } from "lucide-react";

import { cn } from "@/lib/utils";
import type { CountryOption } from "@/lib/billing-currency";

export function SettingsPageHeader({
  breadcrumb,
  title,
  description,
  actions,
}: {
  breadcrumb: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 space-y-1.5">
        <p className="text-[12px] font-medium tracking-wide text-[#737373]">
          {breadcrumb}
        </p>
        <h1 className="text-[28px] leading-8 font-semibold tracking-[-0.03em] text-[#171717]">
          {title}
        </h1>
        {description ? (
          <p className="max-w-2xl text-sm leading-relaxed text-[#737373]">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

export function SettingsCard({
  title,
  description,
  children,
  footer,
  className,
}: {
  title?: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-xl border border-[#E2E0DC] bg-white",
        className,
      )}
    >
      {title ? (
        <div className="border-b border-[#E2E0DC] px-6 py-5">
          <h2 className="text-base font-semibold tracking-[-0.02em] text-[#171717]">
            {title}
          </h2>
          {description ? (
            <p className="mt-1 text-sm leading-relaxed text-[#737373]">
              {description}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="px-6 py-6">{children}</div>
      {footer ? (
        <div className="flex items-center justify-end gap-2 border-t border-[#E2E0DC] px-6 py-4">
          {footer}
        </div>
      ) : null}
    </section>
  );
}

export function SettingsField({
  label,
  htmlFor,
  hint,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label
        htmlFor={htmlFor}
        className="block text-[13px] font-medium text-[#171717]"
      >
        {label}
      </label>
      {children}
      {hint ? <p className="text-[12px] leading-relaxed text-[#737373]">{hint}</p> : null}
    </div>
  );
}

export function SettingsInput({
  className,
  readOnly,
  ...props
}: React.ComponentProps<"input">) {
  return (
    <input
      readOnly={readOnly}
      className={cn(
        "h-10 w-full rounded-lg border border-[#E2E0DC] bg-white px-3 text-sm text-[#171717] outline-none transition-[border-color,box-shadow] duration-150",
        "placeholder:text-[#a3a3a3]",
        "focus-visible:border-[#171717] focus-visible:ring-[3px] focus-visible:ring-[#171717]/10",
        readOnly && "cursor-default bg-[#F0EFED] text-[#525252]",
        className,
      )}
      {...props}
    />
  );
}

export function ProfileAvatar({
  name,
  email,
  picture,
  size = "lg",
}: {
  name?: string | null;
  email?: string | null;
  picture?: string | null;
  size?: "md" | "lg";
}) {
  const initials = useMemo(() => {
    const fromName = (name ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("");
    if (fromName) return fromName;
    const local = email?.split("@")[0]?.trim();
    if (local) return local.slice(0, 2).toUpperCase();
    return "GW";
  }, [name, email]);

  const dim = size === "lg" ? "size-14 text-base" : "size-10 text-sm";

  if (picture) {
    const avatarSize = size === "lg" ? 56 : 40;
    return (
      <Image
        src={picture}
        alt=""
        width={avatarSize}
        height={avatarSize}
        className={cn("rounded-full object-cover", dim)}
      />
    );
  }

  return (
    <div
      className={cn(
        "flex items-center justify-center rounded-full bg-[#F0EFED] font-semibold text-[#171717]",
        dim,
      )}
      aria-hidden
    >
      {initials}
    </div>
  );
}

export function CountryCombobox({
  value,
  onChange,
  options,
  disabled,
}: {
  value: string;
  onChange: (code: string) => void;
  options: CountryOption[];
  disabled?: boolean;
}) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selected = options.find((o) => o.code === value) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.code.toLowerCase().includes(q) ||
        o.currency.toLowerCase().includes(q),
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-[#E2E0DC] bg-white px-3 text-left text-sm text-[#171717] outline-none transition-[border-color,box-shadow,background-color] duration-150",
          "hover:bg-[#F5F4F2]",
          "focus-visible:border-[#171717] focus-visible:ring-[3px] focus-visible:ring-[#171717]/10",
          "disabled:cursor-not-allowed disabled:opacity-50",
          open && "border-[#171717] ring-[3px] ring-[#171717]/10",
        )}
      >
        <span className="truncate">
          {selected ? selected.name : "Select a country"}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-[#737373]" />
      </button>

      {open ? (
        <div
          role="listbox"
          className="absolute z-30 mt-1.5 w-full origin-top overflow-hidden rounded-lg border border-[#E2E0DC] bg-white shadow-sm transition-[opacity,transform] duration-150 motion-safe:opacity-100 motion-reduce:transition-none"
        >
          <div className="relative border-b border-[#E2E0DC] p-2">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-3.5 -translate-y-1/2 text-[#737373]" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search countries…"
              className="h-9 w-full rounded-md border border-[#E2E0DC] bg-[#F5F4F2] pr-3 pl-9 text-sm outline-none focus-visible:border-[#171717]"
            />
          </div>
          <ul className="max-h-56 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-sm text-[#737373]">No matches</li>
            ) : (
              filtered.map((option) => {
                const active = option.code === value;
                return (
                  <li key={option.code}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors duration-150",
                        active
                          ? "bg-[#F0EFED] text-[#171717]"
                          : "text-[#171717] hover:bg-[#F5F4F2]",
                      )}
                      onClick={() => {
                        onChange(option.code);
                        setOpen(false);
                        setQuery("");
                      }}
                    >
                      <span className="truncate">{option.name}</span>
                      {active ? <Check className="size-3.5 shrink-0" /> : null}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function SettingsNavButton({
  active,
  icon: Icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors duration-150",
        active
          ? "bg-[#F0EFED] font-medium text-[#171717]"
          : "font-normal text-[#737373] hover:bg-[#F5F4F2] hover:text-[#171717]",
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
    </button>
  );
}
