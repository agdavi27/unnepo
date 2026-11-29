import { setSession } from "@/lib/apply/activity";
import { resetTodayUses, setPlanPreview } from "@/lib/apply/limits";
import { assertSameOrigin, clearSessionCookie, errorResponse, json, publicOrigin, rateLimit, readSession, requireUser, setSessionCookie } from "@/lib/http";
import { isAdminEmail, login, logout, publicUser, requestPasswordReset, resendVerification, resetPassword, signUp, verifyEmail } from "@/lib/services/auth";
import { persistenceMode, readAnthropicKey, readApolloKey, repo } from "@/lib/db/file-store";
import { readStoredResume, storeResume } from "@/lib/services/resume";
import { applyVerifiedStripeEvent, checkoutKind, createBillingPortal, createGiftCheckout, createStripeCheckout, giftForCheckout, redeemGift } from "@/lib/services/billing";
import { autofillProblems, peopleTest, profitability } from "@/lib/services/admin";
import { beginOAuth, finishOAuth, oauthReady } from "@/lib/services/oauth";
import { ServiceError } from "@/lib/errors";
import { nowIso } from "@/lib/db/file-store";
import { usingDefaultSecret } from "@/lib/security";
import { integrations } from "@/lib/integrations/flags";
import { SITE_URL } from "@/lib/config";
import { requestInstallLink, sendDueReminders, unsubscribeInstallLink } from "@/lib/install-link";
import { dismissRecommendedJob, generateWorkspaceCoverLetter, rewriteWorkspaceLetterPart, listRecommendedJobs, jobPreferences, saveJobPreferences, saveRecommendedJob, refreshProfileHighlights, resetStructuredProfile, saveStructuredProfile, workspaceState } from "@/lib/services/workspace";

import { activeResume, profileState, removeResume, resumeList, saveStudentProfile, selectResume, uploadProfileResume } from "@/lib/profile/service";
import { roleSuggestions } from "@/lib/profile/role-suggestions";
import { generateCv } from "@/lib/apply/cv";
import { checkSchool } from "@/lib/school-plans";
import { hasExtensionToken, issueExtensionToken, requireExtensionUser, revokeExtensionToken } from "@/lib/extension/auth";
import { friendAction, listFriends } from "@/lib/social/friends";
import { gameToday, saveGame } from "@/lib/game/service";
import { writeApplyEmail } from "@/lib/apply/apply-email";
import { extensionAttempts, extensionCoverLetter, extensionTailoredResume, extensionJob, extensionJobs, extensionPeople, extensionStatus, extensionTracker, extensionLearn, extensionMap, extensionMe, extensionQuickFill, extensionSetup, extensionActivity, extensionMaybe, extensionProfile, extensionResume, extensionSaveTranscript, extensionSubmission, extensionTranscript, extensionUndoSubmission, extensionWrite, defaultCoverLetterFile, extensionGeneralLetter, defaultCoverLetterInfo, removeDefaultCoverLetter, saveDefaultCoverLetter } from "@/lib/extension/service";
import { fillFromLink, readJobLink } from "@/lib/apply/job-link";
import { choosePosting, findPostingNow } from "@/lib/apply/find-posting";
import { contactBounced, revealContact, applyState, createApplication, deleteApplication, jobDescription, receiptImage, markApplied, retryContacts, saveApplicationProfile, setCompany, updateJobDetails, addJobByHand, answerMaybe, setOutcome, setJobHidden, updateAnswers, updateOutreach, writeContactEmail } from "@/lib/apply/service";

/** Reading a job and preparing its answers makes one AI call; contact discovery runs after the response. */
export const maxDuration = 60;

const ONBOARDING_INCOMPLETE = new Set(["profile", "goals", "resume", "interests", "roles", "location", "employment", "timing", "contacts", "networking", "extra", "story"]);

/** The one file a form posted as "file", checked to be there and not empty. */
async function formFile(request: Request, what: string) {
  const file = (await request.formData()).get("file");
  if (!(file instanceof File)) throw new ServiceError(`Choose your ${what} file.`, "file");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!bytes.byteLength) throw new ServiceError(`That file was empty. Choose the ${what} again.`, "file");
  return { name: file.name, type: file.type, bytes };
}

