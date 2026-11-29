// A stand-in for the Chrome extension APIs, so the real side panel (extension/dist/sidepanel) can be drawn in a plain
// page with made-up data for the Chrome Web Store screenshots. Loaded before panel.js by panel.html.
// ?scene= picks what the panel shows; ?theme=dark draws it dark.
(() => {
  const params = new URLSearchParams(location.search);
  const scene = params.get("scene") || "home";
  // ?theme=unset: a fresh install, with no theme saved anywhere.
  const themeName = params.get("theme") === "unset" ? undefined : params.get("theme") === "dark" ? "dark" : "light";
  const now = new Date();
  const daysAgo = (n, hour = 11) => { const d = new Date(now); d.setDate(d.getDate() - n); d.setHours(hour, 12, 0, 0); return d.toISOString(); };

  // About 29 jobs over the last 10 weeks, more lately, so the week graph fills in toward today.
  const companies = [
    ["Business Analyst", "Harbor Labs"], ["Data Analyst Intern", "Northwind"], ["Product Analyst Intern", "Lumen Health"],
    ["Strategy Intern", "Bluepeak"], ["Marketing Analytics Intern", "Fieldstone"], ["Software Engineer Intern", "Arcadia"],
    ["Finance Intern", "Copperline"], ["Operations Analyst", "Tidewater"], ["Growth Intern", "Kitebird"],
    ["Research Assistant", "Oakridge"], ["Consulting Analyst", "Meridian Group"], ["Product Intern", "Stackwise"],
    ["Data Analyst", "Pinecrest"], ["Associate Product Manager", "Brightwave"], ["Analytics Intern", "Quarry"],
    ["Investment Banking Intern", "Granite & Co"], ["UX Research Intern", "Loom & Lark"], ["Business Ops Intern", "Sunfield"],
    ["Data Engineer Intern", "Velo"], ["Policy Intern", "Civic Works"], ["Supply Chain Intern", "Ridgeway"],
    ["Sales Analyst", "Bramble"], ["Marketing Intern", "Openfield"], ["Quant Research Intern", "Halcyon"],
    ["Customer Insights Intern", "Maple & Main"], ["Product Ops Intern", "Lattice Point"], ["Risk Analyst Intern", "Summit Bank"],
    ["Corporate Finance Intern", "Evergreen"], ["Analytics Engineer Intern", "Glasswing"],
  ];
  const ages = [0, 1, 2, 4, 6, 7, 8, 9, 10, 12, 14, 15, 16, 18, 21, 22, 23, 25, 28, 29, 30, 33, 35, 37, 40, 44, 47, 50, 55];
  const contact = (job, i, status) => ({
    id: `c${job}-${i}`, name: ["Maya Chen", "Jordan Ellis", "Priya Raman", "Sam Okafor"][i % 4], title: ["Senior Data Analyst · Class of '21", "University Recruiter", "Analytics Manager", "Data Scientist"][i % 4],
    role: ["alumni", "recruiter", "department", "poster"][i % 4], email: `${["mchen", "jellis", "praman", "sokafor"][i % 4]}@northwind.example`, emailSource: "apollo",
    relevance: ["Went to your school and works on the team you applied to", "Hires interns for this team", "Leads the team you would join", "On the team"][i % 4], linkedinUrl: null, outreachStatus: status, emailSubject: null, emailBody: null,
  });
  const jobs = companies.map(([title, company], index) => {
    const at = daysAgo(ages[index], 10 + (index % 7));
    const stage = index === 2 ? "interviewing" : index === 5 ? "follow_up" : null;
    const emailed = index === 2 || index === 5 || index === 8;
    return {
      id: `j${index}`, title, company, status: "submitted", location: "Boston, MA", department: null,
      createdAt: at, submittedAt: at, updatedAt: at, url: "https://example.com/job",
      companyMissing: false, titleMissing: false, contactsStatus: emailed || index === 1 ? "done" : "idle", contactsMessage: "",
      confirmation: { confidence: "confirmed" }, postedRecruiter: null,
      fillReport: { outcome: stage, peopleReveals: 0, ...(emailed ? { reachedOut: { count: 1, at }, lastEmailAt: daysAgo(ages[index] + 0) } : {}) },
      hidden: [], contacts: index === 1 ? [0, 1, 2].map((i) => contact(index, i, "not_contacted")) : emailed ? [contact(index, 0, index === 2 ? "replied" : "emailed"), contact(index, 1, "not_contacted")] : [],
    };
  });
  const appliedAt = jobs.map((job) => job.submittedAt);

  const state = {
    connected: true,
    me: {
      user: { name: "Alex Rivera", email: "alex@example.edu" }, credits: 0, unlimitedCredits: true, plan: "pro", effectivePlan: "pro",
      profileReady: true, completeness: 100, goal: { weekly: 5, daily: 1, appliedAt },
      resume: { fileName: "Alex_Rivera_Resume.pdf", uploadedAt: daysAgo(40), file: true }, resumes: [], spider: { skin: "classic" }, theme: themeName,
      usage: { free: false, unlimited: true, credits: null, letters: { used: 2, limit: 0, left: 0, note: "", badge: "Unlimited" }, answers: { used: 4, limit: 0, left: 0, note: "", badge: "Unlimited" }, autofills: { used: 0, limit: 0, left: 0, note: "", badge: "Unlimited" }, emails: { used: 1, limit: 0, left: 0, note: "", badge: "Unlimited" }, resumes: { used: 1, limit: 0, left: 0, note: "", badge: "Unlimited" }, people: { left: 99, note: "", badge: "Unlimited" } },
    },
    page: { site: "Greenhouse", title: "Data Analyst Intern", company: "Northwind", fields: 14, posting: false, account: null, mentionsCv: false },
    tab: { id: 7, url: "https://boards.greenhouse.io/northwind/jobs/1", title: "Data Analyst Intern" },
    job: null, autoSubmit: false, apiBase: "https://www.unnepo.com", applying: null, maybe: [], boardList: null,
  };
  const tracker = { jobs, weeklyGoal: 5, gone: [], free: false, peopleNote: "", peopleBadge: "Unlimited", peopleLeft: null, unlocksPerDay: null, peopleCount: null, emailsLeft: null };
  // Today's boss, most of the way down: 3 applications, a tailored resume and an email.
  const game = { counts: { apply: 3, tailor: 1, email: 1, follow: 0 }, settings: { on: true, home: true, panel: true, target: "normal" } };
  const friends = {
    friends: [
      { id: "f1", name: "Jamie Park", applied: 7, stats: { applied: 7, emails: 3, followUps: 1, letters: 2, replies: 1, interviews: 0 }, points: 140 },
      { id: "f2", name: "Riley Brooks", applied: 4, stats: { applied: 4, emails: 2, followUps: 0, letters: 1, replies: 0, interviews: 0 }, points: 95 },
    ],
    incoming: [], outgoing: [], me: { stats: { applied: 5, emails: 1, followUps: 0, letters: 2, replies: 0, interviews: 1 }, points: 110 }, points: { applied: 10, emails: 30, followUps: 15, letters: 5, replies: 20, interviews: 50 },
  };

  if (scene === "answers") {
    state.applying = {
      url: state.tab.url, uploaded: [], resumeBox: false, questionsOnly: true,
      questions: [
        { id: "q1", label: "Why do you want to work at Northwind?", required: true, answered: false },
        { id: "q2", label: "Describe a project where you used data to make a decision.", required: false, answered: false },
      ],
      answers: {
        q1: { put: true, text: "Northwind's analytics team works on the same pricing questions I studied in my econometrics seminar, where I modeled how small fee changes shifted demand across 40 regional stores." },
        q2: { put: true, text: "For my school's Data Club I built a dashboard from three years of dining hall swipes. It showed the busiest hour was 12:10, and the hall moved a staff shift to cover it." },
      },
    };
  }
  // The game: today's boss open, with what earned the XP so far.
  if (scene === "game") game.counts = { apply: 3, tailor: 1, email: 1, follow: 0 };

  const storage = { theme: themeName, walkthroughSeen: true, followUps: {}, reminderMarks: {}, openedEmails: {}, mailer: "gmail", autoDetect: true, bossUi: scene === "game" ? { open: true, min: false } : { open: false, min: true } };
  const replies = {
    state: () => state,
    tracker: () => ({ ok: true, tracker }),
    "detected-list": () => ({ ok: true, list: [] }),
    game: () => ({ ok: true, ...game }),
    friends: () => ({ ok: true, ...friends }),
  };
  const noop = () => undefined;
  const event = () => ({ addListener: noop, removeListener: noop, hasListener: () => false });
  const pick = (keys) => {
    if (keys == null) return { ...storage };
    if (typeof keys === "string") return { [keys]: storage[keys] };
    if (Array.isArray(keys)) return Object.fromEntries(keys.map((key) => [key, storage[key]]));
    return Object.fromEntries(Object.entries(keys).map(([key, fallback]) => [key, storage[key] ?? fallback]));
  };
  const area = { get: async (keys) => pick(keys), set: async (values) => { Object.assign(storage, values); }, remove: async () => undefined };
  window.__scene = scene;
  // Taps through the panel to the scene's page once it has drawn.
  const steps = {
    tools: ['[data-tab="tools"]'],
    answers: ['[data-tab="tools"]', '[data-popup="answer"]', '[data-answer-mode="all"]'],
    people: ['[data-tab="home"]', '.job-row[data-open-job="j1"]'],
    game: [],
    home: [],
  }[scene] ?? [];
  const tap = (index) => {
    if (index >= steps.length) return void (window.__ready = true);
    const target = document.querySelector(steps[index]);
    if (!target) return void setTimeout(() => tap(index), 150);
    target.click();
    setTimeout(() => tap(index + 1), 400);
  };
  addEventListener("load", () => setTimeout(() => tap(0), 700));
  window.chrome = {
    runtime: {
      sendMessage: async (message) => { const reply = replies[message?.type]; return reply ? JSON.parse(JSON.stringify(reply(message))) : { ok: true }; },
      connect: () => ({ onDisconnect: event(), onMessage: event(), postMessage: noop, disconnect: noop }),
      getManifest: () => ({ version: "1.231", version_name: "1.231" }),
      getURL: (p) => p, onMessage: event(), id: "store-shots",
    },
    storage: { local: area, session: area, sync: area, onChanged: event() },
    tabs: { create: async () => undefined, sendMessage: async () => undefined, onUpdated: event(), query: async () => [] },
    windows: { getCurrent: async () => ({ id: 1 }) },
    scripting: { executeScript: async () => [] },
    sidePanel: { open: async () => undefined },
  };
})();
