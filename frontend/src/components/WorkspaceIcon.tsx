const paths: Record<string, string> = {
  attendance: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  "cgpa predictor": "M4 19V5m0 14h16M7 15l4-4 3 2 6-7",
  "3nf / concept card": "M5 4.5A2.5 2.5 0 0 1 7.5 2H20v17H7.5A2.5 2.5 0 0 0 5 21.5Zm0 0V21.5M9 7h7M9 11h7",
  "exam sniper / pyq ranker": "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  "code debugger": "m8 8-4 4 4 4m8-8 4 4-4 4m-3-11-2 14",
  "upi / expense parser": "M7 3h10v18l-5-3-5 3zM9 8h6M9 12h6",
  "split-bill settler": "M4 8h14m0 0-3-3m3 3-3 3M20 16H6m0 0 3-3m-3 3 3 3",
  "7:30 am daily brief": "M12 3v2m0 14v2M3 12h2m14 0h2M5.64 5.64l1.42 1.42m9.88 9.88 1.42 1.42m0-12.72-1.42 1.42m-9.88 9.88-1.42 1.42M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  "quick draft (email / whatsapp)": "m4 20 4.5-1 10.7-10.7a2.1 2.1 0 0 0-3-3L5.5 16 4 20Zm10.8-13.2 3 3",
  "sm-2 flashcards": "M4 5h13a3 3 0 0 1 3 3v11H7a3 3 0 0 1-3-3zm3-2v13m4-8h5m-5 4h5",
  "note summarizer": "M5 5h14M5 10h14M5 15h9M5 20h7",
  "audio reader": "M4 10v4h4l5 4V6l-5 4zm12-1a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12",
  "voice-to-ppt": "M4 4h16v12H4zM8 20h8m-4-4v4m-4-9 3-3 3 3m-3-3v7",
  "photo solver": "M4 5h16v14H4zM7 15l3-3 2 2 3-4 3 5M9 9h.01",
  "lab builder": "M9 3h6m-5 0v6l-4.5 8a2.5 2.5 0 0 0 2.2 4h8.6a2.5 2.5 0 0 0 2.2-4L14 9V3M7.5 16h9",
  "exam sniper": "M5 4h14v16H5zM8 8h8M8 12h5m-5 4h8",
  "dsa visualizer": "M5 5h4v4H5zM15 15h4v4h-4zM15 5h4v4h-4zM9 7h6m-8 2v6h10v4",
  search: "m20 20-4.3-4.3M10.8 18a7.2 7.2 0 1 1 0-14.4 7.2 7.2 0 0 1 0 14.4Z",
  theme: "M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z",
};

export function WorkspaceIcon({ name, className }: { name: string; className?: string }) {
  const path = paths[name.toLowerCase()] || "M12 3v18M3 12h18";
  return <svg className={className} viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>;
}
