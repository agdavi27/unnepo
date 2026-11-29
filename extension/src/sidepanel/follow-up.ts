/**
 * The Scan email tab (named Follow up in code), kept simple: one bar to scan Gmail, then two short lists. "Inbox" is the emails that ask for
 * a next step (replies, interviews, offers, no's, and any other follow-up), one per person, job or company, each
 * with the one button that does it, Open email, and × to clear it. "Follow-ups" is up to five people to nudge or
 * email first. How the scan works sits behind "How it works". The scan runs in the background worker.
 */

import { companyWords, learnedNotJob, notJobFrom, type InboxItem, type InboxScan, type NotJob } from "@/lib/apply/inbox-scan";
import { escape, isHiddenJob, jobById, needsFirstEmail, store, todayList } from "../shared/tracker-view";
import type { TrackerJob } from "../shared/types";

const ask = <T>(message: unknown) => chrome.runtime.sendMessage(message) as Promise<T>;

/**
 * `ignored`: what was cleared, with when. An inbox to-do comes back only when a newer email arrives from that
 * person, job or company; a suggestion stays gone.
 */
const inbox = {
  scan: null as InboxScan | null, ignored: {} as Record<string, number>, busy: false, error: "", acting: new Set<string>(), loaded: false,
  /** What the student marked "Not a job", newest last: those emails and ones like them stay out. */
  notJob: [] as NotJob[],
  /** The last "Not a job", so it can be undone. */
  undo: null as { rule: NotJob; key: string; company: string } | null,
};
let redraw = () => undefined as void;

void chrome.storage.local.get(["inboxScan", "inboxIgnored", "inboxNotJob"]).then((stored) => {
  inbox.scan = (stored.inboxScan as InboxScan | undefined) ?? null;
  inbox.ignored = (stored.inboxIgnored as Record<string, number> | undefined) ?? {};
  inbox.notJob = (stored.inboxNotJob as NotJob[] | undefined) ?? [];
  inbox.loaded = true;
  redraw();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.inboxScan) inbox.scan = (changes.inboxScan.newValue as InboxScan | undefined) ?? null;
  if (changes.inboxIgnored) inbox.ignored = (changes.inboxIgnored.newValue as Record<string, number> | undefined) ?? {};
  if (changes.inboxNotJob) inbox.notJob = (changes.inboxNotJob.newValue as NotJob[] | undefined) ?? [];
  if (changes.inboxScan || changes.inboxIgnored || changes.inboxNotJob) redraw();
});

type Words = { title: (item: InboxItem) => string; action: string; tone: "ok" | "accent" | "muted" };
type Outcome = NonNullable<NonNullable<TrackerJob["fillReport"]>["outcome"]>;
/** The status an email moves its job to, with how the button names it. A reply is about the person, not the job. */
const STATUS: Partial<Record<string, { outcome: Outcome; label: string }>> = {
  offer: { outcome: "offer", label: "Offer" },
  interview: { outcome: "interviewing", label: "Interviewing" },
  assessment: { outcome: "assessment", label: "Assessment" },
  followup: { outcome: "follow_up", label: "Follow up" },
  rejected: { outcome: "rejected", label: "Rejected" },
};

// How far along a job is. A status button only moves a job forward (or to Rejected), never back from an offer.
const RANK: Record<Outcome, number> = { follow_up: 1, assessment: 2, interviewing: 3, offer: 4, rejected: 5 };
const moves = (job: TrackerJob, to: Outcome) => {
  const now = job.fillReport?.outcome ?? null;
  if (now === "rejected") return false;
  return to === "rejected" || !now || RANK[to] > RANK[now];
};

/**
 * The tracked job an email is about: the one the scan matched, or else one at the same company, since the job may
 * have been added after the scan or named a little differently ("McCormick Taylor, Inc."). Null when none is.
 */
