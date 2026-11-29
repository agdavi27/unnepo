/**
 * Scan my email: emails that ask the student to do something next, read off their own inbox (sender, subject and
 * the preview line) and sorted into a to-do list. It all runs in the extension; no email is sent anywhere. No
 * imports, so the extension bundles it. Plain "thanks for applying" confirmations are left out.
 *
 *   reply       someone the student emailed wrote back               → Mark replied
 *   offer       an offer                                             → Set Offer
 *   interview   an interview or a screen                             → Set Interviewing
 *   assessment  a coding test, a take-home, a HireVue                → Set Assessment
 *   followup    any other next step or follow-up (reply, schedule,    (open the email)
 *               complete a form, checking in)
 *   rejected    "unfortunately", "other candidates"                  → Set Rejected / Remove job
 *   withdrawn   the job was closed or filled, or the student withdrew → Remove job
 *
 * An email counts only when it's about a job: words about an application, a recruiter or a hiring system sending
 * it, or the job's company in the tracker with job words. Receipts, sign-in codes, newsletters and job-alert
 * digests are left out. And the student can say "Not a job": the sender, the subject and its words are remembered
 * on this computer, so that email and ones like it stay out of the next scan.
 */

export type MailRow = { id: string; fromName: string; fromEmail: string; subject: string; snippet: string; at: number; url: string };
export type InboxKind = "reply" | "interview" | "assessment" | "offer" | "followup" | "rejected" | "withdrawn";
export type InboxItem = {
  key: string; kind: InboxKind; company: string; jobTitle: string; applicationId: string; contactId: string; contactName: string;
  fromName: string; fromEmail?: string; subject: string; snippet: string; at: number; url: string;
  /** How many emails this one stands for: everything from one person, about one job, or from one company not in Unnepo. */
  count: number;
  /** The email names a deadline or asks for an answer soon. */
  urgent?: boolean;
};
/** What Scan my email found last, kept on this computer for the Follow up tab. */
export type InboxScan = { at: number; looked: number; items: InboxItem[]; error?: string; skipped?: number };
export type ScanJob = {
  id: string; title: string; company: string; stage: string; createdAt: string;
  contacts: Array<{ id: string; name: string; email: string | null; outreachStatus: string }>;
};
/** An email the student said isn't about a job: who sent it and what it said, to leave out ones like it. */
export type NotJob = { from: string; subject: string; words: string[]; at: number };

