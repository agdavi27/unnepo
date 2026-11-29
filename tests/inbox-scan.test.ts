import { describe, expect, it } from "vitest";
import { companyFromEmail, domainName, gmailSearches, jobFor, learnedNotJob, notJobFrom, sortInbox, sortInboxCounted, type MailRow, type ScanJob } from "@/lib/apply/inbox-scan";

const job = (id: string, title: string, company: string, extra: Partial<ScanJob> = {}): ScanJob => ({ id, title, company, stage: "submitted", createdAt: "2026-11-01T12:00:00Z", contacts: [], ...extra });
let n = 0;
const mail = (fromName: string, fromEmail: string, subject: string, snippet = "", at = Date.parse("2026-11-10T12:00:00Z")): MailRow => ({ id: `t${n++}`, fromName, fromEmail, subject, snippet, at, url: "https://mail.google.com/mail/u/0/#inbox/x" });

const jobs = [
  job("a", "E Commerce Associate", "AIR Control Concepts", { contacts: [{ id: "c1", name: "Robert Berning", email: "rberning@aircontrolconcepts.com", outreachStatus: "emailed" }] }),
  job("b", "Software Engineer Intern", "Stripe, Inc."),
  job("c", "Product Analyst", "Ramp", { stage: "rejected" }),
];

