# Feature: Meetings Pipeline

> Status: `complete`  
> Touch points: Cloudinary upload, AssemblyAI chapters, process-meeting API, meetings UI

## What is this?

Upload meeting **audio**, store it (Cloudinary), transcribe with **AssemblyAI `auto_chapters`**, and persist chapter cards (`Issue` rows: gist, headline, summary, timestamps) under a `Meeting`.

## Why this?

Engineering discussions create actionable work items that never become tickets. Auto-chapters turn recordings into structured issue candidates.

## How it works

1. Client uploads audio → Cloudinary URL.
2. tRPC `uploadMeeting` creates `Meeting` with status `PROCESSING`.
3. Client (or follow-up) hits `POST /api/process-meeting` with meeting id.
4. `processMeeting` (`assembly.ts`) runs AssemblyAI; chapters become `Issue` rows.
5. Meeting → `COMPLETED`. UI: `/meetings`, `/meetings/[meetingId]`.

```
Audio file
  → Cloudinary URL
  → uploadMeeting (PROCESSING)
  → /api/process-meeting
    → AssemblyAI auto_chapters
      → Issue rows → COMPLETED
```

## Key files

| Path | Role |
|------|------|
| `src/lib/cloudinary.ts` | Upload helpers |
| `src/lib/assembly.ts` | Transcription + chapters |
| `src/app/api/process-meeting/route.ts` | Processing endpoint |
| `src/app/(protected)/dashboard/meeting-card.tsx` | Upload entry |
| `src/app/(protected)/meetings/page.tsx` | List |
| `src/app/(protected)/meetings/[meetingId]/page.tsx` | Detail |
| `src/server/api/routers/project.ts` | `uploadMeeting`, `getMeetings`, `getMeetingById`, `deleteMeeting` |

## Data model

- `Meeting`: `meetingUrl`, `name`, `status` (`PROCESSING` | `COMPLETED`).
- `Issue`: chapter fields `start`, `end`, `gist`, `headline`, `summary` (+ optional GitHub export fields).

## Env & dependencies

- Cloudinary credentials
- AssemblyAI API key

## Developer notes

- `Issue` here means **meeting chapter**, not necessarily a GitHub issue (until export).
- Processing is async — UI should poll or refetch until `COMPLETED`.
- Large audio files: watch Cloudinary + AssemblyAI limits and timeouts on the route.

## Related features

- [09-meeting-to-github-issues.md](./09-meeting-to-github-issues.md)
- [03-projects-lifecycle.md](./03-projects-lifecycle.md)
