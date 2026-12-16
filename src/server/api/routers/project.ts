import { randomBytes } from "crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { pullCommits, summarizeProjectCommit } from "@/lib/github";
import {
  getGithubConnectionStatus,
  listUserGithubRepos,
  requireUserGithubToken,
  resolveProjectGithubToken,
} from "@/lib/github-auth";
import {
  countEmbeddingsForBranch,
  getLatestIndexingJob,
  listGithubBranches,
  cancelIndexingJob,
  startIndexingJob,
  startIndexingJobIfIdle,
} from "@/lib/github-loader";
import {
  approvePullRequest,
  buildPullRequestDigest,
  buildPullRequestDigestReviewBody,
  fetchPullRequestForAnalysis,
  getPullRequestViewerCapabilities,
  mergePullRequest,
  postPullRequestDigestComment,
  postPullRequestIssueComment,
} from "@/lib/github-prs";
import {
  buildPullRequestDeepInput,
  cacheSatisfies,
  type PullRequestDeepResult,
} from "@/lib/pr-analysis";
import {
  buildArchitectureRiskIssueBody,
  buildMeetingIssueBody,
  createGithubIssueFromChapter,
} from "@/lib/github-issues";
import {
  AI_CREDIT_COSTS,
  architectureCostForAccess,
  ensureCreditPeriod,
  getUserBilling,
  overviewCostForDepth,
  refundCredits,
  resolveProjectOwnerPlan,
  spendCredits,
} from "@/lib/credits";
import { sweepStaleIndexingJobs, sweepStaleMeetings } from "@/lib/job-sweep";
import { isAllowedMeetingUrl } from "@/lib/meeting-url";
import {
  PlanForbiddenError,
  getPlanEntitlements,
  planAllows,
  planDisplayLabel,
  prReviewCost,
  requiredPlanForFeature,
  retrievalLevelForPlan,
  reviewDepthForPlan,
} from "@/lib/plans";
import { retrieveCode } from "@/lib/retrieval";
import { excerptForRetrieval, extractSearchTerms } from "@/lib/retrieval-rank";
import {
  analysePullRequestDeep,
  generateArchitectureAnalysis,
  generateProjectOverview,
  generateReleaseTitle,
  summariseChangelog,
  type ArchitectureAnalysisResult,
} from "@/lib/gemini";
import {
  allowedFilenames,
  buildFolderSketch,
  collectCitedFilenames,
  fetchRepoDocs,
  isUsefulDoc,
  resolveOverviewFileReferences,
  type ProjectOverviewJson,
} from "@/lib/github-overview";
import {
  buildCompareBetweenRefs,
  createDraftRelease,
  createGithubTag,
  listRepoTags,
  releaseTagSchema,
} from "@/lib/github-releases";
import { canonicalizeGithubRepoUrl, parseGithubUrl } from "@/lib/github-url";
import { rateLimit } from "@/lib/rate-limit";
import {
  deleteProjectWebhook,
  ensureProjectWebhook,
  registerProjectWebhook,
} from "@/lib/github-webhook";
import {
  countOwners,
  isActiveInvite,
  requireProjectMember,
  requireProjectOwner,
} from "../project-access";

function createInviteToken() {
  return randomBytes(24).toString("base64url");
}

function inviteExpiresAt(hours = 72) {
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

async function assertAiRateLimit(userId: string, action: string, limit: number) {
  const result = await rateLimit({
    key: `ai:${action}:${userId}`,
    limit,
    windowMs: 10 * 60_000,
  });
  if (!result.ok) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many requests. Try again in a few minutes.",
    });
  }
}

