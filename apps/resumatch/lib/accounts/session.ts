import "server-only";
import { currentUser } from "@asafarim/app-auth/next";
import { cache } from "react";
import { accountMay, accounts, authMode } from ".";

/** Who is signed in, the same shape whichever way ResuMatch signs people in. */
export interface AppSession {
  user: {
    id: string;
    name: string | null;
    email: string | null;
    image: string | null;
    roles: string[];
  };
  /** May use a workspace: an active platform account, or an approved ResuMatch account. */
  approved: boolean;
  /** May open the administration pages of ResuMatch's own accounts. */
  admin: boolean;
}

/** The current session, or null. Read once per page render. */
export const getAppSession = cache(async (): Promise<AppSession | null> => {
  if (authMode().kind === "platform") {
    const { getSession } = await import("@asafarim/auth");
    const session = await getSession();
    if (!session?.user?.id) return null;
    const { id, name, email, image, roles, isActive } = session.user;
    return {
      user: { id, name: name ?? null, email: email ?? null, image: image ?? null, roles: roles ?? [] },
      approved: isActive !== false,
      admin: false,
    };
  }
  const user = await currentUser(accounts().auth);
  if (!user) return null;
  const [approved, admin] = await Promise.all([accountMay(user.id, "workspace.use"), accountMay(user.id, "app.manage")]);
  return {
    user: { id: user.id, name: null, email: user.email, image: null, roles: admin ? ["admin"] : [] },
    approved,
    admin,
  };
});

/** The signed-in administrator of ResuMatch's own accounts, or null. */
export async function currentAdmin(): Promise<{ id: string } | null> {
  const session = await getAppSession();
  return session?.admin ? { id: session.user.id } : null;
}

/** Ends this session, then goes to the front page. A server action's body. */
export async function signOutHere(): Promise<void> {
  if (authMode().kind === "platform") {
    const { signOut } = await import("@asafarim/auth");
    await signOut({ redirectTo: "/" });
    return;
  }
  const [{ cookies, headers }, { redirect }] = await Promise.all([import("next/headers"), import("next/navigation")]);
  const { auth, mode } = accounts();
  const response = await auth.handle(
    new Request(`${mode.origin}${auth.basePath}/logout`, {
      method: "POST",
      headers: {
        origin: mode.origin,
        cookie: (await headers()).get("cookie") ?? "",
        "content-type": "application/json",
      },
      body: "{}",
    })
  );
  // 401: this session had ended already. Anything else that failed left it
  // open on the server, so nobody may be told that they are signed out.
  if (!response.ok && response.status !== 401) throw new Error(`Signing out failed (${response.status})`);
  (await cookies()).set(auth.cookieNames.session, "", {
    path: "/",
    maxAge: 0,
    httpOnly: true,
    secure: mode.origin.startsWith("https:"),
    sameSite: "lax",
  });
  redirect("/");
}