async function handle(request: Request, slug: string[]) {
  const [root, action] = slug;
  // The extension sends a bearer token, which a browser never attaches on its own, so it skips the origin check.
  // The emails' one-click unsubscribe is posted by the mail provider, and its secret token is the check.
  const oneClickUnsubscribe = root === "install-link" && action === "unsubscribe";
  if (request.method !== "GET" && !(root === "extension" && hasExtensionToken(request)) && !oneClickUnsubscribe) assertSameOrigin(request);

  if (root === "extension") {
    try {
      return withExtensionCors(request, await extensionRoute(request, action, slug[2]));
    } catch (error) {
      return withExtensionCors(request, await errorResponse(error));
    }
  }

  // The home page's "does my school cover Unnepo?" check, before any account exists. Nothing is stored.
  if (root === "schools" && action === "check" && request.method === "POST") {
    if (!rateLimit(`school-check:${request.headers.get("x-forwarded-for") || "local"}`, 30, 60 * 60 * 1000)) throw new ServiceError("Too many checks. Try again in a bit.", "rate_limited", 429);
    const body = (await request.json().catch(() => ({}))) as { email?: unknown };
    return json(checkSchool(String(body.email ?? "").slice(0, 200)));
  }

  if (root === "health" && request.method === "GET") {
    const ready = oauthReady();
    return json({
      ok: true,
      database: persistenceMode(),
      persistence: persistenceMode(),
      providers: {
        apollo: false,
        anthropic: false,
        stripe: false,
        resend: Boolean(process.env.RESEND_API_KEY),
        posthog: Boolean(process.env.POSTHOG_KEY),
        sentry: Boolean(process.env.SENTRY_DSN),
      },
      configured: {
        apollo: Boolean(await readApolloKey()),
        anthropic: Boolean(await readAnthropicKey()),
        stripe: Boolean(process.env.STRIPE_SECRET_KEY),
        googleSignIn: ready.google,
        microsoftSignIn: ready.microsoft,
      },
      enabled: integrations,
      defaultSecret: usingDefaultSecret(),
    });
  }

  // /get's "Email me the install link", for someone on a phone. No account needed.
  if (root === "install-link" && action === "request" && request.method === "POST") {
    const body = (await request.json().catch(() => ({}))) as { email?: unknown; source?: unknown };
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    return json(await requestInstallLink({ email: body.email, source: body.source, ip, origin: publicOrigin(request) }));
  }
  // The unsubscribe link in those emails (GET from the link, POST from the mail app's one-click unsubscribe).
  if (root === "install-link" && action === "unsubscribe") {
    const done = await unsubscribeInstallLink(new URL(request.url).searchParams.get("token") || "");
    if (request.method === "POST") return json({ ok: done });
    return Response.redirect(new URL(`/get?unsubscribed=${done ? "1" : "0"}`, publicOrigin(request)), 303);
  }
  // Vercel's daily schedule (vercel.json): the next-day reminders. Only with the CRON_SECRET; not set up, nothing runs.
  if (root === "cron" && action === "install-reminders" && request.method === "GET") {
    const secret = process.env.CRON_SECRET?.trim();
    if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "Not allowed." }, 401);
    return json(await sendDueReminders(SITE_URL));
  }

  if (root === "auth" && action === "signup" && request.method === "POST") {
    if (!rateLimit(`signup:${request.headers.get("x-forwarded-for") || "local"}`, 10, 60 * 60 * 1000)) {
      throw new ServiceError("Too many signup attempts. Try again later.", "rate", 429);
    }
    const contentType = request.headers.get("content-type") || "";
    const formPost = contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data");
    const raw = formPost ? Object.fromEntries(await request.formData()) : await request.json();
    const body = {
      name: String(raw.name || ""),
      email: String(raw.email || ""),
      password: String(raw.password || ""),
      referralCode: raw.referralCode ? String(raw.referralCode) : undefined,
    };
    try {
      const result = await signUp(body);
      if (!formPost) return json(result);
      if (result.verifyToken) {
        await verifyEmail(result.verifyToken);
        const loggedIn = await login(body.email, body.password);
        await setSessionCookie(loggedIn.token);
        return Response.redirect(new URL("/onboarding", publicOrigin(request)), 303);
      }
      return Response.redirect(new URL("/login?check=1", publicOrigin(request)), 303);
    } catch (error) {
      if (!formPost) throw error;
      const back = new URL("/signup", publicOrigin(request));
      back.searchParams.set("error", error instanceof ServiceError ? error.message : "Could not create the account.");
      if (body.email) back.searchParams.set("email", body.email);
      return Response.redirect(back, 303);
    }
  }
  if (root === "auth" && action === "login" && request.method === "POST") {
    const body = await request.json();
    const result = await login(body.email, body.password);
    await setSessionCookie(result.token);
    return json({ user: result.user });
  }
  if (root === "auth" && action === "logout" && request.method === "POST") {
    const cookie = request.headers.get("cookie") ?? "";
    const match = cookie.match(/(?:^|;\s*)unnepo_session=([^;]+)/);
    await logout(match?.[1] ? decodeURIComponent(match[1]) : null);
    await clearSessionCookie();
    return json({ ok: true });
  }
  if (root === "auth" && action === "verify" && request.method === "POST") {
    const body = await request.json();
    const user = await verifyEmail(body.token);
    return json({ user });
  }
  if (root === "auth" && action === "resend" && request.method === "POST") {
    const body = await request.json();
    return json(await resendVerification(body.email || ""));
  }
  if (root === "auth" && action === "forgot" && request.method === "POST") {
    const body = await request.json();
    return json(await requestPasswordReset(body.email, publicOrigin(request)));
  }
  if (root === "auth" && action === "reset" && request.method === "POST") {
    const body = await request.json();
    await resetPassword(body.token, body.password);
    return json({ ok: true });
  }

  // Sign in with Google or Microsoft.
  if (root === "oauth" && request.method === "GET" && (action === "google" || action === "microsoft") && slug[2] !== "callback") {
    if (action === "google" && !integrations.googleSignIn) throw new ServiceError("Signing in with Google is off for now. Sign up with your email and a password.", "oauth_unconfigured", 400);
    // In production Google sign-in always runs on www.unnepo.com: it's the address registered with Google, and
    // where the session cookie has to end up. Starting anywhere else (a Vercel address) hops there first.
    if (process.env.NODE_ENV === "production" && publicOrigin(request) !== SITE_URL) return Response.redirect(`${SITE_URL}/api/oauth/${action}`);
    const session = await readSession();
    return Response.redirect(await beginOAuth(action, session?.user.id ?? null, publicOrigin(request)));
  }
  if (root === "oauth" && slug[2] === "callback" && request.method === "GET") {
    const url = new URL(request.url);
    const providerError = url.searchParams.get("error_description") || url.searchParams.get("error");
    if (action !== "google" && action !== "microsoft") throw new ServiceError("Unknown sign-in provider.", "oauth_state");
    if (providerError) {
      console.error("oauth_provider_error", action, providerError);
      const canceled = url.searchParams.get("error") === "access_denied";
      return Response.redirect(oauthReturnUrl(request, canceled ? `${providerName(action)} sign-in was canceled. ${OAUTH_TRY_LATER}` : oauthTryLater(action)));
    }
    let result: Awaited<ReturnType<typeof finishOAuth>>;
    try {
      result = await finishOAuth(action, url.searchParams.get("code") || "", url.searchParams.get("state") || "", publicOrigin(request));
    } catch (error) {
      // Anything that goes wrong on the way back from Google lands on the sign-up page with a plain message, never an error page.
      console.error("oauth_callback_failed", action, error instanceof Error ? error.message : error);
      const message = error instanceof ServiceError && error.code === "oauth_state" ? error.message : oauthTryLater(action);
      return Response.redirect(oauthReturnUrl(request, message));
    }
    await setSessionCookie(result.token);
    const dest = ONBOARDING_INCOMPLETE.has(result.user.onboardingStep) ? "/onboarding" : "/home";
    return Response.redirect(new URL(dest, publicOrigin(request)));
  }

  if (root === "billing" && action === "webhook" && request.method === "POST") {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    const signature = request.headers.get("stripe-signature");
    if (!secret || !signature || !process.env.STRIPE_SECRET_KEY) throw new ServiceError("Stripe webhook is not configured.", "stripe", 400);
    const Stripe = (await import("stripe")).default;
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
    const payload = await request.text();
    let event: ReturnType<typeof stripe.webhooks.constructEvent>;
    try {
      event = stripe.webhooks.constructEvent(payload, signature, secret);
    } catch {
      throw new ServiceError("Invalid Stripe signature.", "stripe_signature", 400);
    }
    const result = await applyVerifiedStripeEvent({ id: event.id, type: event.type, data: { object: event.data.object as unknown as Record<string, unknown> } });
    return json(result);
  }

  // Outreach Season as a gift: no account needed to buy one, or to see the code on the thank-you page.
  if (root === "gift" && action === "checkout" && request.method === "POST") {
    if (!rateLimit(`gift:${request.headers.get("x-forwarded-for") || "local"}`, 20, 60 * 60 * 1000)) throw new ServiceError("That's a lot of tries in an hour. Try again later.", "rate_limited", 429);
    return json(await createGiftCheckout(await request.json().catch(() => ({})), publicOrigin(request)));
  }
  if (root === "gift" && action === "thanks" && request.method === "GET") {
    const session = new URL(request.url).searchParams.get("session") ?? "";
    if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(session)) throw new ServiceError("That checkout wasn't found.", "not_found", 404);
    return json({ gift: await giftForCheckout(session) });
  }

  const user = await requireUser();

  if (root === "gift" && action === "redeem" && request.method === "POST") {
    if (!rateLimit(`redeem:${user.id}`, 10, 60 * 60 * 1000)) throw new ServiceError("That's a lot of tries in an hour. Try again later.", "rate_limited", 429);
    return json(await redeemGift(user.id, (await request.json().catch(() => ({}))).code));
  }

  // Admins: work as Free or Pro ({ plan: null } goes back to the real plan).
  if (root === "me" && action === "plan-preview" && request.method === "POST") return json(await setPlanPreview(user.id, await request.json()));

  if (root === "me" && request.method === "GET") {
    const [profile, credits, resume] = await Promise.all([repo.getProfile(user.id), repo.getAccount(user.id), repo.getLatestResume(user.id)]);
    return json({
      user: publicUser(user),
      profile,
      credits,
      resume: resume ? { id: resume.id, fileName: resume.fileName, byteSize: resume.byteSize, createdAt: resume.createdAt } : null,
      admin: await isAdminEmail(user),
    });
  }

  if (root === "apply") {
    const method = request.method;
    if (!action && method === "GET") return json(await applyState(user.id));
    // Game mode: today's counts for the daily boss, and its settings.
    if (action === "game" && method === "GET") return json(await gameToday(user.id, new URL(request.url).searchParams.get("since")));
    if (action === "game" && method === "POST") return json(await saveGame(user.id, await request.json()));
    if (action === "receipt" && method === "GET") {
      const bytes = await receiptImage(user.id, new URL(request.url).searchParams.get("applicationId") ?? "");
      return new Response(Buffer.from(bytes), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" } });
    }
    if (action === "applications" && method === "POST") {
      if (!rateLimit(`apply:${user.id}`, 30, 60 * 60 * 1000)) throw new ServiceError("That's a lot of jobs in an hour. Try again a bit later.", "rate_limited", 429);
      return json(await createApplication(user.id, await request.json()));
    }
    if (action === "applications" && method === "DELETE") return json(await deleteApplication(user.id, await request.json()));
    if (action === "answers" && method === "PATCH") return json(await updateAnswers(user.id, await request.json()));
    if (action === "profile" && method === "PUT") return json(await saveApplicationProfile(user.id, await request.json()));
    if (action === "applied" && method === "POST") return json(await markApplied(user.id, await request.json()));
    if (action === "retry-contacts" && method === "POST") return json(await retryContacts(user.id, await request.json()));
    if (action === "outcome" && method === "PATCH") return json(await setOutcome(user.id, await request.json()));
    if (action === "hide-job" && method === "PATCH") return json(await setJobHidden(user.id, await request.json()));
    if (action === "contact" && method === "PATCH") return json(await updateOutreach(user.id, await request.json()));
    if (action === "reveal-person" && method === "POST") {
      if (!rateLimit(`reveal:${user.id}`, 40, 60 * 60 * 1000)) throw new ServiceError("That's a lot of people in an hour. Try again a bit later.", "rate_limited", 429);
      return json(await revealContact(user.id, await request.json()));
    }
    if (action === "contact-bounced" && method === "POST") return json(await contactBounced(user.id, await request.json()));
    if (action === "contact-email" && method === "POST") return json(await writeContactEmail(user.id, await request.json()));
    if (action === "company" && method === "PATCH") return json(await setCompany(user.id, await request.json()));
    if (action === "details" && method === "PATCH") return json(await updateJobDetails(user.id, await request.json()));
    if (action === "read-link" && method === "POST") {
      if (!rateLimit(`read-link:${user.id}`, 60, 60 * 60 * 1000)) throw new ServiceError("That's a lot of links in an hour. Try again a bit later.", "rate_limited", 429);
      return json(await readJobLink(await request.json()));
    }
    if (action === "fill-from-link" && method === "POST") {
      if (!rateLimit(`read-link:${user.id}`, 60, 60 * 60 * 1000)) throw new ServiceError("That's a lot of links in an hour. Try again a bit later.", "rate_limited", 429);
      return json(await fillFromLink(user.id, await request.json()));
    }
    if (action === "find-posting" && method === "POST") {
      if (!rateLimit(`read-link:${user.id}`, 60, 60 * 60 * 1000)) throw new ServiceError("That's a lot of links in an hour. Try again a bit later.", "rate_limited", 429);
      return json(await findPostingNow(user.id, await request.json()));
    }
    if (action === "choose-posting" && method === "POST") return json(await choosePosting(user.id, await request.json()));
    if (action === "description" && method === "GET") return json(await jobDescription(user.id, new URL(request.url).searchParams.get("applicationId")));
    if (action === "maybe" && method === "POST") return json(await answerMaybe(user.id, await request.json()));
    if (action === "session" && method === "POST") return json(await setSession(user.id, Boolean((await request.json())?.start)));
    if (action === "add-job" && method === "POST") {
      if (!rateLimit(`add-job:${user.id}`, 60, 60 * 60 * 1000)) throw new ServiceError("That's a lot of jobs in an hour. Try again a bit later.", "rate_limited", 429);
      return json(await addJobByHand(user.id, await request.json()));
    }
  }

  if (root === "app" && action === "state" && request.method === "GET") {
    return json(await workspaceState(user.id));
  }
  if (root === "app" && action === "profile" && request.method === "PUT") {
    const body = await request.json();
    const saved = await saveStructuredProfile(user.id, body.profile ?? body, user.name);
    return json({ profile: saved.document, organization: saved.organization });
  }
  if (root === "app" && action === "profile" && request.method === "DELETE") {
    await resetStructuredProfile(user.id);
    return json({ ok: true });
  }
  // The website's Jobs tab: every job applied to, as the extension's tracker sends it.
  if (root === "app" && action === "tracker" && request.method === "GET") return json(await extensionTracker(user.id));
  // A job's people on the website, the same as the extension's People card: find, show person, write, status, bounced.
  if (root === "app" && action === "people" && request.method === "POST") {
    const body = await request.json();
    if (body?.action === "reveal" && !rateLimit(`reveal:${user.id}`, 40, 60 * 60 * 1000)) throw new ServiceError("That's a lot of people in an hour. Try again a bit later.", "rate_limited", 429);
    if (body?.action === "write" && body?.body === undefined && !rateLimit(`extension-write:${user.id}`, 40, 60 * 60 * 1000)) throw new ServiceError("That's a lot of emails in an hour. Try again later.", "rate_limited", 429);
    return json(await extensionPeople(user.id, body));
  }
  if (root === "app" && action === "jobs" && request.method === "GET") {
    return json(await listRecommendedJobs(user.id, { refresh: new URL(request.url).searchParams.get("refresh") === "1" }));
  }
  if (root === "app" && action === "job-preferences" && request.method === "GET") return json(await jobPreferences(user.id));
  if (root === "app" && action === "job-preferences" && request.method === "PUT") return json(await saveJobPreferences(user.id, await request.json()));
  if (root === "app" && action === "jobs" && request.method === "POST" && slug[2] === "save") {
    return json(await saveRecommendedJob(user.id, await request.json()));
  }
  if (root === "app" && action === "jobs" && request.method === "POST" && slug[2] === "dismiss") {
    return json(await dismissRecommendedJob(user.id, await request.json()));
  }
  if (root === "app" && action === "cover-letter-part" && request.method === "POST") {
    return json(await rewriteWorkspaceLetterPart(user.id, await request.json()));
  }
  if (root === "app" && action === "cover-letter" && request.method === "POST") {
    return json(await generateWorkspaceCoverLetter(user.id, await request.json()));
  }
  if (root === "app" && action === "highlights" && request.method === "POST") {
    return json(await refreshProfileHighlights(user.id));
  }
  // The resume-first profile: read and save it, read a resume into it, and the gap cards left.
  if (root === "profile") {
    if (!action && request.method === "GET") return json(await profileState(user.id));
    if (!action && request.method === "PUT") return json(await saveStudentProfile(user.id, await request.json()));
    if (action === "missing" && request.method === "GET") return json({ missing: (await profileState(user.id)).missing });
    if (action === "roles" && request.method === "GET") {
      if (!rateLimit(`profile-roles:${user.id}`, 20, 60 * 60 * 1000)) return json({ roles: [], ai: false });
      return json(await roleSuggestions(user.id, (await profileState(user.id)).profile));
    }
    if (action === "resume" && request.method === "POST") {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) throw new ServiceError("Choose a resume file.", "file");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!bytes.byteLength) throw new ServiceError("That file was empty. Choose the resume again.", "file");
      return json(await uploadProfileResume(user.id, { name: file.name, type: file.type, bytes }));
    }
    // The student's own cover letter, optional. GET shows whether one is saved; POST replaces it; DELETE forgets it.
    if (action === "my-letter" && request.method === "GET") {
      return json(await defaultCoverLetterInfo(user.id));
    }
    if (action === "my-letter" && request.method === "POST") {
      if (!rateLimit(`extension-resume:${user.id}`, 20, 60 * 60 * 1000)) throw new ServiceError("That's a lot of uploads in an hour. Try again later.", "rate_limited", 429);
      return json(await saveDefaultCoverLetter(user.id, await formFile(request, "cover letter")));
    }
    if (action === "my-letter" && request.method === "DELETE") return json(await removeDefaultCoverLetter(user.id));
    // Several resumes: pick the one to apply with (only the work experience changes), or remove one.
    if (action === "resume" && request.method === "PUT") {
      const body = (await request.json().catch(() => ({}))) as { id?: unknown };
      return json(await selectResume(user.id, String(body.id ?? "")));
    }
    if (action === "resume" && request.method === "DELETE") {
      return json(await removeResume(user.id, new URL(request.url).searchParams.get("id") ?? ""));
    }
  }

  if (root === "goals" && request.method === "PUT") {
    const body = await request.json();
    const current = await repo.getGoals(user.id);
    const goals = await repo.upsertGoals({
      userId: user.id,
      roles: body.roles ?? current?.roles ?? [],
      industries: body.industries ?? current?.industries ?? [],
      locations: body.locations ?? current?.locations ?? [],
      companies: body.companies ?? current?.companies ?? [],
      tracks: body.tracks ?? current?.tracks ?? [],
      timing: body.timing ?? current?.timing ?? "",
      workModes: body.workModes ?? current?.workModes ?? [],
      relocate: body.relocate ?? current?.relocate ?? false,
      contactTypes: body.contactTypes ?? current?.contactTypes ?? [],
      networkingGoals: body.networkingGoals ?? current?.networkingGoals ?? [],
      extraNote: body.extraNote ?? current?.extraNote ?? "",
      originStory: body.originStory ?? current?.originStory ?? "",
      updatedAt: nowIso(),
    });
    if (body.onboardingStep) await repo.updateUser(user.id, { onboardingStep: body.onboardingStep });
    return json({ goals });
  }

  if (root === "resume" && request.method === "POST") {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ServiceError("Choose a resume file.", "file");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!bytes.byteLength) throw new ServiceError("That file was empty. Choose the resume again.", "file");
    const result = await storeResume(user.id, file.name, file.type || "application/octet-stream", bytes);
    return json({ resume: { id: result.resume.id, fileName: result.resume.fileName, byteSize: result.resume.byteSize }, facts: result.facts, cached: result.cached });
  }

  if (root === "facts" && request.method === "GET") return json({ facts: await repo.getFacts(user.id) });
  if (root === "facts" && request.method === "PATCH") {
    const body = await request.json();
    const fact = await repo.updateFact(user.id, body.id, { detail: body.detail, label: body.label });
    if (!fact) throw new ServiceError("Fact not found.", "not_found", 404);
    return json({ fact });
  }

  if (root === "jobs") {
    return json({ error: "Job listings are not part of Unnepo.", jobs: [], savedJobs: [] }, 410);
  }

  if (root === "billing" && action === "checkout" && request.method === "POST") {
    if (!rateLimit(`billing:${user.id}`, 20, 60 * 60 * 1000)) throw new ServiceError("That's a lot of tries in an hour. Try again later.", "rate_limited", 429);
    const body = await request.json().catch(() => ({}));
    return json(await createStripeCheckout(user, checkoutKind(body.plan, body.billing), publicOrigin(request)));
  }
  if (root === "billing" && action === "portal" && request.method === "POST") {
    if (!rateLimit(`billing:${user.id}`, 20, 60 * 60 * 1000)) throw new ServiceError("That's a lot of tries in an hour. Try again later.", "rate_limited", 429);
    return json(await createBillingPortal(user.id, publicOrigin(request)));
  }
  if (root === "billing" && action === "demo" && request.method === "POST") {
    return json({ error: "Demo credit purchases are paused. Existing balances are unchanged." }, 409);
  }
  if (root === "cover-letter") {
    return json({ error: "Cover letters are not part of Unnepo." }, 410);
  }
  if (root === "billing" && action === "history" && request.method === "GET") return json({ payments: await repo.listPayments(user.id) });

  if (root === "admin" && action === "metrics" && request.method === "GET") {
    if (!(await isAdminEmail(user))) throw new ServiceError("This page is limited to Unnepo operators.", "forbidden", 403);
    return json(await profitability());
  }
  if (root === "admin" && action === "people-test" && request.method === "POST") {
    if (!(await isAdminEmail(user))) throw new ServiceError("This page is limited to Unnepo operators.", "forbidden", 403);
    return json(await peopleTest(user.id, await request.json()));
  }
  if (root === "admin" && action === "autofill" && request.method === "GET") {
    if (!(await isAdminEmail(user))) throw new ServiceError("This page is limited to Unnepo operators.", "forbidden", 403);
    return json(await autofillProblems());
  }

  if (root === "account" && action === "export" && request.method === "GET") {
    return json(await repo.exportUser(user.id));
  }
  if (root === "account" && request.method === "DELETE") {
    await repo.deleteUser(user.id);
    await clearSessionCookie();
    return json({ ok: true });
  }

  if (root === "resume-file" && request.method === "GET") {
    const resume = await activeResume(user.id, new URL(request.url).searchParams.get("id"));
    const bytes = resume ? await readStoredResume(resume.storagePath) : null;
    if (!resume || !bytes) throw new ServiceError("No resume file.", "not_found", 404);
    return new Response(Buffer.from(bytes), { headers: { "Content-Type": resume.mime, "Content-Disposition": `attachment; filename="${resume.fileName}"` } });
  }

  throw new ServiceError("Not found.", "not_found", 404);
}

