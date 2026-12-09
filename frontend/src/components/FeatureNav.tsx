/**
 * Feature Navigation Component - Clean, high-end AI tool switcher
 * Inspired by ChatGPT/Claude's compact sidebar rail
 */

import { useState } from "react";

interface FeatureNavProps {
  mode: "student" | "family";
}

interface Feature {
  name: string;
  icon: string;
  keywords: string[];
  category: string;
}

const studentFeatures: Feature[] = [
  { name: "Daily Brief", icon: "🌅", keywords: ["brief", "news", "morning"], category: "Daily" },
  { name: "Exam Sniper", icon: "📝", keywords: ["exam", "pyq", "previous year", "rank"], category: "Exam Prep" },
  { name: "Lab Builder", icon: "🔬", keywords: ["lab", "experiment", "theory"], category: "Experiments" },
  { name: "Viva Builder", icon: "🎤", keywords: ["viva", "oral", "exam"], category: "Oral Exam" },
  { name: "Attendance Guard", icon: "⏰", keywords: ["attendance", "bunk", "safe", "75%"], category: "Attendance" },
  { name: "Math Solver", icon: "🔢", keywords: ["solve", "math", "integral", "derivative", "calculator"], category: "Math" },
  { name: "Photo Solver", icon: "📸", keywords: ["photo", "image", "equation"], category: "Visual Math" },
  { name: "Code Generator", icon: "💻", keywords: ["code", "python", "java", "javascript", "function"], category: "Coding" },
  { name: "Error Debugger", icon: "🐛", keywords: ["debug", "error", "fix", "bug", "stuck"], category: "Debugging" },
  { name: "CGPA Predictor", icon: "📊", keywords: ["cgpa", "sgpa", "target", "score"], category: "Academic" },
  { name: "SM-2 Flashcards", icon: "🃏", keywords: ["flashcard", "review", "spaced repetition"], category: "Memory" },
  { name: "Note Summarizer", icon: "📋", keywords: ["summarize", "shorten"], category: "Notes" },
  { name: "Note Translator", icon: "🌐", keywords: ["translate", "language", "convert"], category: "Translation" },
  { name: "DSA Visualizer", icon: "🎯", keywords: ["dsa", "algorithm", "visualize", "tree", "graph", "sorting"], category: "DSA" },
  { name: "SQL Sandbox", icon: "sqlite", keywords: ["sql", "database", "query", "dbms", "1nf", "bcnf"], category: "Database" },
  { name: "Resume ATS", icon: "📄", keywords: ["resume", "ats", "scorer", "cv"], category: "Career" },
  { name: "PDF Merger", icon: "🔗", keywords: ["pdf", "merge", "combine"], category: "PDF Tools" },
  { name: "Audio Reader", icon: "🔊", keywords: ["audio", "read", "text to speech"], category: "Audio" },
  { name: "Lab Record Exporter", icon: "📤", keywords: ["export", "lab", "record"], category: "Export" },
];

const familyFeatures: Feature[] = [
  { name: "Search", icon: "🔍", keywords: ["search", "find", "google", "jina"], category: "Search" },
  { name: "Expense Parser", icon: "💰", keywords: ["expense", "upi", "paid", "bill", "parse"], category: "Finance" },
  { name: "Split-Bill Settler", icon: "🤝", keywords: ["split", "bill", "settle", "debt", "minimize"], category: "Finance" },
  { name: ".ics Calendar", icon: "📅", keywords: ["calendar", "schedule", "event", "ics"], category: "Calendar" },
  { name: "Gmail Automator", icon: "📧", keywords: ["gmail", "email", "contact", "automate"], category: "Email" },
  { name: "WhatsApp Automator", icon: "💬", keywords: ["whatsapp", "message", "contact"], category: "Messaging" },
  { name: "Workflows", icon: "⚙️", keywords: ["workflow", "automate", "recipe"], category: "Workflows" },
  { name: "Voice-to-PPT", icon: "📊", keywords: ["ppt", "presentation", "pptx"], category: "Presentation" },
  { name: "Image Generator", icon: "🎨", keywords: ["image", "generate", "flux", "art", "design"], category: "AI Art" },
  { name: "Explainer Video", icon: "🎬", keywords: ["video", "narrated", "explainer"], category: "Media" },
  { name: "Action Links", icon: "🔗", keywords: ["action", "link", "gmail", "whatsapp", "upi"], category: "Contacts" },
  { name: "CSV Parser", icon: "📊", keywords: ["csv", "parse", "import"], category: "Import" },
  { name: "Group Settler", icon: "👥", keywords: ["group", "settle", "multiple", "friends"], category: "Groups" },
  { name: "Reminders", icon: "⏰", keywords: ["reminder", "alert", "notify"], category: "Reminders" },
  { name: "Stock Images", icon: "🖼️", keywords: ["image", "pexels", "free", "stock"], category: "Media" },
];

export function FeatureNav({ mode }: FeatureNavProps) {
  const [collapsed, setCollapsed] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedFeature, setSelectedFeature] = useState<string | null>(null);

  const features = mode === "student" ? studentFeatures : familyFeatures;
  const filteredFeatures = features.filter(f =>
    search === "" ||
    f.name.toLowerCase().includes(search.toLowerCase()) ||
    f.keywords.some(k => k.includes(search.toLowerCase()))
  );

  const handleQuickSelect = (feature: Feature) => {
    setSelectedFeature(feature.name);
    window.dispatchEvent(new CustomEvent("feature-selected", { detail: feature }));
  };

  return (
    <div className="feature-nav">
      <div className="feature-nav-header">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="feature-nav-toggle"
        >
          <span>Tools</span>
          <span className="chevron">{collapsed ? "↓" : "↑"}</span>
        </button>
      </div>

      {!collapsed && (
        <div className="feature-nav-body">
          <input
            type="text"
            placeholder="Search tools..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="feature-search"
          />
          <div className="feature-list">
            {filteredFeatures.map(feature => (
              <button
                key={feature.name}
                onClick={() => handleQuickSelect(feature)}
                className={`feature-item ${selectedFeature === feature.name ? "selected" : ""}`}
              >
                <span className="feature-icon">{feature.icon}</span>
                <span className="feature-name">{feature.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
