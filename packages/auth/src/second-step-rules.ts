/**
 * Which roles a session has when the account uses an authenticator app.
 *
 * Until the code has been entered, the session simply doesn't have the admin
 * roles: every app that checks roles is covered without knowing about codes,
 * and the person can still use everything else.
 *
 * No server imports, so apps without the platform database can use it.
 */
import { ROLES } from "./roles";

/** How long a session keeps its admin roles after a code. */
export const SECOND_STEP_MAX_AGE_SECONDS = 12 * 60 * 60;

const ADMIN_ROLES: readonly string[] = [ROLES.SUPERADMIN, ROLES.ADMIN];

export function rolesAfterSecondStep(
  roles: readonly string[],
  hasSecondStep: boolean,
  secondStepAt: unknown,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): { roles: string[]; pending: boolean } {
  const passed =
    typeof secondStepAt === "number" && nowSeconds - secondStepAt < SECOND_STEP_MAX_AGE_SECONDS;
  if (!hasSecondStep || passed || !roles.some((role) => ADMIN_ROLES.includes(role))) {
    return { roles: [...roles], pending: false };
  }
  return { roles: roles.filter((role) => !ADMIN_ROLES.includes(role)), pending: true };
}