/** The Chrome extension's API. Connecting needs the website session; everything else needs the extension's token. */
async function extensionRoute(request: Request, action: string | undefined, sub: string | undefined) {
  const method = request.method;
  if (action === "token" && method === "POST") {
    const user = await requireUser();
    if (!rateLimit(`extension-token:${user.id}`, 10, 60 * 60 * 1000)) throw new ServiceError("Too many connections in an hour. Try again later.", "rate_limited", 429);
    return json({ ...(await issueExtensionToken(user.id)), user: publicUser(user) });
  }
  const { user, sessionId } = await requireExtensionUser(request);
  if (action === "token" && method === "DELETE") {
    await revokeExtensionToken(sessionId);
    return json({ ok: true });
  }
  if (action === "me" && method === "GET") return json(await extensionMe(user.id));
  if (action === "game" && method === "GET") return json(await gameToday(user.id, new URL(request.url).searchParams.get("since")));
  if (action === "game" && method === "POST") return json(await saveGame(user.id, await request.json()));
  if (action === "plan-preview" && method === "POST") return json(await setPlanPreview(user.id, await request.json()));
  if (action === "reset-today" && method === "POST") return json(await resetTodayUses(user.id));
  if (action === "setup" && method === "POST") return json(await extensionSetup(user.id, await request.json()));
  if (action === "activity" && method === "POST") return json(await extensionActivity(user.id, await request.json()));
  if (action === "maybe" && method === "POST") return json(await extensionMaybe(user.id, await request.json()));
  if (action === "session" && method === "POST") return json(await setSession(user.id, Boolean((await request.json())?.start)));
  if (action === "profile" && method === "GET") return json(await extensionProfile(user.id));
  if (action === "theme" && method === "POST") {
    const { profile } = await saveApplicationProfile(user.id, { theme: (await request.json())?.theme });
    return json({ ok: true, theme: profile.theme ?? "light" });
  }
  if (action === "resume" && method === "POST") {
    if (!rateLimit(`extension-resume:${user.id}`, 20, 60 * 60 * 1000)) throw new ServiceError("That's a lot of uploads in an hour. Try again later.", "rate_limited", 429);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ServiceError("Choose a resume file.", "file");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!bytes.byteLength) throw new ServiceError("That file was empty. Choose the resume again.", "file");
    const state = await uploadProfileResume(user.id, { name: file.name, type: file.type, bytes });
    return json({ ok: true, completeness: state.profile.completeness });
  }
  if (action === "resumes" && method === "GET") return json({ resumes: await resumeList(user.id) });
  if (action === "resume" && method === "GET") {
    const file = await extensionResume(user.id, new URL(request.url).searchParams.get("id"));
    return new Response(Buffer.from(file.bytes), { headers: { "Content-Type": file.mime, "Content-Disposition": `attachment; filename="${file.fileName.replace(/"/g, "")}"`, "Cache-Control": "private, no-store" } });
  }
  // The transcript, kept like the resume: uploaded from the extension's Me tab, attached where a form asks.
  if (action === "transcript" && method === "POST") {
    if (!rateLimit(`extension-resume:${user.id}`, 20, 60 * 60 * 1000)) throw new ServiceError("That's a lot of uploads in an hour. Try again later.", "rate_limited", 429);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ServiceError("Choose your transcript file.", "file");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!bytes.byteLength) throw new ServiceError("That file was empty. Choose the transcript again.", "file");
    return json(await extensionSaveTranscript(user.id, { name: file.name, type: file.type, bytes }));
  }
  if (action === "transcript" && method === "GET") {
    const file = await extensionTranscript(user.id);
    return new Response(Buffer.from(file.bytes), { headers: { "Content-Type": file.mime, "Content-Disposition": `attachment; filename="${file.fileName.replace(/"/g, "")}"`, "Cache-Control": "private, no-store" } });
  }
  // The student's own cover letter (optional): uploaded from the Me tab or the website, attached by "Write with unnepo".
  if (action === "my-letter" && method === "POST") {
    if (!rateLimit(`extension-resume:${user.id}`, 20, 60 * 60 * 1000)) throw new ServiceError("That's a lot of uploads in an hour. Try again later.", "rate_limited", 429);
    return json(await saveDefaultCoverLetter(user.id, await formFile(request, "cover letter")));
  }
  if (action === "my-letter" && method === "DELETE") return json(await removeDefaultCoverLetter(user.id));
  if (action === "my-letter" && method === "GET") {
    const file = await defaultCoverLetterFile(user.id);
    return new Response(Buffer.from(file.bytes), { headers: { "Content-Type": file.mime, "Content-Disposition": `attachment; filename="${file.fileName.replace(/"/g, "")}"`, "Cache-Control": "private, no-store" } });
  }
  if (action === "jobs" && method === "POST") {
    if (!rateLimit(`apply:${user.id}`, 60, 60 * 60 * 1000)) throw new ServiceError("That's a lot of jobs in an hour. Try again a bit later.", "rate_limited", 429);
    return json(await extensionJob(user.id, await request.json()));
  }
  if (action === "jobs" && method === "GET") return json(await extensionJobs(user.id));
  // The tracker, people and statuses: everything the website's Home and Applications did, now in the extension.
  if (action === "tracker" && method === "GET") return json(await extensionTracker(user.id));
  // Friends: who they are and how many each applied to this week (`since`: the start of the student's week).
  if (action === "friends" && method === "GET") return json(await listFriends(user.id, new URL(request.url).searchParams.get("since")));
  if (action === "friends" && method === "POST") {
    if (!rateLimit(`extension-friends:${user.id}`, 60, 60 * 60 * 1000)) throw new ServiceError("That's a lot of friend requests in an hour. Try again later.", "rate_limited", 429);
    return json(await friendAction(user.id, await request.json()));
  }
  if (action === "status" && method === "POST") return json(await extensionStatus(user.id, await request.json()));
  // "Edit job info" on a job's page in the extension: its title, company and posting link, nothing else.
  if (action === "edit-job" && method === "POST") {
    const body = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
    return json(await updateJobDetails(user.id, { applicationId: body.applicationId, title: body.title, company: body.company, url: body.url }));
  }
  if (action === "people" && method === "POST") {
    const body = await request.json();
    if (body?.action === "reveal" && !rateLimit(`reveal:${user.id}`, 40, 60 * 60 * 1000)) throw new ServiceError("That's a lot of people in an hour. Try again a bit later.", "rate_limited", 429);
    if (body?.action === "write" && !rateLimit(`extension-write:${user.id}`, 40, 60 * 60 * 1000)) throw new ServiceError("That's a lot of emails in an hour. Try again later.", "rate_limited", 429);
    return json(await extensionPeople(user.id, body));
  }
  if (action === "applications" && method === "DELETE") return json(await deleteApplication(user.id, await request.json()));
  // A job board page the extension read in the student's browser: its details, for a saved job or the add form.
  if (action === "job-info" && method === "POST") return json(await fillFromLink(user.id, await request.json()));
  if (action === "read-link" && method === "POST") {
    if (!rateLimit(`read-link:${user.id}`, 60, 60 * 60 * 1000)) throw new ServiceError("That's a lot of links in an hour. Try again a bit later.", "rate_limited", 429);
    return json(await readJobLink(await request.json()));
  }
  if (action === "add-job" && method === "POST") {
    if (!rateLimit(`add-job:${user.id}`, 60, 60 * 60 * 1000)) throw new ServiceError("That's a lot of jobs in an hour. Try again a bit later.", "rate_limited", 429);
    return json(await addJobByHand(user.id, await request.json()));
  }
  if (action === "map" && method === "POST") return json(await extensionMap(user.id, await request.json()));
  // The page bar's Fill for a group of boxes: the student's own details only, no AI, at once.
  if (action === "quick-fill" && method === "POST") return json(await extensionQuickFill(user.id, await request.json()));
  if (action === "answers" && method === "POST") return json(await extensionLearn(user.id, await request.json()));
  if (action === "write" && method === "POST") {
    if (!rateLimit(`extension-write:${user.id}`, 40, 60 * 60 * 1000)) throw new ServiceError("That's a lot of answers in an hour. Try again later.", "rate_limited", 429);
    return json(await extensionWrite(user.id, await request.json()));
  }
  if (action === "attempts" && method === "POST") return json(await extensionAttempts(user.id, await request.json()));
  // A job applied to by email: the email, written for it. One small AI call.
  if (action === "apply-email" && method === "POST") {
    if (!rateLimit(`extension-apply-email:${user.id}`, 30, 60 * 60 * 1000)) throw new ServiceError("That's a lot of emails in an hour. Try again later.", "rate_limited", 429);
    return json(await writeApplyEmail(user.id, await request.json()));
  }
  // "Attach my default cover letter" when the student saved none: written once from the profile, then kept.
  if (action === "general-letter" && method === "POST") {
    if (!rateLimit(`extension-letter:${user.id}`, 30, 60 * 60 * 1000)) throw new ServiceError("That's a lot of cover letters in an hour. Try again later.", "rate_limited", 429);
    return json(await extensionGeneralLetter(user.id, await request.json().catch(() => ({}))));
  }
  if (action === "cover-letter" && method === "POST") {
    // Free, but each one is an AI call: a sensible cap per hour.
    if (!rateLimit(`extension-letter:${user.id}`, 30, 60 * 60 * 1000)) throw new ServiceError("That's a lot of cover letters in an hour. Try again later.", "rate_limited", 429);
    return json(await extensionCoverLetter(user.id, await request.json()));
  }
  // "Tailor my resume to this job" (a resume upload box, the apply-by-email card, the panel), and outreach emails
  // asking for the one already made (`cachedOnly`). Free counts its own daily number; this cap is against scripts.
  if (action === "tailored-resume" && method === "POST") {
    if (!rateLimit(`extension-tailor:${user.id}`, 30, 60 * 60 * 1000)) throw new ServiceError("That's a lot of tailored resumes in an hour. Try again later.", "rate_limited", 429);
    return json(await extensionTailoredResume(user.id, await request.json()));
  }
  if (action === "cv" && method === "POST") {
    if (!rateLimit(`extension-cv:${user.id}`, 20, 60 * 60 * 1000)) throw new ServiceError("That's a lot of CVs in an hour. Try again later.", "rate_limited", 429);
    return json(await generateCv(user.id, await request.json().catch(() => ({}))));
  }
  if (action === "submissions" && !sub && method === "POST") return json(await extensionSubmission(user.id, await request.json()));
  if (action === "submissions" && sub === "undo" && method === "POST") return json(await extensionUndoSubmission(user.id, await request.json()));
  throw new ServiceError("Not found.", "not_found", 404);
}

