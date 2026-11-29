import { stageOf } from "@/lib/apply/stats";
import { composeLink } from "@/lib/apply/compose-link";
import { followUpsDue } from "@/lib/apply/follow-ups";
import { STEPS, STEP_LABEL, progressOf as sharedProgress, type Progress } from "@/lib/apply/progress";
import type { SpiderLook } from "@/lib/spiders";
import { MAX_FOLLOW_UPS, reminders, type Reminder } from "./reminders";
import { typingSpiderSvg } from "./hero-spider";
import { guessedCount } from "./guessed";
import { theme } from "./theme";
import type { Detected, Mailer, OpenedEmails, ReminderMarks, Tracker, TrackerContact, TrackerJob } from "./types";

/**
 * What the side panel and the dashboard share: the tracker as the extension keeps it, a job's own page with the
 * People card, Home's reminders, and the Detected jobs menu. Each page draws these as HTML and wires them after.
 * Every action goes through the background worker, which holds the token.
 */

export const escape = (text: string) => text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
const ask = <T>(message: unknown) => chrome.runtime.sendMessage(message) as Promise<T>;
const short = (text: string, max = 60) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** What the page around this does: draw again, open a job (and a person on it), and where the plans are. */
export type Host = { redraw: () => void; openJob: (id: string, contactId?: string) => void; upgradeUrl: () => string; addJob?: (from: Detected) => void; /** A job's people, on their own page: from LinkedIn with guessed emails, or verified. */ openContacts?: (id: string, kind: "linkedin" | "verified") => void };

// ---- The tracker, kept here between draws ----

export const store = {
  tracker: null as Tracker | null, error: "", loading: false, loadedAt: 0,
  detected: null as Detected[] | null,
  marks: {} as ReminderMarks, opened: {} as OpenedEmails, followUps: {} as Record<string, number>,
  mailer: "gmail" as Mailer,
  /** The student's spider, for the one typing while people are found. The panel sets it. */
  spiderLook: undefined as SpiderLook | undefined,
  /** What happened last, per job: "Copied", an error. */
  notes: {} as Record<string, string>,
  busy: new Set<string>(),
};

let host: Host = { redraw: () => undefined, openJob: () => undefined, upgradeUrl: () => "" };
export function setHost(next: Host) { host = next; }
/** Draws the page around this again. */
export const redraw = () => host.redraw();

export async function loadTracker(fresh = false) {
  if (store.loading) return;
  store.loading = true;
  const [result, local, detected] = await Promise.all([
    ask<{ ok: boolean; tracker?: Tracker; error?: string }>({ type: "tracker", fresh }).catch(() => ({ ok: false, error: "Couldn't reach Unnepo." })),
    chrome.storage.local.get(["reminderMarks", "openedEmails", "followUps", "mailer"]),
    ask<{ ok: boolean; list?: Detected[] }>({ type: "detected-list" }).catch(() => ({ ok: false, list: [] })),
  ]);
  store.loading = false;
  store.loadedAt = Date.now();
  if (result.ok && "tracker" in result && result.tracker) { store.tracker = result.tracker; store.error = ""; }
  else store.error = (result as { error?: string }).error ?? "Couldn't load your jobs.";
  store.marks = (local.reminderMarks as ReminderMarks | undefined) ?? {};
  store.opened = (local.openedEmails as OpenedEmails | undefined) ?? {};
  store.followUps = (local.followUps as Record<string, number> | undefined) ?? {};
  store.mailer = (local.mailer as Mailer | undefined) ?? "gmail";
  store.detected = (detected as { list?: Detected[] }).list ?? [];
  host.redraw();
  pollWhileFinding();
}

/** Loads the tracker the first time, and again when it's older than `maxAge`. */
export function ensureTracker(maxAge = 20_000) {
  if (!store.loading && (!store.tracker || Date.now() - store.loadedAt > maxAge)) void loadTracker();
}

// A people search runs on the server for up to a minute: the job is read again until it's done.
let pollTimer = 0;
function pollWhileFinding() {
  clearTimeout(pollTimer);
  // Every 2 seconds while people are being found, so the progress bar keeps up with the search.
  if (store.tracker?.jobs.some((job) => job.contactsStatus === "finding" || job.contactsStatus === "writing")) pollTimer = window.setTimeout(() => void loadTracker(true), 2000);
}

export const jobById = (id: string) => store.tracker?.jobs.find((job) => job.id === id) ?? null;

// ---- Labels ----

const STAGE_LABEL: Record<string, string> = {
  in_progress: "Not applied yet", submitted: "Applied", no_response: "No response", follow_up: "Follow up",
  assessment: "Assessment", interviewing: "Interviewing", offer: "Offer", rejected: "Rejected",
};
export const stageLabel = (job: TrackerJob) => STAGE_LABEL[stageOf(job as never)] ?? "Applied";
export const isAppliedJob = (job: TrackerJob) => job.status === "submitted" || job.status === "applied_manual";
/** Hidden by the student: off the lists, still counted as applied. */
export const isHiddenJob = (job: TrackerJob) => job.fillReport?.jobHidden === true;
const visibleJobs = () => (store.tracker?.jobs ?? []).filter((job) => !isHiddenJob(job));

/** Hides a job from the lists, or shows it again. Shown at once; the tracker is read again behind it. */
async function setHidden(jobId: string, hidden: boolean) {
  const job = jobById(jobId);
  if (job) job.fillReport = { ...(job.fillReport ?? { outcome: null, peopleReveals: 0 }), jobHidden: hidden };
  host.redraw();
  const result = await ask<{ ok: boolean; error?: string }>({ type: "job-status", applicationId: jobId, hidden }).catch(() => ({ ok: false, error: "Couldn't reach Unnepo." }));
  store.notes[jobId] = result.ok ? (hidden ? "Hidden from your lists. It still counts as applied." : "") : result.error ?? "Couldn't change it.";
  await loadTracker(true);
}
/** How many people were emailed about a job: the student's own count, or the people on the list marked emailed. */
export const emailedCount = (job: TrackerJob) => Math.max(job.fillReport?.reachedOut?.count ?? 0, job.contacts.filter((person) => person.outreachStatus !== "not_contacted").length);
/** Applied, still in the running, and nobody emailed yet: the Follow up tab's list. */
export const needsFirstEmail = (job: TrackerJob) => {
  if (!isAppliedJob(job) || emailedCount(job)) return false;
  const stage = stageOf(job as never);
  return stage !== "rejected" && stage !== "offer";
};

// ---- A job's progress: Applied → Reach out → Waiting → Follow up → Interview ----

/** Where a job is; the extension also knows who was sent a follow-up. */
export function progressOf(job: TrackerJob, now = new Date()): Progress {
  return sharedProgress(job, job.contacts.some((person) => (store.followUps[person.id] ?? 0) > 0), now);
}

/** The progress line on a job's page: five dots joined by a line, done ones green, the current one ringed. */
export function progressLine(job: TrackerJob) {
  const progress = progressOf(job);
  const steps = STEPS.map((label, index) => {
    const state = index < progress.done ? "done" : index === progress.done && !progress.ended ? (progress.due ? "due" : "now") : "";
    return `<li class="step ${state}"${state === "now" || state === "due" ? ' aria-current="step"' : ""}><i aria-hidden="true">${state === "done" ? "✓" : ""}</i>${label}</li>`;
  }).join("");
  return `<div class="progress${progress.ended ? ` ended ${progress.ended.toLowerCase()}` : ""}">
    <ol class="steps-line" aria-label="Progress">${steps}</ol>
    <p class="progress-next${progress.due ? " due" : ""}">${progress.ended ? `<span class="status${progress.ended === "Offer" ? " done" : ""}">${progress.ended}</span> ` : ""}${escape(progress.next)}</p>
  </div>`;
}

/** The same line, small: five bars for a job's row in a list. */
export function progressDots(job: TrackerJob) {
  const progress = progressOf(job);
  const bars = STEPS.map((_, index) => `<i class="${index < progress.done ? "d" : index === progress.done && !progress.ended ? (progress.due ? "w" : "n") : ""}"></i>`).join("");
  const label = progress.ended ?? STEP_LABEL[progress.done];
  return `<span class="dots-wrap"><span class="dots" aria-hidden="true">${bars}</span><span class="dots-label${progress.due ? " due" : progress.ended === "Offer" || progress.done >= 5 ? " ok" : ""}">${escape(label)}</span></span>`;
}

const ROLE_LABEL: Record<string, string> = { alumni: "Alum", recruiter: "Recruiter", department: "Team", team_member: "Team", poster: "Shown on job posting", job_poster: "Shown on job posting" };

/** A blank profile photo, for people Free doesn't show yet. */
const AVATAR = `<span class="avatar" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="9" r="4.2"/><path d="M3.5 24c.8-5 4.2-8 8.5-8s7.7 3 8.5 8z"/></svg></span>`;

