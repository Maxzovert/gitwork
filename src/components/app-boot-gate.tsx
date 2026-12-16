"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

import useProjects from "@/hooks/use-projects";

const WORKSPACE_ROUTES = [
  "/dashboard",
  "/overview",
  "/qa",
  "/architecture",
  "/meetings",
  "/pr-digests",
  "/releases",
  "/team",
];

function isWorkspaceRoute(pathname: string) {
  return WORKSPACE_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

/**
 * Soft redirects only — no full-page boot splash on reload.
 */
export function AppBootGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const {
    projects,
    project,
    projectId,
    projectIdReady,
    isFetched,
    isFetching,
  } = useProjects();

  const hasProjects = Boolean(projects?.length);
  const hasOpenProject = Boolean(project?.id);

  const needsCreate =
    isFetched &&
    !isFetching &&
    !hasProjects &&
    pathname !== "/settings" &&
    pathname !== "/create" &&
    pathname !== "/projects";

  const needsProjectPick =
    projectIdReady &&
    isFetched &&
    !isFetching &&
    hasProjects &&
    !hasOpenProject &&
    isWorkspaceRoute(pathname);

  useEffect(() => {
    if (needsCreate) {
      router.replace("/create");
      return;
    }
    if (needsProjectPick) {
      router.replace("/projects");
    }
  }, [needsCreate, needsProjectPick, router]);

  // Quiet wait while localStorage project id hydrates — no splash UI.
  if (isWorkspaceRoute(pathname) && !projectIdReady) {
    return null;
  }

  if (isWorkspaceRoute(pathname) && projectIdReady && !projectId) {
    return null;
  }

  return <>{children}</>;
}
