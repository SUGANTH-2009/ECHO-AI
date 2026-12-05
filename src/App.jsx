
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkBreaks from "remark-breaks";
import "./style.css";

const API = "http://127.0.0.1:5000";

const welcome = {
  role: "assistant",
  text: "Hi! I'm ECHO AI. Tell me what technical problem you're facing. You can type, upload a screenshot, or record your voice."
};

function makeChatTitle(text) {
  const cleaned = String(text || "").replace(/\s+/g, " ").trim();

  if (!cleaned) return "New conversation";

  const words = cleaned.split(" ");
  let title = words.slice(0, 6).join(" ");

  if (title.length > 42) {
    title = title.slice(0, 39).trimEnd() + "...";
  }

  return title;
}

const styles = {
  page: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#f3f6fc",
    padding: "20px",
    fontFamily: "Arial, sans-serif"
  },
  card: {
    width: "100%",
    maxWidth: "420px",
    background: "#ffffff",
    padding: "35px",
    borderRadius: "16px",
    boxShadow: "0 8px 35px rgba(0,0,0,0.10)"
  },
  logo: {
    textAlign: "center",
    color: "#2563eb",
    fontSize: "32px",
    fontWeight: "bold",
    marginBottom: "5px"
  },
  subtitle: {
    textAlign: "center",
    color: "#64748b",
    fontSize: "12px",
    letterSpacing: "2px",
    marginBottom: "28px"
  },
  heading: {
    textAlign: "center",
    color: "#172033",
    marginBottom: "8px"
  },
  description: {
    textAlign: "center",
    color: "#64748b",
    fontSize: "14px",
    marginBottom: "25px"
  },
  label: {
    display: "block",
    color: "#263449",
    fontSize: "14px",
    fontWeight: "bold",
    marginBottom: "7px"
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "12px",
    border: "1px solid #cbd5e1",
    borderRadius: "8px",
    marginBottom: "17px",
    fontSize: "15px",
    outlineColor: "#2563eb"
  },
  button: {
    width: "100%",
    padding: "13px",
    background: "#2563eb",
    color: "white",
    border: "none",
    borderRadius: "8px",
    fontSize: "16px",
    fontWeight: "bold",
    cursor: "pointer",
    marginTop: "5px"
  },
  switch: {
    border: "none",
    background: "none",
    color: "#2563eb",
    cursor: "pointer",
    fontWeight: "bold",
    fontSize: "14px"
  },
  error: {
    background: "#fee2e2",
    color: "#991b1b",
    padding: "10px",
    borderRadius: "7px",
    fontSize: "13px",
    marginBottom: "15px"
  }
};

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem("echo-ai-token") || "");
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authMode, setAuthMode] = useState("login");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");

  const [authForm, setAuthForm] = useState({
    name: "",
    loginId: "",
    email: "",
    password: ""
  });

  const [messages, setMessages] = useState([welcome]);
  const [input, setInput] = useState("");
  const [language, setLanguage] = useState("en");
  const [image, setImage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [status, setStatus] = useState("Checking connection...");
  const [history, setHistory] = useState([]);
  const [activeChatId, setActiveChatId] = useState("");
  const [showHistory, setShowHistory] = useState(true);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [deletingChatId, setDeletingChatId] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [profilePhoto, setProfilePhoto] = useState(null);
  const [profilePhotoLoading, setProfilePhotoLoading] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState("");
  const [settingsError, setSettingsError] = useState("");
  const profilePhotoRef = useRef(null);

  const fileRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const bottomRef = useRef(null);
  const promoteChatRef = useRef(0);

  const authHeaders = {
    Authorization: `Bearer ${token}`
  };

  // Check saved login session when ECHO AI starts.
  useEffect(() => {
    async function checkSession() {
      if (!token) {
        setAuthChecking(false);
        return;
      }

      try {
        const response = await fetch(`${API}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` }
        });

        if (!response.ok) throw new Error("Session expired");

        const data = await response.json();
        setUser(data.user);
        setProfilePhoto(data.user.profilePhoto || null);
      } catch {
        localStorage.removeItem("echo-ai-token");
        setToken("");
        setUser(null);
      } finally {
        setAuthChecking(false);
      }
    }

    checkSession();
  }, []);

  // Check backend connection.
  useEffect(() => {
    fetch(`${API}/api/health`)
      .then((r) => r.json())
      .then(() => setStatus("AI service connected"))
      .catch(() => setStatus("Backend not connected — start the app with npm run dev"));
  }, []);

  // Load this user's conversations after login.
  useEffect(() => {
    if (!token || !user) return;

    let cancelled = false;

    async function loadHistory() {
      setHistoryLoaded(false);

      try {
        const response = await fetch(`${API}/api/history`, {
          headers: { Authorization: `Bearer ${token}` }
        });

        if (!response.ok) throw new Error("Could not load chat history");

        const data = await response.json();
        if (cancelled) return;

        const savedChats = data.history || [];
        setHistory(savedChats);

        // Always start a fresh conversation after login. Previous chats remain
        // available in the sidebar and are opened only when the user selects them.
        setActiveChatId(`chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
        setMessages([welcome]);
        setInput("");
        setImage(null);
      } catch (error) {
        if (!cancelled) {
          setStatus(error.message);
          setActiveChatId(Date.now().toString());
          setMessages([welcome]);
        }
      } finally {
        if (!cancelled) setHistoryLoaded(true);
      }
    }

    loadHistory();

    return () => {
      cancelled = true;
    };
  }, [token, user]);

  // Save conversations without changing their history position unless the user sends a new message.
  useEffect(() => {
    if (!token || !user || !historyLoaded || !activeChatId) return;

    if (!messages.some((message) => message.role === "user")) return;

    // A value greater than zero means the user has sent a new message in this chat.
    const promotionVersion = promoteChatRef.current;
    const promoteToTop = promotionVersion > 0;

    const saveTimer = setTimeout(async () => {
      try {
        const response = await fetch(
          `${API}/api/history/${encodeURIComponent(activeChatId)}`,
          {
            method: "POST",
            headers: {
              ...authHeaders,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ messages })
          }
        );

        if (response.status === 401) {
          logout();
          return;
        }

        if (!response.ok) {
          throw new Error("Chat history could not be saved");
        }

        const firstUserMessage = messages.find(
          (message) => message.role === "user"
        );

        setHistory((old) => {
          const savedChat = {
            id: activeChatId,
            title: makeChatTitle(firstUserMessage?.text),
            messages,
            updatedAt: new Date().toISOString()
          };

          const existing = old.some((chat) => chat.id === activeChatId);

          if (!existing) {
            return [savedChat, ...old];
          }

          const updated = old.map((chat) =>
            chat.id === activeChatId ? savedChat : chat
          );

          if (!promoteToTop) {
            return updated;
          }

          return [
            savedChat,
            ...updated.filter((chat) => chat.id !== activeChatId)
          ];
        });

        // Do not clear a newer promotion request that may have happened while this save was running.
        if (promoteToTop && promoteChatRef.current === promotionVersion) {
          promoteChatRef.current = 0;
        }
      } catch (error) {
        console.error("History saving error:", error);
      }
    }, 500);

    return () => clearTimeout(saveTimer);
  }, [messages, token, user, activeChatId, historyLoaded]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  // LOGIN AND REGISTRATION
  async function submitAuth(event) {
    event.preventDefault();
    setAuthError("");

    if (authLoading) return;

    setAuthLoading(true);

    try {
      const endpoint = authMode === "register" ? "register" : "login";

      const response = await fetch(`${API}/api/auth/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(authForm)
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Authentication failed");
      }

      // After registration, go to login instead of opening chatbot.
if (authMode === "register") {
  setAuthMode("login");

  setAuthForm({
    name: "",
    loginId: data.user.loginId,
    email: "",
    password: ""
  });

  setAuthError("Account created successfully! Please log in.");
  return;
}

// Normal login
localStorage.setItem("echo-ai-token", data.token);
promoteChatRef.current = 0;
setToken(data.token);
setUser(data.user);
setProfilePhoto(data.user.profilePhoto || null);
setHistory([]);
setMessages([welcome]);
setActiveChatId("");
setHistoryLoaded(false);
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthLoading(false);
    }
  }

  function logout() {
    promoteChatRef.current = 0;
    localStorage.removeItem("echo-ai-token");
    setToken("");
    setUser(null);
    setProfilePhoto(null);
    setShowSettings(false);
    setHistory([]);
    setMessages([welcome]);
    setActiveChatId("");
    setHistoryLoaded(false);
    setInput("");
    setImage(null);
    setAuthForm({
      name: "",
      loginId: "",
      email: "",
      password: ""
    });
    setAuthMode("login");
    setAuthError("");
  }

  async function updatePassword(event) {
    event.preventDefault();
    setSettingsMessage("");
    setSettingsError("");

    if (passwordForm.newPassword.length < 8) {
      setSettingsError("New password must contain at least 8 characters.");
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setSettingsError("New password and confirmation do not match.");
      return;
    }

    setPasswordLoading(true);
    try {
      const response = await fetch(`${API}/api/profile/password`, {
        method: "PUT",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: passwordForm.currentPassword, newPassword: passwordForm.newPassword })
      });
      const data = await response.json();
      if (response.status === 401) {
        logout();
        throw new Error("Your login session expired. Please log in again.");
      }
      if (!response.ok) throw new Error(data.error || "Password could not be updated.");
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setSettingsMessage("Password updated successfully.");
    } catch (error) {
      setSettingsError(error.message);
    } finally {
      setPasswordLoading(false);
    }
  }

  async function updateProfilePhoto(file) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setSettingsError("Choose a PNG, JPG or WEBP profile photo.");
      return;
    }
    if (file.size > 1024 * 1024) {
      setSettingsError("Profile photo must be smaller than 1 MB.");
      return;
    }

    setSettingsError("");
    setSettingsMessage("");
    setProfilePhotoLoading(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Could not read this image."));
        reader.readAsDataURL(file);
      });
      const response = await fetch(`${API}/api/profile/photo`, {
        method: "PUT",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ profilePhoto: dataUrl })
      });
      const data = await response.json();
      if (response.status === 401) {
        logout();
        throw new Error("Your login session expired. Please log in again.");
      }
      if (!response.ok) throw new Error(data.error || "Profile photo could not be saved.");
      setProfilePhoto(data.profilePhoto);
      setUser((old) => old ? { ...old, profilePhoto: data.profilePhoto } : old);
      setSettingsMessage("Profile photo updated successfully.");
    } catch (error) {
      setSettingsError(error.message);
    } finally {
      setProfilePhotoLoading(false);
      if (profilePhotoRef.current) profilePhotoRef.current.value = "";
    }
  }

  function addMessage(role, text) {
    setMessages((old) => [...old, { role, text }]);
  }

  // CHAT
  async function sendMessage(event) {
    event?.preventDefault();
    if (busy) return;

    const question = input.trim();
    if (!question && !image) return;

    if (!activeChatId) setActiveChatId(Date.now().toString());

    const selectedImage = image;
    setInput("");
    setImage(null);
    if (fileRef.current) fileRef.current.value = "";

    const userText = question || "Please check this screenshot.";
    promoteChatRef.current += 1;
    addMessage("user", userText + (selectedImage ? `\n📎 ${selectedImage.name}` : ""));
    setBusy(true);

    try {
      const form = new FormData();
      form.append("message", question);
      form.append("language", language);

      form.append("history", JSON.stringify(
        messages.slice(-8).map((m) => ({
          role: m.role,
          text: m.text
        }))
      ));

      if (selectedImage) form.append("image", selectedImage);

      const response = await fetch(`${API}/api/chat`, {
        method: "POST",
        headers: authHeaders,
        body: form
      });

      const data = await response.json();

      if (response.status === 401) {
        logout();
        throw new Error("Your login session expired. Please log in again.");
      }

      if (!response.ok) throw new Error(data.error || "Request failed");

      addMessage("assistant", data.answer);
    } catch (error) {
      addMessage("assistant", `Sorry, I couldn't complete that request.\n\n${error.message}`);
    } finally {
      setBusy(false);
    }
  }

  // VOICE
  async function startRecording() {
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error("Voice recording is not supported in this environment.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      const options = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? { mimeType: "audio/webm;codecs=opus" }
        : {};

      const recorder = new MediaRecorder(stream, options);
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());

        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm"
        });

        await sendVoice(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch (error) {
      addMessage("assistant", `Microphone error: ${error.message}\nPlease allow microphone access and try again.`);
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  }

  async function sendVoice(blob) {
    if (!activeChatId) setActiveChatId(Date.now().toString());

    promoteChatRef.current += 1;
    addMessage("user", "🎙️ Voice recording sent");
    setBusy(true);

    try {
      const form = new FormData();
      form.append("language", language);
      form.append("audio", blob, "voice-question.webm");

      const response = await fetch(`${API}/api/voice`, {
        method: "POST",
        headers: authHeaders,
        body: form
      });

      const data = await response.json();

      if (response.status === 401) {
        logout();
        throw new Error("Your login session expired. Please log in again.");
      }

      if (!response.ok) throw new Error(data.error || "Voice request failed");

      addMessage("assistant", data.answer);
    } catch (error) {
      addMessage("assistant", `Voice processing failed: ${error.message}\nTry a shorter recording or type your question.`);
    } finally {
      setBusy(false);
    }
  }

  // IMAGE
  function handleImage(file) {
    if (!file) return;

    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      addMessage("assistant", "Please select a PNG, JPG or WEBP image.");
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      addMessage("assistant", "That image is larger than 8 MB. Please choose a smaller image.");
      return;
    }

    setImage(file);
  }

  // NEW CONVERSATION
  function clearChat() {
    promoteChatRef.current = 0;
    setActiveChatId(Date.now().toString());
    setMessages([welcome]);
    setInput("");
    setImage(null);

    if (fileRef.current) fileRef.current.value = "";
  }

  // DELETE A SAVED CONVERSATION
  async function deleteHistoryChat(chat, event) {
    event?.stopPropagation();

    const confirmed = window.confirm(
      `Delete "${chat.title || "this conversation"}"?\n\nThis conversation will be permanently removed from your chat history.`
    );

    if (!confirmed || deletingChatId) return;

    setDeletingChatId(chat.id);

    try {
      const response = await fetch(
        `${API}/api/history/${encodeURIComponent(chat.id)}`,
        {
          method: "DELETE",
          headers: authHeaders
        }
      );

      const data = await response.json().catch(() => ({}));

      if (response.status === 401) {
        logout();
        throw new Error("Your login session expired. Please log in again.");
      }

      if (!response.ok) {
        throw new Error(data.error || "Could not delete this conversation.");
      }

      setHistory((old) => old.filter((item) => item.id !== chat.id));

      if (activeChatId === chat.id) {
        promoteChatRef.current = 0;
        setActiveChatId(Date.now().toString());
        setMessages([welcome]);
        setInput("");
        setImage(null);
        if (fileRef.current) fileRef.current.value = "";
      }
    } catch (error) {
      setStatus(error.message || "Could not delete this conversation.");
    } finally {
      setDeletingChatId("");
    }
  }

  // OPEN OLD CONVERSATION
  function openHistoryChat(chat) {
    if (deletingChatId) return;
    promoteChatRef.current = 0;
    setActiveChatId(chat.id);
    setMessages(chat.messages || [welcome]);
    setInput("");
    setImage(null);

    if (fileRef.current) fileRef.current.value = "";
  }

  // AUTHENTICATION LOADING SCREEN
  if (authChecking) {
    return (
      <div className="echo-auth-page">
        <div className="echo-auth-loader">
          <div className="echo-auth-logo">E</div>
          <h2>ECHO AI</h2>
          <p>Preparing your workspace...</p>
          <div className="echo-auth-loading-bar"><span /></div>
        </div>
        <style>{`
          .echo-auth-page {
            min-height: 100vh; width: 100%; box-sizing: border-box;
            display: flex; align-items: center; justify-content: center;
            padding: 28px; color: #eef5ff;
            background: radial-gradient(circle at 15% 15%, rgba(35,105,220,.28), transparent 34%),
                        radial-gradient(circle at 85% 85%, rgba(20,190,210,.16), transparent 32%),
                        #071426;
            font-family: Inter, Segoe UI, Arial, sans-serif;
          }
          .echo-auth-loader { text-align: center; }
          .echo-auth-logo {
            width: 62px; height: 62px; margin: 0 auto 16px; display: grid;
            place-items: center; border-radius: 19px; font-size: 34px; font-weight: 800;
            color: white; background: linear-gradient(135deg,#3678ff,#16c4d8);
            box-shadow: 0 12px 38px rgba(35,130,255,.35);
          }
          .echo-auth-loader h2 { margin: 0; letter-spacing: 3px; font-size: 21px; }
          .echo-auth-loader p { color: #91a8c5; font-size: 13px; margin: 9px 0 22px; }
          .echo-auth-loading-bar { width: 170px; height: 3px; overflow: hidden; margin: auto; border-radius: 9px; background: #1d3552; }
          .echo-auth-loading-bar span { display: block; width: 45%; height: 100%; border-radius: 9px; background: #36c6e5; animation: echoAuthLoad 1.2s ease-in-out infinite; }
          @keyframes echoAuthLoad { from { transform: translateX(-110%); } to { transform: translateX(245%); } }
        `}</style>
      </div>
    );
  }

  // LOGIN AND REGISTER SCREENS
  if (!user) {
    const registrationSuccess = authError.toLowerCase().includes("successfully");

    return (
      <div className="echo-auth-page">
        <div className="echo-auth-glow echo-auth-glow-one" />
        <div className="echo-auth-glow echo-auth-glow-two" />

        <div className="echo-auth-layout">
          <section className="echo-auth-intro">
            <div className="echo-auth-brand">
              <div className="echo-auth-brand-mark">E</div>
              <div>
                <div className="echo-auth-brand-name">ECHO AI</div>
                <div className="echo-auth-brand-caption">TECH SUPPORT ASSISTANT</div>
              </div>
            </div>

            <div className="echo-auth-intro-content">
              <div className="echo-auth-eyebrow">
                <span className="echo-auth-live-dot" />
                YOUR PERSONAL TECH COMPANION
              </div>
              <h1>
                Technology troubles?
                <span> We’re here to help.</span>
              </h1>
              <p className="echo-auth-intro-text">
                Get clear, step-by-step support for your computer, devices and everyday technical problems.
              </p>

              <div className="echo-auth-feature-list">
                <div className="echo-auth-feature">
                  <div className="echo-auth-feature-icon">⌘</div>
                  <div><strong>Simple solutions</strong><small>Easy instructions, one step at a time</small></div>
                </div>
                <div className="echo-auth-feature">
                  <div className="echo-auth-feature-icon">◉</div>
                  <div><strong>Screenshot support</strong><small>Share an error or screen for guidance</small></div>
                </div>
                <div className="echo-auth-feature">
                  <div className="echo-auth-feature-icon">♫</div>
                  <div><strong>Talk or type</strong><small>Ask questions in English or Tamil</small></div>
                </div>
              </div>
            </div>

            <div className="echo-auth-footer">SMARTER SUPPORT. LESS STRESS.</div>
          </section>

          <section className="echo-auth-form-side">
            <div className="echo-auth-card">
              <div className="echo-auth-mobile-brand">
                <div className="echo-auth-brand-mark">E</div>
                <strong>ECHO AI</strong>
              </div>

              <div className="echo-auth-card-top">
                <div className="echo-auth-card-tag">{authMode === "login" ? "WELCOME BACK" : "GET STARTED"}</div>
                <h2>{authMode === "login" ? "Sign in to ECHO AI" : "Create your account"}</h2>
                <p>
                  {authMode === "login"
                    ? "Enter your details to continue to your support workspace."
                    : "Create an account to keep your conversations saved."}
                </p>
              </div>

              {authError && (
                <div className={`echo-auth-alert ${registrationSuccess ? "success" : ""}`} role="alert">
                  <span>{registrationSuccess ? "✓" : "!"}</span>
                  {authError}
                </div>
              )}

              <form className="echo-auth-form" onSubmit={submitAuth}>
                {authMode === "register" && (
                  <>
                    <label className="echo-auth-label" htmlFor="echo-full-name">Full name</label>
                    <div className="echo-auth-input-wrap">
                      <span className="echo-auth-input-icon">◌</span>
                      <input
                        id="echo-full-name"
                        className="echo-auth-input"
                        type="text"
                        placeholder="Enter your name"
                        value={authForm.name}
                        onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                        required
                        minLength={2}
                        maxLength={60}
                        autoComplete="name"
                      />
                    </div>

                    <label className="echo-auth-label" htmlFor="echo-email">Email <span>(optional)</span></label>
                    <div className="echo-auth-input-wrap">
                      <span className="echo-auth-input-icon">✉</span>
                      <input
                        id="echo-email"
                        className="echo-auth-input"
                        type="email"
                        placeholder="Enter your email"
                        value={authForm.email}
                        onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                        autoComplete="email"
                      />
                    </div>
                  </>
                )}

                <label className="echo-auth-label" htmlFor="echo-login-id">Login ID</label>
                <div className="echo-auth-input-wrap">
                  <span className="echo-auth-input-icon">◎</span>
                  <input
                    id="echo-login-id"
                    className="echo-auth-input"
                    type="text"
                    placeholder="Enter your Login ID"
                    value={authForm.loginId}
                    onChange={(e) => setAuthForm({ ...authForm, loginId: e.target.value })}
                    required
                    autoComplete="username"
                  />
                </div>
                {authMode === "register" && (
                  <div className="echo-auth-hint">Use 4–20 letters, numbers or underscores.</div>
                )}

                <label className="echo-auth-label" htmlFor="echo-password">Password</label>
                <div className="echo-auth-input-wrap">
                  <span className="echo-auth-input-icon">⌑</span>
                  <input
                    id="echo-password"
                    className="echo-auth-input"
                    type="password"
                    placeholder="Enter your password"
                    value={authForm.password}
                    onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete={authMode === "login" ? "current-password" : "new-password"}
                  />
                </div>
                {authMode === "register" && (
                  <div className="echo-auth-hint">Password must contain at least 8 characters.</div>
                )}

                <button className="echo-auth-submit" type="submit" disabled={authLoading}>
                  <span>
                    {authLoading
                      ? "Please wait..."
                      : authMode === "login"
                        ? "Sign in"
                        : "Create account"}
                  </span>
                  {!authLoading && <span className="echo-auth-submit-arrow">→</span>}
                </button>
              </form>

              <div className="echo-auth-switch">
                {authMode === "login" ? "New to ECHO AI?" : "Already have an account?"}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode(authMode === "login" ? "register" : "login");
                    setAuthError("");
                  }}
                >
                  {authMode === "login" ? "Create an account" : "Sign in"}
                </button>
              </div>

              <div className="echo-auth-secure-note">
                <span>▣</span> Your account and conversations are kept private on this device.
              </div>
            </div>
            <div className="echo-auth-copyright">© ECHO AI · TECH SUPPORT ASSISTANT</div>
          </section>
        </div>

        <style>{`
          .echo-auth-page {
            min-height: 100vh; width: 100%; box-sizing: border-box; position: relative;
            overflow: hidden; display: flex; align-items: center; justify-content: center;
            padding: 34px; color: #edf5ff;
            background: radial-gradient(ellipse at 12% 12%, rgba(29,103,205,.28), transparent 38%),
                        radial-gradient(ellipse at 88% 88%, rgba(15,180,196,.16), transparent 35%),
                        linear-gradient(135deg,#071426 0%,#0a1b32 55%,#08172a 100%);
            font-family: Inter, "Segoe UI", Arial, sans-serif;
          }
          .echo-auth-glow { position: absolute; border-radius: 50%; filter: blur(2px); pointer-events: none; }
          .echo-auth-glow-one { width: 340px; height: 340px; top: -190px; right: 12%; background: rgba(42,112,255,.10); }
          .echo-auth-glow-two { width: 420px; height: 420px; bottom: -270px; left: 12%; background: rgba(23,194,208,.08); }
          .echo-auth-layout {
            position: relative; z-index: 1; width: min(1120px,100%); min-height: 650px;
            display: grid; grid-template-columns: 1fr 480px; overflow: hidden;
            border: 1px solid rgba(160,190,230,.16); border-radius: 27px;
            background: rgba(12,31,54,.64); box-shadow: 0 30px 100px rgba(0,0,0,.34);
            backdrop-filter: blur(22px);
          }
          .echo-auth-intro { padding: 48px 52px 35px; display: flex; flex-direction: column; justify-content: space-between; }
          .echo-auth-brand { display: flex; align-items: center; gap: 13px; }
          .echo-auth-brand-mark {
            width: 46px; height: 46px; flex: 0 0 46px; display: grid; place-items: center;
            border-radius: 14px; color: white; font-size: 27px; font-weight: 850;
            background: linear-gradient(140deg,#4385ff,#13bfd1); box-shadow: 0 8px 25px rgba(42,128,255,.28);
          }
          .echo-auth-brand-name { color: #f5f9ff; font-size: 19px; font-weight: 800; letter-spacing: 2px; }
          .echo-auth-brand-caption { color: #8ba4c4; font-size: 9px; letter-spacing: 2px; margin-top: 4px; }
          .echo-auth-intro-content { max-width: 500px; padding: 48px 0 52px; }
          .echo-auth-eyebrow { display: inline-flex; align-items: center; gap: 9px; color: #79d8e6; font-size: 10px; font-weight: 800; letter-spacing: 1.8px; }
          .echo-auth-live-dot { width: 7px; height: 7px; border-radius: 50%; background: #36d6c1; box-shadow: 0 0 12px #36d6c1; }
          .echo-auth-intro h1 { margin: 23px 0 17px; color: #f4f8ff; font-size: clamp(38px,4.3vw,56px); line-height: 1.12; letter-spacing: -1.9px; font-weight: 750; }
          .echo-auth-intro h1 span { display: block; color: #6eb8ff; }
          .echo-auth-intro-text { max-width: 430px; color: #a4b8d2; font-size: 15px; line-height: 1.8; margin: 0; }
          .echo-auth-feature-list { display: grid; gap: 19px; margin-top: 39px; }
          .echo-auth-feature { display: flex; align-items: center; gap: 14px; }
          .echo-auth-feature-icon { width: 39px; height: 39px; flex: 0 0 39px; display: grid; place-items: center; border-radius: 12px; color: #83d8ef; background: rgba(70,145,220,.13); border: 1px solid rgba(105,175,235,.15); font-size: 20px; }
          .echo-auth-feature strong { display: block; color: #e8f1ff; font-size: 13px; font-weight: 700; }
          .echo-auth-feature small { display: block; color: #8da5c2; font-size: 11px; margin-top: 4px; }
          .echo-auth-footer { color: #6f88a8; font-size: 9px; letter-spacing: 2.2px; font-weight: 700; }
          .echo-auth-form-side { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 42px; background: rgba(5,17,32,.38); border-left: 1px solid rgba(160,190,230,.12); }
          .echo-auth-card { width: 100%; max-width: 370px; padding: 10px 0; }
          .echo-auth-mobile-brand { display: none; }
          .echo-auth-card-tag { color: #55bfd8; font-size: 10px; font-weight: 800; letter-spacing: 2px; margin-bottom: 13px; }
          .echo-auth-card-top h2 { margin: 0; color: #f4f8ff; font-size: 27px; letter-spacing: -.7px; }
          .echo-auth-card-top p { color: #91a7c3; font-size: 12px; line-height: 1.7; margin: 10px 0 27px; }
          .echo-auth-alert { display: flex; align-items: flex-start; gap: 9px; padding: 11px 12px; margin: -8px 0 18px; border-radius: 10px; color: #ffd1d1; background: rgba(220,65,80,.13); border: 1px solid rgba(245,100,115,.23); font-size: 12px; line-height: 1.5; }
          .echo-auth-alert span { font-weight: 800; }
          .echo-auth-alert.success { color: #b7f3d4; background: rgba(37,180,119,.12); border-color: rgba(60,205,145,.22); }
          .echo-auth-form { display: flex; flex-direction: column; }
          .echo-auth-label { color: #d9e6f7; font-size: 11px; font-weight: 700; margin: 0 0 8px; }
          .echo-auth-label span { color: #8098b7; font-weight: 400; }
          .echo-auth-input-wrap { height: 48px; display: flex; align-items: center; gap: 11px; box-sizing: border-box; padding: 0 14px; margin-bottom: 18px; border: 1px solid #29415f; border-radius: 10px; background: rgba(8,24,43,.76); transition: border-color .2s, box-shadow .2s, background .2s; }
          .echo-auth-input-wrap:focus-within { border-color: #4c9cff; background: rgba(10,30,54,.96); box-shadow: 0 0 0 3px rgba(61,143,255,.13); }
          .echo-auth-input-icon { color: #6f91b7; width: 16px; text-align: center; font-size: 17px; }
          .echo-auth-input { width: 100%; min-width: 0; height: 100%; outline: none; border: 0; color: #f0f6ff; background: transparent; font: inherit; font-size: 12px; }
          .echo-auth-input::placeholder { color: #607895; }
          .echo-auth-hint { color: #8098b5; font-size: 10px; margin: -12px 0 16px 2px; }
          .echo-auth-submit { width: 100%; height: 49px; display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 7px; border: 0; border-radius: 10px; color: white; background: linear-gradient(100deg,#3479f6,#17aeca); box-shadow: 0 9px 24px rgba(35,119,230,.24); font-size: 13px; font-weight: 750; cursor: pointer; transition: transform .2s, filter .2s, box-shadow .2s; }
          .echo-auth-submit:hover:not(:disabled) { transform: translateY(-2px); filter: brightness(1.08); box-shadow: 0 13px 28px rgba(35,119,230,.32); }
          .echo-auth-submit:disabled { opacity: .65; cursor: wait; }
          .echo-auth-submit-arrow { font-size: 19px; line-height: 1; }
          .echo-auth-switch { display: flex; justify-content: center; flex-wrap: wrap; gap: 5px; margin-top: 24px; color: #8da4c1; font-size: 11px; }
          .echo-auth-switch button { border: 0; padding: 0; color: #65c8e5; background: none; font: inherit; font-weight: 750; cursor: pointer; }
          .echo-auth-switch button:hover { color: #a0eaff; text-decoration: underline; }
          .echo-auth-secure-note { display: flex; justify-content: center; align-items: center; gap: 7px; margin-top: 34px; color: #7189a7; font-size: 9px; text-align: center; }
          .echo-auth-secure-note span { color: #56c9b1; }
          .echo-auth-copyright { color: #607a99; font-size: 8px; letter-spacing: 1.4px; margin-top: 28px; text-align: center; }
          @media (max-width: 850px) {
            .echo-auth-page { padding: 20px; }
            .echo-auth-layout { max-width: 520px; min-height: 0; grid-template-columns: 1fr; }
            .echo-auth-intro { display: none; }
            .echo-auth-form-side { padding: 36px 34px 28px; border-left: 0; }
            .echo-auth-mobile-brand { display: flex; align-items: center; justify-content: center; gap: 10px; margin-bottom: 34px; color: #f4f8ff; letter-spacing: 2px; font-size: 16px; }
            .echo-auth-mobile-brand .echo-auth-brand-mark { width: 38px; height: 38px; flex-basis: 38px; font-size: 22px; border-radius: 12px; }
          }
          @media (max-width: 430px) {
            .echo-auth-page { padding: 12px; }
            .echo-auth-layout { border-radius: 19px; }
            .echo-auth-form-side { padding: 28px 22px 23px; }
            .echo-auth-card-top h2 { font-size: 24px; }
          }
        `}</style>
      </div>
    );
  }

  // Show a centered welcome composer only for an untouched new conversation.
  const isFreshConversation =
    messages.length === 1 &&
    messages[0]?.role === "assistant" &&
    messages[0]?.text === welcome.text;

  // ORIGINAL ECHO AI INTERFACE
  return (
    <div className={`app-shell ${isFreshConversation ? "fresh-conversation" : ""}`}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">E</div>
          <div><strong>ECHO AI</strong><span>TECH SUPPORT ASSISTANT</span></div>
        </div>

        <button className="new-chat" onClick={clearChat}>
          ＋ New conversation
        </button>

        <button
          className="new-chat"
          onClick={() => setShowHistory(!showHistory)}
        >
          🕘 Chat History {showHistory ? "▾" : "▸"}
        </button>

        {showHistory && (
          <div
  className="history-section"
  style={{
    flex: 1,
    minHeight: 0,
    overflowY: "auto"
  }}
>
            {history.map((chat) => (
              <div
                className="history-item-row"
                key={chat.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                  width: "100%",
                  marginBottom: "5px",
                  borderRadius: "7px",
                  background: chat.id === activeChatId
                    ? "rgba(100,130,200,0.2)"
                    : "transparent"
                }}
              >
                <button
                  className="history-item"
                  onClick={() => openHistoryChat(chat)}
                  disabled={Boolean(deletingChatId)}
                  title={chat.title}
                  style={{
                    display: "block",
                    flex: 1,
                    minWidth: 0,
                    padding: "10px",
                    textAlign: "left",
                    cursor: "pointer",
                    color: "inherit",
                    background: "transparent",
                    border: "none",
                    borderRadius: "6px",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    opacity: deletingChatId === chat.id ? 0.55 : 1
                  }}
                >
                  💬 {chat.title}
                </button>

                <button
                  type="button"
                  className="history-delete-button"
                  onClick={(event) => deleteHistoryChat(chat, event)}
                  disabled={Boolean(deletingChatId)}
                  title="Delete conversation"
                  aria-label={`Delete ${chat.title || "conversation"}`}
                  style={{
                    flex: "0 0 32px",
                    width: "32px",
                    height: "32px",
                    marginRight: "5px",
                    display: "grid",
                    placeItems: "center",
                    border: "none",
                    borderRadius: "6px",
                    background: "transparent",
                    color: "#f87171",
                    cursor: deletingChatId ? "wait" : "pointer",
                    fontSize: "15px",
                    opacity: deletingChatId === chat.id ? 0.55 : 0.85
                  }}
                >
                  {deletingChatId === chat.id ? "…" : "🗑"}
                </button>
              </div>
            ))}

            {history.length === 0 && (
              <p style={{ fontSize: "12px", opacity: 0.7, padding: "8px" }}>
                No previous conversations
              </p>
            )}
          </div>
        )}

        <div className="side-heading">SUPPORTED ISSUES</div>

        <div className="issue-list">
          <div>📷 <span>Camera not working</span></div>
          <div>🎙️ <span>Microphone problem</span></div>
          <div>🔊 <span>No sound / speaker issue</span></div>
          <div>📶 <span>Wi-Fi connection</span></div>
          <div>🖥️ <span>Screen sharing</span></div>
          <div>💻 <span>Windows errors</span></div>
          <div>🎥 <span>Zoom / Google Meet</span></div>
        </div>

        <div className="sidebar-account">
          <div className="sidebar-user-avatar">
            {profilePhoto ? <img src={profilePhoto} alt="Profile" /> : (user.name || "U").charAt(0).toUpperCase()}
          </div>
          <div className="sidebar-user-details" title={user.name}>
            <strong>{user.name}</strong>
            <span><i className="status-dot" /> {status}</span>
          </div>
          <button className="account-icon-button" type="button" title="Settings" aria-label="Settings" onClick={() => { setShowSettings(true); setSettingsMessage(""); setSettingsError(""); }}>
            ⚙
          </button>
          <button className="account-icon-button logout-icon" type="button" title="Logout" aria-label="Logout" onClick={logout}>
            ⇥
          </button>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div>
            <h1>Technical Support</h1>
            <p>Describe the problem. I'll guide you step by step.</p>
          </div>


        </header>

        <section className={`chat-area ${isFreshConversation ? "fresh-chat-area" : ""}`}>
          {isFreshConversation && (
            <div className="fresh-welcome-content">
              <div className="fresh-welcome-mark">E</div>
              <h2>Start with Echo AI?</h2>
              <p>Tell ECHO AI what you need help with.</p>
            </div>
          )}
          {!isFreshConversation && messages.map((message, index) => (
            <div className={`message-row ${message.role}`} key={index}>
              <div className="avatar">
                {message.role === "assistant" ? "E" : "YOU"}
              </div>

              <div className="message-content">
                <div className="message-name">
                  {message.role === "assistant" ? "ECHO AI" : "YOU"}
                </div>

                <div className="bubble">
                  <ReactMarkdown remarkPlugins={[remarkGfm, remarkBreaks]}>
                    {String(message.text || "").replace(/\\([*_#`~])/g, "$1")}
                  </ReactMarkdown>
                </div>
              </div>
            </div>
          ))}

          {busy && (
            <div className="thinking">
              ECHO AI is thinking<span> •••</span>
            </div>
          )}

          <div ref={bottomRef} />
        </section>

        <section className={`composer-wrap ${isFreshConversation ? "fresh-composer-wrap" : ""}`}>
          {image && (
            <div className="attachment">
              <span>📎 {image.name}</span>
              <button onClick={() => {
                setImage(null);
                if (fileRef.current) fileRef.current.value = "";
              }}>
                Remove
              </button>
            </div>
          )}

          <form className="composer" onSubmit={sendMessage}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={language === "ta"
                ? "உங்கள் தொழில்நுட்ப பிரச்சினையை எழுதுங்கள்..."
                : "Describe your technical problem..."}
              disabled={busy || recording}
            />

            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(e) => handleImage(e.target.files?.[0])}
            />

            <button
              type="button"
              className="tool-button"
              title="Upload screenshot"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
            >
              ＋
            </button>

            <label className="tool-button language-globe" title="Choose response language" aria-label="Choose response language">
              <span>🌐</span>
              <select value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Response language">
                <option value="en">English</option>
                <option value="ta">தமிழ் (Tamil)</option>
              </select>
            </label>

            <button
              type="button"
              className={`tool-button mic-button ${recording ? "recording" : ""}`}
              title={recording ? "Stop recording and send" : "Record voice question"}
              onClick={recording ? stopRecording : startRecording}
              disabled={busy}
            >
              {recording ? "■" : "🎙"}
            </button>

            <button
              type="submit"
              className="send-button"
              disabled={busy || (!input.trim() && !image)}
            >
              {busy ? "..." : "Send"}
            </button>
          </form>

          {isFreshConversation && (
            <>
              <div className="fresh-suggestions">
                <button type="button" onClick={() => setInput("My camera is not working. Please help me fix it.")}>📷 Camera not working</button>
                <button type="button" onClick={() => setInput("My Wi-Fi is not connecting. Please help me troubleshoot it.")}>📶 Fix Wi-Fi connection</button>
                <button type="button" onClick={() => setInput("I have a Windows error. Please help me solve it.")}>💻 Windows troubleshooting</button>
              </div>
              <div className="fresh-composer-hint">Ask anything about your computer, devices or software</div>
            </>
          )}

          <p className="privacy-note">
            Don't upload passwords, OTPs, confidential meeting screenshots or sensitive personal information.
          </p>
        </section>

        {showSettings && (
          <div className="settings-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowSettings(false); }}>
            <section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
              <div className="settings-modal-header">
                <div><span className="settings-eyebrow">ACCOUNT PREFERENCES</span><h2 id="settings-title">Settings</h2></div>
                <button type="button" className="settings-close" onClick={() => setShowSettings(false)} aria-label="Close settings">×</button>
              </div>

              <div className="settings-profile-row">
                <div className="settings-avatar">{profilePhoto ? <img src={profilePhoto} alt="Your profile" /> : (user.name || "U").charAt(0).toUpperCase()}</div>
                <div className="settings-profile-info"><strong>{user.name}</strong><span>@{user.loginId}</span></div>
                <input ref={profilePhotoRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(event) => updateProfilePhoto(event.target.files?.[0])} />
                <button type="button" className="settings-secondary-button" onClick={() => profilePhotoRef.current?.click()} disabled={profilePhotoLoading}>{profilePhotoLoading ? "Saving…" : "Change photo"}</button>
              </div>

              <form className="settings-password-form" onSubmit={updatePassword}>
                <h3>Update password</h3>
                <p>Choose a new password to keep your account secure.</p>
                <label>Current password<input type="password" autoComplete="current-password" value={passwordForm.currentPassword} onChange={(e) => setPasswordForm((old) => ({ ...old, currentPassword: e.target.value }))} required /></label>
                <label>New password<input type="password" autoComplete="new-password" minLength={8} value={passwordForm.newPassword} onChange={(e) => setPasswordForm((old) => ({ ...old, newPassword: e.target.value }))} required /></label>
                <label>Confirm new password<input type="password" autoComplete="new-password" minLength={8} value={passwordForm.confirmPassword} onChange={(e) => setPasswordForm((old) => ({ ...old, confirmPassword: e.target.value }))} required /></label>
                {settingsError && <div className="settings-feedback error">{settingsError}</div>}
                {settingsMessage && <div className="settings-feedback success">{settingsMessage}</div>}
                <button className="settings-save-button" type="submit" disabled={passwordLoading}>{passwordLoading ? "Updating…" : "Update password"}</button>
              </form>
              <p className="settings-photo-note">Profile photos: PNG, JPG or WEBP · Maximum 1 MB</p>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
