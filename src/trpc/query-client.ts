import {
  defaultShouldDehydrateQuery,
  MutationCache,
  QueryCache,
  QueryClient,
} from "@tanstack/react-query";
import SuperJSON from "superjson";

const MFA_REQUIRED_MESSAGE = "Two-factor authentication is required.";

function redirectIfMfaRequired(error: unknown) {
  if (typeof window === "undefined") return;
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" &&
          error &&
          "message" in error &&
          typeof error.message === "string"
        ? error.message
        : "";
  if (message !== MFA_REQUIRED_MESSAGE) return;
  const returnTo = `${window.location.pathname}${window.location.search}`;
  window.location.assign(
    `/api/auth/mfa-challenge?returnTo=${encodeURIComponent(returnTo || "/dashboard")}`,
  );
}

export const createQueryClient = () =>
  new QueryClient({
    queryCache: new QueryCache({
      onError: redirectIfMfaRequired,
    }),
    mutationCache: new MutationCache({
      onError: redirectIfMfaRequired,
    }),
    defaultOptions: {
      queries: {
        // With SSR, we usually want to set some default staleTime
        // above 0 to avoid refetching immediately on the client
        staleTime: 30 * 1000,
      },
      dehydrate: {
        serializeData: SuperJSON.serialize,
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) ||
          query.state.status === "pending",
      },
      hydrate: {
        deserializeData: SuperJSON.deserialize,
      },
    },
  });
