import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { KortexaMark } from "../components/brand/KortexaMark";
import { SignInCard } from "../components/AuthScreen";
import { CursorLight } from "../components/agent/CursorLight";
import { useTypewriter } from "../components/agent/typewriter";
import { ThemePicker } from "../components/ui/Glass";
import { prefersStillness } from "../components/ui/glassMotion";
import { PricingSection } from "../billing/Pricing";
import { chapters, HeroComposer, Reveal, TokenStream, useScrollFlow, Words, type Phrase, type StreamHandle } from "./landingFlow";
import { Stage3D } from "./landing3d";
import "./landing.css";
import "./landing-flow.css";

const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: prefersStillness() ? "auto" : "smooth", block: "start" });
const goSignIn = () => {
  document.getElementById("lp-signin")?.scrollIntoView({ behavior: prefersStillness() ? "auto" : "smooth", block: "center" });
  window.setTimeout(() => (document.querySelector("#lp-signin button") as HTMLButtonElement | null)?.focus({ preventScroll: true }), 350);
};

const phrases: Phrase[] = [
  { word: "solve maths for free", prompt: "∫ x² dx from 0 to 3", reply: "The answer is 9. Solved on the edge, so no AI tokens were used.", cost: "0 tokens", zero: true },
  { word: "plan your exams", prompt: "Plan my week around 3 exams", reply: "Mon and Tue: DBMS. Wed: OS. Thu: networks. Friday is a revision slot, in 25-minute blocks.", cost: "≈ 600 tokens" },
  { word: "fix your code", prompt: "Fix the error in my C code", reply: "Line 12: the pointer is never freed. I have a patch ready for you to review.", cost: "≈ 900 tokens" },
  { word: "research with sources", prompt: "Compare SQL and NoSQL", reply: "SQL suits related data and transactions; NoSQL suits changing shapes and fast reads. Sources are listed below.", cost: "≈ 1.5k tokens" },
  { word: "make your decks", prompt: "Make a deck on photosynthesis", reply: "Five slides: why plants make food, light reactions, the Calvin cycle, limits, and a quick quiz.", cost: "≈ 1.4k tokens" },
  { word: "remember everything", prompt: "Continue where I left off", reply: "Your OS notes from yesterday are open, and your unsent draft is still in the box.", cost: "included" },
];

type Feature = { id: string; name: string; line: string; cost: string; zero?: boolean; prompt: string; answer: string[]; chips: string[] };
const features: Feature[] = [
  { id: "free", name: "Free toolkit", line: "Attendance, CGPA, maths, bills and conversions run instantly, on the edge.", cost: "0 tokens", zero: true,
    prompt: "I'm at 42 of 50 classes. How many can I skip and stay above 75%?",
    answer: ["You can miss up to 6 more classes.", "42 ÷ 56 = 75%. A seventh miss takes you under the line.", "Checked with the attendance tool, no AI model used."], chips: ["Attendance", "CGPA", "Maths", "Split bills", "Expenses"] },
  { id: "study", name: "Study", line: "Flashcards with spaced repetition, viva sheets, exam sniper, lab records and study plans.", cost: "≈ 600 tokens",
    prompt: "Make 5 viva questions on DBMS normalisation",
    answer: ["1. What problem does normalisation solve?", "2. State the difference between 2NF and 3NF.", "3. When would you denormalise on purpose?", "Turn any answer into flashcards in one tap."], chips: ["Flashcards", "Viva", "Exam sniper", "Lab records", "Study planner"] },
  { id: "code", name: "Code and Studio", line: "Explain errors, write code, and let the Studio agent patch your project with changes you approve one by one.", cost: "≈ 900 tokens",
    prompt: "Fix the segmentation fault in my linked list insert",
    answer: ["The new node's next pointer is never set.", "− node->next;", "+ node->next = head;", "Accept or revert each change separately."], chips: ["Error debugger", "Studio", "SQL sandbox", "DSA visualiser"] },
  { id: "research", name: "Research", line: "Answers that cite where they came from, with the sources listed under them.", cost: "≈ 1.5k tokens",
    prompt: "Compare SQL and NoSQL for a college project",
    answer: ["Use SQL when your data has clear relations and you need transactions.", "Use NoSQL when the shape changes often or you need to scale reads.", "Sources: the links appear under the answer."], chips: ["Web search", "Citations", "Summaries"] },
  { id: "create", name: "Create", line: "Slide decks, documents, images and explainer videos from one sentence.", cost: "from ≈ 1.4k tokens",
    prompt: "Make a 5-slide deck on photosynthesis",
    answer: ["1. Why plants make food", "2. The light reactions", "3. The Calvin cycle", "4. What limits the rate", "5. Quick quiz"], chips: ["Decks", "Docs", "Images", "Video", "Stock images"] },
  { id: "connect", name: "Connectors", line: "Draft emails, WhatsApp messages and calendar events. You press send, Kortexa never does.", cost: "≈ 400 tokens",
    prompt: "Draft an email asking my professor for a two-day extension",
    answer: ["Subject: Request for a two-day extension", "Dear Professor, I am writing to ask for…", "Draft ready. Review it, then press send yourself."], chips: ["Gmail drafts", "Calendar", "WhatsApp drafts", "PDF tools"] },
  { id: "memory", name: "Memory and sync", line: "Chats and settings follow you across devices. Unsent drafts are kept per chat.", cost: "included",
    prompt: "Continue where I left off on the OS notes",
    answer: ["Opening your session from yesterday.", "Your draft is still in the box."], chips: ["Cross-device sync", "Drafts", "Session history"] },
  { id: "keys", name: "Your own key", line: "Bring a provider key for unlimited use. Test it before you save it.", cost: "your provider's rate",
    prompt: "Switch to my own API key",
    answer: ["Choose a provider and paste the key.", "Test key checks it without storing it.", "Requests now go to your provider."], chips: ["Google", "Groq", "Mistral", "OpenRouter", "Anthropic"] },
];

