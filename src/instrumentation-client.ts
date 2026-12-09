// This file configures the initialization of Sentry on the client.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";

import {
  sentryBeforeSend,
  sentryDataCollection,
} from "@/lib/sentry-privacy";

Sentry.init({
  dsn: "https://b79f951a82c415a08dc0259f1fd4e64b@o4512096069812224.ingest.us.sentry.io/4512096089014272",
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1,
  dataCollection: { ...sentryDataCollection },
  beforeSend(event) {
    return sentryBeforeSend(event);
  },
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