const OFFER = /\b(offer letter|pleased to offer|happy to offer|excited to offer|delighted to offer|extend (you )?an offer|job offer|offer of employment|verbal offer|formal offer)\b/;
/** The job's gone: closed, filled, on hold, or the student withdrew. Nothing to do but take it off the list. */
const WITHDRAWN = /\b(sorry to see you go|(you ve|you have|has been|have been|was|successfully) withdrawn|withdrawal (of your application|confirmed|request|confirmation)|your application (has been |was )?withdrawn|(position|role|job|opening|requisition|posting) (has been |was |is )?(closed|cancell?ed|filled|removed|put on hold|placed on hold|on hold)|no longer (accepting applications|hiring for|available|open)|hiring freeze|decided not to fill)\b/;
const REJECTED = /\b(unfortunately|regret to inform|not (to )?(be )?mov(e|ing) forward|decided (to )?(pursue|move forward with|proceed with|go with) (other|another)|other candidates|another candidate|no longer (being )?consider|will not be (moving|proceeding|advancing)|not (been )?selected|won t be moving forward|not a fit at this time|not be advancing|unable to (offer|move forward)|not able to (offer|move forward))\b/;
const ASSESSMENT = /\b(coding (challenge|assessment|test|exercise)|online assessment|technical (assessment|exercise|challenge)|skills? (assessment|test)|take ?home|hirevue|codesignal|hackerrank|codility|karat|pymetrics|testgorilla|assessment (invitation|invite|link)|complete (the|your|an|this) (online )?assessment|video assessment|game based assessment)\b/;
const INTERVIEW = /\b(interview|phone screen|screening call|recruiter (call|screen|chat)|schedule (a|some) (time|call|chat|conversation)|your availability|times that work|move you forward|moving you forward|next round|final round|onsite|superday|invite you to (speak|chat|meet|interview|a call)|meet with the team|hiring manager)\b/;
/** Any other next step or follow-up: something the student is asked to do, or someone checking in. */
const FOLLOW_UP = /\b(next steps?|follow(ing)? ?up|checking in|check in|action (required|needed)|please (complete|submit|confirm|respond|reply|let (us|me) know|fill out|sign|review|schedule|book|select|upload|provide|send)|complete (your|the|this) (application|profile|form|questionnaire|survey|background check)|background check|(provide|send|list of) references|reference check|get back to (you|us|me)|let (me|us) know|would (love|like) to (chat|connect|talk|speak|meet|hear|learn)|reach(ing)? out|update on your application|status of your application|application (status|update)|still interested|are you (still )?(available|free|interested)|when (are you|would you be) (free|available)|book a time|pick a time|calendly|messaged you|sent you (a|\d+|two|three) (new )?messages?|new messages? from|unread messages?)\b/;
/** Words that say an email is about a job. */
const JOBISH = /\b(application|applied|applying|apply|role|position|candida(te|cy)|recruit(er|ing|ment)?|interview|hiring|opportunit(y|ies)|internship|intern|job|offer|resume|talent|onboarding)\b/;
/** Words only an email about the student's own application says: these win over anything that looks like noise. */
const STRONG = /\b(your (application|candidacy|interview|resume)|application (for|to) (the|our)|interview (invitation|request|confirmation)|invite you to interview|(position|role) you applied|thank you for interviewing|other candidates|offer letter|offer of employment|hiring manager|recruiting team|talent (acquisition )?team)\b/;
const CONFIRMED = /\b(thank(s| you) for (applying|your application|your interest|submitting)|application (has been |was )?(received|submitted|sent|viewed)|received your application|we( ve| have) received|application confirmation|successfully (applied|submitted)|your application was (sent|viewed)|we will review your application|we ll review your application)\b/;
/**
 * Not about the student's applications: receipts and shipping, sign-in and account mail, sales and newsletters,
 * events, and job-board alerts ("new jobs for you", "X is hiring") that list jobs rather than answer one.
 */
const NOISE = /\b(order (confirmation|number|has shipped|shipped|delivered)|your order|receipt|invoice|payment (received|due|confirmation|failed)|has shipped|out for delivery|tracking number|refund|verify your (email|account)|verification code|security (alert|code)|sign ?in (attempt|code)|new (sign ?in|login)|password reset|reset your password|two factor|2fa|one time (pass)?code|confirm your email|\d+ ?% off|on sale|flash sale|discount|promo code|coupon|limited time|free trial|your subscription|newsletter|webinar|register now|rsvp|digest|weekly (roundup|recap|update)|job alert|jobs? (for you|you may|you might|we think)|new jobs|recommended jobs|jobs? recommended|top job picks|jobs matching|similar jobs|based on your (profile|search|preferences)|new job match|job match|saved search|new matches|apply now|candidate account|verify your|on behalf of|(is|are) hiring|apply now to|viewed your profile|profile views|appeared in \d+ searches|connection request|invitation to connect|endorsed you|people you may know|trending|career fair|info session|virtual event|survey about|rate your experience|how did we do)\b/;
/** The hiring systems recruiters send from: an email from one is about a job. */
const ATS = /(^|\.)(greenhouse|greenhouse-mail|lever|hire\.lever|myworkday|myworkdayjobs|workday|icims|smartrecruiters|ashbyhq|ashby|workable|jobvite|bamboohr|breezy|breezyhr|recruitee|teamtailor|rippling|successfactors|taleo|paylocity|ultipro|jazzhr|applytojob|gem|goodtime|modernloop|hirevue|codesignal|hackerrank|codility|karat|pymetrics|eightfold|phenom|avature|oraclecloud|dover|trinethire|paradox|olivia|beamery|yello|symplicity|handshake|joinhandshake)\.(com|io|co|net|ai)$/;
/** Job boards: their alerts are noise unless the email is about the student's own application or a message. */
const JOB_BOARD = /(^|\.)(linkedin|indeed|indeedemail|glassdoor|ziprecruiter|monster|careerbuilder|wellfound|angellist|dice|simplyhired|builtin|otta|welcometothejungle|ripplematch|wayup|untapped|levels)\.(com|io|co|fyi)$/;
/** A sender whose name or address says recruiting. */
const RECRUITER = /\b(recruit\w*|talent|careers?|hiring|hr|people ops|people team|staffing|university relations|campus)\b/;
/** A deadline, or an answer wanted soon. */
const URGENT = /\b(deadline|due (by|on|date)|expires?|expiring|within (24|48|72|\d+) (hours|business days|days)|by (monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|tonight|eod|end of (the )?(day|week))|as soon as possible|asap|time sensitive|urgent)\b/;

