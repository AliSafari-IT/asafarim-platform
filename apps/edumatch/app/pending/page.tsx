import type { Metadata } from "next";
import { PendingView } from "./PendingView";

export const metadata: Metadata = {
  title: "Waiting for approval",
  robots: { index: false },
};

/** Shown by proxy.ts to signed-in people who are not approved for EduMatch. */
export default function PendingPage() {
  return <PendingView />;
}
