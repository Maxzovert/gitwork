"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  sendContactMessage,
  type ContactState,
} from "@/app/contact/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      disabled={pending}
      className="h-11 rounded-xl bg-[#141413] px-6 text-[#f3f0ee] hover:bg-[#2a2928]"
    >
      {pending ? "Sending…" : "Send message"}
    </Button>
  );
}

export function ContactForm() {
  const [state, formAction] = useActionState<ContactState, FormData>(
    sendContactMessage,
    {},
  );

  if (state.ok) {
    return (
      <p className="rounded-2xl bg-[#eef6ee] px-4 py-4 text-sm leading-[1.5] text-[#1b5e20]">
        {state.message}
      </p>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-[#696969]">Name</span>
        <Input
          name="name"
          required
          autoComplete="name"
          maxLength={80}
          placeholder="Your name"
          className="h-11 rounded-xl border-[#d1cdc7] bg-white"
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-[#696969]">Email</span>
        <Input
          name="email"
          type="email"
          required
          autoComplete="email"
          maxLength={160}
          placeholder="you@company.com"
          className="h-11 rounded-xl border-[#d1cdc7] bg-white"
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-[#696969]">Topic</span>
        <select
          name="topic"
          required
          defaultValue="product"
          className="h-11 rounded-xl border border-[#d1cdc7] bg-white px-3 text-sm"
        >
          <option value="product">Product question</option>
          <option value="billing">Billing or refund</option>
          <option value="privacy">Privacy request</option>
          <option value="other">Something else</option>
        </select>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-[#696969]">Message</span>
        <Textarea
          name="message"
          required
          minLength={10}
          maxLength={4000}
          rows={6}
          placeholder="What do you need help with?"
          className="min-h-36 rounded-xl border-[#d1cdc7] bg-white"
        />
      </label>
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        className="hidden"
      />
      {state.error ? (
        <p className="rounded-xl bg-[#fdecea] px-3 py-2 text-sm text-[#8a1f11]">
          {state.error}
        </p>
      ) : null}
      <SubmitButton />
    </form>
  );
}