function jobOf(item: InboxItem): TrackerJob | null {
  if (item.applicationId) return jobById(item.applicationId);
  const want = companyWords(item.company).replace(/ /g, "");
  if (want.length < 3 || !store.tracker) return null;
  const same = store.tracker.jobs.filter((job) => {
    const have = companyWords(job.company).replace(/ /g, "");
    return have.length >= 3 && (have === want || (Math.min(have.length, want.length) >= 4 && (have.startsWith(want) || want.startsWith(have))));
  });
  // Several at one company: the one whose title the email names, else the newest.
  const title = (job: TrackerJob) => `${item.subject} ${item.snippet}`.toLowerCase().includes(job.title.toLowerCase());
  return same.find(title) ?? same.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] ?? null;
}
const WORDS: Partial<Record<string, Words>> = {
  reply: { title: (item) => `${item.contactName || item.fromName} replied`, action: "Mark replied", tone: "ok" },
  offer: { title: (item) => `Offer from ${item.company}`, action: "Mark offer", tone: "ok" },
  interview: { title: (item) => `Interview step at ${item.company}`, action: "Mark interviewing", tone: "accent" },
  assessment: { title: (item) => `Assessment from ${item.company}`, action: "Mark assessment", tone: "accent" },
  followup: { title: (item) => `Next step at ${item.company}`, action: "", tone: "accent" },
  rejected: { title: (item) => `${item.company} passed`, action: "Mark rejected", tone: "muted" },
  withdrawn: { title: (item) => `${item.company} closed the job`, action: "Remove job", tone: "muted" },
};
const ORDER: Record<string, number> = { reply: 0, offer: 1, interview: 2, assessment: 3, followup: 4, rejected: 5, withdrawn: 6 };
/** The emails that ask the student to do something, where people at the company can help. */
const NEXT_STEP = new Set(["reply", "offer", "interview", "assessment", "followup"]);

const showing = (item: InboxItem) => !(inbox.ignored[item.key] >= item.at)
  && !learnedNotJob({ fromEmail: item.fromEmail ?? "", subject: item.subject, snippet: item.snippet }, inbox.notJob, { contact: Boolean(item.contactId) });
// Scans saved before this version can hold "thanks for applying" kinds that aren't shown anymore.
/** Emails from the last scan the student cleared with × or Clear all: "Show cleared" brings them back. */
const cleared = () => (inbox.scan?.items ?? []).filter((item) => WORDS[item.kind] && inbox.ignored[item.key] >= item.at
  && !learnedNotJob({ fromEmail: item.fromEmail ?? "", subject: item.subject, snippet: item.snippet }, inbox.notJob, { contact: Boolean(item.contactId) }));
/** Every email to-do ever cleared (not the suggestions, which are "first:…"). */
const clearedKeys = () => Object.keys(inbox.ignored).filter((key) => !key.startsWith("first:"));
const emails = () => (inbox.scan?.items ?? []).filter((item) => WORDS[item.kind] && showing(item)).sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || b.at - a.at);

type Suggestion = { key: string; title: string; detail: string; button: string; later: string };
/**
 * Five follow-ups to do: the ones that are due first (from the reminders), then jobs applied to where nobody's
 * been emailed yet, the longest waiting first.
 */
