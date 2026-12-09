import { mindspaceLabel } from "./ui/mindspaceLabels";
import { LiquidGlassSlider } from "./ui/LiquidGlassSlider";
/**
 * Combined Feature Hub Component - Categorized Hub for all Kortexa Features
 * Groups student and family tools into clean, organized tabs with search.
 */

import { useEffect, useRef, useState } from "react";
import { getAgentTemplates } from "../agentTemplates";

interface FeatureHubProps {
  mode: "student" | "family";
  onSelectFeature: (featureName: string, prompt: string) => void;
  onClose: () => void;
  initialSearch?: string;
  onSearchChange?: (value: string) => void;
  initialFilter?: string;
}

interface FeatureCategory {
  title: string;
  icon: string;
  features: { name: string; icon: string; description: string; prompt: string }[];
}

const studentCategories: FeatureCategory[] = [
  {
    title: "Core Academics",
    icon: "📚",
    features: [
      { name: "Attendance Guard", icon: "⏰", description: "Track attendance and safe bunk calculations", prompt: "Calculate my attendance status and predict if I can maintain 75%" },
      { name: "CGPA Predictor", icon: "📊", description: "Target CGPA & upcoming exam score simulator", prompt: "Predict if I can achieve my target CGPA with upcoming exams" },
      { name: "Exam Sniper", icon: "📝", description: "Rank PYQs and high-probability exam topics", prompt: "Rank these exam questions by difficulty and importance" },
      { name: "Daily Brief", icon: "🌅", description: "Morning study tips, exam alerts, and daily progress", prompt: "Give me my daily academic brief and exam schedule" },
    ],
  },
  {
    title: "Problem Solving & Labs",
    icon: "🔬",
    features: [
      { name: "Math Solver", icon: "🔢", description: "Step-by-step calculus, algebra, and equation solver", prompt: "Solve this mathematical problem step by step: " },
      { name: "Photo Solver", icon: "📸", description: "OCR equations and diagrams from your camera or uploads", prompt: "Extract and solve the equation from this uploaded image." },
      { name: "Lab Builder", icon: "🧪", description: "Generate precise lab manuals, procedures, and theory", prompt: "Create a complete lab procedure and theory for: " },
      { name: "Lab Record Exporter", icon: "📤", description: "Format experiment records and export Markdown or print-ready PDF", prompt: "Format my lab record: " },
      { name: "Viva Builder", icon: "🎤", description: "Practice oral exams with questions, answers, and follow-ups", prompt: "Build a viva practice set for: " },
    ],
  },
  {
    title: "Coding & DSA",
    icon: "💻",
    features: [
      { name: "Code Generator", icon: "⚡", description: "Generate, explain, or refactor code in popular languages", prompt: "Write clean, well-commented code for: " },
      { name: "Error Debugger", icon: "🐛", description: "Analyze errors and stack traces with evidence-based fixes", prompt: "Debug this error and explain the fix: " },
      { name: "DSA Visualizer", icon: "🎯", description: "Step through common sorting and search algorithms", prompt: "Visualize and explain this algorithm/data structure: " },
      { name: "SQL Sandbox", icon: "🗄️", description: "Run real SQLite queries against isolated sample data", prompt: "Help me write and test SQL queries for: " },
    ],
  },
  {
    title: "Study & Productivity",
    icon: "🚀",
    features: [
      { name: "Pomodoro Focus Timer", icon: "🍅", description: "Run customizable focus and break sessions with a local timer", prompt: "Help me focus on: " },
      { name: "Study Planner", icon: "📚", description: "Organize study tasks, due dates, and estimated time locally", prompt: "Help me plan my study week: " },
      { name: "Citation Generator", icon: "📑", description: "Draft APA, MLA, and Chicago citations from source details", prompt: "Format a citation for this source: " },
      { name: "PDF Splitter", icon: "✂️", description: "Extract selected PDF pages into a new file on your device", prompt: "Split this PDF into selected pages: " },
      { name: "Text Compare", icon: "🔎", description: "Compare two text versions with a local line-by-line diff", prompt: "Compare these two text versions: " },
      { name: "Habit Tracker", icon: "✅", description: "Track daily habits and view your recent streaks locally", prompt: "Help me build a habit tracking plan for: " },
      { name: "SM-2 Flashcards", icon: "🃏", description: "Build a deck and schedule reviews with SM-2", prompt: "Create SM-2 spaced repetition flashcards for: " },
      { name: "Study & Learn", icon: "✦", description: "Learn a topic with clear, stepwise explanations", prompt: "Help me learn this topic step by step: " },
      { name: "Plan & Focus", icon: "⌁", description: "Choose a priority and make a focused plan", prompt: "Help me plan and focus on: " },
      { name: "Create Something", icon: "✧", description: "Draft an idea, outline, or piece of writing", prompt: "Help me create: " },
      { name: "Talk It Through", icon: "◌", description: "Think through a question or decision together", prompt: "Talk this through with me: " },
      { name: "Note Summarizer", icon: "📋", description: "Turn lecture notes into grounded study summaries", prompt: "Summarize these notes into high-yield bullet points: " },
      { name: "Note Translator", icon: "🌐", description: "Translate notes while preserving meaning and structure", prompt: "Translate these notes into another language: " },
      { name: "PDF Merger", icon: "🔗", description: "Combine and reorder PDFs locally before download", prompt: "Merge these PDF files: " },
      { name: "Audio Reader", icon: "🔊", description: "Listen to study notes with your browser’s local speech engine", prompt: "Read these study notes aloud: " },
      { name: "Resume ATS", icon: "📄", description: "Review resume readability against a target role", prompt: "Review my resume against ATS keywords and suggest improvements." },
      { name: "Voice-to-PPT", icon: "📊", description: "Turn notes or a voice transcript into downloadable slides", prompt: "Create a presentation structure on: " },
    ],
  },
];