const AVATAR_COLORS = ["#3D8BFF", "#8B5CF6", "#EC4899", "#14B8A6", "#F59E0B", "#22C55E", "#EF4444", "#06B6D4"];
/** A person's icon: their initials on a color picked from their name, like the website. */
function initialsAvatar(name: string) {
  const words = name.replace(/[^\p{L}\s]/gu, "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return AVATAR;
  const initials = (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
  const color = AVATAR_COLORS[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % AVATAR_COLORS.length];
  return `<span class="avatar initials" aria-hidden="true" style="color:${color};background:${color}22;box-shadow:inset 0 0 0 1.5px ${color}66">${escape(initials)}</span>`;
}
const GMAIL = `<svg class="gmail" aria-hidden="true" viewBox="0 0 24 18"><path fill="#4285F4" d="M1.6 18h3.8V8.7L0 4.6v11.8C0 17.3.7 18 1.6 18z"/><path fill="#34A853" d="M18.6 18h3.8c.9 0 1.6-.7 1.6-1.6V4.6l-5.4 4.1z"/><path fill="#FBBC04" d="M18.6 1.6v7.1L24 4.6V2.4C24 .4 21.7-.7 20.1.5z"/><path fill="#EA4335" d="M5.4 8.7V1.6L12 6.5l6.6-4.9v7.1L12 13.6z"/><path fill="#C5221F" d="M0 2.4v2.2l5.4 4.1V1.6L3.9.5C2.3-.7 0 .4 0 2.4z"/></svg>`;

/** One tight row on Free: blank photo, who they are, and Show person, which opens Upgrade to Pro on the website. No name yet: the title leads. */
function freeRow(name: string | null, title: string, role: string) {
  const label = ROLE_LABEL[role] ?? role;
  const main = name || title || label;
  const sub = name ? [title || label] : [title ? label : "", "Name hidden"];
  return `<li class="person compact">${AVATAR}
    <div class="person-text"><span class="person-name" title="${escape(main)}">${escape(main)}</span><span class="sub">${escape(sub.filter(Boolean).join(" · "))}</span></div>
    <span class="pro-tag" title="Included with Pro">Pro</span><button type="button" class="solid" data-upgrade>Show person</button></li>`;
}
const EMAIL_SOURCE: Record<string, string> = {
  apollo: "Verified", hunter: "Verified", pattern: "Verified", job_posting: "From the job posting", website: "From the company's website",
  likely: "Likely: follows the company's format, not checked", cant_check: "Can't be checked: the company accepts every address", guess: "Best guess",
};
const when = (at: string) => {
  const date = new Date(at);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
};

// ---- The email link ----

export { composeLink };

const MAILER_NAME: Record<Mailer, string> = { gmail: "Gmail", outlook: "Outlook", mailto: "your mail app" };

// ---- A job's page ----

/** Which people on a job are open (their email showing), kept between draws. */
const openPeople = new Set<string>();
/** People whose email link was just opened, for the "I emailed them" button right under it. */
const justOpened = new Map<string, boolean>();
const drafts: Record<string, { subject: string; body: string }> = {};
const websites: Record<string, string> = {};

/** The job whose "Edit job info" form is open, and what's typed in it. */
const editing = { jobId: "", title: "", company: "", url: "", busy: false, error: "" };

/** The job whose ⋯ menu is open, kept between draws. */
let menuOpenFor = "";

/**
 * A job's page, laid out like the card on job pages: step 1, the job (title, company, when, its status and a ⋯
 * menu); step 2, reach out: the people with one Email ↗ each, or finding them. Tapping a person shows the rest
 * (the email to edit, follow-ups, LinkedIn).
 */
export function jobPage(job: TrackerJob, focus?: string) {
  if (focus) openPeople.add(focus);
  const applied = isAppliedJob(job);
  const stage = stageOf(job as never);
  const pick = (value: string, label: string) => `<option value="${value}"${(stage === "no_response" ? "submitted" : stage) === value ? " selected" : ""}>${label}</option>`;
  const note = store.notes[job.id];
  const status = applied
    ? `<select class="status-mini" data-outcome="${job.id}" aria-label="Status">${pick("submitted", "Applied")}${pick("follow_up", "Follow up")}${stage === "assessment" ? pick("assessment", "Assessment") : ""}${pick("interviewing", "Interviewing")}${pick("offer", "Offer")}${pick("rejected", "Rejected")}</select>`
    : "";
  const date = applied ? `Applied ${when(job.submittedAt ?? job.createdAt)}` : `Saved ${when(job.createdAt)}`;
  const company = job.companyMissing ? "Company missing" : job.company;
  const menuItem = (attrs: string, icon: string, label: string, danger = false) => `<button type="button" class="job-menu-item${danger ? " danger" : ""}" role="menuitem" ${attrs}>${icon}<span>${label}</span></button>`;
  const menu = `
        <details class="job-menu" data-job-menu="${job.id}" ${menuOpenFor === job.id ? "open" : ""}>
          <summary aria-label="More for this job">${ICON.dots}</summary>
          <div class="job-menu-list" role="menu">
            ${job.url ? `<a class="job-menu-item" role="menuitem" href="${escape(job.url)}" target="_blank" rel="noreferrer">${ICON.link}<span>Job posting</span></a>` : ""}
            ${menuItem(`data-edit-job="${job.id}"`, ICON.edit, "Edit job info")}
            ${applied ? menuItem(`data-hide-job="${job.id}" data-hide="${isHiddenJob(job) ? "0" : "1"}"`, ICON.hide, isHiddenJob(job) ? "Show job again" : "Hide job") : ""}
            ${menuItem(`data-delete-job="${job.id}"`, ICON.trash, "Delete job", true)}
          </div>
        </details>`;
  return `
    <section class="page job-simple" aria-label="${escape(job.title)}">
      <div class="js-step">
        <span class="js-num ${applied ? "done" : "now"}" aria-hidden="true">${applied ? "✓" : "1"}</span>
        <div class="js-body">
          <div class="js-top"><span class="js-label">${escape(date)}${job.confirmation?.confidence === "confirmed" ? ' <span class="confirmed" title="The site confirmed it">✓</span>' : ""}</span>${status}${menu}</div>
          <span class="js-job">${escape(job.titleMissing ? "Job title missing" : job.title)}</span>
          <span class="sub">${escape(company)}${job.location ? ` · ${escape(job.location)}` : ""}</span>
          ${editing.jobId === job.id ? editForm(job) : job.companyMissing ? companyAsk(job) : ""}
          ${applied ? "" : `<button type="button" class="btn primary js-btn" data-mark-applied="${job.id}">I applied</button>`}
        </div>
      </div>
      <div class="js-step">
        <span class="js-num ${applied ? "now" : ""}" aria-hidden="true">2</span>
        <div class="js-body"><span class="js-label">Reach out</span>${reachOut(job)}</div>
      </div>
      ${note ? `<p class="small js-note" role="status">${escape(note)}</p>` : ""}
    </section>`;
}

/** Step 2 on a job's page: the people with Email ↗, or how to find them. */
function reachOut(job: TrackerJob) {
  const company = job.companyMissing ? "the company" : job.company;
  const guessed = guessedCount(job.id);
  const linkedin = (words: string) => `<button type="button" class="quiet-link js-more" data-open-contacts="linkedin">${words}</button>`;
  if (!isAppliedJob(job)) return `<span class="sub">Once you apply, Unnepo finds who to email at ${escape(company)}.</span>`;
  if (job.contacts.length) {
    const people = shownPeople(job);
    const mailer = MAILER_NAME[store.mailer];
    return `<ul class="js-people">${people.map((person) => simpleRow(job, person)).join("")}</ul>
      <span class="sub">Email ↗ writes it from your resume and opens ${escape(mailer)}, ready to send.</span>
      ${store.tracker?.free ? unlockCard(job) : ""}
      ${linkedin(guessed ? `LinkedIn people (${guessed}) ›` : "Find more on LinkedIn ›")}`;
  }
  const finding = job.contactsStatus === "finding" || job.contactsStatus === "writing" || store.busy.has(`find:${job.id}`);
  const stale = job.contactsStatus === "finding" && Date.now() - Date.parse(job.updatedAt) > 2 * 60 * 1000;
  if (finding && !stale) return findingPeople(job, company);
  const preview = job.contactsStatus === "done" ? job.fillReport?.peoplePreview : undefined;
  if (preview?.rows.length && store.tracker?.free) {
    return `<span class="sub">Unnepo found ${preview.rows.length} ${preview.rows.length === 1 ? "person" : "people"} at ${escape(company)}.</span>
      <ul class="people-list">${preview.rows.map((row) => freeRow(null, row.title, row.role)).join("")}</ul>${linkedin("Or find them on LinkedIn (free) ›")}`;
  }
  const count = store.tracker?.peopleCount;
  const left = count ? Math.max(0, Math.min(count.left, count.of)) : null;
  const meter = count && left != null
    ? `<div class="js-count"><b class="${left ? "" : "out"}">${left}</b><span>of ${count.of} companies left ${count.per}</span></div>
       <div class="bar js-meter${left / count.of <= 0.2 ? " low" : ""}" aria-hidden="true"><div style="width:${Math.round((left / count.of) * 100)}%"></div></div>`
    : "";
  if (job.contactsStatus === "done" || job.contactsStatus === "failed" || stale) {
    return `<span class="sub">${stale || job.contactsStatus === "failed" ? "That search didn't finish." : `No one found at ${escape(company)} yet.`} Add the company's website and search again.</span>
      <div class="connect-code"><input class="field" data-website="${job.id}" value="${escape(websites[job.id] ?? "")}" placeholder="Company website, like acme.com" aria-label="Company website"><button type="button" class="solid" data-find-people="${job.id}">Search again</button></div>
      ${linkedin("Or find people on LinkedIn (free) ›")}`;
  }
  const blocked = job.contactsMessage && !/^Finding|^Searching/.test(job.contactsMessage) ? job.contactsMessage : "";
  if (left === 0) {
    return `${meter}<span class="sub">${store.tracker?.free ? "None left today. More tomorrow, or Pro finds people at 100 companies a month." : "None left this month. More next month."}</span>
      <button type="button" class="btn js-btn" data-open-contacts="linkedin">Find on LinkedIn instead</button>
      ${store.tracker?.free ? `<button type="button" class="quiet-link js-more" data-upgrade>Get Pro ›</button>` : ""}`;
  }
  return `${meter}<span class="sub">Unnepo finds a recruiter or someone on the team at ${escape(company)}, with a work email.</span>
    <button type="button" class="btn primary js-btn" data-find-people="${job.id}">Find people at ${escape(short(company, 22))}</button>
    ${linkedin(guessed ? `LinkedIn people (${guessed}) ›` : "Or find on LinkedIn (free) ›")}
    ${blocked ? `<p class="small" style="color: var(--warn)">${escape(blocked)}</p>` : ""}`;
}

/** One person, like the card: their initials, name and title, and one action. Tapping them shows the rest. */
function simpleRow(job: TrackerJob, person: TrackerContact) {
  const open = openPeople.has(person.id);
  const busy = store.busy.has(`write:${person.id}`);
  const draft = drafts[person.id] ?? { subject: person.emailSubject ?? "", body: person.emailBody ?? "" };
  const hidden = job.hidden.includes(person.name.toLowerCase());
  const status = { not_contacted: "", emailed: "Emailed ✓", replied: "Replied ✓", no_response: "No reply" }[person.outreachStatus];
  const action = justOpened.has(person.id)
    ? `<span class="js-actions"><button type="button" class="solid ok" data-sent="${person.id}" data-follow="${justOpened.get(person.id)}">Sent</button><button type="button" class="btn small-btn" data-not-yet="${person.id}">Not yet</button></span>`
    : status ? `<span class="js-done${person.outreachStatus === "no_response" ? " muted" : ""}">${status}</span>`
    : hidden ? `<button type="button" class="solid" data-reveal="${person.id}" ${store.busy.has(`reveal:${person.id}`) ? "disabled" : ""}>Show</button>`
    : !person.email ? `<span class="js-done muted">No email</span>`
    : `<span class="js-actions">${draft.body ? `<a class="solid" href="#" data-email-link="${person.id}">Auto email ↗</a>`
      : `<button type="button" class="solid" data-write-open="${person.id}" ${busy ? "disabled" : ""}>${busy ? "Writing…" : "Auto email ↗"}</button>`}${manualButton(person)}</span>`;
  return `<li class="js-person${open ? " open" : ""}">
      <div class="js-row">
        <button type="button" class="js-who" data-person-toggle="${person.id}" aria-expanded="${open}" aria-label="${escape(person.name)}: more">
          ${initialsAvatar(person.name)}
          <span class="js-text"><span class="person-name">${escape(person.name)}</span><span class="sub">${escape(person.title || ROLE_LABEL[person.role] || "")}</span></span>
        </button>
        ${action}
      </div>
      ${open ? personBody(job, person) : ""}
    </li>`;
}

/** The verified people at a job, on their own page. */
export function verifiedPage(job: TrackerJob, focus?: string) {
  if (focus) openPeople.add(focus);
  const note = store.notes[job.id];
  return `<div class="row-between"><span class="heading">${escape(short(job.titleMissing ? "This job" : job.title, 40))}</span></div>${peopleCard(job)}${note ? `<p class="small" role="status">${escape(note)}</p>` : ""}`;
}

/** A job saved without a real company (blank, or a badge like "Verified listing"): the student says which company it is. */
function companyAsk(job: TrackerJob) {
  const read = job.company.trim();
  const said = read && read.length < 60 ? ` The page said "${escape(read)}", which doesn't look like a company.` : "";
  return `<div class="next-box due" role="alert">
    <p class="next-text"><strong>Which company is this?</strong>${said} Unnepo needs it to find people to email.</p>
    <button type="button" class="btn primary next-btn" data-edit-job="${job.id}">Add the company</button>
  </div>`;
}

// A click anywhere outside the ⋯ menu closes it.
document.addEventListener("click", (event) => {
  if (!menuOpenFor || (event.target as Element | null)?.closest?.(".job-menu")) return;
  menuOpenFor = "";
  document.querySelectorAll<HTMLDetailsElement>(".job-menu[open]").forEach((menu) => { menu.open = false; });
});

/** Small line icons for the ⋯ menu. */
const svg = (path: string) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const ICON = {
  dots: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>`,
  link: svg('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  edit: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  hide: svg('<path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A9.8 9.8 0 0 1 12 5c5 0 9 5 9 7a12 12 0 0 1-2.4 3.3M6.6 6.6C4.5 8 3 10.3 3 12c0 2 4 7 9 7a9.6 9.6 0 0 0 4-.9"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3"/>'),
};

/** "Edit job info": the job's title, company and posting link. */
function editForm(job: TrackerJob) {
  return `
      <div class="edit-job letter-form flat" role="group" aria-label="Edit job info">
        <label class="question"><span class="q-label">Job title</span><input class="field" data-edit="title" maxlength="200" value="${escape(editing.title)}"></label>
        <label class="question"><span class="q-label">Company</span><input class="field" data-edit="company" maxlength="200" value="${escape(editing.company)}"></label>
        <label class="question"><span class="q-label">Job link</span><input class="field" data-edit="url" type="url" maxlength="2000" placeholder="https://…" value="${escape(editing.url)}"></label>
        ${editing.error ? `<p class="small" style="color: var(--warn)" role="alert">${escape(editing.error)}</p>` : ""}
        <div class="links">
          <button type="button" class="solid" data-edit-save="${job.id}" ${editing.busy ? "disabled" : ""}>${editing.busy ? "Saving…" : "Save"}</button>
          <button type="button" class="link" data-edit-cancel>Cancel</button>
        </div>
      </div>`;
}

/** Saves how many people were emailed; the job leaves the Follow up tab's "No email yet" list once it's 1 or more. */
async function setReached(jobId: string, count: number) {
  const key = `reach:${jobId}`;
  store.busy.add(key);
  // Shown at once; the tracker is read again behind it.
  const job = jobById(jobId);
  if (job) job.fillReport = { ...(job.fillReport ?? { outcome: null, peopleReveals: 0 }), reachedOut: count ? { count, at: job.fillReport?.reachedOut?.at ?? new Date().toISOString() } : undefined };
  host.redraw();
  const result = await ask<{ ok: boolean; error?: string }>({ type: "job-status", applicationId: jobId, reachedOut: count }).catch(() => ({ ok: false, error: "Couldn't reach Unnepo." }));
  store.busy.delete(key);
  store.notes[jobId] = result.ok ? "" : result.error ?? "Couldn't save it.";
  await loadTracker(true);
}

/** The emailed buttons, on a job's page and on the Follow up tab. */
export function wireReach(root: HTMLElement) {
  root.querySelectorAll<HTMLButtonElement>("[data-reach-job]").forEach((button) => button.addEventListener("click", () => void setReached(button.dataset.reachJob!, Number(button.dataset.reach))));
}

/**
 * How far a people search has got, from the step the server last said it was on (its message), so the bar moves
 * as the search does. The bar glides between steps (see .people-progress), since the panel asks every 2 seconds.
 */
const PEOPLE_STEPS: Array<[RegExp, number]> = [
  [/website/i, 0.12],
  [/relevant people/i, 0.3],
  [/ranking/i, 0.48],
  [/full names?/i, 0.58],
  [/email format/i, 0.66],
  [/hunter/i, 0.72],
  [/name and profile/i, 0.8],
  [/best person'?s email|best person to/i, 0.86],
];
export function peopleProgress(job: Pick<TrackerJob, "contactsStatus" | "contactsMessage">) {
  if (job.contactsStatus === "writing") return 0.94;
  const message = job.contactsMessage ?? "";
  return PEOPLE_STEPS.find(([words]) => words.test(message))?.[1] ?? 0.06;
}

/**
 * Where each job's bar was last drawn, so a redraw (the card is drawn again from scratch) glides on from there
 * instead of jumping, and a redraw with nothing new doesn't start the glide over.
 */
const barFrom = new Map<string, { from: number; to: number; at: number }>();
const GLIDE_MS = 1800;

/** While people are being found: the spider typing on his laptop, the step it's on, and a bar that fills as it goes. */
function findingPeople(job: TrackerJob, company: string) {
  const share = Math.round(peopleProgress(job) * 100);
  const last = barFrom.get(job.id);
  const now = Date.now();
  // A new step glides from where the bar is now; the same step keeps its glide, or sits still once it's done.
  const glide = !last ? { from: 0, to: share, at: now }
    : last.to !== share ? { from: Math.round(last.to - ((last.to - last.from) * Math.max(0, GLIDE_MS - (now - last.at))) / GLIDE_MS), to: share, at: now }
    : last;
  barFrom.set(job.id, glide);
  // Drawn again partway through: start from about where the bar has got to, for the time that's left.
  const left = Math.max(0, GLIDE_MS - (now - glide.at));
  const from = Math.round(glide.to - ((glide.to - glide.from) * left) / GLIDE_MS);
  const line = job.contactsMessage || `Searching for people at ${company}…`;
  return `<div class="letter-writing people-finding" role="status">
      ${typingSpiderSvg(110, store.spiderLook, theme() === "light")}
      <span class="small">${escape(line)}</span>
      <div class="bar people-progress" role="progressbar" aria-label="Finding people" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share}"><div style="--from: ${from}%; --to: ${share}%; animation-duration: ${left || 1}ms"></div></div>
    </div>`;
}

function peopleCard(job: TrackerJob) {
  const company = job.companyMissing ? "this company" : job.company;
  // Once the poster is one of the job's people, their card says so instead.
  const posted = job.postedRecruiter && !job.contacts.some((person) => person.role === "job_poster")
    ? `<p class="small">Posted by <strong>${escape(job.postedRecruiter.name)}</strong>${job.postedRecruiter.title ? `, ${escape(job.postedRecruiter.title)}` : ""}${job.postedRecruiter.linkedinUrl ? ` · <a href="${escape(job.postedRecruiter.linkedinUrl)}" target="_blank" rel="noreferrer">LinkedIn ↗</a>` : ""}</p>`
    : "";
  // The corner says how many unlocks are left: "2 of 2 unlocks left today" on Free, "12 of 100 companies left this month" on Pro.
  const badge = store.tracker?.peopleBadge;
  const head = `<div class="row-between"><span class="eyebrow">People at ${escape(short(company, 28))}${shownPeople(job).length ? ` · ${shownPeople(job).length}` : ""}</span>${badge ? `<span class="people-count${/^0 /.test(badge) ? " out" : ""}">${escape(badge)}</span>` : ""}</div>`;
  if (!isAppliedJob(job)) {
    return `<section class="page people" aria-label="People">${head}${posted}<p class="note">Once you apply, Unnepo finds who to email here: recruiters, the team, and people from your school.</p></section>`;
  }
  const preview = !job.contacts.length && job.contactsStatus === "done" ? job.fillReport?.peoplePreview : undefined;
  if (preview?.rows.length && store.tracker?.free) {
    const count = (role: string) => preview.rows.filter((row) => row.role === role).length;
    const words = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : "");
    const parts = [words(count("recruiter"), "recruiter", "recruiters"), words(count("alumni"), "alum", "alumni"), words(count("department") + count("team_member"), "person on the team", "people on the team")].filter(Boolean);
    return `<section class="page people" aria-label="People">${head}${posted}
      <p class="small">Unnepo found ${escape(parts.join(", ") || `${preview.rows.length} people`)} at ${escape(company)}.</p>
      <ul class="people-list">${preview.rows.map((row) => freeRow(null, row.title, row.role)).join("")}</ul></section>`;
  }
  const known = shownPeople(job).length ? peopleList(job) : "";
  // Free, not unlocked yet: Unlock spends one of the day's unlocks, and says how many are left.
  if (store.tracker?.free && job.contactsStatus === "idle" && !job.contacts.length) {
    const left = store.tracker.peopleLeft ?? 0;
    const perDay = store.tracker.unlocksPerDay ?? 2;
    const blocked = (job.contactsMessage && !/^Finding|^Searching/.test(job.contactsMessage) ? job.contactsMessage : "") || (left ? "" : store.tracker.peopleNote);
    const busy = store.busy.has(`find:${job.id}`);
    return `<section class="page people" aria-label="People">${head}${posted}
      <p class="note">Unlock the best person to email at ${escape(company)}: the recruiter, the hiring manager or someone on the team, with their work email.</p>
      <p class="small">Free unlocks <strong>${perDay} people a day</strong>, each at a different company. You have <strong${left ? "" : ' style="color: var(--warn)"'}>${left} of ${perDay}</strong> left today.</p>
      ${left
        ? `<button type="button" class="btn primary" data-find-people="${job.id}" ${busy ? "disabled" : ""}>${busy ? "Unlocking…" : `Unlock 1 person (${left} left today)`}</button>`
        : `<button type="button" class="btn primary" data-upgrade>Get more verified contacts with Pro</button>`}
      ${blocked ? `<p class="small" style="color: var(--warn)">${escape(blocked)}</p>` : ""}</section>`;
  }
  if (job.contactsStatus === "idle" || (preview && !store.tracker?.free)) {
    return `<section class="page people" aria-label="People">${head}${posted}${known}
      <p class="note">Recruiters, the team, and people you have something in common with.</p>
      <button type="button" class="btn primary" data-find-people="${job.id}" ${store.busy.has(`find:${job.id}`) ? "disabled" : ""}>Find people</button>
      ${store.tracker?.peopleNote ? `<p class="small" style="color: var(--warn)">${escape(store.tracker.peopleNote)}</p>` : ""}</section>`;
  }
  const stale = job.contactsStatus === "finding" && Date.now() - Date.parse(job.updatedAt) > 2 * 60 * 1000;
  if ((job.contactsStatus === "finding" || job.contactsStatus === "writing") && !stale) {
    return `<section class="page people" aria-label="People">${head}${posted}${known}${findingPeople(job, company)}</section>`;
  }
  const none = !shownPeople(job).length;
  const linkedIn = (label: string, keywords: string) => `<a class="link" href="https://www.linkedin.com/search/results/people/?${new URLSearchParams({ keywords })}" target="_blank" rel="noreferrer">${label} on LinkedIn ↗</a>`;
  return `
    <section class="page people" aria-label="People">${head}${posted}
      ${job.contactsMessage && none ? `<p class="small">${escape(job.contactsMessage)}</p>` : ""}
      ${none ? `
        <p class="note">${stale || job.contactsStatus === "failed" ? "That search didn't finish." : `No one found at ${escape(company)} yet.`}</p>
        <div class="links">${linkedIn("Recruiters", `recruiter ${job.company}`)}${linkedIn("The team", `${job.department || job.title} ${job.company}`)}</div>
        <div class="connect-code"><input class="field" data-website="${job.id}" value="${escape(websites[job.id] ?? "")}" placeholder="Company website, like acme.com" aria-label="Company website"><button type="button" class="solid" data-find-people="${job.id}">Search again</button></div>`
        : known}
    </section>`;
}

/** Free sees the one person it unlocked at a job: the one the posting names, else the first with an email, else the first. */
export function freePick<T extends { role: string; email: string | null }>(contacts: T[]) {
  return contacts.find((person) => person.role === "job_poster") ?? contacts.find((person) => person.email) ?? contacts[0];
}
/**
 * The people on a job's list as Free sees them (one), or Pro's three (a list from before was longer). Only people with
 * an email show: someone with no email can't be written to.
 */
const shownPeople = (job: TrackerJob) => {
  const reachable = job.contacts.filter((person) => person.email);
  return store.tracker?.free && reachable.length ? [freePick(reachable)] : reachable.slice(0, 3);
};

function peopleList(job: TrackerJob) {
  const people = shownPeople(job);
  return `<ul class="people-list">${people.map((person, index) => personRow(job, person, index === people.findIndex((other) => other.email))).join("")}${store.tracker?.free ? `</ul>${unlockCard(job)}` : "</ul>"}`;
}

const LOCK = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`;
/** Free: who else is there, blurred, and one button to Pro. */
function unlockCard(job: TrackerJob) {
  const more = Math.max(0, job.contacts.length - 1) + (job.fillReport?.peopleLocked ?? 0);
  const company = job.companyMissing ? "this company" : short(job.company, 24);
  const title = "Unlock more verified contacts";
  const found = more ? `Unnepo found ${more} more ${more === 1 ? "person" : "people"} at ${company}. ` : "";
  const faces = ["#3D8BFF", "#A78BFA", "#34D399"].map((color) => `<span class="unlock-face" style="background:${color}33;box-shadow:inset 0 0 0 1.5px ${color}88"></span>`).join("");
  return `<div class="unlock-card">
    <div class="unlock-top"><span class="unlock-faces" aria-hidden="true">${faces}<span class="unlock-lock">${LOCK}</span></span>
      <div class="unlock-copy"><strong>${escape(title)}</strong><span>${escape(found)}Pro shows recruiters, the team and alumni, each with a verified work email, including people from your own school.</span>${store.tracker?.peopleLeft != null ? `<span>Free: ${store.tracker.unlocksPerDay ?? 2} unlocks a day, one per company · ${store.tracker.peopleLeft} left today</span>` : ""}</div></div>
    <button type="button" class="unlock-btn" data-upgrade>Upgrade to Pro <span aria-hidden="true">→</span></button>
  </div>`;
}

/**
 * A line about who they are, from what the search already found (no extra lookups): their role at the company,
 * and why they're worth emailing, like going to the student's school or working where the student did.
 */
function personInfo(person: TrackerContact) {
  const role = person.title && ROLE_LABEL[person.role] && person.role !== "job_poster" ? ROLE_LABEL[person.role] : "";
  const why = (person.relevance ?? "").replace(/\s+/g, " ").trim();
  // A why that only repeats their title says nothing new.
  const useful = why && !(person.title && why.toLowerCase().startsWith(person.title.toLowerCase()) && why.length < person.title.length + 25) ? why : "";
  const shared = /^(Also|May have) /.test(useful);
  if (!role && !useful) return "";
  return `<span class="person-info">${role ? `<span class="role-chip">${escape(role)}</span>` : ""}${useful ? `<span class="why${shared ? " shared" : ""}">${escape(short(useful, 120))}</span>` : ""}</span>`;
}

function personRow(job: TrackerJob, person: TrackerContact, first: boolean) {
  const hidden = job.hidden.includes(person.name.toLowerCase());
  const open = openPeople.has(person.id);
  const status = { not_contacted: "", emailed: "Emailed", replied: "Replied", no_response: "No reply" }[person.outreachStatus];
  const tag = status
    ? `<span class="card-tag${person.outreachStatus === "replied" ? " ok" : ""}">${status}</span>`
    : person.emailBody ? `<span class="card-tag written">Written</span>` : "";
  return `
    <li class="person card${first ? " first" : ""}${open ? " open" : ""}">
      <button type="button" class="person-head" data-person-toggle="${person.id}" aria-expanded="${open}" aria-label="${escape(person.name)}">
        ${initialsAvatar(person.name)}
        <span class="person-text">
          <span class="person-top"><span class="person-name">${escape(person.name)}</span>${first ? `<span class="start-here">★ Start</span>` : ""}${person.role === "job_poster" ? `<span class="posted-tag">Shown on job posting</span>` : ""}</span>
          <span class="sub">${escape(person.title || ROLE_LABEL[person.role] || "")}</span>
          ${personInfo(person)}
          <span class="person-mail">${person.email ? `${GMAIL}<span class="mail-text">${escape(person.email)}</span>` : `<span class="muted">${hidden ? "Tap to show who it is" : "No email found"}</span>`}</span>
          ${store.tracker?.free && person.email && (person.emailSource === "likely" || person.emailSource === "guess") ? `<span class="unverified-tag">Unverified email</span>` : ""}
        </span>
        <span class="person-side">${tag}<span class="chev" aria-hidden="true">›</span></span>
      </button>
      ${open ? personBody(job, person) : ""}
    </li>`;
}

/** Opens a blank email to the person in the student's mail site, for them to write themselves. */
function manualButton(person: TrackerContact) {
  return `<button type="button" class="btn small-btn" data-email-manual="${person.id}" title="Opens an empty email to ${escape(person.name)} in ${MAILER_NAME[store.mailer]}">Manual email ↗</button>`;
}

/** What shows under a person when they're tapped: the email to edit, the button that opens it, follow-ups and LinkedIn. */
function personBody(job: TrackerJob, person: TrackerContact) {
  const hidden = job.hidden.includes(person.name.toLowerCase());
  const revealsLeft = (job.fillReport?.peopleReveals ?? 0) < 3;
  const followUps = store.followUps[person.id] ?? 0;
  const due = person.outreachStatus === "emailed" && Boolean(job.fillReport?.emailedAt?.[person.id]);
  const busy = (what: string) => store.busy.has(`${what}:${person.id}`);
  const draft = drafts[person.id] ?? { subject: person.emailSubject ?? "", body: person.emailBody ?? "" };
  const link = person.email && draft.body ? composeLink(store.mailer, person.email, draft.subject, draft.body) : null;
  const followUp = person.outreachStatus === "emailed" || person.outreachStatus === "no_response";
  const send = person.email
    ? link
      ? `<a class="solid send-mail" href="${escape(link.url)}" ${link.url.startsWith("mailto:") ? "" : 'target="_blank" rel="noreferrer"'} data-email-link="${person.id}" data-cut="${link.cut}">${store.mailer === "gmail" ? GMAIL : ""}${followUp ? "Open again" : "Send"} in ${MAILER_NAME[store.mailer]} ↗</a>`
      : `<button type="button" class="solid send-mail" data-write-open="${person.id}" ${busy("write") ? "disabled" : ""}>${busy("write") ? "Writing your email…" : `Auto email${typeof store.tracker?.emailsLeft === "number" ? ` (${store.tracker.emailsLeft} left today)` : ""}`}</button>`
    : hidden
      ? revealsLeft ? `<button type="button" class="solid" data-reveal="${person.id}" ${busy("reveal") ? "disabled" : ""}>${busy("reveal") ? "Looking…" : "Show person"}</button>` : `<span class="small">You've shown 3 people for this job.</span>`
      : `<span class="small">No email found.</span>`;
  return `<div class="person-body">
        ${justOpened.has(person.id) ? `
          <div class="sent-check" role="status"><span class="small">${justOpened.get(person.id) ? "Sent the follow-up?" : "Sent it?"}</span>
            <button type="button" class="solid" data-sent="${person.id}" data-follow="${justOpened.get(person.id)}">${justOpened.get(person.id) ? "I sent the follow-up" : "I emailed them"}</button></div>` : ""}
        ${person.email && !hidden && draft.body ? `<div class="letter-form flat">
            <input class="field" data-subject="${person.id}" value="${escape(draft.subject)}" aria-label="Subject" maxlength="200">
            <textarea class="field letter-input" rows="7" data-body="${person.id}" aria-label="Email to ${escape(person.name)}">${escape(draft.body)}</textarea>
          </div>` : ""}
        <div class="person-line">${send}${person.email && !hidden ? manualButton(person) : ""}${person.linkedinUrl ? `<a class="link" href="${escape(person.linkedinUrl)}" target="_blank" rel="noreferrer">LinkedIn ↗</a>` : ""}</div>
        ${person.emailSource && person.email ? `<span class="small"${person.emailSource === "likely" || person.emailSource === "guess" ? ' style="color: var(--warn)"' : ""}>${escape(EMAIL_SOURCE[person.emailSource] ?? "")}</span>` : ""}
        ${person.email && !hidden ? `<div class="links">
          ${draft.body ? `<button type="button" class="quiet-link" data-write="${person.id}" ${busy("write") ? "disabled" : ""}>${busy("write") ? "Writing…" : "Write it again"}</button>` : ""}
          ${drafts[person.id] ? `<button type="button" class="quiet-link" data-save-draft="${person.id}">Save my edits</button>` : ""}
          ${draft.body ? `<button type="button" class="quiet-link" data-copy-email="${person.id}">Copy</button>` : ""}
          ${person.outreachStatus === "not_contacted" && !justOpened.has(person.id) ? `<button type="button" class="quiet-link" data-status="${person.id}" data-value="emailed">I emailed them</button>` : ""}
          ${followUp && due ? `${followUps < MAX_FOLLOW_UPS ? `<button type="button" class="quiet-link" data-follow-up="${person.id}" ${busy("follow") ? "disabled" : ""}>${busy("follow") ? "Writing…" : "Write follow-up"}</button>` : ""}<button type="button" class="quiet-link" data-status="${person.id}" data-value="replied">They replied</button><button type="button" class="quiet-link" data-status="${person.id}" data-value="no_response">No reply, stop</button>` : ""}
          <button type="button" class="quiet-link" data-bounced="${person.id}">It bounced</button>
        </div>` : ""}
      </div>`;
}

/** Starts Unnepo's search for verified people at a job (with the website typed in, if any). */
async function findPeople(job: TrackerJob) {
  store.busy.add(`find:${job.id}`);
  host.redraw();
  const website = (websites[job.id] ?? "").trim();
  const result = await ask<{ ok: boolean; error?: string }>({ type: "people", body: { action: "find", applicationId: job.id, ...(website ? { website } : {}) } }).catch(() => ({ ok: false, error: "Couldn't reach Unnepo." }));
  store.busy.delete(`find:${job.id}`);
  store.notes[job.id] = result.ok ? "" : result.error ?? "Couldn't start the search.";
  await loadTracker(true);
}

/** Wires a job page drawn by `jobPage` (or its verified people, `verifiedPage`) inside `root`. */
export function wireJobPage(root: HTMLElement, job: TrackerJob) {
  wireReach(root);
  const say = (text: string) => { store.notes[job.id] = text; host.redraw(); };
  const run = async (what: string, contactId: string, message: Record<string, unknown>) => {
    store.busy.add(`${what}:${contactId}`);
    host.redraw();
    const result = await ask<{ ok: boolean; error?: string; contact?: TrackerContact }>({ type: "people", body: { applicationId: job.id, contactId, ...message } }).catch(() => ({ ok: false, error: "Couldn't reach Unnepo." }));
    store.busy.delete(`${what}:${contactId}`);
    if (!result.ok) store.notes[job.id] = result.error ?? "Couldn't do that.";
    else store.notes[job.id] = "";
    await loadTracker();
    return result;
  };
  const person = (id: string) => job.contacts.find((item) => item.id === id);
  root.querySelectorAll<HTMLSelectElement>("[data-outcome]").forEach((select) => select.addEventListener("change", async () => {
    const outcome = select.value === "submitted" ? null : select.value;
    const result = await ask<{ ok: boolean; error?: string }>({ type: "job-status", applicationId: job.id, outcome }).catch(() => ({ ok: false, error: "Couldn't reach Unnepo." }));
    say(result.ok ? "" : result.error ?? "Couldn't change it.");
    void loadTracker();
  }));
  root.querySelector<HTMLButtonElement>("[data-mark-applied]")?.addEventListener("click", async () => {
    const result = await ask<{ ok: boolean; error?: string }>({ type: "job-status", applicationId: job.id, applied: true }).catch(() => ({ ok: false, error: "Couldn't reach Unnepo." }));
    say(result.ok ? "Marked as applied." : result.error ?? "Couldn't change it.");
    void loadTracker();
  });
  root.querySelectorAll<HTMLDetailsElement>("[data-job-menu]").forEach((menu) => {
    menu.addEventListener("toggle", () => { menuOpenFor = menu.open ? menu.dataset.jobMenu! : menuOpenFor === menu.dataset.jobMenu ? "" : menuOpenFor; });
    // Choosing anything closes it.
    menu.querySelectorAll(".job-menu-item").forEach((item) => item.addEventListener("click", () => { menuOpenFor = ""; menu.open = false; }));
  });
  root.querySelector<HTMLButtonElement>("[data-see-people]")?.addEventListener("click", () => {
    root.querySelector<HTMLElement>(".contacts-choice")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  root.querySelectorAll<HTMLButtonElement>("[data-open-contacts]").forEach((button) => button.addEventListener("click", () => {
    const kind = button.dataset.openContacts as "linkedin" | "verified";
    // Verified, with nothing found yet: the search starts right away when there's a use for it (Pro, or one left on Free).
    const canFind = isAppliedJob(job) && job.contactsStatus === "idle" && !job.contacts.length && (!store.tracker?.free || (store.tracker.peopleLeft ?? 0) > 0);
    if (kind === "verified" && canFind && !store.busy.has(`find:${job.id}`)) void findPeople(job);
    host.openContacts?.(job.id, kind);
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-edit-job]").forEach((button) => button.addEventListener("click", () => {
    Object.assign(editing, { jobId: job.id, title: job.titleMissing ? "" : job.title, company: job.companyMissing ? "" : job.company, url: job.url ?? "", busy: false, error: "" });
    host.redraw();
    root.querySelector<HTMLInputElement>(job.companyMissing ? '[data-edit="company"]' : '[data-edit="title"]')?.focus();
  }));
  root.querySelectorAll<HTMLInputElement>("[data-edit]").forEach((box) => box.addEventListener("input", () => {
    editing[box.dataset.edit as "title" | "company" | "url"] = box.value;
  }));
  root.querySelector<HTMLButtonElement>("[data-edit-cancel]")?.addEventListener("click", () => {
    editing.jobId = "";
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    host.redraw();
  });
  root.querySelector<HTMLButtonElement>("[data-edit-save]")?.addEventListener("click", async () => {
    const [title, company, url] = [editing.title.trim(), editing.company.trim(), editing.url.trim()];
    if (title.length < 2) { editing.error = "Type the job title."; return host.redraw(); }
    if (company.length < 2) { editing.error = "Type the company's name."; return host.redraw(); }
    if (url && !/^https:\/\/\S+\.\S+/i.test(url)) { editing.error = "The link should start with https://."; return host.redraw(); }
    editing.busy = true;
    editing.error = "";
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    host.redraw();
    // Only what changed is sent: a new company starts a new search for its people.
    const changes = {
      ...(title !== job.title || job.titleMissing ? { title } : {}),
      ...(company !== job.company || job.companyMissing ? { company } : {}),
      ...(url !== (job.url ?? "") ? { url } : {}),
    };
    const result = Object.keys(changes).length
      ? await ask<{ ok: boolean; error?: string }>({ type: "edit-job", applicationId: job.id, ...changes }).catch(() => ({ ok: false, error: "Couldn't reach Unnepo." }))
      : { ok: true };
    editing.busy = false;
    if (!result.ok) { editing.error = result.error ?? "Couldn't save it."; return host.redraw(); }
    editing.jobId = "";
    store.notes[job.id] = Object.keys(changes).length ? "Saved." : "";
    await loadTracker(true);
  });
  root.querySelector<HTMLButtonElement>("[data-hide-job]")?.addEventListener("click", (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    void setHidden(job.id, button.dataset.hide === "1");
  });
  root.querySelector<HTMLButtonElement>("[data-delete-job]")?.addEventListener("click", async () => {
    if (!confirm(`Delete ${job.title} at ${job.company} from your tracker? Its people go too.`)) return;
    const result = await ask<{ ok: boolean; error?: string }>({ type: "delete-job", applicationId: job.id }).catch(() => ({ ok: false, error: "Couldn't reach Unnepo." }));
    if (!result.ok) return say(result.error ?? "Couldn't delete it.");
    await loadTracker();
    host.openJob("");
  });
  root.querySelectorAll<HTMLInputElement>("[data-website]").forEach((box) => box.addEventListener("input", () => { websites[job.id] = box.value; }));
  root.querySelectorAll<HTMLButtonElement>("[data-find-people]").forEach((button) => button.addEventListener("click", () => void findPeople(job)));
  // On Free, Show person opens the Upgrade to Pro page on the website.
  root.querySelectorAll<HTMLButtonElement>("[data-upgrade]").forEach((button) => button.addEventListener("click", () => {
    if (host.upgradeUrl()) window.open(host.upgradeUrl(), "_blank", "noreferrer");
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-reveal]").forEach((button) => button.addEventListener("click", () => void run("reveal", button.dataset.reveal!, { action: "reveal" })));
  root.querySelectorAll<HTMLButtonElement>("[data-person-toggle]").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.personToggle!;
    if (openPeople.has(id)) openPeople.delete(id);
    else openPeople.add(id);
    host.redraw();
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-write]").forEach((button) => button.addEventListener("click", async () => {
    delete drafts[button.dataset.write!];
    await run("write", button.dataset.write!, { action: "write" });
  }));
  root.querySelectorAll<HTMLInputElement>("[data-subject]").forEach((box) => box.addEventListener("input", () => {
    const id = box.dataset.subject!;
    const current = drafts[id] ?? { subject: person(id)?.emailSubject ?? "", body: person(id)?.emailBody ?? "" };
    drafts[id] = { ...current, subject: box.value };
  }));
  root.querySelectorAll<HTMLTextAreaElement>("[data-body]").forEach((box) => box.addEventListener("input", () => {
    const id = box.dataset.body!;
    const current = drafts[id] ?? { subject: person(id)?.emailSubject ?? "", body: person(id)?.emailBody ?? "" };
    drafts[id] = { ...current, body: box.value };
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-save-draft]").forEach((button) => button.addEventListener("click", async () => {
    const id = button.dataset.saveDraft!;
    const draft = drafts[id];
    if (!draft) return;
    const result = await run("save", id, { action: "write", subject: draft.subject, body: draft.body });
    if (result.ok) delete drafts[id];
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    host.redraw();
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-copy-email]").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.copyEmail!;
    const body = drafts[id]?.body ?? person(id)?.emailBody ?? "";
    void navigator.clipboard.writeText(body).then(() => say("Copied."), () => say("Couldn't copy. Select the text and copy it."));
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-bounced]").forEach((button) => button.addEventListener("click", () => {
    if (confirm("Did the email bounce? Unnepo drops this address and checks the company's format again.")) void run("bounced", button.dataset.bounced!, { action: "bounced" });
  }));
  // The address opens the email. A body too long for the link goes on the clipboard first.
  const opened = async (contact: TrackerContact, followUp: boolean) => {
    justOpened.set(contact.id, followUp);
    await ask({ type: "email-opened", contactId: contact.id, applicationId: job.id, name: contact.name, company: job.company, followUp });
    host.redraw();
  };
  const openLink = async (contact: TrackerContact, followUp: boolean) => {
    const draft = drafts[contact.id] ?? { subject: contact.emailSubject ?? "", body: contact.emailBody ?? "" };
    const link = composeLink(store.mailer, contact.email!, draft.subject, draft.body);
    if (link.cut) {
      await navigator.clipboard.writeText(draft.body).catch(() => undefined);
      say("The email was too long for the link: it's copied. Paste it into the email that opened.");
    }
    if (link.url.startsWith("mailto:")) window.location.href = link.url;
    // Gmail and Outlook open with the resume attached to the draft: the one tailored to this job if there is one.
    else void ask({ type: "open-email", url: link.url, applicationId: job.id });
    await opened(contact, followUp);
  };
  root.querySelectorAll<HTMLAnchorElement>("[data-email-link]").forEach((anchor) => anchor.addEventListener("click", (event) => {
    const contact = person(anchor.dataset.emailLink!);
    if (!contact) return;
    event.preventDefault();
    void openLink(contact, contact.outreachStatus !== "not_contacted");
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-email-manual]").forEach((button) => button.addEventListener("click", async () => {
    const contact = person(button.dataset.emailManual!);
    if (!contact?.email) return;
    const link = composeLink(store.mailer, contact.email, "", "");
    if (link.url.startsWith("mailto:")) window.location.href = link.url;
    else void ask({ type: "open-email", url: link.url, applicationId: job.id });
    await opened(contact, contact.outreachStatus !== "not_contacted");
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-write-open]").forEach((button) => button.addEventListener("click", async () => {
    const result = await run("write", button.dataset.writeOpen!, { action: "write" });
    const contact = result.ok ? jobById(job.id)?.contacts.find((item) => item.id === button.dataset.writeOpen) : null;
    if (contact?.email && contact.emailBody) await openLink(contact, false);
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-follow-up]").forEach((button) => button.addEventListener("click", async () => {
    const id = button.dataset.followUp!;
    delete drafts[id];
    const result = await run("follow", id, { action: "write", followUp: true });
    const contact = result.ok ? jobById(job.id)?.contacts.find((item) => item.id === id) : null;
    openPeople.add(id);
    if (contact?.email && contact.emailBody) await openLink(contact, true);
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-sent]").forEach((button) => button.addEventListener("click", async () => {
    const id = button.dataset.sent!;
    justOpened.delete(id);
    await run("status", id, { action: "status", status: "emailed", followedUp: button.dataset.follow === "true" });
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-not-yet]").forEach((button) => button.addEventListener("click", () => {
    justOpened.delete(button.dataset.notYet!);
    host.redraw();
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-status]").forEach((button) => button.addEventListener("click", () => {
    justOpened.delete(button.dataset.status!);
    void run("status", button.dataset.status!, { action: "status", status: button.dataset.value });
  }));
}

