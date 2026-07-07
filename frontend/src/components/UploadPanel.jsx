import { useState, useRef } from 'react'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

/**
 * UploadPanel — lets the user pick a PDF or .txt file, POST it to /upload,
 * and shows the chunk count on success. Calls onUploadSuccess(documentId)
 * so the parent (App) can store the document_id for subsequent /chat calls.
 */
export default function UploadPanel({ onUploadSuccess, isUploaded }) {
  const [file, setFile] = useState(null)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)   // { chunks, document_id } on success
  const [error, setError] = useState(null)
  const inputRef = useRef(null)

  function handleFileChange(e) {
    setFile(e.target.files[0] || null)
    setResult(null)
    setError(null)
  }

  async function handleUpload() {
    if (!file) return
    setLoading(true)
    setError(null)
    setResult(null)

    const formData = new FormData()
    formData.append('file', file)

    try {
      const res = await fetch(`${API_URL}/upload`, {
        method: 'POST',
        body: formData,
      })
      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.detail || 'Upload failed')
      }

      setResult({ chunks: data.chunks, document_id: data.document_id })
      onUploadSuccess(data.document_id)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-[#1a1f2e] border border-[#2d3350] rounded-xl p-6 mb-6">
      <div className="flex items-center gap-3 mb-4">
        {/* Document icon */}
        <div className="w-9 h-9 rounded-lg bg-indigo-500/20 flex items-center justify-center">
          <svg className="w-5 h-5 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-slate-200 leading-tight">Upload Document</h2>
          <p className="text-xs text-slate-500">PDF or .txt — max file size depends on your system</p>
        </div>
      </div>

      {/* File picker row */}
      <div className="flex gap-3 items-center">
        <input
          id="file-input"
          ref={inputRef}
          type="file"
          accept=".pdf,.txt"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          id="browse-btn"
          onClick={() => inputRef.current?.click()}
          className="flex-1 min-w-0 flex items-center gap-2 px-4 py-2.5 rounded-lg border border-dashed border-[#3d4466] bg-[#0f1117] text-slate-400 hover:border-indigo-500 hover:text-indigo-400 transition-colors text-sm truncate cursor-pointer"
        >
          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
          </svg>
          <span className="truncate">{file ? file.name : 'Choose a file…'}</span>
        </button>

        <button
          id="upload-btn"
          onClick={handleUpload}
          disabled={!file || loading}
          className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-900 disabled:text-indigo-600 text-white text-sm font-medium transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
        >
          {loading ? 'Uploading…' : 'Upload'}
        </button>
      </div>

      {/* Success feedback */}
      {result && (
        <div className="mt-4 flex items-center gap-2 text-sm text-emerald-400 bg-emerald-400/10 border border-emerald-400/20 rounded-lg px-4 py-2.5">
          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          <span>
            Indexed <strong>{result.chunks}</strong> chunks — document ready. Start asking questions below.
          </span>
        </div>
      )}

      {/* Error feedback */}
      {error && (
        <div className="mt-4 flex items-center gap-2 text-sm text-red-400 bg-red-400/10 border border-red-400/20 rounded-lg px-4 py-2.5">
          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
          <span>{error}</span>
        </div>
      )}
    </div>
  )
}
