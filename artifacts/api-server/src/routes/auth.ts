import { db, usersTable } from "@workspace/db";
import { Router, type Request, type Response } from "express";
import * as oidc from "openid-client";
import { eq } from "drizzle-orm";
import {
  clearSession,
  createSession,
  getOidcConfig,
  getSessionId,
  ISSUER_URL,
  SESSION_COOKIE,
  SESSION_TTL,
  type AuthUser,
  type SessionData,
} from "../lib/auth";

const router = Router();
const OIDC_COOKIE_TTL = 10 * 60 * 1000;

function getOrigin(req: Request) {
  const proto = req.headers["x-forwarded-proto"] || "https";
  const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost";
  return `${proto}://${host}`;
}

function setCookie(res: Response, name: string, value: string, maxAge: number) {
  res.cookie(name, value, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

function safeReturnTo(value: unknown) {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

async function upsertUser(claims: Record<string, unknown>): Promise<AuthUser> {
  const data = {
    id: claims.sub as string,
    email: (claims.email as string) || null,
    firstName: (claims.first_name as string) || null,
    lastName: (claims.last_name as string) || null,
    profileImageUrl: (claims.profile_image_url || claims.picture) as string | null,
  };
  const [user] = await db.insert(usersTable).values(data).onConflictDoUpdate({
    target: usersTable.id,
    set: { ...data, updatedAt: new Date() },
  }).returning();
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    profileImageUrl: user.profileImageUrl,
  };
}

router.get("/auth/user", (req, res) => {
  res.json({ user: req.isAuthenticated() ? req.user : null });
});

router.get("/login", async (req, res) => {
  const config = await getOidcConfig();
  const callbackUrl = `${getOrigin(req)}/api/callback`;
  const state = oidc.randomState();
  const nonce = oidc.randomNonce();
  const verifier = oidc.randomPKCECodeVerifier();
  const challenge = await oidc.calculatePKCECodeChallenge(verifier);
  const authorizationUrl = oidc.buildAuthorizationUrl(config, {
    redirect_uri: callbackUrl,
    scope: "openid email profile offline_access",
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "login consent",
    state,
    nonce,
  });
  setCookie(res, "code_verifier", verifier, OIDC_COOKIE_TTL);
  setCookie(res, "nonce", nonce, OIDC_COOKIE_TTL);
  setCookie(res, "state", state, OIDC_COOKIE_TTL);
  setCookie(res, "return_to", safeReturnTo(req.query.returnTo), OIDC_COOKIE_TTL);
  res.redirect(authorizationUrl.href);
});

router.get("/callback", async (req, res) => {
  const config = await getOidcConfig();
  const callbackUrl = `${getOrigin(req)}/api/callback`;
  const verifier = req.cookies?.code_verifier as string | undefined;
  const nonce = req.cookies?.nonce as string | undefined;
  const expectedState = req.cookies?.state as string | undefined;
  if (typeof req.query.error === "string") {
    req.log.warn({ errorCode: req.query.error.slice(0, 64) }, "Identity provider rejected the sign-in");
    return res.redirect("/login?authError=provider");
  }
  if (!verifier || !expectedState) {
    req.log.warn({}, "Sign-in callback did not include the expected session cookies");
    return res.redirect("/login?authError=session");
  }

  const currentUrl = new URL(`${callbackUrl}?${new URL(req.url, `http://${req.headers.host}`).searchParams}`);
  let tokens: oidc.TokenEndpointResponse & oidc.TokenEndpointResponseHelpers;
  try {
    tokens = await oidc.authorizationCodeGrant(config, currentUrl, {
      pkceCodeVerifier: verifier,
      expectedNonce: nonce,
      expectedState,
      idTokenExpected: true,
    });
  } catch (error) {
    req.log.warn({ errorName: error instanceof Error ? error.name : "Error" }, "Sign-in callback validation failed");
    return res.redirect("/login?authError=provider");
  }

  const claims = tokens.claims();
  if (!claims?.sub) {
    req.log.warn({}, "Sign-in response did not include a user identity");
    return res.redirect("/login?authError=provider");
  }
  const user = await upsertUser(claims as unknown as Record<string, unknown>);
  const now = Math.floor(Date.now() / 1000);
  const session: SessionData = {
    user,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    expires_at: tokens.expiresIn() ? now + tokens.expiresIn()! : claims.exp,
  };
  const sid = await createSession(session);

  for (const cookie of ["code_verifier", "nonce", "state", "return_to"]) {
    res.clearCookie(cookie, { path: "/" });
  }
  setCookie(res, SESSION_COOKIE, sid, SESSION_TTL);
  res.redirect(safeReturnTo(req.cookies?.return_to));
});

router.get("/logout", async (req, res) => {
  const config = await getOidcConfig();
  const origin = getOrigin(req);
  const returnTo = safeReturnTo(req.query.returnTo);
  const sid = getSessionId(req);
  await clearSession(res, sid);
  const endSessionUrl = oidc.buildEndSessionUrl(config, {
    client_id: process.env.REPL_ID!,
    post_logout_redirect_uri: new URL(returnTo, `${origin}/`).href,
  });
  res.redirect(endSessionUrl.href);
});

export default router;
