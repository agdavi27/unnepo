/** What Unnepo does, one card per feature. Shown on the home page and on /get/features. */
const FEATURES: Array<{ icon: string; title: string; body: string; tag?: string }> = [
  { icon: "⚡", title: "One-click autofill", body: "Fills applications from your resume on Workday, Greenhouse, Lever and more. You press Submit.", tag: "Free, unlimited" },
  { icon: "📎", title: "Resume and portfolio attached", body: "The right files go in the right boxes in one click, no hunting through Downloads." },
  { icon: "✍️", title: "A cover letter for each job", body: "Short and specific, written from your real experience. It never makes anything up." },
  { icon: "💬", title: "Answers to the written questions", body: "\"Why do you want to work here?\" drafted from the job and your resume, ready to edit." },
  { icon: "👋", title: "People to follow up with", body: "An alum from your school, the recruiter and someone on the team, with a short note drafted for each." },
  { icon: "📋", title: "Every job in one tracker", body: "Each application is logged the moment you submit it, with a reminder to follow up.", tag: "Free, unlimited" },
];

export function FeatureGrid() {
  return (
    <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
      {FEATURES.map((feature) => (
        <li key={feature.title} className="flex flex-col gap-2.5 rounded-xl border border-[#26262C] bg-[#0C0C0E] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <span aria-hidden className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#3D8BFF]/[0.12] text-xl">{feature.icon}</span>
            {feature.tag && <span className="rounded-full border border-[#4ADE80]/30 px-2.5 py-1 text-[11px] font-semibold text-[#4ADE80]">{feature.tag}</span>}
          </div>
          <h3 className="m-0 mt-1 text-[18px] font-semibold tracking-[-0.3px]">{feature.title}</h3>
          <p className="m-0 text-[15px] leading-relaxed text-[#B4B4BC]">{feature.body}</p>
        </li>
      ))}
    </ul>
  );
}