function suggestions(): Suggestion[] {
  if (!store.tracker) return [];
  const due = todayList().items.map((item): Suggestion => ({
    key: item.key, title: item.title, detail: item.detail,
    button: `<button type="button" class="fu-go" data-remind="${escape(item.key)}">${escape(item.action)}</button>`,
    later: item.kind === "sent"
      ? `<button type="button" class="fu-link" data-remind-mark="${escape(item.key)}">Not yet</button>`
      : `<button type="button" class="fu-link" data-remind-snooze="${escape(item.key)}" title="Hide for 3 days">Later</button>`,
  }));
  const days = (at: string) => Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 86_400_000));
  const first = store.tracker.jobs
    .filter((job) => needsFirstEmail(job) && !isHiddenJob(job) && !inbox.ignored[`first:${job.id}`])
    .sort((a, b) => Date.parse(a.submittedAt ?? a.createdAt) - Date.parse(b.submittedAt ?? b.createdAt))
    .map((job): Suggestion => {
      const waited = days(job.submittedAt ?? job.createdAt);
      return {
        key: `first:${job.id}`,
        title: `Email someone at ${job.companyMissing ? "this company" : job.company}`,
        detail: `${job.titleMissing ? "Job title missing" : job.title} · ${waited ? `applied ${waited}d ago` : "applied today"}`,
        button: `<button type="button" class="fu-go" data-bubble-open="${job.id}">${job.contacts.length ? "See who" : "Find people"}</button>`,
        later: "",
      };
    });
  return [...due, ...first].slice(0, 5);
}

/** How many things the Follow up tab has to do: emails that need a next step, and the follow-ups due. */
export const followCount = () => emails().length + todayList().items.length;

const day = (at: number) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const ago = (at: number) => {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
};

const clear = (key: string, label: string) => `<button type="button" class="fu-x" data-inbox-ignore="${escape(key)}" aria-label="Clear: ${escape(label)}" title="Clear">×</button>`;

function emailRow(item: InboxItem) {
  const words = WORDS[item.kind]!;
  const title = words.title(item);
  const busy = inbox.acting.has(item.key);
  // A job already in Unnepo: set its status (a reply marks the person). Otherwise opening the email is the thing to do.
  const job = jobOf(item);
  const status = STATUS[item.kind];
  const closed = item.kind === "withdrawn";
  const action = item.kind === "reply" ? (item.applicationId ? words.action : "")
    : closed ? (job ? words.action : "")
    : job && status && moves(job, status.outcome) ? `Update status to ${status.label}` : "";
  const sub = [item.subject || item.snippet, item.count > 1 ? `${item.count} emails` : day(item.at)].filter(Boolean).join(" · ");
  const key = escape(item.key);
  const primary = action ? `<button type="button" class="fu-go" ${closed ? `data-inbox-remove="${key}"` : `data-inbox-act="${key}"`} ${busy ? "disabled" : ""}>${busy ? "Saving…" : action}</button>` : "";
  // A no or a closed job: take it off the list, or keep it as Rejected.
  const remove = job && item.kind === "rejected" ? `<button type="button" class="fu-link" data-inbox-remove="${key}">Remove job</button>` : "";
  const keep = job && closed && moves(job, "rejected") ? `<button type="button" class="fu-link" data-inbox-act="${key}" data-outcome="rejected">Mark rejected</button>` : "";
  // A next step: the people at the company, the ones already emailed first.
  const emailed = job ? job.contacts.filter((person) => person.outreachStatus !== "not_contacted").length : 0;
  const people = job && NEXT_STEP.has(item.kind)
    ? `<button type="button" class="fu-link" data-bubble-open="${job.id}">${emailed ? `People you emailed (${emailed})` : job.contacts.length ? `See people (${job.contacts.length})` : "Find people"}</button>`
    : "";
  const add = !job && NEXT_STEP.has(item.kind) ? `<button type="button" class="fu-link" data-inbox-add="${key}" title="Add it to Unnepo to track it and find people there">Add job</button>` : "";
  const urgent = item.urgent ? `<span class="fu-tag" title="This email names a deadline or asks for an answer soon">Time-sensitive</span>` : "";
  return `
    <li class="fu-item ${words.tone}">
      <span class="fu-dot" aria-hidden="true"></span>
      <div class="fu-body">
        <span class="fu-title">${escape(title)}${urgent}</span>
        <span class="fu-sub">${escape(sub)}</span>
        <div class="fu-actions">
          ${primary}
          <a class="${primary ? "fu-link" : "fu-go"}" href="${escape(item.url)}" target="_blank" rel="noreferrer">Open email</a>
          ${people}${add}${remove}${keep}
          <button type="button" class="fu-link fu-notjob" data-inbox-notjob="${key}" title="Hide it, and leave out emails like it next time">Not a job</button>
        </div>
      </div>
      ${clear(item.key, title)}
    </li>`;
}

