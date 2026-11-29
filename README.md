# StudyForge — School PDFs to Practice Tests & Exams

StudyForge turns your school PDFs, lecture notes, and study guides (`.pdf`, `.txt`, `.md`) into interactive **Practice Quizzes**, **Timed Exams**, and **Flashcards** directly in your browser — on desktop or phone.

## Use on Your Phone (Live Web App / PWA)

**Live URL:** https://santtujuhana.github.io/studyforge/

1. Open the link above on your phone.
2. **Install it like a native app:**
   - **iPhone / iPad (Safari):** Tap **Share** → **Add to Home Screen**.
   - **Android (Chrome):** Tap **Install App** on the banner (or **⋮** → **Add to Home screen**).
3. Tap the upload zone to pick school PDFs straight from **Files**, **Downloads**, **iCloud**, or **Google Drive**.
4. Once loaded, the built-in **Smart Local Engine** and your saved PDFs work **even offline** (for example on a bus or in an exam study hall).

## Run Locally on Windows

1. Double-click `Start-StudyForge.bat` (starts a local server via `server.ps1` at `http://localhost:8765/`).
2. Or open `index.html` directly in Chrome, Edge, or Firefox.

## Key Features

- **Study Library:** Upload multiple PDFs, tag them by subject (Biology, History, Physics, etc.), search, preview extracted pages, or load built-in sample PDFs.
- **Built-in Smart Local Engine (Free & Offline):** Generates Multiple Choice, True/False, Fill-in-the-Blank, and Short Answer questions plus Flashcards without any API key or internet connection.
- **Optional AI Mode:** Open **AI & Settings** to connect Google Gemini, OpenAI, or a local Ollama / OpenAI-compatible server for deeper conceptual questions and AI short-answer grading.
- **Practice Quiz Mode:** Instant feedback, optional hints, explanations, and exact PDF page citations.
- **Timed Exam Mode:** Live countdown timer, question navigator grid, flag-for-review markers, and full score breakdown by topic & question type.
- **Print / Save PDF & Backup:** Print finished exams (or hide answers to print a blank exam sheet) and export/import `.json` backups between PC and phone.
- **100% Private Storage:** Your PDFs, exams, and history are stored locally in your browser's IndexedDB.