const tools: [string, string][] = [
  ["Attendance", "free"], ["CGPA", "free"], ["Maths", "free"], ["Split bills", "free"], ["Expenses", "free"],
  ["Flashcards", "study"], ["Viva", "study"], ["Exam sniper", "study"], ["Lab records", "study"], ["Study planner", "study"], ["Pomodoro", "study"], ["Habits", "study"],
  ["Code fixes", "code"], ["Studio", "code"], ["SQL sandbox", "code"], ["DSA visualiser", "code"],
  ["Web search", "research"], ["Citations", "research"],
  ["Decks", "create"], ["Docs", "create"], ["Images", "create"], ["Explainer video", "create"],
  ["Gmail drafts", "connect"], ["Calendar", "connect"], ["WhatsApp drafts", "connect"], ["PDF tools", "connect"],
];

function WordFlow({ index, onPick, onHold }: { index: number; onPick: (i: number) => void; onHold: (hold: boolean) => void }) {
  return <span className="lp-flow" onPointerEnter={() => onHold(true)} onPointerLeave={() => onHold(false)} onFocus={() => onHold(true)} onBlur={() => onHold(false)}>
    <span className="lp-flow-words" aria-live="off">
      {phrases.map((phrase, i) => <em key={phrase.word} data-active={i === index || undefined} aria-hidden={i !== index}>{phrase.word}</em>)}
    </span>
    <span className="lp-flow-dots" role="group" aria-label="Pick what Kortexa can do">
      {phrases.map((phrase, i) => <button key={phrase.word} type="button" aria-label={phrase.word} aria-pressed={i === index} onClick={() => onPick(i)} />)}
    </span>
  </span>;
}

function Ribbon({ onPick }: { onPick: (feature: string) => void }) {
  const rows = [tools.slice(0, 13), tools.slice(13)];
  return <div className="lp-ribbon" aria-label="Tools inside Kortexa">
    {rows.map((row, r) => <div key={r} className="lp-ribbon-row" data-reverse={r === 1 || undefined}>
      {[0, 1].map(copy => <ul key={copy} className="lp-ribbon-track" aria-hidden={copy === 1 || undefined}>
        {row.map(([name, feature]) => <li key={name}>
          <button type="button" tabIndex={copy === 1 ? -1 : 0} data-zero={feature === "free" || undefined} onClick={() => onPick(feature)}>{name}</button>
        </li>)}
      </ul>)}
    </div>)}
  </div>;
}

function Demo({ feature }: { feature: Feature }) {
  const { shown, caughtUp, skip } = useTypewriter(feature.prompt, true);
  return <div className="lp-demo" onPointerDown={skip}>
    <div className="lp-demo-prompt"><span aria-hidden="true">You</span><p>{shown}{!caughtUp && <i className="lp-caret" />}</p></div>
    {caughtUp && <div className="lp-demo-answer">
      {feature.answer.map((line, i) => <p key={line} style={{ "--i": i } as CSSProperties}>{line}</p>)}
      <footer><b data-zero={feature.zero || undefined}>{feature.cost}</b><small>Example</small></footer>
    </div>}
  </div>;
}