const familyCategories: FeatureCategory[] = [
  {
    title: "Finance & Expenses",
    icon: "💰",
    features: [
      { name: "Expense Parser", icon: "🧾", description: "Parse UPI messages or receipt text, review details, and save expenses", prompt: "Parse this UPI expense and categorize it: " },
      { name: "Split-Bill Settler", icon: "🤝", description: "Add shared bills and minimize transfers with local calculations", prompt: "Calculate who owes whom and minimize transactions for: " },
      { name: "Group Settler", icon: "👥", description: "Keep multiple local trip ledgers with expense-by-expense settlements", prompt: "Set up a group expense ledger for: " },
    ],
  },
  {
    title: "Automation & Tools",
    icon: "⚙️",
    features: [
      { name: "Search & Web", icon: "🔍", description: "Search reference sources, open full-web results, and draft cited summaries", prompt: "Search the web and summarize recent findings on: " },
      { name: ".ics Calendar", icon: "📅", description: "Add local events and download a standards-formatted .ics calendar", prompt: "Create a calendar event and .ics schedule for: " },
      { name: "Action Links", icon: "🔗", description: "Create reviewed Gmail, WhatsApp, and UPI links without sending or paying", prompt: "Create an action link for: " },
      { name: "CSV Parser", icon: "📊", description: "Parse CSV files locally, inspect rows, and export JSON", prompt: "Parse this CSV data: " },
      { name: "Reminders", icon: "⏰", description: "Schedule browser-local reminders and track due tasks", prompt: "Create a reminder for: " },
      { name: "Gmail Automator", icon: "📧", description: "Create drafts, triage pasted emails, and open reviewed drafts in Gmail", prompt: "Draft an email for: " },
      { name: "WhatsApp Automator", icon: "💬", description: "Create message and reminder drafts to copy or open in WhatsApp", prompt: "Draft a WhatsApp message for: " },
      { name: "Workflows", icon: "⚙️", description: "Save reusable checklists that launch calendar, email, and messaging tools", prompt: "Create a workflow for: " },
    ],
  },
  {
    title: "Media & Creation",
    icon: "🎨",
    features: [
      { name: "Image Generator", icon: "🎨", description: "Build Flux prompts, generate images, and download results", prompt: "Generate an image description for: " },
      { name: "Explainer Video", icon: "🎬", description: "Build editable scenes, browser narration, storyboard scripts, and SRT captions", prompt: "Create an explainer video script for: " },
      { name: "Stock Images", icon: "🖼️", description: "Search free Commons images with previews, licenses, and attribution", prompt: "Find stock image ideas for: " },
    ],
  },
];

