# ECHO AI — Windows desktop technical support assistant

## Features
- Gemini-powered technical troubleshooting
- English and Tamil answer selection
- Screenshot/image upload (PNG, JPG, WEBP)
- Voice recording and audio-question processing
- Electron Windows desktop window
- Express backend; API key remains on the backend

## 1. Requirements
Install:
- Node.js LTS (18 or newer; 20+ recommended)
- Visual Studio Code
- Google Gemini API key: https://aistudio.google.com/apikey

## 2. Open the project
Extract the ZIP, open the `echo-ai` folder in VS Code, then open Terminal > New Terminal.

## 3. Install packages
Run:
```bash
npm install
```

## 4. Add your Gemini API key
In the project root, copy `.env.example` and rename the copy to `.env`.
Open `.env` and replace the placeholder:
```env
GEMINI_API_KEY=your_actual_key_here
GEMINI_MODEL=gemini-2.5-flash
PORT=5000
```
Do not share `.env`, commit it to GitHub, or put the key in React code.
If the model is unavailable to your account, choose a model listed for your API key in Google AI Studio and update `GEMINI_MODEL`.

## 5. Run ECHO AI
In the VS Code terminal:
```bash
npm run dev
```
This starts the backend, frontend and Electron desktop window together.
Keep the terminal open while using the app.
The backend health check is http://127.0.0.1:5000/api/health.

## 6. Use the app
- Select English or Tamil from the top-right language menu.
- Type a technical question and press Send.
- Press + to attach a screenshot, type a question, then Send.
- Press the microphone button to start recording; press the square button to stop and submit it.

## Troubleshooting
**API key missing:** confirm the file is named `.env` (not `.env.txt`) and is in the same folder as `package.json`. Restart `npm run dev` after changing it.

**Model not found / not available:** update `GEMINI_MODEL` in `.env` to a model available in your Google AI Studio account.

**Microphone not working:** allow microphone access in Windows Settings > Privacy & security > Microphone. Close other apps using the microphone and restart ECHO AI.

**Audio format error:** this prototype sends the browser's WebM recording to Gemini. If the selected model/account rejects that MIME type, use typed questions or screenshot upload until audio-format conversion is added.

**Port already in use:** close another process using port 5000 or 5173, then run the app again.

## Important
This is a development-ready local prototype. It does not automatically inspect or repair Windows settings. It only provides guidance. Do not upload passwords, OTPs, confidential meeting material, or sensitive screenshots. Gemini free-tier quotas, model availability and data-use terms can change; check the current Google AI Studio terms before using it with private information.

## Current limitation
The `npm run dev` command is for development. It opens Electron and loads the local Vite development server. Creating a distributable Windows installer (`.exe`) needs a separate packaging and backend-launch setup; do not distribute this development build as an installer.
