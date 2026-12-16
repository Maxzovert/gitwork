import type { Metadata } from "next";
import Link from "next/link";

import { PageIntro, PublicPage, SUPPORT_EMAIL } from "@/components/public-site";

export const metadata: Metadata = {
  title: "About — Gitwork",
  description:
    "Gitwork is an AI workspace for GitHub teams. Ask a repo, read commit history, and turn meeting audio into issues.",
};

const capabilities = [
  {
    chip: "Q&A",
    title: "Ask the repository",
    body: "Plain-language questions come back with the files Gitwork used, so you can open the path yourself.",
  },
  {
    chip: "Meetings",
    title: "Audio into issues",
    body: "Drop a recording and get headlines, timestamps, and short summaries next to the project that owns them.",
  },
  {
    chip: "History",
    title: "Commits you can skim",
    body: "Recent commits arrive with an AI summary. Jump to GitHub for the diff, and stay here for the story.",
  },
  {
    chip: "Releases",
    title: "Notes from tags",
    body: "Compare a base tag with a tag or branch, edit the changelog, and create a draft GitHub Release.",
  },
  {
    chip: "Reviews",
    title: "PR digests",
    body: "A live summary of open pull requests, the last week of changes, and the areas that look risky.",
  },
  {
    chip: "Teams",
    title: "One shared workspace",
    body: "Invite links let collaborators use the same Q&A, meeting history, and repository context.",
  },
];

const audience = [
  {
    title: "Founders shipping alone",
    body: "Keep your own history readable. Ask the repo when you forget where something landed last month.",
  },
  {
    title: "Engineers joining a codebase",
    body: "Ramp with grounded Q&A and commit summaries instead of pinging people for every file path.",
  },
  {
    title: "Leads running reviews and calls",
    body: "Turn spoken decisions into structured issues and keep them next to the project they affect.",
  },
];

export default function AboutPage() {
  return (
    <PublicPage>
      <PageIntro eyebrow="About" title="A workspace that remembers the repo">
        <p>
          Gitwork connects a GitHub repository once, then keeps questions,
          commit summaries, meeting notes, and release drafts in the same
          place. Verience Studio builds it for small teams and people shipping
          on their own.
        </p>
      </PageIntro>

      <section className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {capabilities.map((item) => (
          <article
            key={item.chip}
            className="rounded-[28px] border border-[#d1cdc7] bg-white p-6"
          >
            <span className="inline-flex rounded-full bg-[#f3f0ee] px-3 py-1 text-xs font-medium tracking-[-0.02em]">
              {item.chip}
            </span>
            <h2 className="font-display mt-4 text-2xl tracking-[-0.02em]">
              {item.title}
            </h2>
            <p className="mt-2 text-sm leading-[1.5] font-[450] text-[#696969]">
              {item.body}
            </p>
          </article>
        ))}
      </section>

      <section className="mt-16">
        <h2 className="font-display text-3xl tracking-[-0.02em]">Who it is for</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {audience.map((item) => (
            <article
              key={item.title}
              className="rounded-[28px] bg-[#fcfbfa] p-6"
            >
              <h3 className="font-display text-xl tracking-[-0.02em]">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-[1.5] font-[450] text-[#696969]">
                {item.body}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-16 grid gap-6 rounded-[32px] bg-[#141413] px-8 py-10 text-[#f3f0ee] lg:grid-cols-[1.4fr_1fr] lg:items-center sm:px-12">
        <div>
          <p className="eyebrow text-[#d1cdc7]">Verience Studio</p>
          <h2 className="font-display mt-3 text-3xl tracking-[-0.02em] sm:text-4xl">
            Built beside the people who live in GitHub
          </h2>
          <p className="mt-4 max-w-xl text-base leading-[1.5] font-[450] text-[#d1cdc7]">
            Sign up, link a repository, and ask the first question in a few
            minutes. Plans unlock deeper features. Credits meter the AI work.
            Your projects stay when the credits run out.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row lg:flex-col lg:items-stretch">
          <Link
            href="/sign-up"
            className="inline-flex items-center justify-center rounded-[20px] border-[1.5px] border-[#f3f0ee] bg-[#f3f0ee] px-6 py-2 text-sm font-medium text-[#141413]"
          >
            Get started
          </Link>
          <Link
            href="/pricing"
            className="inline-flex items-center justify-center rounded-[20px] border-[1.5px] border-white/40 px-6 py-2 text-sm font-[450]"
          >
            See pricing
          </Link>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="inline-flex items-center justify-center px-2 py-2 text-sm font-[450] text-[#d1cdc7] underline"
          >
            {SUPPORT_EMAIL}
          </a>
        </div>
      </section>
    </PublicPage>
  );
}