function toolMotion(name: string) {
  if (/attendance/i.test(name)) return "attendance";
  if (/cgpa/i.test(name)) return "cgpa";
  if (/concept|3nf/i.test(name)) return "schema";
  if (/exam sniper|pyq/i.test(name)) return "reticle";
  if (/debugger/i.test(name)) return "syntax";
  return "tile";
}

function ToolMotion({ name }: { name: string }) {
  const variant = toolMotion(name);
  const seed = [...name].reduce((hash, letter) => (hash * 31 + letter.charCodeAt(0)) >>> 0, 0);
  return <span className="tool-motion" data-tool-motion={variant} aria-hidden="true"
    style={{ "--tool-x": `${seed % 13 - 6}px`, "--tool-turn": `${24 + seed % 47}deg`, "--tool-time": `${174 + seed % 84}ms` } as React.CSSProperties}>
    {variant === "cgpa" && <b>6<br />8<br />9</b>}
    <i /><i /><i />
  </span>;
}

export function FeatureHub({ mode, onSelectFeature, onClose, initialSearch = "", onSearchChange, initialFilter = "All" }: FeatureHubProps) {
  const [search, setSearch] = useState(initialSearch);
  const [filter, setFilter] = useState(initialFilter);
  const [triggered, setTriggered] = useState("");
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function launch(name: string, callback: () => void) {
    if (timer.current) return;
    const next = [name, ...recent.filter(item => item !== name)].slice(0, 8);
    try { localStorage.setItem("kortexa-recent-tools", JSON.stringify(next)); } catch { /* Launch still works. */ }
    const complete = () => { callback(); onClose(); };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("reduce-motion")) return complete();
    setTriggered(name);
    timer.current = window.setTimeout(complete, 160);
  }
  useEffect(() => setSearch(initialSearch), [initialSearch]);
  useEffect(() => setFilter(initialFilter), [initialFilter]);
  const [recent] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("kortexa-recent-tools") || "[]") as string[]; } catch { return []; }
  });
  const allFeatures = [...studentCategories, ...familyCategories].flatMap(cat => cat.features)
    .filter((feature, index, list) => list.findIndex(item => item.name === feature.name) === index);
  const automationNames = new Set(["Daily Brief", "Exam Sniper", "Attendance Guard", "CGPA Predictor", "Study Planner", "Pomodoro Focus Timer", "Habit Tracker", "Resume ATS", "Reminders", "Gmail Automator", "WhatsApp Automator", "Workflows", "Action Links", "CSV Parser"]);
  const mediaNames = new Set(["Code Generator", "Error Debugger", "DSA Visualizer", "SQL Sandbox", "Math Solver", "Photo Solver", "Lab Builder", "Lab Record Exporter", "Viva Builder", "PDF Splitter", "PDF Merger", "Voice-to-PPT", "Image Generator", "Explainer Video", "Stock Images"]);
  const sectioned = [
    { title: "Chat, Reasoning & Knowledge", features: allFeatures.filter(f => !automationNames.has(f.name) && !mediaNames.has(f.name)) },
    { title: "Code, Labs, Docs & Media", features: allFeatures.filter(f => mediaNames.has(f.name)) },
    { title: "Automations, Planning & Daily Briefs", features: allFeatures.filter(f => automationNames.has(f.name)) },
  ];
  const filteredCategories = sectioned.map(cat => ({
    ...cat,
    features: cat.features.filter(f =>
      (filter === "All" || (filter === "Chat & Study" && cat.title.startsWith("Chat")) || (filter === "Automations" && cat.title.startsWith("Automations")) || (filter === "Code & Labs" && cat.title.startsWith("Code") && ["Code Generator", "Error Debugger", "DSA Visualizer", "SQL Sandbox", "Math Solver", "Photo Solver", "Lab Builder", "Viva Builder"].includes(f.name)) || (filter === "Docs & Media" && cat.title.startsWith("Code") && !["Code Generator", "Error Debugger", "DSA Visualizer", "SQL Sandbox", "Math Solver", "Photo Solver", "Lab Builder", "Viva Builder"].includes(f.name))) &&
      (search === "" || (f.name + " " + mindspaceLabel(f.name)).toLowerCase().includes(search.toLowerCase()) || f.description.toLowerCase().includes(search.toLowerCase()))
    ),
  })).filter(cat => cat.features.length > 0);

  return (
    <div className="feature-hub-overlay">
      <div className="feature-hub-modal" role="dialog" aria-modal="true" aria-label="Skill Matrix">
        <div className="feature-hub-header">
          <div className="feature-hub-title-area">
            <h2>Skill Matrix</h2><span className="command-center-space">Browsing all tools · {mode === "student" ? "Student" : "Personal"} space active</span>
          </div>
          <button onClick={onClose} className="feature-hub-close" title="Close">ESC</button>
        </div>

        <div className="feature-hub-search-bar">
          <span className="search-icon">🔍</span>
          <input
            type="text"
            placeholder="Search across all AI tools, solvers, and automators..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); onSearchChange?.(e.target.value); }}
            autoFocus
            className="feature-hub-input"
          />
        </div>

        <LiquidGlassSlider label="Tool categories" value={filter} onChange={setFilter} options={["All", "Chat & Study", "Code & Labs", "Docs & Media", "Automations"].map(value => ({ value, label: value }))} />
        {recent.length > 0 && <div className="feature-hub-recent"><span>Recently used</span>{recent.slice(0, 5).map(name => <span key={name}>{name}</span>)}</div>}

        <div className="feature-hub-content">
        <section className="hub-agent-templates" aria-label={`${mode === "student" ? "Student" : "Personal"} agent templates`}>
          <div className="hub-agent-templates-heading">
            <div><span className="eyebrow">READY-TO-USE WORKFLOWS</span><h3>{mode === "student" ? "Student agents" : "Personal agents"}</h3></div>
            <span>{mode === "student" ? "Study · code · exams" : "Expenses · planning · drafts"}</span>
          </div>
          <div className="hub-agent-templates-grid">
            {getAgentTemplates(mode).map(template => (
              <button key={template.id} type="button" className="hub-agent-template-card" data-triggered={triggered === template.title || undefined}
                onClick={() => launch(template.title, () => window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: template.prompt })))}>
                <span className="hub-agent-template-icon" aria-hidden="true">{template.icon}<ToolMotion name={template.title} /></span>
                <span className="hub-agent-template-copy"><strong>{mindspaceLabel(template.title)}</strong><small>{template.description}</small></span>
                <span className="hub-agent-template-arrow" aria-hidden="true">↗</span>
              </button>
            ))}
          </div>
        </section>

          {filteredCategories.length === 0 ? (
            <div className="feature-hub-empty">
              <p>No tools found matching "{search}".</p>
            </div>
          ) : (
            filteredCategories.map(cat => (
              <div key={cat.title} className="feature-hub-category">
                <div className="category-title">
                  <h3>{cat.title}</h3>
                </div>
                <div className="feature-hub-grid">
                  {cat.features.map(feature => (
                    <button
                      key={feature.name}
                      type="button"
                      data-triggered={triggered === feature.name || undefined}
                      onClick={() => launch(feature.name, () => onSelectFeature(feature.name, feature.prompt))}
                      className="feature-hub-card"
                    >
                      <div className="card-icon" aria-hidden="true">{feature.icon}<ToolMotion name={feature.name} /></div>
                      <div className="card-text">
                        <h4>{mindspaceLabel(feature.name)}</h4>
                        <p>{feature.description}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
