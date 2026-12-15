import { useMemo } from "react";

/** Today at a glance — compact strip on the laptop home, full page on mobile. */
export type TodayData = {
  attendancePercent?: number | null;
  exams: { id: string; label: string; detail: string }[];
  attendanceAlerts: { id: string; label: string }[];
  streak: number;
  tokensLeft: number;
  storageUserId?: string;
};

export function countDueFlashcards(userId?: string): number {
  try {
    const cards = JSON.parse(localStorage.getItem(`kortexa-sm2-${userId ?? "guest"}`) || "[]");
    return Array.isArray(cards) ? cards.filter(card => card && typeof card.dueAt === "number" && card.dueAt <= Date.now()).length : 0;
  } catch { return 0; }
}

type Actions = { onAttendance: (from?: HTMLElement) => void; onFlashcards: (from?: HTMLElement) => void; onExams: (from?: HTMLElement) => void; onAsk: (prompt: string) => void };

export function TodayCards({ data, variant, actions }: { data: TodayData; variant: "strip" | "full"; actions: Actions }) {
  const due = useMemo(() => countDueFlashcards(data.storageUserId), [data.storageUserId]);
  const exam = data.exams[0];
  const attendance = typeof data.attendancePercent === "number" ? Math.round(data.attendancePercent) : null;
  const attendanceTone = attendance === null ? "" : attendance >= 75 ? "is-good" : "is-warn";

  const cards = [
    {
      key: "exam", title: "Next exam", onClick: actions.onExams,
      value: exam ? exam.label.replace(/ is coming up\.$/, "") : "None this week",
      detail: exam ? exam.detail.replace(/^Reminder date: /, "On ") : "Add an exam reminder", tone: exam ? "is-warn" : "",
    },
    {
      key: "attendance", title: "Attendance", onClick: actions.onAttendance,
      value: attendance === null ? "Not set" : `${attendance}%`,
      detail: attendance === null ? "Add your classes" : attendance >= 75 ? "Above the 75% line" : "Below 75%: plan your classes", tone: attendanceTone,
    },
    {
      key: "cards", title: "Flashcards due", onClick: actions.onFlashcards,
      value: due ? `${due} due` : "All caught up", detail: due ? `About ${Math.max(1, Math.round(due / 3))} min` : "Make cards from any answer", tone: "",
    },
  ];

  const starters = [
    exam && `Make a 25-minute study plan for ${exam.label.replace(/ is coming up\.$/, "")}`,
    attendance !== null && attendance < 75 && "How many classes must I attend to get back to 75%?",
    due > 0 && "Quiz me on my flashcards that are due",
    "Explain my hardest topic simply",
  ].filter((item): item is string => Boolean(item)).slice(0, 3);

  if (variant === "strip") {
    return <><div className="v2-today-strip" role="list" aria-label="Today">
      {cards.map(card => <button key={card.key} type="button" role="listitem" className="v2-today-card" data-cost="0t" data-morph-key={`today-${card.key}`} style={card.key === "attendance" && attendance !== null ? { "--pct": `${Math.min(100, attendance)}%` } as React.CSSProperties : undefined} data-ring={card.key === "attendance" && attendance !== null || undefined} onClick={event => card.onClick(event.currentTarget)}>
        <span className="v2-today-title">{card.title}</span>
        <strong className={card.tone}>{card.value}</strong>
        <span className="v2-today-detail">{card.detail}</span>
      </button>)}
    </div>
    <div className="v2-starters" role="group" aria-label="Ways to start">
      {starters.map(item => <button key={item} type="button" className="v2-starter" onClick={() => actions.onAsk(item)}>{item}</button>)}
    </div></>;
  }

  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  return <section className="v2-today-page" aria-label="Today">
    <header className="v2-today-head">
      <div><span>{today}</span><h1>Today</h1></div>
      {data.streak > 0 && <span className="v2-streak">{data.streak}-day streak</span>}
    </header>
    <div className="v2-today-grid">
      {cards.map(card => <button key={card.key} type="button" className={`v2-today-card is-${card.key}`} data-cost="0t" data-morph-key={`today-${card.key}`} style={card.key === "attendance" && attendance !== null ? { "--pct": `${Math.min(100, attendance)}%` } as React.CSSProperties : undefined} data-ring={card.key === "attendance" && attendance !== null || undefined} onClick={event => card.onClick(event.currentTarget)}>
        <span className="v2-today-title">{card.title}</span>
        <strong className={card.tone}>{card.value}</strong>
        <span className="v2-today-detail">{card.detail}</span>
      </button>)}
      <div className="v2-today-card is-tokens">
        <span className="v2-today-title">AI tokens left today</span>
        <strong>{data.tokensLeft.toLocaleString()}</strong>
        <span className="v2-today-detail">Maths, attendance and CGPA cost 0</span>
      </div>
    </div>
    {(data.exams.length > 1 || data.attendanceAlerts.length > 0) && <ul className="v2-today-list">
      {[...data.attendanceAlerts, ...data.exams.slice(1)].map(item => <li key={item.id}>{item.label}</li>)}
    </ul>}
    <div className="v2-today-tip">
      <img src="/mascots/skando-human.png" alt="" />
      <p><b>Skando:</b> {exam ? `start with one 25-minute session for ${exam.label.replace(/ is coming up\.$/, "")}.` : attendance !== null && attendance < 75 ? "attend your next classes to get back above 75%." : "ask me to quiz you on today's topic. Five questions take about three minutes."}</p>
      <button type="button" onClick={() => actions.onAsk(exam ? `Make a 25-minute study plan for ${exam.label.replace(/ is coming up\.$/, "")}` : "Quiz me with 5 questions on what I studied recently")}>Start</button>
    </div>
  </section>;
}
