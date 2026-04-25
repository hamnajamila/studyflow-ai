import { useState, useRef, useEffect, useCallback } from 'react';
import { Mic, Square, Upload, FileText, Sparkles, Plus, ChevronLeft, Trash2, Edit2, Clock, Copy, Check, BookOpen, Settings } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { motion, AnimatePresence } from 'framer-motion';
import './App.css';

// ── Types ──────────────────────────────────────────────────────
interface Topic {
  id: number;
  name: string;
  color: string;
  note_count: number;
  created_at: string;
}

interface Note {
  id: number;
  topic_id: number;
  title: string;
  content: string;
  language_detected: string;
  duration_seconds: number;
  created_at: string;
}

interface Toast {
  message: string;
  type: 'error' | 'success';
}

// ── Gemini API (direct call from phone — no backend needed) ───
const getApiKey = () => localStorage.getItem('sf_api_key') || "";
const GEMINI_URL = (key: string) => `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`;

const COLORS = ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#f43f5e', '#ec4899', '#06b6d4', '#84cc16'];

// ── LocalStorage helpers ──────────────────────────────────────
function loadTopics(): Topic[] {
  try { return JSON.parse(localStorage.getItem('sf_topics') || '[]'); }
  catch { return []; }
}
function saveTopics(topics: Topic[]) {
  localStorage.setItem('sf_topics', JSON.stringify(topics));
}
function loadNotes(): Note[] {
  try { return JSON.parse(localStorage.getItem('sf_notes') || '[]'); }
  catch { return []; }
}
function saveNotes(notes: Note[]) {
  localStorage.setItem('sf_notes', JSON.stringify(notes));
}

