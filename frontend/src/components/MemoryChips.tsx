import type { StudentMemory } from "../hooks/useStudentMemories";

export function MemoryChips({ memories, onDismiss }: { memories: StudentMemory[]; onDismiss: (id: string) => void }) {
  if (!memories.length) return null;
  return <div className="memory-chips" aria-label="Student context">
    {memories.map(memory => <span className={`memory-chip memory-${memory.kind}`} key={memory.id} title={memory.detail}>
      <span>{memory.label}</span><button type="button" aria-label={`Dismiss ${memory.label}`} onClick={() => onDismiss(memory.id)}>×</button>
    </span>)}
  </div>;
}
