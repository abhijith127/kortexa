/**
 * Kortexa Frontend - Main Entry Point
 */

import { createRoot } from "react-dom/client";
import "./styles/tokens.css";
import "./styles/layout.css";
import "./styles/workspace.css";
import "./styles/interactions.css";
import "./styles/components.css";
import "./styles/feature-hub.css";
import "./styles/redesign.css";
import "./styles/bento-dashboard.css";
import "./styles/attendance-guard.css";
import "./styles/cgpa-predictor.css";
import "./styles/exam-sniper.css";
import "./styles/lab-builder.css";
import "./styles/viva-builder.css";
import "./styles/code-generator.css";
import "./styles/error-debugger.css";
import "./styles/dsa-visualizer.css";
import "./styles/sql-sandbox.css";
import "./styles/sm2-flashcards.css";
import "./styles/note-summarizer.css";
import "./styles/resume-ats.css";
import "./styles/expense-parser.css";
import "./styles/split-bill.css";
import "./styles/group-settler.css";
import "./styles/calendar-builder.css";
import "./styles/search-web.css";
import "./styles/gmail-automator.css";
import "./styles/whatsapp-automator.css";
import "./styles/image-generator.css";
import "./styles/explainer-video.css";
import "./styles/stock-images.css";
import "./styles/pdf-merger.css";
import "./styles/lab-record-exporter.css";
import "./styles/workflow-builder.css";
import "./styles/action-links.css";
import "./styles/csv-parser.css";
import "./styles/reminders.css";
import "./styles/pomodoro-timer.css";
import "./styles/study-planner.css";
import "./styles/liquid-glass.css";
import "./index.css";
import { App } from "./App";
import { KortiCompanion } from "./components/ui/KortiCompanion";
import "./styles/obsidian-glass.css";
import { applyTheme, watchSystemTheme } from "./components/ui/Glass";
import "./styles/glass-system.css";
import "./styles/craft.css";
import "./styles/liquid-glass-pro.css";
import "./styles/kortexa-v2.css";
import "./styles/agent.css";

applyTheme();
watchSystemTheme();

const root = createRoot(document.getElementById("root")!);
root.render(<><App /><KortiCompanion /></>);