// ---- Home's reminders ----

const SNOOZE_MS = 3 * 86_400_000;

export function todayList() {
  if (!store.tracker) return { goal: null, items: [] as Reminder[] };
  return reminders(store.tracker, store.marks, store.opened, store.followUps);
}

export function remindersCard(limit = 6, title = "Today", showGoal = true) {
  if (!store.tracker) {
    return `<section class="page" aria-label="Today"><span class="eyebrow">Today</span><p class="note">${store.error ? escape(store.error) : "Loading your reminders…"}</p></section>`;
  }
  const { goal, items } = todayList();
  const goalLine = showGoal && goal?.daily ? `<div class="goal"><span>Applied today</span><span>${goal.today} of ${goal.daily}</span></div><div class="bar" role="progressbar" aria-label="Goal for today" aria-valuemin="0" aria-valuemax="${goal.daily}" aria-valuenow="${Math.min(goal.today, goal.daily)}"><div style="width:${Math.min(100, Math.round((goal.today / goal.daily) * 100))}%"></div></div>` : "";
  const row = (item: Reminder) => `
    <li class="reminder">
      <div class="reminder-text"><span class="reminder-title">${escape(item.title)}</span>${item.detail ? `<span class="sub">${escape(item.detail)}</span>` : ""}</div>
      <div class="reminder-actions">
        <button type="button" class="solid" data-remind="${escape(item.key)}">${escape(item.action)}</button>
        ${item.kind === "sent" ? `<button type="button" class="quiet-link" data-remind-mark="${escape(item.key)}">Not yet</button>` : `<button type="button" class="quiet-link" data-remind-snooze="${escape(item.key)}" title="Hide for 3 days">Later</button><button type="button" class="quiet-link" data-remind-mark="${escape(item.key)}" title="Done">Done</button>`}
      </div>
    </li>`;
  return `
    <section class="page" aria-label="${title}">
      <div class="row-between"><span class="eyebrow">${title}</span>${items.length ? `<span class="mono">${items.length} TO DO</span>` : ""}</div>
      ${goalLine}
      ${items.length ? `<ul class="reminders">${items.slice(0, limit).map(row).join("")}</ul>${items.length > limit ? `<p class="small">And ${items.length - limit} more on the dashboard.</p>` : ""}` : `<p class="note">Nothing due. Email someone at a company you applied to, and Unnepo reminds you to follow up.</p>`}
    </section>`;
}