function suggestionRow(idea: Suggestion) {
  return `
    <li class="fu-item">
      <span class="fu-dot" aria-hidden="true"></span>
      <div class="fu-body">
        <span class="fu-title">${escape(idea.title)}</span>
        ${idea.detail ? `<span class="fu-sub">${escape(idea.detail)}</span>` : ""}
        <div class="fu-actions">${idea.button}${idea.later}</div>
      </div>
      ${idea.key.startsWith("first:") ? clear(idea.key, idea.title) : ""}
    </li>`;
}

const how = () => `
  <details class="fu-how">
    <summary>How it works</summary>
    <p>Unnepo opens Gmail in a background tab for a few seconds, reads the subject and preview of recent emails about jobs, then closes it. Only emails asking for a next step show up here: replies, interviews, offers, no's, and anything asking you to follow up. "Thanks for applying" emails are skipped.</p>
    <p>Your emails are read on this computer and never leave it. Use the Gmail account you're signed in to in Chrome.</p>
    <p>Receipts, sign-in codes, newsletters and job alerts are left out. If one slips through, press "Not a job": Unnepo remembers the sender and what it said, on this computer, and leaves out emails like it next time.</p>
    <p>Scan email is still being finished, so it can miss an email now and then.</p>
  </details>`;

export function followView() {
  const scan = inbox.scan;
  const items = scan ? emails() : [];
  const ideas = suggestions();
  const button = `<button type="button" class="${scan ? "fu-scan" : "btn primary big fu-first"}" id="scan-mail" ${inbox.busy ? "disabled" : ""}>${inbox.busy ? "Scanning…" : scan ? "Scan again" : "Scan my email"}</button>`;
  const error = inbox.error ? `<p class="fu-error" role="alert">${escape(inbox.error)}</p>` : "";
  const progress = inbox.busy ? `<div class="bar scan-bar" role="progressbar" aria-label="Scanning your email"><div></div></div>` : "";

  const hidden = scan && !inbox.busy ? cleared().length : 0;
  // Shown whenever anything was ever cleared, even when the last scan found nothing: it brings everything back and scans again.
  const anyCleared = !inbox.busy && clearedKeys().length > 0;
  const restore = anyCleared ? `<button type="button" class="fu-link" data-inbox-restore title="Bring back every email you cleared, then scan again">${hidden ? `Show ${hidden} cleared` : "Reset cleared"}</button>` : "";
  const top = scan
    ? `<div class="fu-bar"><span class="fu-status">${inbox.busy ? "Reading your Gmail…" : `Checked ${ago(scan.at)}`}</span><span class="fu-bar-right">${restore}${button}</span></div>${progress}${error}`
    : `<section class="fu-start" aria-label="Scan my email">
        <p class="fu-lead">Find replies and next steps in your Gmail.</p>
        ${button}${progress}${error}${how()}
      </section>`;

  const undo = inbox.undo
    ? `<p class="fu-undo" role="status">Got it. Emails like that one from ${escape(inbox.undo.company)} won't show up. <button type="button" class="fu-link" data-inbox-undo>Undo</button></p>`
    : "";
  const inboxList = scan ? `${undo}
    <section class="fu-section" aria-label="Inbox">
      <div class="fu-head"><span>Inbox${items.length ? ` <b>${items.length}</b>` : ""}</span>${items.length > 1 ? `<button type="button" class="fu-link" data-inbox-ignore-all>Clear all</button>` : ""}</div>
      ${items.length ? `<ul class="fu-list">${items.map(emailRow).join("")}</ul>` : `<p class="fu-empty">${hidden ? `Nothing new. You cleared ${hidden} ${hidden === 1 ? "email" : "emails"}: <button type="button" class="fu-link" data-inbox-restore>show ${hidden === 1 ? "it" : "them"}</button>` : anyCleared ? `Nothing waiting on you. Cleared some before? <button type="button" class="fu-link" data-inbox-restore>Reset and scan again</button>` : "Nothing waiting on you."}</p>`}
    </section>` : "";

  const followList = `
    <section class="fu-section" aria-label="Follow-ups">
      <div class="fu-head"><span>Follow-ups${ideas.length ? ` <b>${ideas.length}</b>` : ""}</span></div>
      ${ideas.length ? `<ul class="fu-list">${ideas.map(suggestionRow).join("")}</ul>` : `<p class="fu-empty">You're caught up.</p>`}
    </section>`;

  const demo = `<p class="demo-note"><span class="demo-badge">Demo</span>It works, but it's still being finished.</p>`;
  const learned = inbox.notJob.length
    ? `<p class="fu-learned">${inbox.scan?.skipped ? `${inbox.scan.skipped} ${inbox.scan.skipped === 1 ? "email" : "emails"} left out last scan · ` : ""}${inbox.notJob.length} marked not a job · <button type="button" class="fu-link" data-inbox-forget>Forget them</button></p>`
    : "";
  return `<div class="fu">${demo}${top}${inboxList}${followList}${scan ? how() + learned : ""}</div>`;
}

