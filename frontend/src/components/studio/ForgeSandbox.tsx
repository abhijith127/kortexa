import { useEffect, useRef, useState } from "react";
import reactRuntime from "../../../node_modules/react/umd/react.production.min.js?raw";
import domRuntime from "../../../node_modules/react-dom/umd/react-dom.production.min.js?raw";

type Fault = { path: string; line: number; trace: string };

const json = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");
const script = (source: string) => `<script>${source.replace(/<\/script/gi, "<\\/script")}</script>`;
const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\'; style-src \'unsafe-inline\'; img-src data: blob:; connect-src \'none\'; form-action \'none\'; base-uri \'none\'">';

// Map each generated line to the first original line recorded in its source map.
function originalLines(sourceMap?: string): number[] {
  if (!sourceMap) return [];
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const { mappings } = JSON.parse(sourceMap) as { mappings: string };
  let original = 0;
  return mappings.split(";").map(line => {
    let first = 0;
    for (const segment of line.split(",")) {
      const fields: number[] = [];
      let value = 0;
      let shift = 0;
      for (const character of segment) {
        const digit = alphabet.indexOf(character);
        value += (digit & 31) << shift;
        if (digit & 32) { shift += 5; continue; }
        fields.push(value & 1 ? -(value >> 1) : value >> 1);
        value = 0;
        shift = 0;
      }
      if (fields.length >= 4) {
        original += fields[2];
        first ||= original + 1;
      }
    }
    return first;
  });
}