export function wireReminders(root: HTMLElement) {
  const items = todayList().items;
  const find = (key: string) => items.find((item) => item.key === key);
  const mark = async (key: string, until?: number) => {
    await ask({ type: "reminder-mark", key, until });
    await loadTracker();
  };
  root.querySelectorAll<HTMLButtonElement>("[data-remind-mark]").forEach((button) => button.addEventListener("click", () => void mark(button.dataset.remindMark!)));
  root.querySelectorAll<HTMLButtonElement>("[data-remind-snooze]").forEach((button) => button.addEventListener("click", () => void mark(button.dataset.remindSnooze!, Date.now() + SNOOZE_MS)));
  root.querySelectorAll<HTMLButtonElement>("[data-remind]").forEach((button) => button.addEventListener("click", async () => {
    const item = find(button.dataset.remind!);
    if (!item) return;
    if (item.kind === "sent" && item.contactId && item.applicationId) {
      const followUp = item.title.includes("follow-up");
      await ask({ type: "people", body: { action: "status", applicationId: item.applicationId, contactId: item.contactId, status: "emailed", followedUp: followUp } });
      return void loadTracker();
    }
    if (item.action === "Stop following up" && item.contactId && item.applicationId) {
      await ask({ type: "people", body: { action: "status", applicationId: item.applicationId, contactId: item.contactId, status: "no_response" } });
      return void loadTracker();
    }
    if (item.kind === "finish" && item.applicationId) {
      const job = jobById(item.applicationId);
      if (job?.url) return void chrome.tabs.create({ url: job.url });
    }
    if (item.applicationId) host.openJob(item.applicationId, item.contactId);
  }));
}

