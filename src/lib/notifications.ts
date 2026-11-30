import "server-only";

import { db } from "@/server/db";
import {
  appBaseUrl,
  escapeHtml,
  sendEmail,
  transactionalEmailHtml,
} from "@/lib/email";

type AlertPref = "indexingAlerts" | "meetingAlerts";

async function recipientsForProject(
  projectId: string,
  pref: AlertPref,
) {
  const members = await db.userToProject.findMany({
    where: {
      projectId,
      project: { deletedAt: null },
    },
    select: {
      user: {
        select: {
          emailAdress: true,
          settings: {
            select: {
              emailNotifications: true,
              indexingAlerts: true,
              meetingAlerts: true,
            },
          },
        },
      },
    },
  });

  const emails: string[] = [];
  for (const member of members) {
    const email = member.user.emailAdress?.trim();
    if (!email) continue;

    // Defaults match UserSettings schema when no settings row exists.
    const settings = member.user.settings;
    const master = settings?.emailNotifications ?? true;
    const enabled = settings?.[pref] ?? true;
    if (!master || !enabled) continue;

    emails.push(email);
  }

  return [...new Set(emails)];
}

export async function notifyIndexingJobFinished(params: {
  jobId: string;
  projectId: string;
  status: "COMPLETED" | "FAILED";
}) {
  try {
    const [project, job] = await Promise.all([
      db.project.findUnique({
        where: { id: params.projectId },
        select: { name: true, deletedAt: true },
      }),
      db.indexingJob.findUnique({
        where: { id: params.jobId },
        select: {
          branch: true,
          mode: true,
          processedFiles: true,
          failedFiles: true,
          totalFiles: true,
          errorMessage: true,
        },
      }),
    ]);

    if (!project || project.deletedAt || !job) return;

    const to = await recipientsForProject(params.projectId, "indexingAlerts");
    if (to.length === 0) return;

    const ok = params.status === "COMPLETED";
    const title = ok
      ? `Indexing finished: ${project.name}`
      : `Indexing failed: ${project.name}`;
    const dashboardUrl = `${appBaseUrl()}/dashboard`;
    const summaryBits = [
      `Project: <strong>${escapeHtml(project.name)}</strong>`,
      `Branch: <strong>${escapeHtml(job.branch)}</strong>`,
      `Mode: ${escapeHtml(job.mode.toLowerCase())}`,
      `Files: ${job.processedFiles}/${job.totalFiles}`,
    ];
    if (job.failedFiles > 0) {
      summaryBits.push(`Failed files: ${job.failedFiles}`);
    }
    if (job.errorMessage) {
      summaryBits.push(`Detail: ${escapeHtml(job.errorMessage)}`);
    }

    const body = `<p>${ok ? "Your repository index is ready." : "Indexing did not complete successfully."}</p>
      <p>${summaryBits.join("<br/>")}</p>`;

    await sendEmail({
      to,
      subject: title,
      html: transactionalEmailHtml({
        title,
        body,
        ctaLabel: "Open dashboard",
        ctaUrl: dashboardUrl,
      }),
      text: `${title}\n\nBranch: ${job.branch}\nProcessed: ${job.processedFiles}/${job.totalFiles}\n${dashboardUrl}`,
    });
  } catch (error) {
    console.error("[notifications] indexing alert failed:", error);
  }
}

export async function notifyMeetingFinished(params: {
  meetingId: string;
  projectId: string;
  status: "COMPLETED" | "FAILED";
  meetingName?: string | null;
  issueCount?: number;
  errorMessage?: string;
}) {
  try {
    const project = await db.project.findUnique({
      where: { id: params.projectId },
      select: { name: true, deletedAt: true },
    });
    if (!project || project.deletedAt) return;

    const to = await recipientsForProject(params.projectId, "meetingAlerts");
    if (to.length === 0) return;

    const ok = params.status === "COMPLETED";
    const label = params.meetingName?.trim() || "Meeting";
    const title = ok
      ? `Meeting ready: ${label}`
      : `Meeting processing failed: ${label}`;
    const meetingUrl = `${appBaseUrl()}/meetings/${params.meetingId}`;
    const bits = [`Project: <strong>${escapeHtml(project.name)}</strong>`];
    if (ok && typeof params.issueCount === "number") {
      bits.push(`Issues extracted: ${params.issueCount}`);
    }
    if (!ok && params.errorMessage) {
      bits.push(`Detail: ${escapeHtml(params.errorMessage)}`);
    }

    const body = `<p>${ok ? "Your meeting has been processed." : "Meeting processing failed."}</p>
      <p>${bits.join("<br/>")}</p>`;

    await sendEmail({
      to,
      subject: title,
      html: transactionalEmailHtml({
        title,
        body,
        ctaLabel: ok ? "View meeting" : "Open meetings",
        ctaUrl: ok ? meetingUrl : `${appBaseUrl()}/meetings`,
      }),
      text: `${title}\n\nProject: ${project.name}\n${meetingUrl}`,
    });
  } catch (error) {
    console.error("[notifications] meeting alert failed:", error);
  }
}
