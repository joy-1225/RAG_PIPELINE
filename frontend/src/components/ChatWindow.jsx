import { useState, useRef, useEffect } from 'react'
import SourceList from './SourceList.jsx'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

/**
 * ChatWindow — question input + scrollable message list.
 * Each AI turn includes an answer string and a SourceList with chunk citations.
 *
 * Props:
 *   documentId — the document_id returned by /upload; null until a doc is loaded.
 */
export default function ChatWindow({ documentId }) {
  // messages: Array of { role: 'user'|'ai', text: string, sources?: Array }
  const [messages, setMessages] = useState([])
  const [question, setQuestion] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const bottomRef = useRef(null)

  // Auto-scroll to the latest message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  async function handleSend() {
    const q = question.trim()
    if (!q || !documentId || loading) return

    // Append the user message before the API response returns
    setMessages(prev => [...prev, { role: 'user', text: q }])
    setQuestion('')
    setLoading(true)
    setError(null)

    try {
      const res = await fetch(`${API_URL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, document_id: documentId }),
      })
      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.detail || 'Chat request failed')
      }

      setMessages(prev => [
        ...prev,
        { role: 'ai', text: data.answer, sources: data.sources },
      ])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // Allow sending with Enter
  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const isDisabled = !documentId

  return (
    <div className="bg-[#1a1f2e] border border-[#2d3350] rounded-xl flex flex-col" style={{ height: '520px' }}>
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-4 border-b border-[#2d3350]">
        <div className="w-9 h-9 rounded-lg bg-purple-500/20 flex items-center justify-center">
          <svg className="w-5 h-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
          </svg>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-slate-200 leading-tight">Ask a Question</h2>
          <p className="text-xs text-slate-500">
            {isDisabled ? 'Upload a document first to start chatting' : 'Document loaded — ask anything about it'}
          </p>
        </div>
      </div>

      {/* Message list */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 chat-scroll">
        {messages.length === 0 && !isDisabled && (
          <div className="flex flex-col items-center justify-center h-full text-slate-600 text-sm gap-2">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            <span>Type a question about the document below</span>
          </div>
        )}

        {messages.length === 0 && isDisabled && (
          <div className="flex flex-col items-center justify-center h-full text-slate-700 text-sm gap-2">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
            <span>Upload a document to unlock the chat</span>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {msg.role === 'user' ? (
              // User message
              <div className="max-w-[75%] bg-indigo-600/20 border border-indigo-500/30 rounded-xl rounded-tr-sm px-4 py-3 text-sm text-slate-200 leading-relaxed">
                {msg.text}
              </div>
            ) : (
              // Assistant message
              <div className="max-w-[85%] bg-[#0f1117] border border-[#2d3350] rounded-xl rounded-tl-sm px-4 py-3">
                <div className="flex items-center gap-1.5 mb-2">
                  <div className="w-4 h-4 rounded-full bg-gradient-to-br from-purple-400 to-indigo-500 shrink-0" />
                  <span className="text-xs font-medium text-slate-500">DocChat AI</span>
                </div>
                <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                <SourceList sources={msg.sources} />
              </div>
            )}
          </div>
        ))}

        {/* Typing indicator while waiting for AI response */}
        {loading && (
          <div className="flex justify-start">
            <div className="bg-[#0f1117] border border-[#2d3350] rounded-xl rounded-tl-sm px-4 py-3 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-indigo-500 animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="w-2 h-2 rounded-full bg-indigo-500 animate-bounce" style={{ animationDelay: '150ms' }} />
              <span className="w-2 h-2 rounded-full bg-indigo-500 animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
          </div>
        )}

        {/* Error message inline in the chat */}
        {error && (
          <div className="text-xs text-red-400 bg-red-400/10 border border-red-400/20 rounded-lg px-3 py-2">
            Error: {error}
          </div>
        )}

        {/* Invisible anchor to scroll into view */}
        <div ref={bottomRef} />
      </div>

      {/* Input row */}
      <div className="px-5 py-4 border-t border-[#2d3350]">
        <div className="flex gap-3">
          <input
            id="question-input"
            type="text"
            value={question}
            onChange={e => setQuestion(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isDisabled || loading}
            placeholder={isDisabled ? 'Upload a document first…' : 'Ask something about the document…'}
            className="flex-1 bg-[#0f1117] border border-[#2d3350] rounded-lg px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-indigo-500 disabled:opacity-40 transition-colors"
          />
          <button
            id="send-btn"
            onClick={handleSend}
            disabled={isDisabled || loading || !question.trim()}
            className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-900 disabled:text-indigo-700 text-white text-sm font-medium transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  )
}