/** Mail services and job sites whose domain says nothing about the company. */
const SHARED_DOMAINS = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|aol|proton|protonmail|greenhouse|greenhouse-mail|lever|hire|myworkday|myworkdayjobs|workday|icims|smartrecruiters|ashbyhq|ashby|workable|jobvite|bamboohr|breezy|recruitee|teamtailor|rippling|successfactors|taleo|oracle|oraclecloud|paylocity|ultipro|ukg|dayforce|ceridian|adp|jazzhr|applytojob|linkedin|indeed|indeedemail|glassdoor|ziprecruiter|handshake|joinhandshake|wellfound|angellist|dice|simplify|gem|goodtime|hirevue|codesignal|hackerrank|codility|calendly|mail|email|notifications?|careers?|jobs?|talent|recruiting|noreply|no-reply)$/;

const plain = (text: string) => ` ${text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9%]+/g, " ").trim()} `;
/** A company as words to look for: "Stripe, Inc." → "stripe". Too short or too plain to find safely: "". */
export function companyWords(company: string) {
  const words = plain(company).replace(/%/g, " ").replace(/ (inc|llc|ltd|limited|corp|corporation|co|company|plc|gmbh|group|holdings|the|lp|llp)(?= )/g, " ").replace(/\s+/g, " ").trim();
  return words.length >= 3 ? words : "";
}
const hostOf = (email: string) => (email.split("@")[1] ?? "").toLowerCase();
/** The part of an email's domain that names the company: "careers.stripe.com" → "stripe". Job sites' and mail services' domains: "". */
export function domainName(email: string) {
  const parts = hostOf(email).split(".").filter(Boolean);
  if (parts.length < 2) return "";
  // "acme.co.uk" → "acme"; "careers.acme.com" → "acme".
  const second = parts.length > 2 && /^(co|com|ac|org|gov|edu|net)$/.test(parts[parts.length - 2]) ? parts[parts.length - 3] : parts[parts.length - 2];
  return second && !SHARED_DOMAINS.test(second) ? second : "";
}

/** The job in the tracker an email is about: its company in the sender, the domain, the subject or the preview. */
export function jobFor(row: MailRow, jobs: ScanJob[]) {
  const text = plain(`${row.fromName} ${row.subject} ${row.snippet}`);
  const domain = domainName(row.fromEmail);
  let best: { job: ScanJob; score: number } | null = null;
  for (const job of jobs) {
    const words = companyWords(job.company);
    if (!words) continue;
    const compact = words.replace(/ /g, "");
    const inText = text.includes(` ${words} `);
    const inDomain = Boolean(domain) && (domain === compact || (compact.length >= 4 && domain.startsWith(compact)) || (domain.length >= 4 && compact.startsWith(domain)));
    if (!inText && !inDomain) continue;
    // Longer names are surer; a job whose title is in the email too wins between two at one company.
    const titleWords = companyWords(job.title);
    const score = words.length + (inDomain ? 20 : 0) + (titleWords && text.includes(` ${titleWords} `) ? 50 : 0) + Date.parse(job.createdAt) / 1e13;
    if (!best || score > best.score) best = { job, score };
  }
  return best?.job ?? null;
}

