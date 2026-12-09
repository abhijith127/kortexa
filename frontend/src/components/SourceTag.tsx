export function SourceTag({ source }: { source: string }) {
  return <details className="answer-source-tag">
    <summary><span aria-hidden="true">[1]</span> Answer source</summary>
    <p>{source}</p>
  </details>;
}