// ---- Detected jobs ----

const SURE: Record<Detected["sure"], string> = { confirmed: "Confirmed", likely: "Likely", pressed: "Pressed Apply", viewed: "Viewed" };
let detectedOpen = false;
/** Which detected job the Add a job popup shows: one at a time, by id. */
let detectedShown = "";
/** Back to the newest job, each time the popup opens. */
export function resetDetectedPager() {
  const list = (store.detected ?? []).slice(0, 5);
  detectedShown = list[0]?.id ?? "";
}
const ago = (at: number) => {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

/** "Detected jobs (2)": closed by default; open, the last 5 jobs the extension caught, newest first. */
/** `inline`: open and without its fold, for the Add a job popup. */
export function detectedMenu(inline = false) {
  const list = store.detected ?? [];
  const asking = list.filter((item) => item.state === "ask").length;
  const row = (item: Detected) => {
    const answered = item.state === "yes" || item.state === "no" || item.state === "undone";
    const actions = item.state === "ask"
      ? `<button type="button" class="solid" data-detected-yes="${item.id}">✓ I applied</button><button type="button" class="quiet-link" data-detected-no="${item.id}">✗ No</button>`
      : item.state === "saved" ? `<span class="status done">Saved ✓</span><button type="button" class="quiet-link" data-detected-undo="${item.id}">Undo</button>`
      : item.state === "yes" ? `<span class="status done">Added ✓</span><button type="button" class="quiet-link" data-detected-undo="${item.id}">Undo</button>`
      : item.state === "seen" ? `<button type="button" class="solid" data-detected-yes="${item.id}">✓ I applied</button>`
      : item.state === "undone" ? `<span class="status">Undone</span>` : `<span class="status">Not applied</span>`;
    // What the page showed about it: the hiring person, the description, and a link back.
    const description = (item.description ?? "").trim();
    const info = description || item.poster || item.url ? `
          <details class="detected-info">
            <summary>Job details</summary>
            ${item.poster ? `<p class="small">Hiring: ${escape(item.poster.name)}${item.poster.title ? ` · ${escape(short(item.poster.title, 80))}` : ""}</p>` : ""}
            ${description ? `<p class="detected-desc">${escape(description.slice(0, 1500))}${description.length > 1500 ? "…" : ""}</p>` : ""}
            ${/^https:\/\//.test(item.url) ? `<a class="quiet-link" href="${escape(item.url)}" target="_blank" rel="noreferrer">Open the job ↗</a>` : ""}
          </details>` : "";
    return `
      <li class="detected${answered ? " answered" : ""}">
        <div class="detected-text">
          ${item.applicationId ? `<button type="button" class="detected-title" data-open-job="${item.applicationId}">${escape(short(item.title, 70))}</button>` : `<span class="detected-title">${escape(short(item.title, 70))}</span>`}
          <span class="sub">${escape([item.company, item.site, ago(item.at), SURE[item.sure]].filter(Boolean).join(" · "))}</span>
          ${item.error ? `<span class="small" style="color: var(--warn)">${escape(item.error)}</span>` : ""}
          ${info}
        </div>
        <div class="detected-actions">${actions}</div>
      </li>`;
  };
  if (inline) {
    // The newest is almost always the one just applied to: it's the big card. The rest are small rows under it;
    // tapping one makes it the big card.
    const shown = list.slice(0, 5);
    if (!shown.length) return `<div class="add-part detected-inline"><span class="eyebrow">Detected</span><p class="small">Jobs you open or apply to show up here. Ones the site confirms are saved by themselves.</p></div>`;
    const main = shown.find((item) => item.id === detectedShown) ?? shown[0];
    const done = (item: Detected) => item.state === "saved" || item.state === "yes";
    const open = (item: Detected) => item.state === "ask" || item.state === "seen";
    const mainActions = open(main)
      ? `<button type="button" class="btn primary" data-detected-yes="${main.id}">✓ I applied</button>${main.state === "ask" ? `<button type="button" class="btn square" data-detected-no="${main.id}" aria-label="I didn't apply">✗</button>` : ""}`
      : done(main) ? `<span class="status done">${main.state === "saved" ? "Saved" : "Added"} ✓</span><button type="button" class="quiet-link" data-detected-undo="${main.id}">Undo</button>`
      : `<span class="status">${main.state === "undone" ? "Undone" : "Not applied"}</span>`;
    const description = (main.description ?? "").trim();
    const details = description || main.poster || /^https:\/\//.test(main.url) ? `
        <details class="detected-info">
          <summary>Job details</summary>
          ${main.poster ? `<p class="small">Hiring: ${escape(main.poster.name)}${main.poster.title ? ` · ${escape(short(main.poster.title, 80))}` : ""}</p>` : ""}
          ${description ? `<p class="detected-desc">${escape(description.slice(0, 1500))}${description.length > 1500 ? "…" : ""}</p>` : ""}
          ${/^https:\/\//.test(main.url) ? `<a class="quiet-link" href="${escape(main.url)}" target="_blank" rel="noreferrer">Open the job ↗</a>` : ""}
        </details>` : "";
    const others = shown.filter((item) => item !== main).map((item) => `
        <li class="mini-detected${done(item) || item.state === "no" || item.state === "undone" ? " answered" : ""}">
          <button type="button" class="mini-detected-text" data-detected-page="${item.id}" title="Show this one"><span class="mini-title">${escape(short(item.title, 60))}</span><span class="sub">${escape([item.company, ago(item.at)].filter(Boolean).join(" · "))}</span></button>
          ${open(item) ? `<button type="button" class="mini-btn" data-detected-yes="${item.id}" aria-label="I applied to ${escape(item.title)}">✓</button>` : done(item) ? `<span class="mini-done" aria-label="Saved">✓</span>` : ""}
        </li>`).join("");
    return `
    <div class="add-part detected-inline">
      <div class="detected-card${main.state === "ask" ? " asking" : ""}">
        <span class="tile-sub">${escape([main.site, ago(main.at), SURE[main.sure]].filter(Boolean).join(" · "))}</span>
        ${main.applicationId ? `<button type="button" class="detected-title big" data-open-job="${main.applicationId}">${escape(short(main.title, 80))}</button>` : `<span class="detected-title big">${escape(short(main.title, 80))}</span>`}
        <span class="sub">${escape(main.company)}</span>
        ${main.error ? `<span class="small" style="color: var(--warn)">${escape(main.error)}</span>` : ""}
        ${details}
        <div class="detected-card-actions">${mainActions}</div>
      </div>
      ${others ? `<ul class="mini-detected-list" aria-label="Other jobs Unnepo caught">${others}</ul>` : ""}
    </div>`;
  }
  return `
    <details class="detected-menu" id="detected-menu" ${detectedOpen ? "open" : ""}>
      <summary><span>Detected jobs${asking ? ` <span class="count">${asking}</span>` : ""}</span><span class="mono">LAST ${Math.min(5, list.length) || 5}</span></summary>
      ${list.length ? `<ul class="detected-list">${list.slice(0, 5).map(row).join("")}</ul><button type="button" class="quiet-link" id="detected-clear">Clear list</button>` : `<p class="note">Jobs you open or apply to show up here, with their details. Ones the site confirms are saved by themselves.</p>`}
    </details>`;
}

export function wireDetected(root: HTMLElement) {
  const menu = root.querySelector<HTMLDetailsElement>("#detected-menu");
  menu?.addEventListener("toggle", () => { detectedOpen = menu.open; });
  const act = async (message: Record<string, unknown>, item?: Detected) => {
    type Answered = { ok: boolean; error?: string; needsForm?: boolean };
    const result = await ask<Answered>(message).catch((): Answered => ({ ok: false, error: "Couldn't reach Unnepo." }));
    if (!result.ok && result.needsForm && item && host.addJob) host.addJob(item);
    await loadTracker();
  };
  const item = (id: string) => store.detected?.find((entry) => entry.id === id);
  root.querySelectorAll<HTMLButtonElement>("[data-detected-yes]").forEach((button) => button.addEventListener("click", () => { button.disabled = true; void act({ type: "detected-answer", id: button.dataset.detectedYes, applied: true }, item(button.dataset.detectedYes!)); }));
  root.querySelectorAll<HTMLButtonElement>("[data-detected-no]").forEach((button) => button.addEventListener("click", () => void act({ type: "detected-answer", id: button.dataset.detectedNo, applied: false })));
  root.querySelectorAll<HTMLButtonElement>("[data-detected-undo]").forEach((button) => button.addEventListener("click", () => void act({ type: "detected-undo", id: button.dataset.detectedUndo })));
  root.querySelectorAll<HTMLButtonElement>("[data-detected-page]").forEach((button) => button.addEventListener("click", () => { detectedShown = button.dataset.detectedPage!; host.redraw(); }));
  root.querySelector<HTMLButtonElement>("#detected-clear")?.addEventListener("click", () => void act({ type: "detected-clear" }));
  root.querySelectorAll<HTMLButtonElement>(".detected-title[data-open-job]").forEach((button) => button.addEventListener("click", () => host.openJob(button.dataset.openJob!)));
}

/** Just the Detected jobs list, read again (it changes as the extension catches applications). */
export async function refreshDetected() {
  const result = await ask<{ ok: boolean; list?: Detected[] }>({ type: "detected-list" }).catch(() => ({ ok: false, list: undefined }));
  if (!result.ok || !result.list) return;
  const changed = JSON.stringify(result.list) !== JSON.stringify(store.detected);
  store.detected = result.list;
  if (changed) host.redraw();
}

/** The newest jobs, each opening its page. */
export function recentJobs(limit = 5) {
  const jobs = visibleJobs();
  if (!jobs.length) return "";
  return `<ul class="jobs-list">${jobs.slice(0, limit).map((job) => `
    <li><button type="button" class="job-row" data-open-job="${job.id}">
      <span class="job-row-text"><span class="job-row-title">${escape(job.titleMissing ? "Job title missing" : job.title)}</span><span class="job-row-company">${escape(job.company)}</span></span>
      <span class="status${isAppliedJob(job) ? " done" : ""}">${escape(stageLabel(job))}</span>
    </button></li>`).join("")}</ul>`;
}

const day = (at: string | null) => (at ? new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
const daysSince = (at: string | null) => (at ? Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 86_400_000)) : 0);

/** One job as a floating bubble: its name, the company, when, and See info / Delete (or what's given instead). */
function bubble(job: TrackerJob, index: number, extra = "", actions?: string) {
  const busy = store.busy.has(`delete:${job.id}`);
  const stage = stageLabel(job);
  const when = isAppliedJob(job) ? day(job.submittedAt ?? job.createdAt) : "";
  return `<li class="bubble" style="--float-delay:${(index % 5) * -1.3}s">
    <span class="bubble-title">${escape(job.titleMissing ? "Job title missing" : job.title)}</span>
    <span class="bubble-sub">${escape(job.company)}${when ? ` · ${escape(when)}` : ""}</span>
    ${stage !== "Applied" ? `<span class="status${isAppliedJob(job) ? "" : " todo"}">${escape(stage)}</span>` : ""}
    ${extra}
    <span class="bubble-actions">${actions ?? `
      <button type="button" class="bubble-btn" data-bubble-open="${job.id}">See info</button>
      ${isAppliedJob(job) ? `<button type="button" class="bubble-btn" data-bubble-hide="${job.id}" data-hide="${isHiddenJob(job) ? "0" : "1"}">${isHiddenJob(job) ? "Show" : "Hide"}</button>` : ""}
      <button type="button" class="bubble-btn danger" data-bubble-delete="${job.id}" ${busy ? "disabled" : ""}>${busy ? "Deleting…" : "Delete"}</button>`}
    </span>
    ${store.notes[`delete:${job.id}`] ? `<span class="small" role="status">${escape(store.notes[`delete:${job.id}`])}</span>` : ""}
  </li>`;
}

const loadingNote = () => `<p class="note">${escape(store.error || "Loading your jobs…")}</p>`;

/** The Jobs tab: every job as a bubble, applied ones first, then the ones not applied to yet. */
export function jobBubbles() {
  if (!store.tracker) return loadingNote();
  const jobs = visibleJobs();
  const applied = jobs.filter(isAppliedJob);
  const saved = jobs.filter((job) => !isAppliedJob(job));
  const hidden = store.tracker.jobs.filter(isHiddenJob);
  const group = (label: string, list: TrackerJob[], empty: string) => `
    <section class="page" aria-label="${label}">
      <div class="row-between"><span class="eyebrow">${label}</span><span class="mono">${list.length} ${list.length === 1 ? "JOB" : "JOBS"}</span></div>
      ${list.length ? `<ul class="bubbles">${list.map((job, index) => bubble(job, index)).join("")}</ul>` : `<p class="note">${empty}</p>`}
    </section>`;
  const hiddenGroup = hidden.length ? `
    <details class="page hidden-jobs" aria-label="Hidden jobs">
      <summary class="row-between"><span class="eyebrow">Hidden</span><span class="mono">${hidden.length} ${hidden.length === 1 ? "JOB" : "JOBS"}</span></summary>
      <p class="small">Still counted as applied, for your goals and spiders.</p>
      <ul class="bubbles">${hidden.map((job, index) => bubble(job, index)).join("")}</ul>
    </details>` : "";
  return group("Applied", applied, "Every job you apply to floats here.") + (saved.length ? group("Not applied yet", saved, "") : "") + hiddenGroup;
}

/**
 * The Follow up tab: jobs applied to where nobody's been emailed yet, each with who Unnepo found there and one
 * tap to say you emailed 1 or 2 people. Then the ones waiting on a reply.
 */
export function followUpView() {
  if (!store.tracker) return loadingNote();
  const jobs = visibleJobs();
  const todo = jobs.filter(needsFirstEmail).sort((a, b) => Date.parse(a.submittedAt ?? a.createdAt) - Date.parse(b.submittedAt ?? b.createdAt));
  const waiting = jobs.filter((job) => isAppliedJob(job) && emailedCount(job) > 0 && !["rejected", "offer"].includes(stageOf(job as never)));
  const due = new Set(followUpsDue(jobs as never).map((item) => item.applicationId));
  const people = (job: TrackerJob) => {
    const shown = shownPeople(job);
    const withEmail = shown.filter((person) => person.email).length;
    if (job.contactsStatus === "finding") return "Finding people…";
    if (shown.length) return `${shown.length} ${shown.length === 1 ? "person" : "people"} found${withEmail ? `, ${withEmail} with email` : ""}`;
    return "No one found yet";
  };
  const todoRow = (job: TrackerJob, index: number) => {
    const days = daysSince(job.submittedAt ?? job.createdAt);
    const busy = store.busy.has(`reach:${job.id}`);
    return bubble(job, index,
      `<span class="small">${days ? `Applied ${days} ${days === 1 ? "day" : "days"} ago` : "Applied today"} · ${escape(people(job))}</span>`,
      `<button type="button" class="bubble-btn wide" data-bubble-open="${job.id}">${job.contacts.length ? "See people" : "Find people"}</button>
       <span class="reach-row" role="group" aria-label="Already emailed people about this job?"><span class="small">Emailed</span>
         <button type="button" class="bubble-btn" data-reach-job="${job.id}" data-reach="1" aria-label="I emailed 1 person" ${busy ? "disabled" : ""}>1</button>
         <button type="button" class="bubble-btn" data-reach-job="${job.id}" data-reach="2" aria-label="I emailed 2 people" ${busy ? "disabled" : ""}>2</button></span>`);
  };
  const waitRow = (job: TrackerJob, index: number) => {
    const count = emailedCount(job);
    return bubble(job, index,
      `<span class="small">Emailed ${count} ${count === 1 ? "person" : "people"}${due.has(job.id) ? ` · <strong class="warn-text">follow-up due</strong>` : ""}</span>`,
      `<button type="button" class="bubble-btn" data-bubble-open="${job.id}">${due.has(job.id) ? "Write follow-up" : "See info"}</button>`);
  };
  return `
    <section class="page" aria-label="No email sent yet">
      <div class="row-between"><span class="eyebrow">No email sent yet</span><span class="mono">${todo.length}</span></div>
      <p class="small">Jobs you applied to where you haven't emailed anyone. A short note to a recruiter or someone on the team gets your application read.</p>
      ${todo.length ? `<ul class="bubbles">${todo.map(todoRow).join("")}</ul>` : `<p class="note ok">You've emailed someone for every job. Nice.</p>`}
    </section>
    ${waiting.length ? `<section class="page" aria-label="Waiting on a reply">
      <div class="row-between"><span class="eyebrow">Waiting on a reply</span><span class="mono">${waiting.length}</span></div>
      <ul class="bubbles">${waiting.map(waitRow).join("")}</ul>
    </section>` : ""}`;
}

/** How many applied jobs have nobody emailed yet, for the tab's count. */
export const firstEmailCount = () => visibleJobs().filter(needsFirstEmail).length;
/** The Jobs tab's count: only jobs at the follow-up stage (a follow-up due, or marked Follow up) or interviewing. */
export const jobsBadgeCount = () => visibleJobs().filter((job) => {
  const progress = progressOf(job);
  if (progress.ended) return false;
  return progress.due || progress.done === 5 || stageOf(job as never) === "follow_up";
}).length;

export function wireBubbles(root: HTMLElement) {
  root.querySelectorAll<HTMLButtonElement>("[data-bubble-open]").forEach((button) => button.addEventListener("click", () => host.openJob(button.dataset.bubbleOpen!)));
  root.querySelectorAll<HTMLButtonElement>("[data-bubble-hide]").forEach((button) => button.addEventListener("click", () => void setHidden(button.dataset.bubbleHide!, button.dataset.hide === "1")));
  root.querySelectorAll<HTMLButtonElement>("[data-bubble-delete]").forEach((button) => button.addEventListener("click", async () => {
    const job = jobById(button.dataset.bubbleDelete!);
    if (!job || !confirm(`Delete ${job.title} at ${job.company} from your tracker? Its people go too.`)) return;
    const key = `delete:${job.id}`;
    store.busy.add(key);
    delete store.notes[key];
    host.redraw();
    const result = await ask<{ ok: boolean; error?: string }>({ type: "delete-job", applicationId: job.id }).catch(() => ({ ok: false, error: "Couldn't reach Unnepo." }));
    store.busy.delete(key);
    if (!result.ok) store.notes[key] = result.error ?? "Couldn't delete it.";
    await loadTracker(true);
  }));
}

export function wireJobRows(root: HTMLElement) {
  root.querySelectorAll<HTMLButtonElement>(".job-row[data-open-job], .heat-event[data-open-job]").forEach((button) => button.addEventListener("click", () => host.openJob(button.dataset.openJob!)));
}
