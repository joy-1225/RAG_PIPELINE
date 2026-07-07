import { useState } from 'react'
import UploadPanel from './components/UploadPanel.jsx'
import ChatWindow from './components/ChatWindow.jsx'

/**
 * App — root component. Holds documentId state that is set when
 * a document is uploaded and passed down to ChatWindow for /chat calls.
 *
 * Uses local component state for the uploaded document ID.
 */
export default function App() {
  const [documentId, setDocumentId] = useState(null)

  return (
    <div className="min-h-screen bg-[#0f1117]">
      {/* Top bar */}
      <header className="border-b border-[#1e2438] px-6 py-4 flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
          <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
          </svg>
        </div>
        <div>
          <h1 className="text-sm font-bold text-slate-100 leading-tight">DocChat</h1>
          <p className="text-xs text-slate-500">Document AI Assistant</p>
        </div>

        {/* Status pill */}
        <div className="ml-auto">
          {documentId ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 bg-emerald-400/10 border border-emerald-400/20 px-2.5 py-1 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Document loaded
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 bg-slate-500/10 border border-slate-500/20 px-2.5 py-1 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
              No document
            </span>
          )}
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-3xl mx-auto px-6 py-8">
        <UploadPanel onUploadSuccess={setDocumentId} isUploaded={!!documentId} />
        <ChatWindow documentId={documentId} />
      </main>
    </div>
  )
}