export function ForgeSandbox({ files, onFault, onReady, onInspect, onSelect }: { files: Record<string, string>; onFault: (fault: Fault) => void; onReady: () => void; onInspect: (issues: string[]) => void; onSelect?: (tag: string, text: string) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const latestFault = useRef(onFault);
  latestFault.current = onFault;
  const latestReady = useRef(onReady);
  const select = useRef(onSelect);
  select.current = onSelect;
  const selecting = Boolean(onSelect);
  const inspect = useRef(onInspect);
  inspect.current = onInspect;
  latestReady.current = onReady;
  const [document, setDocument] = useState("");
  useEffect(() => {
    if (!Object.hasOwn(files, "index.html") && (Object.hasOwn(files, "requirements.txt") || Object.hasOwn(files, "schema.sql") || /"express"\s*:/.test(files["package.json"] ?? ""))) {
      setDocument(`${policy}<p>This project needs its server or database runtime. Export the ZIP to run it.</p>`);
      return;
    }
    const channel = crypto.randomUUID();
    const lineMap: Record<string, number[]> = {};
    function receive(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow || event.data?.channel !== channel) return;
      const element = event.data.element;
      if (element && typeof element.tag === "string" && /^[a-z][a-z\d-]*$/i.test(element.tag) && typeof element.text === "string" && element.text.length <= 300) {
        select.current?.(element.tag, element.text);
        return;
      }
      if (Array.isArray(event.data.issues)) { inspect.current(event.data.issues.filter((item: unknown) => typeof item === "string").slice(0, 6).map((item: string) => item.slice(0, 180))); return; }
      if (event.data.ready === true) { latestReady.current(); return; }
      const { path, line, trace } = event.data;
      if (typeof path === "string" && Object.hasOwn(files, path) && Number.isSafeInteger(line) && typeof trace === "string") {
        latestFault.current({ path, line: lineMap[path]?.[Math.max(0, line - 3)] || line, trace: trace.replace(/[\r\n]+/g, " ").slice(0, 300) });
      }
    }
    window.addEventListener("message", receive);
    const compiler = new Worker(new URL("../../workers/forgePreview.worker.ts", import.meta.url), { type: "module" });
    compiler.onmessage = ({ data }: MessageEvent<{ modules: Record<string, string>; maps: Record<string, string>; fault?: Fault }>) => {
      if (data.fault) {
        latestFault.current(data.fault);
        setDocument(`${policy}<div id="error"></div>${script(`document.getElementById("error").textContent = ${json(data.fault.trace)};`)}`);
        return;
      }
      const { modules } = data;
      for (const [path, map] of Object.entries(data.maps)) lineMap[path] = originalLines(map);
      const entry = ["src/main.tsx", "src/main.jsx", "src/main.js", "src/App.tsx", "src/App.jsx", "index.js"].find(path => Object.hasOwn(modules, path));
      const report = `
        let failed = false;
        const consoleIssues = [];
        const logError = console.error.bind(console);
        console.error = (...args) => {
          if (consoleIssues.length < 4) consoleIssues.push("Console error: " + args.map(String).join(" ").slice(0, 130));
          logError(...args);
        };
        addEventListener("error", event => {
          failed = true;
          const match = /forge-preview\\/([^:]+):(\\d+)/.exec(event.error?.stack || event.filename || "");
          parent.postMessage({ channel: ${json(channel)}, path: match?.[1] || ${json(entry ?? "")},
            line: Number(match?.[2] || event.lineno || 1), trace: String(event.message || "Preview error") }, "*");
        });
        addEventListener("unhandledrejection", event => { throw event.reason instanceof Error ? event.reason : new Error(String(event.reason)); });`;
      const loader = entry ? `
        const modules = ${json(modules)};
        const cache = Object.create(null);
        function load(path) {
          if (cache[path]) return cache[path].exports;
          if (!Object.hasOwn(modules, path)) throw new Error("Unsupported module: " + path);
          const module = cache[path] = { exports: {} };
          const require = name => {
            if (name === "react") return React;
            if (name === "react-dom/client" || name === "react-dom") return ReactDOM;
            if (name === "react/jsx-runtime") {
              const jsx = (type, props, key) => React.createElement(type, key === undefined ? props : { ...props, key });
              return { jsx, jsxs: jsx, Fragment: React.Fragment };
            }
            if (name.endsWith(".css")) return {};
            if (!name.startsWith(".")) throw new Error("Unsupported package: " + name);
            const segments = path.split("/").slice(0, -1);
            for (const part of name.split("/")) {
              if (part === "..") segments.pop(); else if (part !== ".") segments.push(part);
            }
            const base = segments.join("/");
            return load([base, ...[".tsx",".ts",".jsx",".js","/index.tsx","/index.js"].map(ext => base + ext)].find(key => Object.hasOwn(modules, key)) || base);
          };
          new Function("module", "exports", "require", modules[path] + "\\n//# sourceURL=forge-preview/" + path)(module, module.exports, require);
          return module.exports;
        }
        const app = load(${json(entry)});
        if (typeof app.default === "function") ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(app.default));
      ` : "";
      const picker = selecting ? `addEventListener("click", event => {
        const el = event.target;
        if (!(el instanceof Element)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        const text = el.textContent?.trim();
        if (!el.children.length && text && text.length <= 300) parent.postMessage({ channel: ${json(channel)}, element: { tag: el.localName, text } }, "*");
      }, true);` : "";
      const ready = `setTimeout(() => { if (!failed) parent.postMessage({ channel: ${json(channel)}, ready: true }, "*"); }, 180);`;
      const doctor = `setTimeout(() => {
        const issues = [...consoleIssues];
        const width = document.documentElement.clientWidth;
        const elements = [...document.body.querySelectorAll("*")].slice(0, 150);
        if (document.documentElement.scrollWidth > width + 2 || elements.some(element => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && (rect.right > width + 2 || rect.left < -2);
        })) issues.push("Horizontal overflow at " + width + "px viewport width.");
        for (const element of elements) {
          if (issues.length >= 5) break;
          const style = getComputedStyle(element);
          if ((style.overflowX === "hidden" && element.scrollWidth > element.clientWidth + 2) ||
              (style.overflowY === "hidden" && element.scrollHeight > element.clientHeight + 2)) issues.push("Clipped content in " + element.tagName.toLowerCase() + (element.id ? "#" + element.id : ""));
        }
        parent.postMessage({ channel: ${json(channel)}, issues }, "*");
      }, 300);`;
      const styles = Object.entries(files).filter(([path]) => path.endsWith(".css")).map(([, value]) => value).join("\n");
      const standaloneSVG = !entry ? Object.entries(files).find(([path]) => path.endsWith(".svg"))?.[1] : undefined;
      const html = (files["index.html"] ?? standaloneSVG ?? '<main id="root"></main>').replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "");
      setDocument(`<!doctype html>${policy}<style>body{color:#edf3ff;background:radial-gradient(ellipse at top,#232d48,#101422 68%);font:16px system-ui;padding:20px}button{border:1px solid #b5c7ed55;border-radius:999px;background:#e1edff13;color:#eef4ff;padding:8px 12px;cursor:pointer}button:focus-visible{outline:2px solid #aadcf5;outline-offset:3px}${styles.replace(/<\/style/gi, "")}</style>${html}${entry ? script(reactRuntime) + script(domRuntime) : ""}${script(report + picker + loader + ready + doctor)}`);
    };
    compiler.onerror = () => setDocument(`${policy}<p>Preview compiler unavailable.</p>`);
    compiler.postMessage(files);
    return () => { compiler.terminate(); window.removeEventListener("message", receive); };
  }, [files, selecting]);

  return <iframe ref={frame} title="Forge sandbox preview" className="forge-sandbox" sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={document} />;
}
