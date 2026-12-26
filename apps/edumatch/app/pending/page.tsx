import type { Metadata } from "next";
import { redirectIfSecondStepPending } from "@/lib/server/second-step";
import { PendingView } from "./PendingView";

export const metadata: Metadata = {
  title: "Waiting for approval",
  robots: { index: false },
};

/** Shown by proxy.ts to signed-in people who are not approved for EduMatch. */
export default async function PendingPage() {
  await redirectIfSecondStepPending();
  return <PendingView />;
}