export const projectRouter = createTRPCRouter({
  getGithubStatus: protectedProcedure.query(async ({ ctx }) => {
    return await getGithubConnectionStatus(ctx.user.userId!);
  }),

  listGithubRepos: protectedProcedure.query(async ({ ctx }) => {
    const token = await requireUserGithubToken(ctx.user.userId!);
    return await listUserGithubRepos(token);
  }),

  createProject: protectedProcedure
    .input(
      z.object({
        name: z.string().trim().min(1).max(120),
        githubUrl: z.string().trim().min(1).max(500),
        branch: z.string().trim().min(1).max(255).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const githubToken = await requireUserGithubToken(ctx.user.userId!);
      let githubUrl: string;
      try {
        githubUrl = canonicalizeGithubRepoUrl(input.githubUrl);
      } catch (error) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            error instanceof Error ? error.message : "Invalid GitHub URL",
        });
      }

      const project = await ctx.db.project.create({
        data: {
          githubUrl,
          name: input.name,
          activeBranch: input.branch,
          defaultBranch: input.branch,
          userToProjects: {
            create: {
              userId: ctx.user.userId!,
              role: "OWNER",
            },
          },
        },
        omit: {
          webhookSecret: true,
        },
      });

      const projectId = project.id;
      const userId = ctx.user.userId!;
      const branch = input.branch;
      const startBackgroundWork = () =>
        Promise.allSettled([
          startIndexingJob({
            projectId,
            githubUrl,
            branch,
            githubToken,
            triggeredByUserId: userId,
          }).catch((error) =>
            console.error("Background repo indexing failed:", error),
          ),
          pullCommits(projectId, githubToken).catch((error) =>
            console.error("Background commit pull failed:", error),
          ),
          registerProjectWebhook(projectId, githubToken).catch((error) =>
            console.error("Background webhook registration failed:", error),
          ),
        ]);

      // Return before GitHub branch lookup so the dashboard redirect is not held.
      try {
        const { after } = await import("next/server");
        after(() => startBackgroundWork());
      } catch (error) {
        console.warn("after() unavailable, starting project work in-process", error);
        void startBackgroundWork();
      }

      return project;
    }),

  /** Wipe + re-index source embeddings for an existing project. */
  reindexProject: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        branch: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { project } = await requireProjectOwner(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const githubToken = await requireUserGithubToken(ctx.user.userId!);

      return await startIndexingJob({
        projectId: project.id,
        githubUrl: project.githubUrl,
        branch: input.branch ?? project.activeBranch ?? project.defaultBranch ?? undefined,
        githubToken,
        triggeredByUserId: ctx.user.userId!,
      }).catch((error) => {
        console.error("Background repo re-indexing failed:", error);
        throw error;
      });
    }),

  getProjects: protectedProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.project.findMany({
      where: {
        userToProjects: {
          some: {
            userId: ctx.user.userId!,
          },
        },
        deletedAt: null,
      },
      omit: {
        overview: true,
        webhookSecret: true,
      },
      include: {
        userToProjects: {
          where: { userId: ctx.user.userId! },
          select: { role: true },
          take: 1,
        },
      },
    });

    return rows.map(({ userToProjects, ...project }) => ({
      ...project,
      role: userToProjects[0]?.role ?? ("MEMBER" as const),
    }));
  }),

  getBranches: protectedProcedure
    .input(
      z.object({
        githubUrl: z.string().url(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const githubToken = await requireUserGithubToken(ctx.user.userId!);
      return await listGithubBranches(input.githubUrl, githubToken);
    }),

  getMyMembership: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const membership = await ctx.db.userToProject.findFirst({
        where: {
          projectId: input.projectId,
          userId: ctx.user.userId!,
          project: { deletedAt: null },
        },
      });
      if (!membership) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "You are not a member of this project",
        });
      }
      return membership;
    }),

  getIndexingStatus: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      await requireProjectMember(ctx.db, input.projectId, ctx.user.userId!);
      await sweepStaleIndexingJobs(input.projectId);

      const [project, job] = await Promise.all([
        ctx.db.project.findUnique({
          where: { id: input.projectId },
          select: {
            id: true,
            activeBranch: true,
            defaultBranch: true,
            lastIndexedAt: true,
            lastIndexedCommitSha: true,
          },
        }),
        getLatestIndexingJob(input.projectId),
      ]);

      return {
        project,
        job,
      };
    }),

  getMembers: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      await requireProjectMember(ctx.db, input.projectId, ctx.user.userId!);

      return await ctx.db.userToProject.findMany({
        where: { projectId: input.projectId },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              emailAdress: true,
              imageUrl: true,
            },
          },
        },
        orderBy: [{ role: "desc" }, { createdAt: "asc" }],
      });
    }),

  updateActiveBranch: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        branch: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireProjectOwner(ctx.db, input.projectId, ctx.user.userId!);

      const project = await ctx.db.project.update({
        where: { id: input.projectId },
        data: { activeBranch: input.branch },
        select: {
          id: true,
          githubUrl: true,
          activeBranch: true,
          lastIndexedCommitSha: true,
        },
      });

      const embeddingCount = await countEmbeddingsForBranch(
        input.projectId,
        input.branch,
      );

      if (embeddingCount === 0 || !project.lastIndexedCommitSha) {
        const githubToken = await resolveProjectGithubToken(input.projectId);
        void startIndexingJobIfIdle({
          projectId: input.projectId,
          githubUrl: project.githubUrl,
          branch: input.branch,
          githubToken: githubToken ?? undefined,
          triggeredByUserId: ctx.user.userId!,
          preserveActiveBranch: true,
        }).catch((error) =>
          console.error("Background reindex after branch switch failed:", error),
        );
      }

      return project;
    }),

  getActiveInvite: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      await requireProjectOwner(ctx.db, input.projectId, ctx.user.userId!);

      return await ctx.db.projectInvite.findFirst({
        where: {
          projectId: input.projectId,
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        orderBy: { createdAt: "desc" },
      });
    }),

  getOrCreateInvite: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await requireProjectOwner(ctx.db, input.projectId, ctx.user.userId!);

      const billing = await getUserBilling(ctx.user.userId!);
      const seats = billing.entitlements.seats;
      if (seats <= 1) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Team invites require Pro or Plus. Upgrade in Settings to share this project.",
        });
      }

      const existing = await ctx.db.projectInvite.findFirst({
        where: {
          projectId: input.projectId,
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        orderBy: { createdAt: "desc" },
      });

      if (existing) {
        return existing;
      }

      return await ctx.db.projectInvite.create({
        data: {
          token: createInviteToken(),
          projectId: input.projectId,
          createdByUserId: ctx.user.userId!,
          role: "MEMBER",
          expiresAt: inviteExpiresAt(),
        },
      });
    }),

  regenerateInvite: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await requireProjectOwner(ctx.db, input.projectId, ctx.user.userId!);

      const billing = await getUserBilling(ctx.user.userId!);
      const seats = billing.entitlements.seats;
      if (seats <= 1) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Team invites require Pro or Plus. Upgrade in Settings to share this project.",
        });
      }

      await ctx.db.projectInvite.updateMany({
        where: {
          projectId: input.projectId,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });

      return await ctx.db.projectInvite.create({
        data: {
          token: createInviteToken(),
          projectId: input.projectId,
          createdByUserId: ctx.user.userId!,
          role: "MEMBER",
          expiresAt: inviteExpiresAt(),
        },
      });
    }),

  revokeInvite: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await requireProjectOwner(ctx.db, input.projectId, ctx.user.userId!);

      await ctx.db.projectInvite.updateMany({
        where: {
          projectId: input.projectId,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });

      return { ok: true as const };
    }),

  getInvitePreview: protectedProcedure
    .input(z.object({ token: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const invite = await ctx.db.projectInvite.findUnique({
        where: { token: input.token },
        include: {
          project: {
            select: {
              id: true,
              name: true,
              githubUrl: true,
              deletedAt: true,
            },
          },
          createdBy: {
            select: {
              firstName: true,
              lastName: true,
              imageUrl: true,
              emailAdress: true,
            },
          },
        },
      });

      if (!invite || invite.project.deletedAt || !isActiveInvite(invite)) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "This invite link is invalid or has expired",
        });
      }

      const existingMembership = await ctx.db.userToProject.findUnique({
        where: {
          userId_projectId: {
            userId: ctx.user.userId!,
            projectId: invite.projectId,
          },
        },
      });

      return {
        project: invite.project,
        role: invite.role,
        createdBy: invite.createdBy,
        alreadyMember: Boolean(existingMembership),
      };
    }),

  acceptInvite: protectedProcedure
    .input(z.object({ token: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const limited = await rateLimit({
        key: `invite-accept:${ctx.user.userId}`,
        limit: 20,
        windowMs: 60_000,
      });
      if (!limited.ok) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Too many invite attempts. Try again shortly.",
        });
      }

      return await ctx.db.$transaction(async (tx) => {
        const invite = await tx.projectInvite.findUnique({
          where: { token: input.token },
          include: {
            project: {
              select: {
                id: true,
                deletedAt: true,
              },
            },
          },
        });

        if (!invite || invite.project.deletedAt || !isActiveInvite(invite)) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "This invite link is invalid or has expired",
          });
        }

        // Serialize seat checks per project.
        await tx.$executeRaw`SELECT id FROM "Project" WHERE id = ${invite.projectId} FOR UPDATE`;

        const existing = await tx.userToProject.findUnique({
          where: {
            userId_projectId: {
              userId: ctx.user.userId!,
              projectId: invite.projectId,
            },
          },
        });

        if (existing) {
          return { projectId: invite.projectId, alreadyMember: true as const };
        }

        const owner = await tx.userToProject.findFirst({
          where: { projectId: invite.projectId, role: "OWNER" },
          orderBy: { createdAt: "asc" },
          select: { userId: true },
        });
        if (owner) {
          await ensureCreditPeriod(owner.userId);
          const ownerUser = await tx.user.findUnique({
            where: { id: owner.userId },
            select: { plan: true },
          });
          const seats = getPlanEntitlements(ownerUser?.plan).seats;
          const memberCount = await tx.userToProject.count({
            where: { projectId: invite.projectId },
          });
          if (memberCount >= seats) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: `This project's plan allows ${seats} seat${seats === 1 ? "" : "s"}. Upgrade for more seats.`,
            });
          }
        }

        await tx.userToProject.create({
          data: {
            userId: ctx.user.userId!,
            projectId: invite.projectId,
            role: invite.role,
          },
        });

        return { projectId: invite.projectId, alreadyMember: false as const };
      });
    }),

  updateMemberRole: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        userId: z.string().min(1),
        role: z.enum(["OWNER", "MEMBER"]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireProjectOwner(ctx.db, input.projectId, ctx.user.userId!);

      const target = await ctx.db.userToProject.findUnique({
        where: {
          userId_projectId: {
            userId: input.userId,
            projectId: input.projectId,
          },
        },
      });

      if (!target) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Member not found",
        });
      }

      if (target.role === "OWNER" && input.role === "MEMBER") {
        const owners = await countOwners(ctx.db, input.projectId);
        if (owners <= 1) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Projects must keep at least one owner",
          });
        }
      }

      return await ctx.db.userToProject.update({
        where: { id: target.id },
        data: { role: input.role },
      });
    }),

  removeMember: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        userId: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireProjectOwner(ctx.db, input.projectId, ctx.user.userId!);

      if (input.userId === ctx.user.userId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Use leave project to remove yourself",
        });
      }

      const target = await ctx.db.userToProject.findUnique({
        where: {
          userId_projectId: {
            userId: input.userId,
            projectId: input.projectId,
          },
        },
      });

      if (!target) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Member not found",
        });
      }

      if (target.role === "OWNER") {
        const owners = await countOwners(ctx.db, input.projectId);
        if (owners <= 1) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Projects must keep at least one owner",
          });
        }
      }

      await ctx.db.userToProject.delete({ where: { id: target.id } });
      return { ok: true as const };
    }),

  leaveProject: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );

      if (membership.role === "OWNER") {
        const owners = await countOwners(ctx.db, input.projectId);
        if (owners <= 1) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "You are the only owner. Promote another member or delete the project.",
          });
        }
      }

      await ctx.db.userToProject.delete({ where: { id: membership.id } });
      return { ok: true as const };
    }),

  deleteProject: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await requireProjectOwner(ctx.db, input.projectId, ctx.user.userId!);

      void deleteProjectWebhook(input.projectId).catch((error) =>
        console.error("Background webhook deletion failed:", error),
      );

      return await ctx.db.project.update({
        where: { id: input.projectId },
        data: { deletedAt: new Date() },
        select: {
          id: true,
          name: true,
          deletedAt: true,
        },
      });
    }),

  getCommits: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
      }),
    )
    .query(async ({ ctx, input }) => {
      await requireProjectMember(ctx.db, input.projectId, ctx.user.userId!);

      void ensureProjectWebhook(input.projectId).catch((error) =>
        console.error("Background webhook setup failed:", error),
      );

      const ownerPlan = await resolveProjectOwnerPlan(input.projectId);
      const take = getPlanEntitlements(ownerPlan).maxCommitsShown;

      return await ctx.db.commit.findMany({
        where: {
          projectId: input.projectId,
        },
        orderBy: {
          commitDate: "desc",
        },
        take,
      });
    }),

  /** Mutation so regenerating digests can be credit-metered (not on every page poll). */
  getPullRequestDigest: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );

      const billing = await getUserBilling(ctx.user.userId!);
      const entitlements = billing.entitlements;
      if (!planAllows(entitlements.prDigest)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: new PlanForbiddenError("PR digests", "Pro").message,
        });
      }

      const digestCost =
        entitlements.prDigest === "limited"
          ? AI_CREDIT_COSTS.DIGEST_LIMITED
          : AI_CREDIT_COSTS.DIGEST;

      await spendCredits({
        userId: ctx.user.userId!,
        amount: digestCost,
        reason: "DIGEST",
        projectId: input.projectId,
      });

      try {
        const githubToken = await resolveProjectGithubToken(input.projectId);
        return await buildPullRequestDigest(
          input.projectId,
          membership.project.githubUrl,
          githubToken,
        );
      } catch (error) {
        await refundCredits({
          userId: ctx.user.userId!,
          amount: digestCost,
          projectId: input.projectId,
        }).catch(() => undefined);
        throw error;
      }
    }),

  postPullRequestDigestComment: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        prNumber: z.number().int().positive(),
        title: z.string().min(1),
        summary: z.string().min(1),
        riskLevel: z.enum(["low", "medium", "high"]),
        riskAreas: z.array(z.string()).default([]),
        reviewerFocus: z.array(z.string()).default([]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );

      const billing = await getUserBilling(ctx.user.userId!);
      if (!planAllows(billing.entitlements.prDigest)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: new PlanForbiddenError("PR digests", "Pro").message,
        });
      }

      const githubToken = await requireUserGithubToken(ctx.user.userId!);
      const body = buildPullRequestDigestReviewBody({
        title: input.title,
        summary: input.summary,
        riskLevel: input.riskLevel,
        riskAreas: input.riskAreas,
        reviewerFocus: input.reviewerFocus,
      });

      const result = await postPullRequestDigestComment({
        token: githubToken,
        githubUrl: membership.project.githubUrl,
        prNumber: input.prNumber,
        body,
      });

      return {
        ...result,
        prUrl: `${membership.project.githubUrl.replace(/\.git$/, "").replace(/\/$/, "")}/pull/${input.prNumber}`,
      };
    }),

  getPullRequestCapabilities: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        prNumber: z.number().int().positive(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const githubToken = await requireUserGithubToken(ctx.user.userId!);
      return getPullRequestViewerCapabilities({
        token: githubToken,
        githubUrl: membership.project.githubUrl,
        prNumber: input.prNumber,
      });
    }),

  postPullRequestComment: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        prNumber: z.number().int().positive(),
        body: z.string().trim().min(1).max(65000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const githubToken = await requireUserGithubToken(ctx.user.userId!);
      const result = await postPullRequestIssueComment({
        token: githubToken,
        githubUrl: membership.project.githubUrl,
        prNumber: input.prNumber,
        body: input.body,
      });
      return {
        ...result,
        prUrl: `${membership.project.githubUrl.replace(/\.git$/, "").replace(/\/$/, "")}/pull/${input.prNumber}`,
      };
    }),

  approvePullRequest: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        prNumber: z.number().int().positive(),
        body: z.string().trim().max(65000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const githubToken = await requireUserGithubToken(ctx.user.userId!);
      const capabilities = await getPullRequestViewerCapabilities({
        token: githubToken,
        githubUrl: membership.project.githubUrl,
        prNumber: input.prNumber,
      });
      if (!capabilities.canApprove) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            capabilities.approveBlockedReason ??
            "You cannot approve this pull request.",
        });
      }

      try {
        const result = await approvePullRequest({
          token: githubToken,
          githubUrl: membership.project.githubUrl,
          prNumber: input.prNumber,
          body: input.body,
        });
        return { ...result, prUrl: capabilities.prUrl };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Failed to approve pull request";
        throw new TRPCError({ code: "BAD_REQUEST", message });
      }
    }),

  mergePullRequest: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        prNumber: z.number().int().positive(),
        mergeMethod: z.enum(["merge", "squash", "rebase"]).default("squash"),
        commitTitle: z.string().trim().max(256).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const githubToken = await requireUserGithubToken(ctx.user.userId!);
      const capabilities = await getPullRequestViewerCapabilities({
        token: githubToken,
        githubUrl: membership.project.githubUrl,
        prNumber: input.prNumber,
      });
      if (!capabilities.canMerge) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            capabilities.mergeBlockedReason ??
            "You cannot merge this pull request.",
        });
      }

      try {
        const result = await mergePullRequest({
          token: githubToken,
          githubUrl: membership.project.githubUrl,
          prNumber: input.prNumber,
          mergeMethod: input.mergeMethod,
          commitTitle: input.commitTitle,
        });
        return { ...result, prUrl: capabilities.prUrl };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Failed to merge pull request";
        throw new TRPCError({ code: "BAD_REQUEST", message });
      }
    }),

  /**
   * Deep single-PR analysis. Results are cached per PR head commit, so a
   * reload or an unchanged PR costs nothing. Credits are spent only on a fresh run.
   */
  analysePullRequest: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        prNumber: z.number().int().positive(),
        force: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const project = membership.project;

      await assertAiRateLimit(ctx.user.userId!, "pr-review", 10);
      const billing = await getUserBilling(ctx.user.userId!);
      const depth = reviewDepthForPlan(billing.plan);
      const retrievalLevel = retrievalLevelForPlan(billing.plan);
      const cost = prReviewCost(depth);

      const githubToken = await resolveProjectGithubToken(input.projectId);
      const pr = await fetchPullRequestForAnalysis({
        githubUrl: project.githubUrl,
        githubToken: githubToken ?? undefined,
        pullNumber: input.prNumber,
      });
      if (pr.state !== "open") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Deep analysis is only available for open pull requests.",
        });
      }

      const cacheKey = {
        projectId_prNumber_headSha: {
          projectId: project.id,
          prNumber: pr.number,
          headSha: pr.headSha,
        },
      };

      // A deeper cached review satisfies a shallower request. The reverse does not.
      const cached = await ctx.db.pullRequestAnalysis.findUnique({
        where: cacheKey,
      });
      if (cached && !input.force && cacheSatisfies(cached.depth, depth)) {
        return {
          prNumber: pr.number,
          headSha: pr.headSha,
          depth: cached.depth,
          generatedAt: cached.generatedAt,
          analysis: cached.result as unknown as PullRequestDeepResult,
          cached: true as const,
        };
      }

      await spendCredits({
        userId: ctx.user.userId!,
        amount: cost,
        reason: "PR_ANALYSIS",
        projectId: input.projectId,
        referenceId: `pr:${pr.number}`,
      });

      try {
        const branch = project.activeBranch ?? project.defaultBranch ?? "HEAD";
        const filenames = pr.files.map((file) => file.filename);

        const [fileSummaries, recentCommits] = await Promise.all([
          ctx.db.sourceCodeEmbeddings.findMany({
            where: {
              projectId: project.id,
              filename: { in: filenames.slice(0, 200) },
              ...(branch !== "HEAD" ? { branch } : {}),
            },
            select: { filename: true, summary: true },
            distinct: ["filename"],
            take: 60,
          }),
          ctx.db.commit.findMany({
            where: { projectId: project.id },
            orderBy: { commitDate: "desc" },
            take: 15,
            select: { commitMessage: true },
          }),
        ]);

        const architecture = project.architecture as unknown as {
          modules?: Array<{ name: string; keyFiles?: string[] }>;
        } | null;
        const modules = (architecture?.modules ?? []).map((mod) => ({
          name: mod.name,
          keyFiles: mod.keyFiles ?? [],
        }));

        const reviewQuery = `${pr.title}\n${pr.body ?? ""}\n${filenames.slice(0, 20).join("\n")}`;
        let relatedFiles: Array<{ filename: string; summary: string; excerpt: string }> = [];
        try {
          const related = await retrieveCode({
            projectId: project.id,
            branch: branch === "HEAD" ? null : branch,
            query: reviewQuery,
            level: retrievalLevel,
            seedLimit: depth === "full" ? 12 : depth === "limited" ? 6 : 4,
            architectureFiles: modules.flatMap((mod) => mod.keyFiles),
          });
          const excerptChars = depth === "full" ? 4_000 : depth === "limited" ? 2_500 : 1_500;
          relatedFiles = related.map((hit) => ({
            filename: hit.filename,
            summary: hit.summary,
            excerpt: excerptForRetrieval(
              hit.sourcecode,
              retrievalLevel,
              excerptChars,
              extractSearchTerms(reviewQuery),
            ),
          }));
        } catch (error) {
          console.error("PR retrieval failed, reviewing the diff only", error);
        }

        const deepInput = buildPullRequestDeepInput({
          depth,
          title: pr.title,
          body: pr.body,
          files: pr.files,
          modules,
          fileSummaries,
          recentCommits: recentCommits.map(
            (commit) => commit.commitMessage.split("\n")[0] ?? "",
          ),
          relatedFiles,
        });

        const result = await analysePullRequestDeep(deepInput);
        const generatedAt = new Date();

        await ctx.db.pullRequestAnalysis.upsert({
          where: cacheKey,
          create: {
            projectId: project.id,
            prNumber: pr.number,
            headSha: pr.headSha,
            depth,
            result,
            generatedAt,
          },
          update: { depth, result, generatedAt },
        });

        return {
          prNumber: pr.number,
          headSha: pr.headSha,
          depth,
          generatedAt,
          analysis: result,
          cached: false as const,
        };
      } catch (error) {
        await refundCredits({
          userId: ctx.user.userId!,
          amount: cost,
          projectId: input.projectId,
        }).catch(() => undefined);
        throw error;
      }
    }),

  /** Cached deep analyses for the project. The page checks headSha to flag stale results. */
  listPullRequestAnalyses: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      await requireProjectMember(ctx.db, input.projectId, ctx.user.userId!);

      return ctx.db.pullRequestAnalysis.findMany({
        where: { projectId: input.projectId },
        orderBy: { generatedAt: "desc" },
        take: 100,
        select: {
          prNumber: true,
          headSha: true,
          depth: true,
          result: true,
          generatedAt: true,
        },
      });
    }),

  getOverview: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const project = membership.project;

      const billing = await getUserBilling(ctx.user.userId!);
      const entitlements = billing.entitlements;

      const rawOverview = (project.overview as (ProjectOverviewJson & {
        fileReferences?: Array<{
          filename: string;
          sourceCode: string;
          summary: string;
        }>;
      }) | null) ?? null;

      let overview = rawOverview;
      if (overview?.fileReferences?.length) {
        if (!entitlements.fileReferences) {
          overview = { ...overview, fileReferences: [] };
        } else if (!entitlements.codeSnippets) {
          overview = {
            ...overview,
            fileReferences: overview.fileReferences.map((file) => ({
              ...file,
              sourceCode: "",
            })),
          };
        }
      }

      return {
        overview,
        overviewGeneratedAt: project.overviewGeneratedAt,
        overviewCommitSha: project.overviewCommitSha,
        lastIndexedCommitSha: project.lastIndexedCommitSha,
        lastIndexedAt: project.lastIndexedAt,
        fileReferencesLocked: !entitlements.fileReferences,
        stale: Boolean(
          project.overview &&
            project.lastIndexedCommitSha &&
            project.overviewCommitSha &&
            project.overviewCommitSha !== project.lastIndexedCommitSha,
        ),
      };
    }),

  generateOverview: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const project = membership.project;
      const branch =
        project.activeBranch ?? project.defaultBranch ?? "HEAD";

      const githubToken = await resolveProjectGithubToken(input.projectId);
      const sketch = await buildFolderSketch(
        project.id,
        branch === "HEAD" ? undefined : branch,
      );
      const docs = await fetchRepoDocs(project.githubUrl, branch, githubToken);

      if (!sketch.files.length && !isUsefulDoc(docs.readme)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "Index the repository first, or add a README.md so Gitwork has something to explain.",
        });
      }

      await assertAiRateLimit(ctx.user.userId!, "overview", 8);
      const billing = await getUserBilling(ctx.user.userId!);
      const entitlements = billing.entitlements;
      const overviewCost = overviewCostForDepth(entitlements.overview);

      await spendCredits({
        userId: ctx.user.userId!,
        amount: overviewCost,
        reason: "OVERVIEW",
        projectId: input.projectId,
      });

      try {
        const recentCommits = await ctx.db.commit.findMany({
          where: { projectId: project.id },
          orderBy: { commitDate: "desc" },
          take: 8,
          select: { commitMessage: true },
        });

        const allowed = allowedFilenames({
          readme: docs.readme,
          contributing: docs.contributing,
          setupFile: docs.setupFile,
          sketchFiles: sketch.files,
        });

        const { cleaned } = parseGithubUrl(project.githubUrl);
        const generated = await generateProjectOverview({
          repo: cleaned,
          hasReadme: isUsefulDoc(docs.readme),
          hasContributing: isUsefulDoc(docs.contributing),
          readme: docs.readme ?? undefined,
          contributing: docs.contributing ?? undefined,
          setupFile: docs.setupFile ?? undefined,
          folders: sketch.folders.map((folder) => ({
            name: folder.name,
            files: folder.files.map((file) => ({
              filename: file.filename,
              summary: file.summary,
            })),
          })),
          recentCommits: recentCommits.map(
            (commit) => commit.commitMessage.split("\n")[0] ?? "",
          ),
          allowedFiles: [...allowed],
        });

        const fileReferences = entitlements.fileReferences
          ? resolveOverviewFileReferences(
              collectCitedFilenames(generated),
              allowed,
              [docs.readme, docs.contributing, docs.setupFile].filter(
                (doc): doc is NonNullable<typeof doc> => Boolean(doc),
              ),
              sketch.files,
            ).map((file) =>
              entitlements.codeSnippets
                ? file
                : { ...file, sourceCode: "" },
            )
          : [];

        const overview = { ...generated, fileReferences };

        await ctx.db.project.update({
          where: { id: project.id },
          data: {
            // Persist citations for upgrade; free callers still get empty refs above.
            overview: {
              ...generated,
              fileReferences: entitlements.fileReferences
                ? fileReferences
                : resolveOverviewFileReferences(
                    collectCitedFilenames(generated),
                    allowed,
                    [docs.readme, docs.contributing, docs.setupFile].filter(
                      (doc): doc is NonNullable<typeof doc> => Boolean(doc),
                    ),
                    sketch.files,
                  ),
            },
            overviewGeneratedAt: new Date(),
            overviewCommitSha: project.lastIndexedCommitSha,
          },
        });

        return {
          overview,
          overviewGeneratedAt: new Date(),
          overviewCommitSha: project.lastIndexedCommitSha,
          lastIndexedCommitSha: project.lastIndexedCommitSha,
          fileReferencesLocked: !entitlements.fileReferences,
          stale: false,
        };
      } catch (error) {
        await refundCredits({
          userId: ctx.user.userId!,
          amount: overviewCost,
          projectId: input.projectId,
        }).catch(() => undefined);
        throw error;
      }
    }),

  getArchitecture: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const project = membership.project;
      const billing = await getUserBilling(ctx.user.userId!);
      const entitlements = billing.entitlements;
      const allowed = planAllows(entitlements.architecture);

      return {
        allowed,
        depth: entitlements.architecture === true ? "full" : "limited",
        requiredPlan: requiredPlanForFeature("architecture"),
        requiredPlanLabel: planDisplayLabel(
          requiredPlanForFeature("architecture"),
        ),
        architecture: allowed
          ? ((project as typeof project & {
              architecture?: ArchitectureAnalysisResult | null;
            }).architecture ?? null)
          : null,
        architectureGeneratedAt: (
          project as typeof project & {
            architectureGeneratedAt?: Date | null;
          }
        ).architectureGeneratedAt ?? null,
        architectureCommitSha: (
          project as typeof project & {
            architectureCommitSha?: string | null;
          }
        ).architectureCommitSha ?? null,
        lastIndexedCommitSha: project.lastIndexedCommitSha,
        stale: Boolean(
          (project as { architecture?: unknown }).architecture &&
            project.lastIndexedCommitSha &&
            (project as { architectureCommitSha?: string | null })
              .architectureCommitSha &&
            (project as { architectureCommitSha?: string | null })
              .architectureCommitSha !== project.lastIndexedCommitSha,
        ),
      };
    }),

  generateArchitecture: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const project = membership.project;
      const branch =
        project.activeBranch ?? project.defaultBranch ?? "HEAD";

      await assertAiRateLimit(ctx.user.userId!, "architecture", 6);
      const billing = await getUserBilling(ctx.user.userId!);
      const entitlements = billing.entitlements;
      if (!planAllows(entitlements.architecture)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: new PlanForbiddenError(
            "Architecture analysis",
            planDisplayLabel(requiredPlanForFeature("architecture")),
          ).message,
        });
      }

      const depth =
        entitlements.architecture === true ? ("full" as const) : ("limited" as const);
      const cost = architectureCostForAccess(entitlements.architecture);
      if (cost <= 0) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: new PlanForbiddenError(
            "Architecture analysis",
            planDisplayLabel(requiredPlanForFeature("architecture")),
          ).message,
        });
      }

      const sketch = await buildFolderSketch(
        project.id,
        branch === "HEAD" ? undefined : branch,
      );
      if (!sketch.files.length) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "Index the repository first so Gitwork has code context for architecture analysis.",
        });
      }

      await spendCredits({
        userId: ctx.user.userId!,
        amount: cost,
        reason: "ARCHITECTURE",
        projectId: input.projectId,
      });

      try {
        const recentCommits = await ctx.db.commit.findMany({
          where: { projectId: project.id },
          orderBy: { commitDate: "desc" },
          take: 10,
          select: { commitMessage: true },
        });
        const allowed = allowedFilenames({
          readme: null,
          contributing: null,
          setupFile: null,
          sketchFiles: sketch.files,
        });
        const { cleaned } = parseGithubUrl(project.githubUrl);
        const architecture = await generateArchitectureAnalysis({
          repo: cleaned,
          depth,
          folders: sketch.folders.map((folder) => ({
            name: folder.name,
            files: folder.files.map((file) => ({
              filename: file.filename,
              summary: file.summary,
            })),
          })),
          recentCommits: recentCommits.map(
            (commit) => commit.commitMessage.split("\n")[0] ?? "",
          ),
          allowedFiles: [...allowed],
        });

        await ctx.db.project.update({
          where: { id: project.id },
          data: {
            architecture,
            architectureGeneratedAt: new Date(),
            architectureCommitSha: project.lastIndexedCommitSha,
          },
        });

        return {
          architecture,
          architectureGeneratedAt: new Date(),
          architectureCommitSha: project.lastIndexedCommitSha,
          depth,
          stale: false,
        };
      } catch (error) {
        await refundCredits({
          userId: ctx.user.userId!,
          amount: cost,
          projectId: input.projectId,
        }).catch(() => undefined);
        throw error;
      }
    }),

  syncCommits: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await requireProjectMember(ctx.db, input.projectId, ctx.user.userId!);
      const githubToken = await requireUserGithubToken(ctx.user.userId!);
      return await pullCommits(input.projectId, githubToken);
    }),

  summarizeCommit: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        commitHash: z.string().min(7),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireProjectMember(ctx.db, input.projectId, ctx.user.userId!);
      const githubToken = await requireUserGithubToken(ctx.user.userId!);

      const existing = await ctx.db.commit.findUnique({
        where: {
          projectId_commitHash: {
            projectId: input.projectId,
            commitHash: input.commitHash,
          },
        },
        select: { summary: true, commitMessage: true },
      });
      const { hasAiCommitSummary } = await import("@/lib/github");
      if (
        existing &&
        hasAiCommitSummary(existing.summary, existing.commitMessage)
      ) {
        return { summary: existing.summary, cached: true as const };
      }

      await spendCredits({
        userId: ctx.user.userId!,
        amount: AI_CREDIT_COSTS.COMMIT_SUMMARY,
        reason: "COMMIT_SUMMARY",
        projectId: input.projectId,
        referenceId: input.commitHash,
      });

      try {
        return await summarizeProjectCommit(
          input.projectId,
          input.commitHash,
          githubToken,
        );
      } catch (error) {
        await refundCredits({
          userId: ctx.user.userId!,
          amount: AI_CREDIT_COSTS.COMMIT_SUMMARY,
          projectId: input.projectId,
          referenceId: input.commitHash,
        }).catch(() => undefined);
        throw error;
      }
    }),

  startIndexing: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        branch: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { project } = await requireProjectOwner(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      await assertAiRateLimit(ctx.user.userId!, "index", 6);
      const githubToken = await requireUserGithubToken(ctx.user.userId!);

      return await startIndexingJob({
        projectId: project.id,
        githubUrl: project.githubUrl,
        branch: input.branch ?? project.activeBranch ?? project.defaultBranch ?? undefined,
        githubToken,
        triggeredByUserId: ctx.user.userId!,
      });
    }),

  cancelIndexing: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await requireProjectOwner(ctx.db, input.projectId, ctx.user.userId!);
      const jobId = await cancelIndexingJob(input.projectId);
      if (!jobId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "No indexing job is running.",
        });
      }
      return { jobId };
    }),

  setupCommitWebhook: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireProjectOwner(ctx.db, input.projectId, ctx.user.userId!);
      const githubToken = await requireUserGithubToken(ctx.user.userId!);
      return await registerProjectWebhook(input.projectId, githubToken);
    }),

  saveAnswer: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        question: z.string(),
        fileReference: z.any(),
        answer: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireProjectMember(ctx.db, input.projectId, ctx.user.userId!);

      return await ctx.db.question.create({
        data: {
          question: input.question,
          answer: input.answer,
          fileReference: input.fileReference,
          projectId: input.projectId,
          userId: ctx.user.userId!,
        },
      });
    }),

  getThreads: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        take: z.number().int().min(1).max(100).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await requireProjectMember(ctx.db, input.projectId, ctx.user.userId!);

      return await ctx.db.questionThread.findMany({
        where: { projectId: input.projectId },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              imageUrl: true,
              emailAdress: true,
            },
          },
          questions: {
            orderBy: { turnIndex: "asc" },
            select: {
              id: true,
              turnIndex: true,
              question: true,
              createdAt: true,
            },
          },
          _count: { select: { questions: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: input.take ?? 50,
      });
    }),

  getThread: protectedProcedure
    .input(z.object({ threadId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const thread = await ctx.db.questionThread.findUnique({
        where: { id: input.threadId },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              imageUrl: true,
              emailAdress: true,
            },
          },
          questions: {
            orderBy: { turnIndex: "asc" },
          },
        },
      });
      if (!thread) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Thread not found" });
      }
      await requireProjectMember(ctx.db, thread.projectId, ctx.user.userId!);
      return thread;
    }),

  getQuestions: protectedProcedure
    .input(
      z.object({
        projectId: z.string(),
        take: z.number().int().min(1).max(100).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await requireProjectMember(ctx.db, input.projectId, ctx.user.userId!);

      return await ctx.db.question.findMany({
        where: {
          projectId: input.projectId,
        },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              imageUrl: true,
              emailAdress: true,
            },
          },
          thread: { select: { id: true, title: true, branch: true } },
        },
        orderBy: {
          createdAt: "desc",
        },
        take: input.take ?? 50,
      });
    }),

  uploadMeeting: protectedProcedure
    .input(
      z.object({
        projectId: z.string(),
        meetingUrl: z.string(),
        name: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireProjectMember(ctx.db, input.projectId, ctx.user.userId!);

      const billing = await getUserBilling(ctx.user.userId!);
      if (!planAllows(billing.entitlements.meetings)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: new PlanForbiddenError("Meetings", "Pro").message,
        });
      }

      if (!isAllowedMeetingUrl(input.meetingUrl)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Meeting recordings must be uploaded through Gitwork.",
        });
      }

      const meeting = await ctx.db.meeting.create({
        data: {
          meetingUrl: input.meetingUrl,
          projectId: input.projectId,
          name: input.name,
          status: "PROCESSING",
          createdByUserId: ctx.user.userId!,
        },
      });
      return meeting;
    }),

  getMeetings: protectedProcedure
    .input(z.object({ projectId: z.string() }))
    .query(async ({ ctx, input }) => {
      await requireProjectMember(ctx.db, input.projectId, ctx.user.userId!);
      await sweepStaleMeetings().catch((error) =>
        console.error("meeting sweep failed", error),
      );

      return await ctx.db.meeting.findMany({
        where: {
          projectId: input.projectId,
        },
        include: {
          issues: true,
          createdBy: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              imageUrl: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });
    }),

  getMeetingById: protectedProcedure
    .input(z.object({ meetingId: z.string() }))
    .query(async ({ ctx, input }) => {
      await sweepStaleMeetings().catch((error) =>
        console.error("meeting sweep failed", error),
      );
      const meeting = await ctx.db.meeting.findFirst({
        where: {
          id: input.meetingId,
          project: {
            deletedAt: null,
            userToProjects: {
              some: { userId: ctx.user.userId! },
            },
          },
        },
        include: {
          issues: {
            orderBy: { start: "asc" },
          },
          createdBy: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              imageUrl: true,
            },
          },
        },
      });

      if (!meeting) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Meeting not found",
        });
      }

      return meeting;
    }),

  createGithubIssueFromArchitectureRisk: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        riskIndex: z.number().int().min(0),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const project = membership.project;

      const billing = await getUserBilling(ctx.user.userId!);
      if (!planAllows(billing.entitlements.architecture)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: new PlanForbiddenError(
            "Architecture analysis",
            planDisplayLabel(requiredPlanForFeature("architecture")),
          ).message,
        });
      }

      const architecture = (project.architecture ??
        null) as ArchitectureAnalysisResult | null;
      if (!architecture?.risks?.length) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Generate architecture analysis first.",
        });
      }

      const risk = architecture.risks[input.riskIndex];
      if (!risk) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Risk item not found.",
        });
      }

      if (risk.severity !== "high" && risk.severity !== "medium") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only medium and high risks can be opened as GitHub issues.",
        });
      }

      if (risk.githubIssueUrl && risk.githubIssueNumber != null) {
        return {
          number: risk.githubIssueNumber,
          url: risk.githubIssueUrl,
          alreadyCreated: true as const,
        };
      }

      const relatedFiles =
        architecture.modules
          ?.flatMap((mod) => mod.keyFiles ?? [])
          .filter(Boolean)
          .slice(0, 8) ?? [];

      const githubToken = await requireUserGithubToken(ctx.user.userId!);
      const title = `[Architecture] ${risk.area}`.slice(0, 120);
      const body = buildArchitectureRiskIssueBody({
        area: risk.area,
        severity: risk.severity,
        why: risk.why,
        projectName: project.name,
        summary: architecture.summary,
        keyFiles: relatedFiles,
      });

      const created = await createGithubIssueFromChapter({
        token: githubToken,
        githubUrl: project.githubUrl,
        title,
        body,
      });

      const nextRisks = architecture.risks.map((item, index) =>
        index === input.riskIndex
          ? {
              ...item,
              githubIssueNumber: created.number,
              githubIssueUrl: created.url,
            }
          : item,
      );

      await ctx.db.project.update({
        where: { id: project.id },
        data: {
          architecture: {
            ...architecture,
            risks: nextRisks,
          },
        },
      });

      return {
        number: created.number,
        url: created.url,
        alreadyCreated: false as const,
      };
    }),

  createGithubIssueFromMeetingIssue: protectedProcedure
    .input(z.object({ issueId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const issue = await ctx.db.issue.findFirst({
        where: {
          id: input.issueId,
          meeting: {
            project: {
              deletedAt: null,
              userToProjects: {
                some: { userId: ctx.user.userId! },
              },
            },
          },
        },
        include: {
          meeting: {
            include: {
              project: true,
            },
          },
        },
      });

      if (!issue) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Meeting issue not found",
        });
      }

      await requireProjectMember(
        ctx.db,
        issue.meeting.projectId,
        ctx.user.userId!,
      );

      if (issue.githubIssueUrl && issue.githubIssueNumber != null) {
        return {
          number: issue.githubIssueNumber,
          url: issue.githubIssueUrl,
          alreadyCreated: true as const,
        };
      }

      const githubToken = await requireUserGithubToken(ctx.user.userId!);
      const title = issue.gist.trim() || issue.headline.trim() || "Meeting issue";
      const body = buildMeetingIssueBody({
        summary: issue.summary,
        start: issue.start,
        end: issue.end,
        meetingName: issue.meeting.name,
        meetingId: issue.meetingId,
        headline: issue.headline,
      });

      const created = await createGithubIssueFromChapter({
        token: githubToken,
        githubUrl: issue.meeting.project.githubUrl,
        title,
        body,
      });

      await ctx.db.issue.update({
        where: { id: issue.id },
        data: {
          githubIssueNumber: created.number,
          githubIssueUrl: created.url,
        },
      });

      return {
        number: created.number,
        url: created.url,
        alreadyCreated: false as const,
      };
    }),

  listGithubTags: protectedProcedure
    .input(z.object({ projectId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const githubToken = await resolveProjectGithubToken(input.projectId);
      return await listRepoTags(githubToken ?? "", membership.project.githubUrl);
    }),

  /** Tag-to-tag differentiation (commits, files, stats). No AI credits. */
  compareGithubTags: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        baseTag: releaseTagSchema,
        headTag: releaseTagSchema,
      }),
    )
    .query(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      if (input.baseTag === input.headTag) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Pick two different tags to compare.",
        });
      }
      const githubToken = await resolveProjectGithubToken(input.projectId);
      try {
        return await buildCompareBetweenRefs({
          token: githubToken ?? "",
          githubUrl: membership.project.githubUrl,
          base: input.baseTag,
          head: input.headTag,
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Could not compare tags.";
        throw new TRPCError({
          code: "BAD_REQUEST",
          message,
        });
      }
    }),

  generateChangelog: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        baseTag: z.string().min(1),
        headTag: z.string().min(1).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const membership = await requireProjectMember(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const { getUserBilling } = await import("@/lib/credits");
      const billing = await getUserBilling(ctx.user.userId!);
      if (billing.plan === "FREE") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: new PlanForbiddenError("Release notes", "Pro").message,
        });
      }
      const project = membership.project;
      const githubToken = await resolveProjectGithubToken(input.projectId);
      const head =
        input.headTag?.trim() ||
        project.activeBranch ||
        project.defaultBranch ||
        "HEAD";

      await spendCredits({
        userId: ctx.user.userId!,
        amount: AI_CREDIT_COSTS.CHANGELOG,
        reason: "CHANGELOG",
        projectId: input.projectId,
      });

      try {
        const comparison = await buildCompareBetweenRefs({
          token: githubToken ?? "",
          githubUrl: project.githubUrl,
          base: input.baseTag,
          head,
        });

        const notes = await summariseChangelog({
          repo: project.githubUrl,
          base: comparison.base,
          head: comparison.head,
          commits: comparison.commits,
          pulls: comparison.pulls,
          stats: {
            totalCommits: comparison.totalCommits,
            filesChanged: comparison.filesChanged,
            additions: comparison.additions,
            deletions: comparison.deletions,
          },
          files: comparison.files,
        });

        const title = await generateReleaseTitle({
          repo: project.githubUrl,
          head: comparison.head,
          notes,
          pulls: comparison.pulls,
        });

        return {
          base: comparison.base,
          head: comparison.head,
          compareUrl: comparison.compareUrl,
          commits: comparison.commits,
          pulls: comparison.pulls,
          notes,
          title,
        };
      } catch (error) {
        await refundCredits({
          userId: ctx.user.userId!,
          amount: AI_CREDIT_COSTS.CHANGELOG,
          projectId: input.projectId,
        }).catch(() => undefined);
        throw error;
      }
    }),

  /** Creates a tag on GitHub at the chosen target (branch, tag, or SHA). */
  createGithubTag: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        tag: releaseTagSchema,
        target: z.string().min(1).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const membership = await requireProjectOwner(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const project = membership.project;
      const githubToken = await requireUserGithubToken(ctx.user.userId!);
      const target =
        input.target?.trim() ||
        project.activeBranch ||
        project.defaultBranch ||
        "HEAD";

      return await createGithubTag({
        token: githubToken,
        githubUrl: project.githubUrl,
        tag: input.tag,
        target,
      });
    }),

  createDraftGithubRelease: protectedProcedure
    .input(
      z.object({
        projectId: z.string().min(1),
        tag: releaseTagSchema,
        name: z.string().min(1).max(200),
        body: z.string().min(1).max(50_000),
        /** Branch, tag, or SHA the tag should point at if it doesn't exist yet. */
        target: z.string().min(1).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const membership = await requireProjectOwner(
        ctx.db,
        input.projectId,
        ctx.user.userId!,
      );
      const project = membership.project;
      const githubToken = await requireUserGithubToken(ctx.user.userId!);
      const target =
        input.target?.trim() ||
        project.activeBranch ||
        project.defaultBranch ||
        "HEAD";

      return await createDraftRelease({
        token: githubToken,
        githubUrl: project.githubUrl,
        tag: input.tag,
        name: input.name,
        body: input.body,
        target,
      });
    }),

  deleteMeeting: protectedProcedure
    .input(z.object({ meetingId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const meeting = await ctx.db.meeting.findFirst({
        where: {
          id: input.meetingId,
          project: {
            deletedAt: null,
            userToProjects: {
              some: { userId: ctx.user.userId! },
            },
          },
        },
        include: {
          project: {
            include: {
              userToProjects: {
                where: { userId: ctx.user.userId! },
              },
            },
          },
        },
      });

      if (!meeting) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Meeting not found",
        });
      }

      const membership = meeting.project.userToProjects[0];
      const canDelete =
        membership?.role === "OWNER" ||
        meeting.createdByUserId === ctx.user.userId!;

      if (!canDelete) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only the uploader or an owner can delete this meeting",
        });
      }

      await ctx.db.issue.deleteMany({
        where: { meetingId: input.meetingId },
      });
      return await ctx.db.meeting.delete({
        where: { id: input.meetingId },
      });
    }),
});
