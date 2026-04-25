# StudyFlow AI - Smart Voice Notes 🚀

StudyFlow AI is a standalone mobile application (built with React and Capacitor) that transforms your voice notes into structured, AI-powered study materials. It uses the Google Gemini 2.5 Flash model for high-speed transcription and intelligent summarization.

## ✨ Features
- **Offline-First**: All your data is stored locally on your device.
- **Standalone**: No backend server needed.
- **AI-Powered**: Automatically generates summaries, detailed notes, and key terms.
- **Multi-lingual**: Supports English, Urdu, Hindi, and Mixed speech, translating everything to English for your notes.
- **Premium UI**: Beautiful glassmorphic design with smooth animations.

## 🛠️ How to use
1. **Clone this repo**.
2. **Install dependencies**:
   ```bash
   cd frontend
   npm install
   ```
3. **Run locally**:
   ```bash
   npm run dev
   ```
4. **Mobile Setup**:
   - Open the app.
   - Tap the **Settings (gear icon)** in the header.
   - Paste your **Gemini API Key** (get one for free at [AI Studio](https://aistudio.google.com/app/apikey)).
   - Your key is saved securely in your phone's local storage and is never sent to any server except Google's.

## 📱 Mobile Build (Capacitor)
- Build the web project: `npm run build`
- Sync with Android: `npx cap sync android`
- Open in Android Studio: `npx cap open android`

## 🔒 Privacy & Security
This project follows professional security standards. **No secrets or API keys are stored in the codebase.** Users provide their own keys, which are stored locally on their devices.
