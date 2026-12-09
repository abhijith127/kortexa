interface FileHandle {
  kind: "file";
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(text: string): Promise<void>; close(): Promise<void>; abort(): Promise<void> }>;
}
export interface FolderHandle {
  kind: "directory";
  name: string;
  values(): AsyncIterableIterator<FileHandle | FolderHandle>;
  getDirectoryHandle(name: string): Promise<FolderHandle>;
  getFileHandle(name: string): Promise<FileHandle>;
}

type FolderPicker = (options: { mode: "readwrite" }) => Promise<FolderHandle>;
export const folderPicker = () => (window as Window & { showDirectoryPicker?: FolderPicker }).showDirectoryPicker;

const pathPattern = /^[a-z\d_.-]+(?:\/[a-z\d_.-]+)*$/i;
const safeFile = /\.(?:[cm]?[jt]sx?|json|md|css|html|py|sql|txt)$/i;
const excluded = new Set(["node_modules", "dist", "build", "coverage", "__pycache__", "vendor", "venv", "package-lock.json", "pnpm-lock.yaml"]);

export async function readProjectFolder(directory: FolderHandle) {
  const files: Record<string, string> = Object.create(null);
  let count = 0;
  let visited = 0;
  let skipped = 0;
  async function visit(folder: FolderHandle, prefix = "", depth = 0) {
    for await (const entry of folder.values()) {
      if (++visited > 512 || count === 32) { skipped++; break; }
      const path = prefix + entry.name;
      if (entry.name.startsWith(".") || excluded.has(entry.name) || !pathPattern.test(path) || path.length >= 160 ||
        /(?:secret|credential|private[-_]?key|\.env)/i.test(entry.name)) { skipped++; continue; }
      if (entry.kind === "directory") {
        if (depth < 5) await visit(entry, path + "/", depth + 1);
        else skipped++;
      } else if (safeFile.test(entry.name)) {
        const file = await entry.getFile();
        if (file.size > 40_000) { skipped++; continue; }
        const source = await file.text();
        if (source.includes("\0")) { skipped++; continue; }
        files[path] = source;
        count++;
      }
    }
  }
  await visit(directory);
  return { files, skipped };
}

export async function saveMountedFile(directory: FolderHandle, path: string, original: string, next: string) {
  if (!pathPattern.test(path) || path.split("/").some(segment => segment.startsWith("."))) throw new Error("The path is outside the mounted project.");
  const segments = path.split("/");
  const name = segments.pop()!;
  let parent = directory;
  for (const part of segments) parent = await parent.getDirectoryHandle(part);
  const file = await parent.getFileHandle(name);
  if (await (await file.getFile()).text() !== original) throw new Error("This file changed on disk. Mount the folder again before saving.");
  const stream = await file.createWritable();
  try {
    await stream.write(next);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => undefined);
    throw error;
  }
}