/** Clears to-dos. An inbox one remembers its newest email, so a newer one brings it back. */
async function ignore(keys: string[]) {
  const items = inbox.scan?.items ?? [];
  for (const key of keys) inbox.ignored[key] = items.find((item) => item.key === key)?.at ?? Date.now();
  // Kept small: the newest 500.
  const kept = Object.fromEntries(Object.entries(inbox.ignored).sort((a, b) => b[1] - a[1]).slice(0, 500));
  inbox.ignored = kept;
  await chrome.storage.local.set({ inboxIgnored: kept });
  redraw();
}

/**
 * Wires the tab. `addJob` opens the add-a-job form filled in with the company, for an email about a job that isn't
 * in Unnepo; `refresh` reads the tracker again after a change.
 */
export function wireFollow(root: HTMLElement, hooks: { redraw: () => void; addJob: (item: InboxItem) => void; refresh: () => Promise<void> | void }) {
  redraw = hooks.redraw;
  if (!inbox.loaded) return;
  wireLearning(root, hooks);
  const scan = async () => {
    inbox.busy = true;
    inbox.error = "";
    redraw();
    type Scanned = { ok: boolean; error?: string; scan?: InboxScan };
    const result = await ask<Scanned>({ type: "inbox-scan" }).catch((): Scanned => ({ ok: false, error: "Couldn't reach Unnepo." }));
    inbox.busy = false;
    if (result.ok && result.scan) inbox.scan = result.scan;
    else inbox.error = result.error ?? "Couldn't read your email.";
    redraw();
  };
  root.querySelector<HTMLButtonElement>("#scan-mail")?.addEventListener("click", () => void scan());
  root.querySelectorAll<HTMLButtonElement>("[data-inbox-ignore]").forEach((button) => button.addEventListener("click", () => void ignore([button.dataset.inboxIgnore!])));
  root.querySelectorAll<HTMLButtonElement>("[data-inbox-restore]").forEach((button) => button.addEventListener("click", async () => {
    for (const key of clearedKeys()) delete inbox.ignored[key];
    await chrome.storage.local.set({ inboxIgnored: inbox.ignored });
    await scan();
  }));
  root.querySelector<HTMLButtonElement>("[data-inbox-ignore-all]")?.addEventListener("click", () => {
    const items = emails();
    if (confirm(`Clear all ${items.length}? You can bring them back with Show cleared.`)) void ignore(items.map((item) => item.key));
  });
  root.querySelectorAll<HTMLButtonElement>("[data-inbox-add]").forEach((button) => button.addEventListener("click", () => {
    const item = inbox.scan?.items.find((entry) => entry.key === button.dataset.inboxAdd);
    if (item) hooks.addJob(item);
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-inbox-act]").forEach((button) => button.addEventListener("click", async () => {
    const item = inbox.scan?.items.find((entry) => entry.key === button.dataset.inboxAct);
    if (!item) return;
    inbox.acting.add(item.key);
    redraw();
    const outcome = (button.dataset.outcome as Outcome | undefined) ?? STATUS[item.kind]?.outcome ?? null;
    const result = item.kind === "reply"
      ? await ask<{ ok: boolean; error?: string }>({ type: "people", body: { action: "status", applicationId: item.applicationId, contactId: item.contactId, status: "replied" } }).catch(() => ({ ok: false, error: "Couldn't reach Unnepo." }))
      : await ask<{ ok: boolean; error?: string }>({ type: "job-status", applicationId: jobOf(item)?.id ?? item.applicationId, outcome }).catch(() => ({ ok: false, error: "Couldn't reach Unnepo." }));
    inbox.acting.delete(item.key);
    if (result.ok) await ignore([item.key]);
    else { inbox.error = result.error ?? "Couldn't save it."; redraw(); }
    await hooks.refresh();
  }));
}

