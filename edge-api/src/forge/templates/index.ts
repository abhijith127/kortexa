export const templates: Record<string, Record<string, string>> = {
  "react-vite": {
    "package.json": JSON.stringify({ private: true, type: "module", scripts: { dev: "vite", build: "vite build" }, dependencies: { react: "^18", "react-dom": "^18", vite: "^5" } }, null, 2),
    "index.html": '<!doctype html><html lang="en"><meta charset="utf-8"><title>Forge app</title><div id="root"></div><script type="module" src="/src/App.jsx"></script></html>',
    "src/App.jsx": 'import React from "react";\nimport { createRoot } from "react-dom/client";\n\nexport function App() {\n  return <main><h1>Forge app</h1><p>Your workspace is ready.</p></main>;\n}\n\ncreateRoot(document.getElementById("root")).render(<App />);\n',
  },
  "node-express": {
    "package.json": JSON.stringify({ private: true, type: "module", scripts: { start: "node index.js" }, dependencies: { express: "^4" } }, null, 2),
    "index.js": 'import express from "express";\nconst app = express();\napp.get("/health", (_req, res) => res.json({ ok: true }));\napp.listen(Number(process.env.PORT || 3000));\n',
  },
  "python-fastapi": {
    "requirements.txt": "fastapi\nuvicorn\n",
    "main.py": 'from fastapi import FastAPI\n\napp = FastAPI()\n\n@app.get("/health")\ndef health():\n    return {"ok": True}\n',
  },
  "dbms-inventory": {
    "schema.sql": "CREATE TABLE inventory (id INTEGER PRIMARY KEY, sku TEXT NOT NULL UNIQUE, label TEXT NOT NULL, quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0));\n",
    "README.md": "# Inventory\n\nRun schema.sql in SQLite to initialize the inventory database.\n",
  },
  "portfolio-3d": {
    "index.html": '<!doctype html><html lang="en"><meta charset="utf-8"><title>Portfolio</title><link rel="stylesheet" href="style.css"><main><article><h1>Portfolio</h1><p>Selected projects</p></article></main></html>',
    "style.css": "body { background: #141326; color: white; font: 1.2rem system-ui; }\nmain { min-height: 90vh; display: grid; place-items: center; perspective: 700px; }\narticle { padding: 3rem; border: 1px solid #ac96df; border-radius: 2rem; transform: rotateY(-12deg); }\n",
  },
};
