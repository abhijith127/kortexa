import { useEffect, useRef, useState } from "react";
import { createContent, listCreations, saveCreation, type Creation, type CreationKind, type VideoMode } from "./creations";

export type CreationJob = { kind: CreationKind; title: string; steps: string[]; preview?: string; videoMode?: VideoMode };
export function useCreations(account: string | undefined) {
  const [items, setItems] = useState<Creation[]>([]);
  const [job, setJob] = useState<CreationJob>();
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Creation>();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CreationKind>();
  const operation = useRef<AbortController>();
  const accountRef = useRef(account);
  accountRef.current = account;

  useEffect(() => {
    let active = true;
    setItems([]); setJob(undefined); setSelected(undefined); setOpen(false); setDraft(undefined); setError("");
    if (account) void listCreations(account).then(records => {
      if (active) setItems(current => [...new Map([...records, ...current].map(item => [item.id, item])).values()]);
    }).catch(() => { if (active) setError("The local library could not be opened."); });
    return () => { active = false; operation.current?.abort(); operation.current = undefined; };
  }, [account]);

  async function persist(record: Creation) {
    setItems(current => [...current, record]);
    setSelected(record);
    setOpen(true);
    try { await saveCreation(record); }
    catch { if (accountRef.current === record.account) setError("This creation is available here, but could not be saved to My Creations."); }
  }

  async function generate(kind: CreationKind, prompt: string, mode: "student" | "family", session: string, original?: Creation, videoMode: VideoMode = original?.videoMode ?? (original?.kind === "video" && !original.model ? "explainer" : "ai")) {
    if (!account || operation.current || !prompt.trim()) return;
    const controller = new AbortController();
    operation.current = controller;
    const title = original?.title ?? prompt.trim().replace(/[.!?]$/, "").slice(0, 90);
    setSelected(undefined); setOpen(true); setError("");
    setJob({ title, kind, videoMode, steps: ["Preparing the request"] });
    try {
      const content = await createContent(kind, prompt, mode, controller.signal,
        message => setJob(current => current ? { ...current, steps: [...current.steps, message] } : current),
        preview => setJob(current => current ? { ...current, preview } : current), videoMode);
      controller.signal.throwIfAborted();
      if (accountRef.current !== account) return;
      const id = crypto.randomUUID();
      setDraft(undefined);
      await persist({ id, family: original?.family ?? id, account, session, kind, title, prompt, time: Date.now(), ...content });
    } catch (cause) {
      if (!controller.signal.aborted && accountRef.current === account) setError(cause instanceof Error ? cause.message : "Could not generate the artifact.");
    } finally {
      if (operation.current === controller) { operation.current = undefined; setJob(undefined); }
    }
  }

  return { items, job, error, selected, setSelected, open, setOpen, draft, setDraft, generate,
    cancel: () => operation.current?.abort(),
    revise: (record: Creation, changes: Partial<Pick<Creation, "slides" | "markdown">>) => persist({ ...record, ...changes, id: crypto.randomUUID(), time: Date.now() }),
    adoptImage: (media: Blob, prompt: string, session: string, source?: Pick<Creation, "model" | "provider">) => {
      if (!account) return;
      const id = crypto.randomUUID();
      return persist({ id, family: id, account, session, kind: "image", title: prompt.slice(0, 90), prompt, time: Date.now(), media, ...source });
    },
  };
}
