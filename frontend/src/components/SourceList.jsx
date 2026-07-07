/**
 * SourceList — renders the source citations returned by /chat.
 * Displayed under each AI answer bubble.
 *
 * sources: Array of { chunk_id: number, page: number|string }
 */
export default function SourceList({ sources }) {
  if (!sources || sources.length === 0) return null

  return (
    <div className="mt-2.5 pt-2.5 border-t border-[#2d3350]">
      <p className="text-xs font-medium text-slate-500 mb-1.5">Sources used</p>
      <div className="flex flex-wrap gap-1.5">
        {sources.map((src, i) => (
          <span
            key={i}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs bg-indigo-500/10 text-indigo-400 border border-indigo-500/20"
          >
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            Chunk {src.chunk_id} · p.{src.page}
          </span>
        ))}
      </div>
    </div>
  )
}
