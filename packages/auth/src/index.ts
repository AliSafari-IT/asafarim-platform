import "./types";

export { handlers, auth, signIn, signOut } from "./auth";
export { authConfig, ensureDefaultRole, isSuperadminEmail, recordSignInEvent } from "./config";
export {
  parseUserAgent,
  getClientIpFromHeaders,
  type DeviceContext,
} from "./device-context";
export { hashPassword, verifyPassword } from "./providers";
export { endOtherSessions, keepCurrentSession } from "./session-version";
export { ROLES, hasRole, isAdmin, rolesInclude, type RoleName } from "./roles";
export {
  ACCOUNT_STATUS_API_PATH,
  AccountStatusUnavailableError,
  createAccountStatusClient,
  hasCurrentRole,
  parseAccountStatusResponse,
  type AccountStatus,
  type AccountStatusClientOptions,
  type AccountStatusLookup,
  type AccountStatusWireResponse,
  type CurrentRoleOptions,
} from "./account-status";
export {
  PLATFORM_APPS,
  canAccessApp,
  getAppAccessDecision,
  getPlatformApp,
  getAccessibleApps,
  getAppSwitcherApps,
  type PlatformApp,
  type PlatformAppAccess,
  type PlatformAppStatus,
  type AppAccessContext,
  type AppAccessDecision,
  type AppAccessReason,
} from "./apps";
export {
  MATRIX_ROLES,
  MODULE_VISIBILITY_KEY,
  NAV_MODULES,
  filterModulesByVisibility,
  getModuleOverrides,
  getNavModule,
  isModuleVisible,
  parseModuleOverrides,
  serializeModuleOverrides,
  type ModuleOverrides,
  type ModuleVisibilityContext,
  type NavModule,
  type NavModuleGroup,
} from "./modules";
export { hasPermission, getUserPermissions } from "./permissions";
export { getSession, requireUser, requireRole, secondStepUrl } from "./session";
export {
  confirmSecondStep,
  passSecondStep,
  removeSecondStep,
  renewRecoveryCodes,
  startSecondStep,
  type SecondStepResult,
} from "./second-step";
export { generateUniqueUsername, slugifyUsername } from "./username";
export { requestEmailLoginCode, type RequestCodeResult } from "./email-code";
export { createTransport, getSmtpConfig } from "./mailer";
export {
  registerUser,
  RegisterInputSchema,
  type RegisterInput,
  type RegisterResult,
} from "./register";
export {
  listUserLocations,
  createUserLocation,
  updateUserLocation,
  deleteUserLocation,
  CreateLocationInputSchema,
  UpdateLocationInputSchema,
  type CreateLocationInput,
  type UpdateLocationInput,
} from "./locations";
export {
  updateUserProfile,
  changePassword,
  UpdateProfileInputSchema,
  ChangePasswordInputSchema,
  type UpdateProfileInput,
  type ChangePasswordInput,
} from "./profile";