function Explorer({ active, onSelect, onUser }: { active: string; onSelect: (id: string) => void; onUser: () => void }) {
  const feature = features.find(item => item.id === active) ?? features[0];
  return <div className="lp-explorer">
    <Reveal variant="left"><div className="lp-feature-list" role="tablist" aria-label="Kortexa features" aria-orientation="vertical">
      {features.map(item => <button key={item.id} type="button" role="tab" id={`lp-tab-${item.id}`} aria-selected={item.id === active} aria-controls="lp-panel"
        tabIndex={item.id === active ? 0 : -1}
        onKeyDown={event => {
          const i = features.findIndex(entry => entry.id === item.id);
          const next = event.key === "ArrowDown" ? i + 1 : event.key === "ArrowUp" ? i - 1 : null;
          if (next === null) return;
          event.preventDefault(); onUser();
          const target = features[(next + features.length) % features.length];
          onSelect(target.id);
          document.getElementById(`lp-tab-${target.id}`)?.focus();
        }}
        onClick={() => { onUser(); onSelect(item.id); }}>
        <strong>{item.name}</strong><span>{item.line}</span>
      </button>)}
    </div></Reveal>
    <Reveal variant="right" delay={120} tilt><div className="lp-panel" id="lp-panel" role="tabpanel" aria-labelledby={`lp-tab-${feature.id}`}>
      <div className="lp-panel-bar"><i /><i /><i /><span>{feature.name}</span></div>
      <Demo key={feature.id} feature={feature} />
      <div className="lp-panel-chips">{feature.chips.map(chip => <span key={chip}>{chip}</span>)}</div>
    </div></Reveal>
  </div>;
}