// ── Helpers ────────────────────────────────────────────────────
function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function timeAgo(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diff = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return date.toLocaleDateString();
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      // Remove data URL prefix like "data:audio/webm;base64,"
      resolve(result.split(',')[1]);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// ── App ────────────────────────────────────────────────────────
export default function App() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<Topic | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);

  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // UI state
  const [toast, setToast] = useState<Toast | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [editingTopic, setEditingTopic] = useState<Topic | null>(null);
  const [modalName, setModalName] = useState('');
  const [modalColor, setModalColor] = useState(COLORS[0]);
  const [apiKeyInput, setApiKeyInput] = useState(getApiKey());
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [expandedNote, setExpandedNote] = useState<number | null>(null);

  // ── Toast helper ───────────────────────────────────────────
  const showToast = useCallback((message: string, type: 'error' | 'success' = 'error') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  // ── Load data from localStorage on mount ───────────────────
  useEffect(() => {
    setTopics(loadTopics());
  }, []);

  // ── Compute stats from local data ──────────────────────────
  const allNotes = loadNotes();
  const stats = {
    topics: topics.length,
    notes: allNotes.length
  };

  // ── Load notes when topic is selected ──────────────────────
  useEffect(() => {
    if (selectedTopic) {
      const all = loadNotes();
      setNotes(all.filter(n => n.topic_id === selectedTopic.id));
    }
  }, [selectedTopic]);

  // ── Topic CRUD (all local) ─────────────────────────────────
  const handleCreateTopic = () => {
    if (!modalName.trim()) return;
    const newTopic: Topic = {
      id: Date.now(),
      name: modalName.trim(),
      color: modalColor,
      note_count: 0,
      created_at: new Date().toISOString()
    };
    const updated = [newTopic, ...topics];
    setTopics(updated);
    saveTopics(updated);
    setShowNewModal(false);
    setModalName('');
    setSelectedTopic(newTopic);
    showToast(`"${newTopic.name}" created!`, 'success');
  };

  const handleEditTopic = () => {
    if (!editingTopic || !modalName.trim()) return;
    const updated = topics.map(t =>
      t.id === editingTopic.id ? { ...t, name: modalName.trim(), color: modalColor } : t
    );
    setTopics(updated);
    saveTopics(updated);
    if (selectedTopic?.id === editingTopic.id) {
      setSelectedTopic(prev => prev ? { ...prev, name: modalName.trim(), color: modalColor } : prev);
    }
    setEditingTopic(null);
    setModalName('');
    showToast('Topic updated!', 'success');
  };

  const handleDeleteTopic = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Delete this topic and all its notes?')) return;
    const updatedTopics = topics.filter(t => t.id !== id);
    setTopics(updatedTopics);
    saveTopics(updatedTopics);
    // Also delete notes for this topic
    const allN = loadNotes();
    saveNotes(allN.filter(n => n.topic_id !== id));
    if (selectedTopic?.id === id) setSelectedTopic(null);
    showToast('Topic deleted', 'success');
  };

  const handleDeleteNote = (noteId: number) => {
    if (!confirm('Delete this note?')) return;
    const allN = loadNotes();
    saveNotes(allN.filter(n => n.id !== noteId));
    setNotes(prev => prev.filter(n => n.id !== noteId));
    if (selectedTopic) {
      const updated = topics.map(t =>
        t.id === selectedTopic.id ? { ...t, note_count: Math.max(0, t.note_count - 1) } : t
      );
      setTopics(updated);
      saveTopics(updated);
    }
    showToast('Note deleted', 'success');
  };

  // ── Recording ─────────────────────────────────────────────
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        processAudio(blob);
      };

      recorder.start(100);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setRecordingTime(0);
      timerRef.current = setInterval(() => setRecordingTime(t => t + 1), 1000);
    } catch {
      showToast('Microphone access denied. Please allow microphone access.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processAudio(file);
    e.target.value = '';
  };

  // ── Process Audio (calls Gemini directly — no backend!) ───
  const processAudio = async (blob: Blob | File) => {
    if (!selectedTopic) return;
    setIsProcessing(true);

    try {
      const key = getApiKey();
      if (!key) {
        throw new Error("Gemini API Key missing. Please add it in Settings.");
      }

      const base64Audio = await blobToBase64(blob);
      const mimeType = blob.type || 'audio/webm';

      const requestBody = {
        contents: [{
          parts: [
            {
              inline_data: {
                mime_type: mimeType,
                data: base64Audio
              }
            },
            {
              text: `Listen to this audio recording carefully. The speaker may use English, Urdu, Hindi, or a mix of languages.
YOUR MISSION: Transcribe the audio and translate EVERYTHING into English.

You MUST respond with ONLY a valid JSON object (no markdown fences, no extra text):
{
  "title": "A short descriptive title in English (max 8 words)",
  "language_detected": "English" or "Urdu" or "Hindi" or "Mixed",
  "summary": "A clear 2-3 sentence summary in English",
  "notes": "Detailed structured study notes in English using Markdown with ## headings and - bullet points",
  "definitions": "Any key terms or definitions mentioned. Write 'None found.' if none."
}`
            }
          ]
        }]
      };

      const res = await fetch(GEMINI_URL(key), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error?.message || `API error: ${res.status}`);
      }

      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';

      // Clean JSON from potential markdown fences
      let cleanText = rawText.trim();
      if (cleanText.startsWith('```')) {
        cleanText = cleanText.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
      }

      const parsed = JSON.parse(cleanText);

      // Build the note content
      let content = '';
      if (parsed.summary) content += `## Summary\n${parsed.summary}\n\n`;
      if (parsed.notes) content += `## Notes\n${parsed.notes}\n\n`;
      if (parsed.definitions && parsed.definitions !== 'None found.') {
        content += `## Key Terms\n${parsed.definitions}\n`;
      }

      const newNote: Note = {
        id: Date.now(),
        topic_id: selectedTopic.id,
        title: parsed.title || 'Voice Note',
        content: content.trim(),
        language_detected: parsed.language_detected || 'unknown',
        duration_seconds: recordingTime,
        created_at: new Date().toISOString()
      };

      // Save note to localStorage
      const allN = loadNotes();
      allN.unshift(newNote);
      saveNotes(allN);

      // Update topic note count
      const updatedTopics = topics.map(t =>
        t.id === selectedTopic.id ? { ...t, note_count: t.note_count + 1 } : t
      );
      setTopics(updatedTopics);
      saveTopics(updatedTopics);

      // Refresh notes for current topic
      setNotes(allN.filter(n => n.topic_id === selectedTopic.id));
      showToast('Notes generated successfully!', 'success');
    } catch (err: any) {
      console.error('Processing error:', err);
      showToast(err.message || 'Failed to process audio');
    } finally {
      setIsProcessing(false);
      setRecordingTime(0);
    }
  };

  const copyToClipboard = (text: string, noteId: number) => {
    navigator.clipboard.writeText(text);
    setCopiedId(noteId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // ── Open modals ───────────────────────────────────────────
  const openNewTopicModal = () => {
    setModalName('');
    setModalColor(COLORS[0]);
    setShowNewModal(true);
  };

  const openEditTopicModal = (topic: Topic, e: React.MouseEvent) => {
    e.stopPropagation();
    setModalName(topic.name);
    setModalColor(topic.color || COLORS[0]);
    setEditingTopic(topic);
  };

  // ── Render ────────────────────────────────────────────────
  return (
    <div className="app">
      {/* Header */}
      <header className="app-header">
        {selectedTopic && (
          <button className="back-btn" onClick={() => { setSelectedTopic(null); setNotes([]); }}>
            <ChevronLeft size={22} />
          </button>
        )}
        <div className="header-actions">
          <div className="app-logo">
            <svg className="logo-svg" viewBox="0 0 32 32" width="28" height="28" fill="none">
              <defs>
                <linearGradient id="logoGrad" x1="0" y1="0" x2="32" y2="32">
                  <stop offset="0%" stopColor="#8b5cf6"/>
                  <stop offset="100%" stopColor="#3b82f6"/>
                </linearGradient>
              </defs>
              <rect width="32" height="32" rx="8" fill="url(#logoGrad)"/>
              <path d="M16 7l2.5 5.5L24 14l-4 4 1 5.5L16 21l-5 2.5 1-5.5-4-4 5.5-1.5z" fill="white" opacity="0.95"/>
            </svg>
            <span>StudyFlow AI</span>
          </div>
          <button className="settings-btn" onClick={() => setShowSettingsModal(true)}>
            <Settings size={20} />
          </button>
        </div>
      </header>

      <div className="app-body">
        <AnimatePresence mode="wait">
          {!selectedTopic ? (
            /* ── Topics List ────────────────────────────────── */
            <motion.div key="topics" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              {/* Stats */}
              <div className="stats-bar">
                <div className="glass stat-card">
                  <div className="stat-value">{stats.topics}</div>
                  <div className="stat-label">Topics</div>
                </div>
                <div className="glass stat-card">
                  <div className="stat-value">{stats.notes}</div>
                  <div className="stat-label">Notes</div>
                </div>
              </div>

              {/* Section Title */}
              <div className="section-title">
                <h2><BookOpen size={20} /> My Topics</h2>
                <button className="btn btn-primary" onClick={openNewTopicModal}>
                  <Plus size={18} /> New
                </button>
              </div>

              {/* Topic Cards */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {topics.map(topic => (
                  <motion.div
                    key={topic.id}
                    className="glass topic-card"
                    onClick={() => setSelectedTopic(topic)}
                    whileTap={{ scale: 0.98 }}
                    layout
                  >
                    <div className="topic-icon" style={{ background: `${topic.color || COLORS[0]}20`, color: topic.color || COLORS[0] }}>
                      <FileText size={20} />
                    </div>
                    <div className="topic-info">
                      <div className="topic-name">{topic.name}</div>
                      <div className="topic-meta">{topic.note_count || 0} note{topic.note_count !== 1 ? 's' : ''}</div>
                    </div>
                    <div className="topic-actions">
                      <button onClick={(e) => openEditTopicModal(topic, e)} title="Edit"><Edit2 size={15} /></button>
                      <button className="delete" onClick={(e) => handleDeleteTopic(topic.id, e)} title="Delete"><Trash2 size={15} /></button>
                    </div>
                  </motion.div>
                ))}
              </div>

              {/* Empty State */}
              {topics.length === 0 && (
                <div className="empty-state">
                  <div className="empty-state-icon"><Mic size={28} color="var(--text-muted)" /></div>
                  <h3>No topics yet</h3>
                  <p>Create your first topic and start recording voice notes to generate AI-powered study materials.</p>
                  <button className="btn btn-primary btn-lg" style={{ marginTop: '1.5rem' }} onClick={openNewTopicModal}>
                    <Plus size={20} /> Create First Topic
                  </button>
                </div>
              )}
            </motion.div>
          ) : (
            /* ── Topic Detail ───────────────────────────────── */
            <motion.div key="detail" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}>
              {/* Recorder Panel */}
              <div className="glass recorder-panel">
                <h2>{selectedTopic.name}</h2>
                <p>{isRecording ? 'Tap to stop recording' : isProcessing ? 'AI is working...' : 'Tap to start recording'}</p>

                <div className="recorder-controls">
                  {isRecording && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                      <div className="recording-timer">{formatTime(recordingTime)}</div>
                      <div className="recording-label"><div className="recording-dot" /> Recording</div>
                    </motion.div>
                  )}

                  {!isProcessing && (
                    <button
                      className={`record-btn ${isRecording ? 'active' : 'idle'}`}
                      onClick={isRecording ? stopRecording : startRecording}
                    >
                      {isRecording ? <Square size={24} fill="white" color="white" /> : <Mic size={28} color="white" />}
                    </button>
                  )}

                  {isProcessing && (
                    <div className="processing-icon">
                      <Sparkles size={24} color="var(--accent)" />
                    </div>
                  )}

                  {/* File Upload */}
                  {!isRecording && !isProcessing && (
                    <label className="upload-zone">
                      <Upload size={16} style={{ marginRight: '0.4rem', verticalAlign: 'middle' }} />
                      Or upload an audio file
                      <input type="file" accept="audio/*" hidden onChange={handleFileUpload} />
                    </label>
                  )}
                </div>
              </div>

              {/* Processing Shimmer */}
              {isProcessing && (
                <motion.div className="glass processing-card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ marginTop: '0.75rem' }}>
                  <h3 style={{ fontSize: '0.95rem', marginBottom: '1rem', color: 'var(--accent)' }}>
                    ✨ Generating structured notes...
                  </h3>
                  <div className="shimmer" style={{ width: '100%' }} />
                  <div className="shimmer" style={{ width: '85%' }} />
                  <div className="shimmer" style={{ width: '92%' }} />
                  <div className="shimmer" style={{ width: '70%' }} />
                  <div className="shimmer" style={{ width: '80%' }} />
                </motion.div>
              )}

              {/* Notes List */}
              <div className="section-title" style={{ marginTop: '1.5rem' }}>
                <h2><Clock size={18} /> Notes ({notes.length})</h2>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {notes.map(note => (
                  <motion.div
                    key={note.id}
                    className="glass note-card"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    layout
                  >
                    <div className="note-header">
                      <div>
                        <div className="note-title">{note.title || 'Voice Note'}</div>
                        <div className="note-date">{timeAgo(note.created_at)}</div>
                      </div>
                    </div>

                    {note.language_detected && note.language_detected !== 'unknown' && (
                      <span className="note-lang-badge">{note.language_detected}</span>
                    )}

                    <div
                      className="note-content"
                      style={{
                        maxHeight: expandedNote === note.id ? 'none' : '200px',
                        overflow: 'hidden',
                        position: 'relative'
                      }}
                    >
                      <ReactMarkdown>{note.content}</ReactMarkdown>
                      {expandedNote !== note.id && (
                        <div style={{
                          position: 'absolute', bottom: 0, left: 0, right: 0, height: '60px',
                          background: 'linear-gradient(transparent, var(--bg-primary))'
                        }} />
                      )}
                    </div>

                    <div className="note-actions">
                      <button
                        className="btn btn-ghost"
                        style={{ flex: 1 }}
                        onClick={() => setExpandedNote(expandedNote === note.id ? null : note.id)}
                      >
                        {expandedNote === note.id ? 'Collapse' : 'Expand'}
                      </button>
                      <button
                        className="btn btn-ghost"
                        onClick={() => copyToClipboard(note.content, note.id)}
                      >
                        {copiedId === note.id ? <Check size={15} /> : <Copy size={15} />}
                      </button>
                      <button
                        className="btn btn-danger"
                        onClick={() => handleDeleteNote(note.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </div>

              {notes.length === 0 && !isProcessing && (
                <div className="empty-state">
                  <div className="empty-state-icon"><FileText size={28} color="var(--text-muted)" /></div>
                  <h3>No notes yet</h3>
                  <p>Record your first voice note and watch AI transform it into structured study materials.</p>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── New/Edit Topic Modal ──────────────────────────── */}
      <AnimatePresence>
        {(showNewModal || editingTopic) && (
          <motion.div
            className="modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => { setShowNewModal(false); setEditingTopic(null); }}
          >
            <motion.div
              className="glass modal-card"
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              onClick={(e) => e.stopPropagation()}
            >
              <h3>{editingTopic ? 'Edit Topic' : 'New Topic'}</h3>
              <input
                className="input"
                placeholder="e.g. Big Data, Biology, History"
                value={modalName}
                onChange={(e) => setModalName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (editingTopic ? handleEditTopic() : handleCreateTopic())}
                autoFocus
              />
              <div className="color-picker">
                {COLORS.map(c => (
                  <div
                    key={c}
                    className={`color-dot ${modalColor === c ? 'selected' : ''}`}
                    style={{ background: c }}
                    onClick={() => setModalColor(c)}
                  />
                ))}
              </div>
              <div className="modal-actions">
                <button className="btn btn-primary" onClick={editingTopic ? handleEditTopic : handleCreateTopic}>
                  {editingTopic ? 'Save' : 'Create'}
                </button>
                <button className="btn btn-ghost" onClick={() => { setShowNewModal(false); setEditingTopic(null); }}>
                  Cancel
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Settings Modal ─────────────────────────────── */}
      <AnimatePresence>
        {showSettingsModal && (
          <motion.div
            className="modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowSettingsModal(false)}
          >
            <motion.div
              className="glass modal-card"
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              onClick={(e) => e.stopPropagation()}
            >
              <h3>Settings</h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
                Enter your Gemini API Key. It is stored locally on your device.
              </p>
              <input
                className="input"
                type="password"
                placeholder="Paste Gemini API Key here"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
              />
              <div className="modal-actions">
                <button className="btn btn-primary" onClick={() => {
                  localStorage.setItem('sf_api_key', apiKeyInput);
                  setShowSettingsModal(false);
                  showToast('API Key saved!', 'success');
                }}>
                  Save Key
                </button>
                <button className="btn btn-ghost" onClick={() => setShowSettingsModal(false)}>
                  Cancel
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Toast ─────────────────────────────────────────── */}
      <AnimatePresence>
        {toast && (
          <motion.div
            className={`toast ${toast.type}`}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
          >
            <span>{toast.message}</span>
            <button onClick={() => setToast(null)}>×</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
