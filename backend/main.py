import os
import shutil
import tempfile
import sqlite3
import json
from datetime import datetime
from typing import List, Optional
from fastapi import FastAPI, UploadFile, File, HTTPException, Form
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from google import genai
from dotenv import load_dotenv

load_dotenv()

app = FastAPI(title="StudyFlow API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Database Setup ──────────────────────────────────────────────
DB_PATH = os.path.join(os.path.dirname(__file__), "studyflow.db")

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")  # Enable cascade deletes
    return conn

def init_db():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS topics (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            color TEXT DEFAULT '#8b5cf6',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            topic_id INTEGER NOT NULL,
            title TEXT DEFAULT 'Untitled Note',
            content TEXT NOT NULL,
            duration_seconds INTEGER DEFAULT 0,
            language_detected TEXT DEFAULT 'unknown',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (topic_id) REFERENCES topics (id) ON DELETE CASCADE
        )
    ''')
    # Migrations for existing databases
    migrations = [
        "ALTER TABLE topics ADD COLUMN color TEXT DEFAULT '#8b5cf6'",
        "ALTER TABLE notes ADD COLUMN title TEXT DEFAULT 'Untitled Note'",
        "ALTER TABLE notes ADD COLUMN duration_seconds INTEGER DEFAULT 0",
        "ALTER TABLE notes ADD COLUMN language_detected TEXT DEFAULT 'unknown'",
    ]
    for migration in migrations:
        try:
            cursor.execute(migration)
        except sqlite3.OperationalError:
            pass  # Column already exists
    conn.commit()
    conn.close()

init_db()

# ── Configure Gemini ────────────────────────────────────────────
api_key = os.getenv("GEMINI_API_KEY")
if not api_key or "YOUR_" in api_key:
    print("WARNING: GEMINI_API_KEY is not configured in .env")
else:
    print("Gemini API key loaded successfully")

client = genai.Client(api_key=api_key)

# ── Pydantic Models ─────────────────────────────────────────────
class TopicCreate(BaseModel):
    name: str
    color: Optional[str] = "#8b5cf6"

class TopicUpdate(BaseModel):
    name: Optional[str] = None
    color: Optional[str] = None

# ── Topic CRUD ──────────────────────────────────────────────────
@app.get("/topics")
async def get_topics():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT t.*, COUNT(n.id) as note_count 
        FROM topics t 
        LEFT JOIN notes n ON t.id = n.topic_id 
        GROUP BY t.id 
        ORDER BY t.created_at DESC
    """)
    rows = cursor.fetchall()
    conn.close()
    return [dict(row) for row in rows]

@app.post("/topics")
async def create_topic(topic: TopicCreate):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO topics (name, color) VALUES (?, ?)", 
        (topic.name, topic.color)
    )
    topic_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return {"id": topic_id, "name": topic.name, "color": topic.color, "note_count": 0}

@app.patch("/topics/{topic_id}")
async def update_topic(topic_id: int, topic: TopicUpdate):
    conn = get_db()
    cursor = conn.cursor()
    
    updates = []
    values = []
    if topic.name is not None:
        updates.append("name = ?")
        values.append(topic.name)
    if topic.color is not None:
        updates.append("color = ?")
        values.append(topic.color)
    
    if not updates:
        raise HTTPException(status_code=400, detail="Nothing to update")
    
    values.append(topic_id)
    cursor.execute(f"UPDATE topics SET {', '.join(updates)} WHERE id = ?", values)
    conn.commit()
    
    cursor.execute("SELECT * FROM topics WHERE id = ?", (topic_id,))
    row = cursor.fetchone()
    conn.close()
    
    if not row:
        raise HTTPException(status_code=404, detail="Topic not found")
    return dict(row)

@app.delete("/topics/{topic_id}")
async def delete_topic(topic_id: int):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM topics WHERE id = ?", (topic_id,))
    if cursor.rowcount == 0:
        conn.close()
        raise HTTPException(status_code=404, detail="Topic not found")
    conn.commit()
    conn.close()
    return {"status": "deleted"}

# ── Notes CRUD ──────────────────────────────────────────────────
@app.get("/topics/{topic_id}/notes")
async def get_notes(topic_id: int):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT * FROM notes WHERE topic_id = ? ORDER BY created_at DESC", 
        (topic_id,)
    )
    rows = cursor.fetchall()
    conn.close()
    return [dict(row) for row in rows]

@app.delete("/notes/{note_id}")
async def delete_note(note_id: int):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM notes WHERE id = ?", (note_id,))
    if cursor.rowcount == 0:
        conn.close()
        raise HTTPException(status_code=404, detail="Note not found")
    conn.commit()
    conn.close()
    return {"status": "deleted"}

# ── Audio Processing ────────────────────────────────────────────
@app.post("/process-audio")
async def process_audio(
    topic_id: int = Form(...),
    file: UploadFile = File(...)
):
    from google.genai import types

    # Determine file extension from upload
    suffix = ".webm"  # Browser MediaRecorder default
    if file.filename:
        _, ext = os.path.splitext(file.filename)
        if ext:
            suffix = ext

    # Save uploaded file to disk
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        shutil.copyfileobj(file.file, tmp)
        tmp_path = tmp.name

    try:
        # Determine mime type
        mime_type = file.content_type or "audio/webm"
        if mime_type == "application/octet-stream":
            mime_type = "audio/webm"

        # Read audio bytes from the saved temp file (NOT from the consumed stream)
        with open(tmp_path, "rb") as f:
            audio_data = f.read()


        print(f"Processing audio: mime={mime_type}, size={len(audio_data)} bytes")

        if len(audio_data) == 0:
            raise HTTPException(status_code=400, detail="Empty audio file received")

        prompt = """Listen to this audio recording carefully. The speaker may use English, Urdu, Hindi, or a mix of languages.
YOUR MISSION: Transcribe the audio and translate EVERYTHING into English.
Even if the user speaks in Urdu, you MUST respond in English.

You MUST respond with ONLY a valid JSON object (no markdown fences, no extra text):
{
  "title": "A short descriptive title in English",
  "language_detected": "English" or "Urdu" or "Hindi" or "Mixed",
  "summary": "A clear summary in English",
  "notes": "Detailed study notes in English (Markdown)",
  "definitions": "Key terms in English"
}"""

        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=[
                prompt,
                types.Part.from_bytes(data=audio_data, mime_type=mime_type)
            ]
        )
        raw_text = response.text.strip()
        print(f"Gemini raw response (first 200 chars): {raw_text[:200]}")

        # Clean up markdown fences if present
        if raw_text.startswith("```"):
            raw_text = raw_text.split("\n", 1)[1] if "\n" in raw_text else raw_text[3:]
        if raw_text.endswith("```"):
            raw_text = raw_text.rsplit("```", 1)[0]
        raw_text = raw_text.strip()

        # Parse JSON response
        try:
            parsed = json.loads(raw_text)
        except json.JSONDecodeError:
            parsed = {
                "title": "Voice Note",
                "language_detected": "unknown",
                "summary": "Could not parse structured output.",
                "notes": raw_text,
                "definitions": "None found."
            }

        # Build displayable markdown content
        title = parsed.get("title", "Voice Note")
        language = parsed.get("language_detected", parsed.get("language", "unknown"))
        summary = parsed.get("summary", "No summary available.")
        notes = parsed.get("notes", parsed.get("content", "No notes generated."))
        definitions = parsed.get("definitions", "None found.")

        content = f"""## Summary\n{summary}\n\n## Study Notes\n{notes}\n\n## Key Definitions & Formulas\n{definitions}"""

        # Save to database
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute(
            "INSERT INTO notes (topic_id, title, content, language_detected) VALUES (?, ?, ?, ?)",
            (topic_id, title, content, language)
        )
        note_id = cursor.lastrowid
        conn.commit()
        conn.close()

        return {
            "success": True,
            "note_id": note_id,
            "title": title,
            "language": language,
            "content": content
        }

    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Processing Error: {str(e)}")
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)

# ── Health & Stats ──────────────────────────────────────────────
@app.get("/health")
async def health():
    return {"status": "healthy", "version": "2.0.0"}

@app.get("/stats")
async def get_stats():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) as count FROM topics")
    topic_count = cursor.fetchone()["count"]
    cursor.execute("SELECT COUNT(*) as count FROM notes")
    note_count = cursor.fetchone()["count"]
    conn.close()
    return {"topics": topic_count, "notes": note_count}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