export default function Landing({ initialError }: { initialError?: string }) {
  const [active, setActive] = useState(features[0].id);
  const [picked, setPicked] = useState(false);
  const [menu, setMenu] = useState(false);
  const [phrase, setPhrase] = useState(0);
  const [hold, setHold] = useState(false);
  const still = prefersStillness();
  const stream = useRef<StreamHandle>(null);
  const card = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const chapter = useScrollFlow(rail, bar);
  useEffect(() => {
    if (picked || still) return;
    const timer = window.setTimeout(() => setActive(id => features[(features.findIndex(item => item.id === id) + 1) % features.length].id), 9000);
    return () => window.clearTimeout(timer);
  }, [active, picked, still]);
  const links = useMemo(() => [["Features", "lp-features"], ["How it works", "lp-how"], ["Plans", "pricing"], ["Privacy", "lp-privacy"]] as const, []);
  const pick = (feature: string) => { setPicked(true); setActive(feature); go("lp-features"); };
  const nav = (id: string) => { setMenu(false); go(id); };
  const next = useCallback(() => setPhrase(value => (value + 1) % phrases.length), []);

  return <div className="lp">
    <Stage3D />
    <header className="lp-nav">
      <a className="lp-brand" href="/" aria-label="Kortexa home"><KortexaMark size={34} /><span>kortexa</span></a>
      <nav className="lp-links" data-open={menu || undefined} aria-label="Sections">
        {links.map(([label, id]) => <button key={id} type="button" onClick={() => nav(id)}>{label}</button>)}
      </nav>
      <div className="lp-nav-end">
        <button type="button" className="lp-menu" aria-expanded={menu} aria-label="Menu" onClick={() => setMenu(value => !value)}><span /><span /></button>
        <button type="button" className="lp-pill-btn" onClick={goSignIn}>Sign in</button>
      </div>
      <div className="lp-progress" aria-hidden="true"><div ref={bar} /></div>
    </header>

    <nav className="lp-rail" ref={rail} aria-label="Page chapters">
      <span className="lp-rail-line" aria-hidden="true"><i /></span>
      {chapters.map(([label, id], i) => <button key={id} type="button" aria-current={i === chapter ? "step" : undefined} onClick={() => go(id)}><i aria-hidden="true" />{label}</button>)}
    </nav>

    <section className="lp-hero" id="lp-top" aria-labelledby="lp-title">
      <TokenStream ref={stream} target={card} />
      <div className="lp-hero-copy">
        <button type="button" className="lp-eyebrow lp-in" style={{ "--d": "0ms" } as CSSProperties} onClick={() => go("lp-privacy")}><i aria-hidden="true" />Private by design</button>
        <CursorLight>
          <h1 id="lp-title"><Words text="Your study agent that can" /> <WordFlow index={phrase} onPick={setPhrase} onHold={setHold} /></h1>
        </CursorLight>
        <p className="lp-sub lp-in" style={{ "--d": "420ms" } as CSSProperties}>Maths, attendance, CGPA and flashcards cost nothing. Everything else goes to the cheapest model that can answer it well.</p>
        <div className="lp-in" style={{ "--d": "560ms" } as CSSProperties} onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)}>
          <HeroComposer key={phrase} phrase={phrases[phrase]} stream={stream} hold={hold} onDone={next} />
        </div>
        <div className="lp-cta lp-in" style={{ "--d": "760ms" } as CSSProperties}>
          <button type="button" className="lp-primary" onClick={goSignIn}>Start free</button>
          <button type="button" className="lp-ghost" onClick={() => go("lp-features")}>See what's inside</button>
        </div>
        <p className="lp-fine lp-in" style={{ "--d": "860ms" } as CSSProperties}>Free forever · 10k AI tokens a day · Pro from ₹199</p>
      </div>
      <div className="lp-hero-card lp-in lp-in-right" ref={card} style={{ "--d": "300ms" } as CSSProperties}><SignInCard initialError={initialError} /></div>
      <Ribbon onPick={pick} />
    </section>

    <section className="lp-section" id="lp-features" aria-labelledby="lp-features-title">
      <Reveal><span className="lp-kicker">Everything inside</span><h2 id="lp-features-title"><Words text="One agent. The whole semester." /></h2>
        <p className="lp-lead">Pick a feature to watch it work. The examples are illustrative.</p></Reveal>
      <Explorer active={active} onSelect={setActive} onUser={() => setPicked(true)} />
    </section>

    <section className="lp-section" id="lp-how" aria-labelledby="lp-how-title">
      <Reveal><span className="lp-kicker">How it works</span><h2 id="lp-how-title"><Words text="The cheapest answer that is still good." /></h2></Reveal>
      <Reveal className="lp-route" delay={100}>
        <div className="lp-run" aria-hidden="true"><span className="lp-token lp-token-run">your prompt</span></div>
        <div className="lp-steps">
          {[["1", "You ask", "Type, speak or attach a file. Kortexa shows the likely cost before you send."],
            ["2", "It routes", "Maths, attendance and CGPA are solved on the edge for 0 tokens. The rest goes to the cheapest model that can answer. On Pro, hard answers get a second model's check."],
            ["3", "You steer", "Stop with Esc, ask for shorter or simpler, edit your message, rate or copy. Risky actions ask before they run."]
          ].map(([n, title, text]) => <div key={n} className="lp-step"><b>{n}</b><h3>{title}</h3><p>{text}</p></div>)}
        </div>
      </Reveal>
      <Reveal className="lp-ladder" delay={160}>
        {[["0 tokens", "Solved on the edge", "free", ".25"], ["Fast model", "Most questions", "mid", ".6"], ["Deep + checked", "Hard questions, on Pro", "deep", "1"]].map(([name, text, tone, fill]) =>
          <div key={name} data-tone={tone} style={{ "--fill": fill } as CSSProperties}><strong>{name}</strong><span>{text}</span></div>)}
      </Reveal>
    </section>

    <section className="lp-section" id="lp-privacy" aria-labelledby="lp-privacy-title">
      <Reveal><span className="lp-kicker">Private by design</span><h2 id="lp-privacy-title"><Words text="You stay in control of your data." /></h2></Reveal>
      <div className="lp-grid">
        {[["Your password stays with your provider", "You sign in through Google. Kortexa never sees your provider password."],
          ["Your key is your call", "A key you add is sent only with your own requests to your provider. Test it first."],
          ["Ratings stay on your device", "Thumbs up and down are stored in your browser, not sent anywhere."],
          ["Approval before actions", "Anything that acts for you asks first: deny, allow once, or allow for the session."]
        ].map(([title, text], i) => <Reveal key={title} delay={(i % 2) * 90} variant={i % 2 === 0 ? "left" : "right"} tilt className="lp-card"><h3>{title}</h3><p>{text}</p></Reveal>)}
      </div>
    </section>

    <PricingSection folded={false} />

    <section className="lp-final" id="lp-final">
      <Reveal variant="scale"><h2><Words text="Ready when your next deadline is." /></h2>
        <div className="lp-cta lp-cta-center"><button type="button" className="lp-primary" onClick={goSignIn}>Start free</button>
          <button type="button" className="lp-ghost" onClick={() => go("lp-features")}>Explore features</button></div></Reveal>
    </section>

    <footer className="lp-footer">
      <span className="lp-brand"><KortexaMark size={24} /><span>kortexa</span></span>
      <span>© {new Date().getFullYear()} Kortexa</span>
      <nav aria-label="Footer">
        {links.map(([label, id]) => <button key={id} type="button" onClick={() => go(id)}>{label}</button>)}
        <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: prefersStillness() ? "auto" : "smooth" })}>Back to top</button>
      </nav>
      <ThemePicker />
    </footer>
  </div>;
}