/** Lets the extension's own pages call the API. Only chrome-extension:// origins get these headers. */
function withExtensionCors(request: Request, response: Response) {
  const origin = request.headers.get("origin") ?? "";
  const allowed = process.env.EXTENSION_ID ? origin === `chrome-extension://${process.env.EXTENSION_ID}` : origin.startsWith("chrome-extension://");
  if (!allowed) return response;
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  headers.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  headers.set("Vary", "Origin");
  return new Response(response.body, { status: response.status, headers });
}

const OAUTH_TRY_LATER = "Try again another time, or sign up with your email and a password below.";

function providerName(provider: string) {
  return provider === "microsoft" ? "Microsoft" : "Google";
}

/** What a student sees when sign-in with Google or Microsoft fails for a reason that isn't theirs to fix. */
function oauthTryLater(provider: string) {
  return `${providerName(provider)} sign-in isn't working right now. ${OAUTH_TRY_LATER}`;
}

function oauthReturnUrl(request: Request, message: string) {
  const current = new URL(request.url);
  let path = "/signup";
  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const from = new URL(referer);
      const local = new Set(["localhost", "127.0.0.1"]);
      const sameSite = from.origin === current.origin || (local.has(from.hostname) && local.has(current.hostname) && from.port === current.port);
      if (sameSite && (from.pathname === "/login" || from.pathname === "/signup" || from.pathname === "/")) path = from.pathname;
    } catch {
      /* keep the default screen */
    }
  }
  const back = new URL(path, publicOrigin(request));
  back.searchParams.set("error", message);
  return back;
}

