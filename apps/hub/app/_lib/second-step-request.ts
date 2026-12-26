export type SecondStepAction = "start" | "confirm" | "pass" | "renew-recovery-codes" | "remove";

export interface SecondStepResponse {
  error?: string;
  /** After `start`: the key as text, and as a QR code image. */
  secret?: string;
  qr?: string;
  /** After `confirm` and `renew-recovery-codes`. */
  recoveryCodes?: string[];
}

export async function secondStepRequest(action: SecondStepAction, code?: string): Promise<SecondStepResponse> {
  try {
    const res = await fetch("/api/profile/second-step", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, code }),
    });
    const body = (await res.json()) as SecondStepResponse;
    return res.ok ? body : { error: body.error ?? "Something went wrong. Please try again." };
  } catch {
    return { error: "Something went wrong. Please try again." };
  }
}
