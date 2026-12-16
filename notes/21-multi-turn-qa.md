# Feature: Multi-turn Q&A

> Status: `complete`  
> Touch points: askQuestion server action, AskQuestionCard, QA page, QuestionThread

## What is this?

Users can ask follow-up questions in a thread. Branch is locked at thread creation; prior turns and pinned file refs feed retrieval and the LLM messages.

## Why this?

Single-shot Q&A could not handle “where is that called?” without re-stating context.

## How it works

1. First ask creates `QuestionThread` (title = question, branch = active/selected).
2. Each turn spends 1 credit, retrieves code (follow-ups merge prior filenames + new hits), streams answer, then persists `Question` with `threadId` / `turnIndex`.
3. UI shows a transcript dialog with a follow-up input and **New thread**.
4. `/qa` lists threads; sheet shows all turns with the thread branch for file links.

## Key files

| Path | Role |
|------|------|
| `src/app/(protected)/dashboard/action.ts` | `askQuestion({ question, projectId, threadId?, branch? })` |
| `src/app/(protected)/dashboard/ask-question.tsx` | multi-turn dialog UI |
| `src/app/(protected)/qa/page.tsx` | thread list + detail |
| `src/server/api/routers/project.ts` | `getThreads`, `getThread` |

## Data model

- `QuestionThread` (`title`, `branch`, `commitSha?`)
- `Question.threadId`, `turnIndex`, `branch`

## Env

- `GEMINI_API_KEY`

## Developer notes

- History is loaded from DB (not client). File bodies truncated (~6k chars) in prompts.
- Answers are shared project-wide (same as previous saved Q&A).

## Related features

- [22-credits.md](./22-credits.md)