/** "Thank you for applying to Notion!" → "Notion"; "Stripe Recruiting" → "Stripe". Blank when it can't tell. */
export function companyFromEmail(row: MailRow) {
  // Handshake and job boards: "LA Pension Planners and others sent you 2 new messages" → "LA Pension Planners".
  const messaged = /^(.{2,60}?)(?: and (?:\d+ )?others?)? (?:sent you|messaged you)\b/i.exec(row.subject);
  if (messaged?.[1]) return messaged[1].trim();
  const said = /\b(?:applying|application|applied|interest|interviewing) (?:to|at|with|for|in) (?:the )?(?:[\w ,&'-]{2,60}? (?:position|role|job) at )?([A-Z][\w&.'’-]*(?: [A-Z&][\w&.'’-]*){0,3})/.exec(`${row.subject} ${row.snippet}`);
  if (said?.[1] && !/^(the|our|this|your|a|an)$/i.test(said[1])) return said[1].replace(/[.,!]+$/, "");
  const name = row.fromName.replace(/\b(recruiting|recruitment|careers?|talent( acquisition)?|team|hiring|hr|jobs|people|no-?reply|notifications?|via \w+|at \w+)\b/gi, " ").replace(/[|·:-]+/g, " ").replace(/\s+/g, " ").trim();
  if (name && name.split(" ").length <= 4 && !/@/.test(name) && !SHARED_DOMAINS.test(name.toLowerCase().replace(/\s+/g, ""))) return name;
  const domain = domainName(row.fromEmail);
  return domain ? domain.replace(/^./, (letter) => letter.toUpperCase()) : "";
}

// ── "Not a job": what the student taught it ─────────────────────────────────────────────────────────────────────

const STOP = new Set("the and for you your our with from this that have has are was were will would can could about into than then them they their there here what when where which who how all any but not get got just more most some such only own same very out off over under again also been being both each few its it’s it's per via let lets one two new now see use using com www http https".split(" "));
/** The words an email is made of, for comparing it to ones marked "Not a job". */
export function wordsOf(subject: string, snippet = "") {
  return [...new Set(plain(`${subject} ${snippet}`).split(" ").filter((word) => word.length >= 3 && !STOP.has(word) && !/^\d+$/.test(word)))].slice(0, 40);
}
/** A subject with its numbers and "Re:" taken off, so this week's newsletter matches last week's. */
const subjectKey = (subject: string) => plain(subject).replace(/ (re|fw|fwd) /g, " ").replace(/\d+/g, " ").replace(/\s+/g, " ").trim();

/** What to remember when the student says an email isn't about a job. */
export function notJobFrom(row: Pick<MailRow, "fromEmail" | "subject" | "snippet">, at = Date.now()): NotJob {
  return { from: (row.fromEmail ?? "").toLowerCase(), subject: subjectKey(row.subject), words: wordsOf(row.subject, row.snippet), at };
}

/**
 * Whether the student has said this email, or one like it, isn't about a job:
 *  - the same sender, unless it's a hiring system or job board everyone's mail comes from (a no-reply at
 *    Greenhouse sends real news too), or someone the student emailed (only that exact person counts there);
 *  - two or more from the same company domain;
 *  - the same subject, numbers aside;
 *  - most of the same words.
 */
export function learnedNotJob(row: Pick<MailRow, "fromEmail" | "subject" | "snippet">, learned: NotJob[] | undefined, options: { contact?: boolean } = {}) {
  if (!learned?.length) return false;
  const from = (row.fromEmail ?? "").toLowerCase();
  const host = hostOf(from);
  const shared = !domainName(from) || ATS.test(host) || JOB_BOARD.test(host);
  if (from && learned.some((rule) => rule.from === from) && (!shared || options.contact)) return true;
  if (options.contact) return false;
  if (!shared && host && learned.filter((rule) => hostOf(rule.from) === host).length >= 2) return true;
  const key = subjectKey(row.subject);
  if (key.length >= 8 && learned.some((rule) => rule.subject === key)) return true;
  const words = wordsOf(row.subject, row.snippet);
  if (words.length < 4) return false;
  const mine = new Set(words);
  return learned.some((rule) => {
    if (rule.words.length < 4) return false;
    const both = rule.words.filter((word) => mine.has(word)).length;
    return both / (mine.size + rule.words.length - both) >= 0.6;
  });
}

// ── Sorting ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** How sure it is that an email is about a job, and not a receipt, an alert or a friend saying "let me know". */
function aboutAJob(row: MailRow, words: string, matched: boolean) {
  const host = hostOf(row.fromEmail);
  const strong = STRONG.test(words);
  // School mail (clubs, classes, the career center's digests) isn't an answer to an application, unless it's from
  // a job in the tracker; someone the student emailed is let through before this.
  if (/\.edu$/.test(host) && !matched) return false;
  if (NOISE.test(words) && !strong) return false;
  if ((JOB_BOARD.test(host) || /(^|\.)(joinhandshake|handshake)\.com$/.test(host)) && !strong && !/\b(messaged you|sent you (a|\d+|two|three) (new )?messages?|new messages? from|unread messages?|interview)\b/.test(words)) return false;
  if (strong || ATS.test(host)) return true;
  const sender = plain(`${row.fromName} ${row.fromEmail.split("@")[0] ?? ""}`);
  if (RECRUITER.test(sender)) return true;
  return JOBISH.test(words) || (matched && /\b(team|manager|director|founder|ceo)\b/.test(sender));
}

/**
 * Sorts the emails into to-dos, newest first, leaving out what's already true in the tracker (a job already marked
 * Rejected, someone already marked as having replied), what isn't about a job, and what the student said isn't.
 * Several emails from one person, about one job, or from one company not in Unnepo are one to-do: the newest says
 * what it is, and `count` says how many there were.
 */
export function sortInbox(rows: MailRow[], jobs: ScanJob[], learned: NotJob[] = []): InboxItem[] {
  return sortInboxCounted(rows, jobs, learned).items;
}
/** `sortInbox`, with how many emails were left out because the student said ones like them aren't about a job. */
export function sortInboxCounted(rows: MailRow[], jobs: ScanJob[], learned: NotJob[] = []): { items: InboxItem[]; skipped: number } {
  const contacts = new Map<string, { job: ScanJob; contact: ScanJob["contacts"][number] }>();
  for (const job of jobs) for (const contact of job.contacts) if (contact.email) contacts.set(contact.email.toLowerCase(), { job, contact });
  const seen = new Set<string>();
  const items: InboxItem[] = [];
  let skipped = 0;
  for (const row of [...rows].sort((a, b) => b.at - a.at)) {
    if (!row.id || seen.has(row.id)) continue;
    seen.add(row.id);
    const words = plain(`${row.subject} ${row.snippet}`);
    const person = contacts.get(row.fromEmail.toLowerCase());
    if (learnedNotJob(row, learned, { contact: Boolean(person) })) { skipped += 1; continue; }
    const job = person?.job ?? jobFor(row, jobs);
    if (!person && !aboutAJob(row, words, Boolean(job))) continue;
    // A "thanks for applying" that mentions what happens next ("next steps: we'll review it") is still only a
    // confirmation: nothing for the student to do.
    const confirmation = CONFIRMED.test(words);
    const kind: InboxKind | null = person ? "reply"
      : OFFER.test(words) ? "offer"
      : WITHDRAWN.test(words) ? "withdrawn"
      : REJECTED.test(words) ? "rejected"
      : ASSESSMENT.test(words) ? "assessment"
      : INTERVIEW.test(words) && !confirmation ? "interview"
      : FOLLOW_UP.test(words) && !confirmation ? "followup"
      : null;
    if (!kind) continue;
    // Already true in the tracker: nothing to do.
    const stage = job?.stage ?? "";
    if (kind === "reply" && person && person.contact.outreachStatus === "replied") continue;
    if ((kind === "rejected" || kind === "withdrawn") && stage === "rejected") continue;
    if (kind === "offer" && stage === "offer") continue;
    if (kind === "interview" && ["interviewing", "offer", "rejected"].includes(stage)) continue;
    if (kind === "assessment" && ["assessment", "interviewing", "offer", "rejected"].includes(stage)) continue;
    if (kind === "followup" && stage === "rejected") continue;
    const company = job?.company || companyFromEmail(row) || row.fromName;
    if (!company) continue;
    items.push({
      key: row.id, kind, company, jobTitle: job?.title ?? "", applicationId: job?.id ?? "", contactId: person?.contact.id ?? "", contactName: person?.contact.name ?? "",
      fromName: row.fromName, fromEmail: row.fromEmail.toLowerCase(), subject: row.subject, snippet: row.snippet, at: row.at, url: row.url, count: 1,
      urgent: kind !== "rejected" && kind !== "withdrawn" && URGENT.test(words) ? true : undefined,
    });
  }
  // One to-do per person, job or company: the newest email is the one shown (they're already newest first).
  const groups = new Map<string, InboxItem>();
  for (const item of items) {
    const key = item.kind === "reply" ? `p:${item.contactId}` : item.applicationId ? `j:${item.applicationId}` : `n:${companyWords(item.company) || item.company.toLowerCase()}`;
    const first = groups.get(key);
    if (first) first.count += 1;
    else groups.set(key, { ...item, key });
  }
  return { items: [...groups.values()], skipped };
}

/**
 * The Gmail searches a scan runs, in the inbox from the last 60 days. Each is narrow on purpose: Gmail shows 50 at
 * a time, and one broad search fills them with campus digests, receipts and sign-in codes, so the job emails
 * further back are never read. So: job words in the subject, emails from hiring systems, phrases only an answer to
 * an application uses, and anything from the people the student emailed. No "in:chats": with Google Chat on, Gmail
 * opens a search that names chats on its Conversations tab, which shows no emails.
 */
export function gmailSearches(contactEmails: string[]) {
  const recent = "in:inbox newer_than:60d";
  const noAds = "-category:promotions -category:social";
  const subjects = 'subject:(application OR applying OR applied OR interview OR interviewing OR candidacy OR "next steps" OR offer OR "follow up" OR "following up" OR "checking in" OR assessment OR availability OR withdrawn OR "your interest" OR recruiter OR "sorry to see you go")';
  const systems = "from:(greenhouse.io OR greenhouse-mail.io OR lever.co OR ashbyhq.com OR myworkday.com OR workday.com OR icims.com OR smartrecruiters.com OR workablemail.com OR workable.com OR jobvite.com OR bamboohr.com OR hirevue.com OR codesignal.com OR hackerrank.com OR codility.com OR joinhandshake.com OR successfactors.com OR taleo.net OR rippling.com OR recruitee.com OR teamtailor.com OR breezy.hr OR jazzhr.com OR applytojob.com OR paylocity.com OR ultipro.com OR oraclecloud.com OR gem.com OR goodtime.io)";
  const phrases = '("your application" OR "other candidates" OR "regret to inform" OR "not moving forward" OR "move forward with" OR "phone screen" OR "your availability" OR "invite you to interview" OR "schedule an interview" OR "schedule a call" OR "coding challenge" OR "online assessment" OR "offer letter" OR "position has been filled" OR "no longer accepting" OR "sorry to see you go" OR "sent you a message")';
  const searches = [`${recent} ${noAds} ${subjects}`, `${recent} ${systems}`, `${recent} ${noAds} ${phrases}`];
  const emails = [...new Set(contactEmails.map((email) => email.toLowerCase()).filter((email) => /^[^\s@()"]+@[^\s@()"]+\.[a-z]{2,}$/.test(email)))].slice(0, 40);
  if (emails.length) searches.push(`in:inbox newer_than:120d from:(${emails.join(" OR ")})`);
  return searches;
}