describe("Scan my email", () => {
  it("finds the job an email is about", () => {
    expect(jobFor(mail("Stripe Recruiting", "no-reply@greenhouse.io", "Thanks for applying"), jobs)?.id).toBe("b");
    expect(jobFor(mail("Careers", "jobs@stripe.com", "Your application"), jobs)?.id).toBe("b");
    expect(jobFor(mail("Workday", "noreply@myworkday.com", "Your application to AIR Control Concepts"), jobs)?.id).toBe("a");
    expect(jobFor(mail("Notion", "team@makenotion.com", "Hello"), jobs)).toBeNull();
    expect(domainName("x@careers.stripe.com")).toBe("stripe");
    expect(domainName("x@greenhouse.io")).toBe("");
  });

  it("sorts emails into to-dos", () => {
    const items = sortInbox([
      mail("Robert Berning", "RBerning@aircontrolconcepts.com", "Re: E Commerce Associate", "Thanks for reaching out, are you free Thursday?"),
      mail("Stripe Recruiting", "no-reply@greenhouse.io", "Stripe: next steps", "We'd like to invite you to a phone screen. Share your availability."),
      mail("Ramp", "careers@ramp.com", "Your application", "Unfortunately we've decided to move forward with other candidates."),
      mail("Notion Recruiting", "no-reply@ashbyhq.com", "Thank you for applying to Notion!", "We received your application for Data Science Intern."),
      mail("Weekly digest", "news@medium.com", "Top stories", "Nothing about jobs"),
    ], jobs);
    const by = Object.fromEntries(items.map((item) => [item.kind, item]));
    expect(by.reply?.contactId).toBe("c1");
    expect(by.reply?.applicationId).toBe("a");
    expect(by.interview?.applicationId).toBe("b");
    // Ramp is already Rejected, and a plain "thanks for applying" asks nothing: neither is a to-do.
    expect(by.rejected).toBeUndefined();
    expect(items).toHaveLength(2);
  });

  it("finds any next step or follow-up, at companies in Unnepo or not", () => {
    const [check] = sortInbox([mail("Stripe", "jobs@stripe.com", "Checking in", "Are you still interested in the role?")], jobs);
    expect(check?.kind).toBe("followup");
    expect(check?.applicationId).toBe("b");
    const [form] = sortInbox([mail("Figma Recruiting", "no-reply@lever.co", "Action required: complete your application", "Please complete the questionnaire for the Design Intern role.")], jobs);
    expect(form?.kind).toBe("followup");
    expect(form?.company).toBe("Figma");
    expect(form?.applicationId).toBe("");
    const [screen] = sortInbox([mail("Linear", "no-reply@ashbyhq.com", "Next steps for the Engineer role", "We'd like to invite you to a phone screen.")], jobs);
    expect(screen?.kind).toBe("interview");
    expect(screen?.company).toBe("Linear");
    // Not about a job: left out.
    expect(sortInbox([mail("Mom", "mom@gmail.com", "Following up", "Let me know about dinner")], jobs)).toHaveLength(0);
    // A confirmation that says what happens next is still only a confirmation.
    expect(sortInbox([mail("Notion", "no-reply@ashbyhq.com", "Thanks for applying", "We received your application. Next steps: our team will review it.")], jobs)).toHaveLength(0);
  });

  it("reads a no and an offer, and skips a confirmation", () => {
    const [no] = sortInbox([mail("Stripe", "jobs@stripe.com", "Update on your application", "We regret to inform you that we will not be moving forward.")], jobs);
    expect(no?.kind).toBe("rejected");
    const [offer] = sortInbox([mail("Stripe", "jobs@stripe.com", "Your offer letter", "We're pleased to offer you the role.")], jobs);
    expect(offer?.kind).toBe("offer");
    expect(sortInbox([mail("Stripe Recruiting", "no-reply@greenhouse.io", "Thank you for applying!", "We've received your application.")], jobs)).toHaveLength(0);
  });

  it("drops an older confirmation once the company has said more", () => {
    const items = sortInbox([
      mail("Stripe", "jobs@stripe.com", "Application received", "Thanks for applying", Date.parse("2026-11-01T12:00:00Z")),
      mail("Stripe", "jobs@stripe.com", "Interview invitation", "We'd like to schedule a call", Date.parse("2026-11-08T12:00:00Z")),
    ], jobs);
    expect(items.map((item) => item.kind)).toEqual(["interview"]);
  });

  it("makes several emails from one person, job or company one to-do", () => {
    const at = (day: number) => Date.parse(`2026-11-${String(day).padStart(2, "0")}T12:00:00Z`);
    const items = sortInbox([
      mail("Robert Berning", "rberning@aircontrolconcepts.com", "Re: E Commerce Associate", "Sounds good", at(9)),
      mail("Robert Berning", "rberning@aircontrolconcepts.com", "Re: Re: E Commerce Associate", "See you Thursday", at(11)),
      mail("Stripe", "jobs@stripe.com", "Interview invitation", "Schedule a call", at(5)),
      mail("Stripe Recruiting", "no-reply@greenhouse.io", "Stripe: your interview", "Your availability", at(7)),
      mail("Linear", "no-reply@ashbyhq.com", "Thanks for applying to Linear", "", at(3)),
      mail("Linear Recruiting", "no-reply@ashbyhq.com", "Thank you for applying to Linear", "", at(4)),
    ], jobs);
    expect(items.map((item) => [item.kind, item.count])).toEqual([["reply", 2], ["interview", 2]]);
    expect(items[0]?.subject).toBe("Re: Re: E Commerce Associate");
    expect(items[0]?.key).toBe("p:c1");
  });

  it("guesses the company of a job that isn't tracked", () => {
    expect(companyFromEmail(mail("Figma Careers", "no-reply@lever.co", "Application received"))).toBe("Figma");
    expect(companyFromEmail(mail("no-reply", "no-reply@ashbyhq.com", "Thanks for your interest in Linear"))).toBe("Linear");
  });

  it("searches Gmail for job emails and replies", () => {
    const [words, systems, phrases, replies] = gmailSearches(["A@x.com", "a@x.com", "bad email"]);
    expect(words).toContain("newer_than:60d");
    expect(systems).toContain("greenhouse.io");
    expect(phrases).toContain('"your application"');
    // The inbox, and never "in:chats": that sends Gmail to its Conversations tab, which shows no emails.
    expect(words.startsWith("in:inbox ")).toBe(true);
    expect(words).toContain('"follow up"');
    // Narrow searches, not one broad one: Gmail shows 50 at a time, and a broad one fills them with digests.
    expect(words).not.toContain(" role");
    expect(words).toContain("-category:promotions");
    expect(words).not.toMatch(/in:chats/);
    expect(replies).toBe("in:inbox newer_than:120d from:(a@x.com)");
    expect(gmailSearches([])).toHaveLength(3);
  });

  it("leaves out what isn't about a job, even from a tracked company", () => {
    const noise = sortInbox([
      mail("Stripe", "billing@stripe.com", "Your receipt from Stripe", "Please review your invoice"),
      mail("LinkedIn", "jobalerts-noreply@linkedin.com", "30+ new jobs for you", "Software Engineer Intern at Stripe and more. Apply now"),
      mail("Indeed", "alert@indeed.com", "Stripe is hiring", "Apply now to Software Engineer roles"),
      mail("Google", "no-reply@accounts.google.com", "Security alert", "New sign in on your account. Please review"),
      mail("Stripe", "news@stripe.com", "Checking in", "Let us know how you like Stripe Billing"),
      mail("Amazon", "orders@amazon.com", "Your order has shipped", "Unfortunately one item is delayed"),
    ], jobs);
    expect(noise).toHaveLength(0);
    // A recruiter at a tracked company counts without the word "application".
    const [nudge] = sortInbox([mail("Jane Doe, Stripe Recruiting", "jane@stripe.com", "Quick question", "Are you free to chat this week?")], jobs);
    expect(nudge?.kind).toBe("followup");
    // A real message on a job board does.
    const [msg] = sortInbox([mail("Handshake", "notifications@joinhandshake.com", "Ramp Talent sent you a message", "Hi! Would love to chat about the Analyst role")], [job("r", "Analyst", "Ramp")]);
    expect(msg?.kind).toBe("followup");
  });

  it("tells a closed job and an assessment apart, and skips a no at a company not in Unnepo", () => {
    const [closed] = sortInbox([mail("Stripe", "no-reply@greenhouse.io", "Update on your application", "The Software Engineer Intern position has been filled.")], jobs);
    expect(closed?.kind).toBe("withdrawn");
    expect(closed?.applicationId).toBe("b");
    const [withdrew] = sortInbox([mail("Stripe", "no-reply@greenhouse.io", "Your application has been withdrawn", "")], jobs);
    expect(withdrew?.kind).toBe("withdrawn");
    const [test] = sortInbox([mail("Stripe", "no-reply@greenhouse.io", "Stripe: next steps", "Please complete the HackerRank coding challenge within 72 hours.")], jobs);
    expect(test?.kind).toBe("assessment");
    expect(test?.urgent).toBe(true);
    // A no at a company not in Unnepo still shows: it says the scan saw it, with nothing to change.
    const [figma] = sortInbox([mail("Figma", "no-reply@lever.co", "Your application", "Unfortunately we won't be moving forward.")], jobs);
    expect(figma?.kind).toBe("rejected");
    expect(figma?.applicationId).toBe("");
    // "If you're picked for an interview" in a confirmation isn't an interview.
    expect(sortInbox([mail("Notion", "no-reply@ashbyhq.com", "Thanks for applying", "We received your application. If selected, we'll reach out to schedule an interview.")], jobs)).toHaveLength(0);
  });

  it("learns from Not a job", () => {
    const club = mail("Mentor Network", "team@mentornet.org", "Mentoring program: next steps", "Please complete your mentee profile to join the internship mentoring program");
    expect(sortInbox([club], jobs)).toHaveLength(1);
    const learned = [notJobFrom(club)];
    // The same sender, the same subject next week, and one that says most of the same things.
    expect(sortInboxCounted([club], jobs, learned)).toEqual({ items: [], skipped: 1 });
    expect(learnedNotJob(mail("Mentors", "hello@other.org", "Re: Mentoring program: next steps 2", ""), learned)).toBe(true);
    expect(learnedNotJob(mail("Other", "x@another.org", "Your mentee profile", "Please complete the mentee profile for the internship mentoring program"), learned)).toBe(true);
    // A hiring system's no-reply isn't blocked as a sender: only that kind of email is.
    const ats = notJobFrom(mail("Stripe", "no-reply@greenhouse.io", "Stripe newsletter for candidates", "Our events this month"));
    expect(learnedNotJob(mail("Stripe", "no-reply@greenhouse.io", "Interview invitation", "Pick a time for your interview"), [ats])).toBe(false);
    // Someone the student emailed: only that exact person, never anything like them.
    const items = sortInbox([mail("Robert Berning", "rberning@aircontrolconcepts.com", "Re: E Commerce Associate", "Thanks for reaching out")], jobs, [notJobFrom(mail("X", "x@y.com", "Re: E Commerce Associate", "Thanks for reaching out"))]);
    expect(items[0]?.kind).toBe("reply");
  });

  it("reads what a real inbox says", () => {
    const items = sortInbox([
      mail("Spectrum Careers", "notifications@talent.icims.com", "Spectrum Careers: Drew, Sorry to See You Go", "If you applied to other jobs at Spectrum and want to view your application status, please click here"),
      mail("Handshake", "handshake@notifications.joinhandshake.com", "LA Pension Planners and others sent you 2 new messages", "2 unread messages since last Thursday. 2 employers"),
      mail("Handshake", "handshake@notifications.joinhandshake.com", "New Marketing Intern at Runway Services", "New job match. A new role at Runway Services matches your preferences."),
      mail("Handshake", "x@mail.joinhandshake.com", "City Year Jobs - Apply Now", "This email was sent on behalf of the college. Dear Seniors"),
      mail("Workday", "x@otp.workday.com", "Verify your candidate account", "Click this link to confirm your email address and complete setup for your candidate account"),
      mail("kendallgroup", "kendallgroup@myworkday.com", "Application Received for Marketing Intern", "We are currently processing your application and will be in contact with you in due course."),
      mail("ColbyNow", "now@school.edu", "Daily news", "Please submit your application (including CV) to the professor by Friday"),
    ], [job("s", "Sales Intern", "Spectrum")]);
    expect(items.map((item) => [item.kind, item.company])).toEqual([["withdrawn", "Spectrum"], ["followup", "LA Pension Planners"]]);
  });
});