/** "Not a job", its Undo, and forgetting what it learned; "Remove job" on a no or a closed job. */
function wireLearning(root: HTMLElement, hooks: { refresh: () => Promise<void> | void }) {
  root.querySelectorAll<HTMLButtonElement>("[data-inbox-notjob]").forEach((button) => button.addEventListener("click", async () => {
    const item = inbox.scan?.items.find((entry) => entry.key === button.dataset.inboxNotjob);
    if (!item) return;
    const rule = notJobFrom({ fromEmail: item.fromEmail ?? "", subject: item.subject, snippet: item.snippet });
    // Kept small: the newest 300.
    inbox.notJob = [...inbox.notJob, rule].slice(-300);
    inbox.undo = { rule, key: item.key, company: item.company };
    await chrome.storage.local.set({ inboxNotJob: inbox.notJob });
    redraw();
  }));
  root.querySelector<HTMLButtonElement>("[data-inbox-undo]")?.addEventListener("click", async () => {
    const undo = inbox.undo;
    if (!undo) return;
    inbox.notJob = inbox.notJob.filter((rule) => rule !== undo.rule && !(rule.at === undo.rule.at && rule.subject === undo.rule.subject));
    inbox.undo = null;
    await chrome.storage.local.set({ inboxNotJob: inbox.notJob });
    redraw();
  });
  root.querySelector<HTMLButtonElement>("[data-inbox-forget]")?.addEventListener("click", async () => {
    if (!confirm(`Forget the ${inbox.notJob.length} emails you marked "Not a job"? Emails like them can show up again.`)) return;
    inbox.notJob = [];
    inbox.undo = null;
    await chrome.storage.local.set({ inboxNotJob: [] });
    redraw();
  });
  root.querySelectorAll<HTMLButtonElement>("[data-inbox-remove]").forEach((button) => button.addEventListener("click", async () => {
    const item = inbox.scan?.items.find((entry) => entry.key === button.dataset.inboxRemove);
    const job = item ? jobOf(item) : null;
    if (!item || !job) return;
    if (!confirm(`Remove ${job.title} at ${job.company} from your tracker? Its people go too. It still counts toward your goals.`)) return;
    inbox.acting.add(item.key);
    redraw();
    const result = await ask<{ ok: boolean; error?: string }>({ type: "delete-job", applicationId: job.id }).catch(() => ({ ok: false, error: "Couldn't reach Unnepo." }));
    inbox.acting.delete(item.key);
    if (result.ok) await ignore([item.key]);
    else { inbox.error = result.error ?? "Couldn't remove it."; redraw(); }
    await hooks.refresh();
  }));
}