export async function GET(request: Request, context: { params: Promise<{ slug: string[] }> }) {
  const slug = (await context.params).slug;
  try {
    return await handle(request, slug);
  } catch (error) {
    if (slug[0] === "oauth") {
      if (!(error instanceof ServiceError)) console.error("oauth_failed", error instanceof Error ? error.message : error);
      if (error instanceof ServiceError) console.error("oauth_failed", error.code, error.message);
      return Response.redirect(oauthReturnUrl(request, error instanceof ServiceError && error.code === "oauth_state" ? error.message : oauthTryLater(slug[1] ?? "google")));
    }
    return errorResponse(error);
  }
}

/** The extension's preflight requests. */
export async function OPTIONS(request: Request, context: { params: Promise<{ slug: string[] }> }) {
  const slug = (await context.params).slug;
  if (slug[0] !== "extension") return new Response(null, { status: 404 });
  return withExtensionCors(request, new Response(null, { status: 204 }));
}

export async function POST(request: Request, context: { params: Promise<{ slug: string[] }> }) {
  try {
    return await handle(request, (await context.params).slug);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: Request, context: { params: Promise<{ slug: string[] }> }) {
  try {
    return await handle(request, (await context.params).slug);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ slug: string[] }> }) {
  try {
    return await handle(request, (await context.params).slug);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ slug: string[] }> }) {
  try {
    return await handle(request, (await context.params).slug);
  } catch (error) {
    return errorResponse(error);
  }
}
