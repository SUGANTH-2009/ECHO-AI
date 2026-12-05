
import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import { GoogleGenAI } from "@google/genai";
import {
  randomBytes,
  scrypt as scryptCallback,
  createHmac,
  timingSafeEqual
} from "node:crypto";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scrypt = promisify(scryptCallback);
const app = express();
const PORT = Number(process.env.PORT || 5000);
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const CHATS_FILE = path.join(DATA_DIR, "chats.json");
const SECRET_FILE = path.join(DATA_DIR, "auth-secret.txt");

fs.mkdirSync(DATA_DIR, { recursive: true });

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  const tempFile = `${file}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tempFile, file);
}

let users = readJson(USERS_FILE, []);
let chats = readJson(CHATS_FILE, {});

let authSecret;

if (fs.existsSync(SECRET_FILE)) {
  authSecret = fs.readFileSync(SECRET_FILE, "utf8").trim();
} else {
  authSecret = randomBytes(48).toString("hex");
  fs.writeFileSync(SECRET_FILE, authSecret, { mode: 0o600 });
}

app.use(cors({
  origin: ["http://127.0.0.1:5173", "http://localhost:5173"]
}));

app.use(express.json({ limit: "2mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      "image/png",
      "image/jpeg",
      "image/webp",
      "audio/webm",
      "audio/wav",
      "audio/mpeg",
      "audio/mp4",
      "audio/ogg",
      "audio/aac"
    ];

    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Unsupported file type."));
    }
  }
});

// ---------- PASSWORD SECURITY ----------

async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = await scrypt(password, salt, 64);

  return {
    salt,
    hash: Buffer.from(derivedKey).toString("hex")
  };
}

async function verifyPassword(password, salt, storedHash) {
  const derivedKey = await scrypt(password, salt, 64);
  const storedBuffer = Buffer.from(storedHash, "hex");
  const derivedBuffer = Buffer.from(derivedKey);

  return storedBuffer.length === derivedBuffer.length &&
    timingSafeEqual(storedBuffer, derivedBuffer);
}

// ---------- LOGIN TOKEN ----------

function createToken(user) {
  const payload = {
    userId: user.id,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000
  };

  const encoded = Buffer
    .from(JSON.stringify(payload))
    .toString("base64url");

  const signature = createHmac("sha256", authSecret)
    .update(encoded)
    .digest("base64url");

  return `${encoded}.${signature}`;
}

function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ")
      ? header.slice(7)
      : "";

    const [encoded, signature] = token.split(".");

    if (!encoded || !signature) {
      return res.status(401).json({
        error: "Please log in to continue."
      });
    }

    const expected = createHmac("sha256", authSecret)
      .update(encoded)
      .digest();

    const received = Buffer.from(signature, "base64url");

    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      return res.status(401).json({
        error: "Invalid login session."
      });
    }

    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    );

    if (!payload.userId || payload.exp < Date.now()) {
      return res.status(401).json({
        error: "Your session has expired. Please log in again."
      });
    }

    const user = users.find(
      (item) => item.id === payload.userId
    );

    if (!user) {
      return res.status(401).json({
        error: "Account not found. Please log in again."
      });
    }

    req.user = user;
    next();

  } catch {
    return res.status(401).json({
      error: "Invalid login session."
    });
  }
}

// ---------- ACCOUNT CREATION ----------

app.post("/api/auth/register", async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const loginId = String(req.body.loginId || "")
      .trim()
      .toLowerCase();

    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();

    const password = String(req.body.password || "");

    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({
        error: "Name must contain 2 to 60 characters."
      });
    }

    if (!/^[a-z0-9_]{4,20}$/.test(loginId)) {
      return res.status(400).json({
        error: "Login ID must be 4–20 characters using letters, numbers or underscores."
      });
    }

    if (
      email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return res.status(400).json({
        error: "Enter a valid email address."
      });
    }

    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({
        error: "Password must contain 8–128 characters."
      });
    }

    if (users.some((user) => user.loginId === loginId)) {
      return res.status(409).json({
        error: "That Login ID is already taken. Choose another one."
      });
    }

    const passwordData = await hashPassword(password);

    const user = {
      id: randomBytes(16).toString("hex"),
      name,
      loginId,
      email,
      passwordSalt: passwordData.salt,
      passwordHash: passwordData.hash,
      createdAt: new Date().toISOString()
    };

    users.push(user);
    writeJson(USERS_FILE, users);

    res.status(201).json({
      message: "Account created successfully.",
      token: createToken(user),
      user: {
        id: user.id,
        name: user.name,
        loginId: user.loginId,
        profilePhoto: user.profilePhoto || null
      }
    });

  } catch (error) {
    next(error);
  }
});

// ---------- LOGIN ----------

app.post("/api/auth/login", async (req, res, next) => {
  try {
    const loginId = String(req.body.loginId || "")
      .trim()
      .toLowerCase();

    const password = String(req.body.password || "");

    const user = users.find(
      (item) => item.loginId === loginId
    );

    if (
      !user ||
      !(await verifyPassword(
        password,
        user.passwordSalt,
        user.passwordHash
      ))
    ) {
      return res.status(401).json({
        error: "Incorrect Login ID or password."
      });
    }

    res.json({
      message: "Login successful.",
      token: createToken(user),
      user: {
        id: user.id,
        name: user.name,
        loginId: user.loginId,
        profilePhoto: user.profilePhoto || null
      }
    });

  } catch (error) {
    next(error);
  }
});

// ---------- CURRENT USER ----------

app.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({
    user: {
      id: req.user.id,
      name: req.user.name,
      loginId: req.user.loginId,
      profilePhoto: req.user.profilePhoto || null
    }
  });
});

// ---------- PROFILE SETTINGS ----------

// UPDATE PASSWORD

app.put("/api/profile/password", requireAuth, async (req, res, next) => {
  try {
    const currentPassword = String(
      req.body.currentPassword || ""
    );

    const newPassword = String(
      req.body.newPassword || ""
    );

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        error: "Enter your current and new password."
      });
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      return res.status(400).json({
        error: "New password must contain 8–128 characters."
      });
    }

    const passwordIsCorrect = await verifyPassword(
      currentPassword,
      req.user.passwordSalt,
      req.user.passwordHash
    );

    if (!passwordIsCorrect) {
      return res.status(400).json({
        error: "Your current password is incorrect."
      });
    }

    const passwordData = await hashPassword(newPassword);

    req.user.passwordSalt = passwordData.salt;
    req.user.passwordHash = passwordData.hash;

    writeJson(USERS_FILE, users);

    res.json({
      message: "Password updated successfully."
    });

  } catch (error) {
    next(error);
  }
});

// UPDATE PROFILE PHOTO

app.put("/api/profile/photo", requireAuth, (req, res) => {
  const profilePhoto = String(
    req.body.profilePhoto || ""
  );

  const allowedImage =
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

  if (!allowedImage.test(profilePhoto)) {
    return res.status(400).json({
      error: "Upload a valid PNG, JPG or WEBP image."
    });
  }

  if (Buffer.byteLength(profilePhoto, "utf8") > 1400000) {
    return res.status(413).json({
      error: "Profile photo must be smaller than 1 MB."
    });
  }

  req.user.profilePhoto = profilePhoto;

  writeJson(USERS_FILE, users);

  res.json({
    message: "Profile photo updated successfully.",
    profilePhoto
  });
});

// ---------- CHAT TITLE ----------

function makeChatTitle(text) {
  const cleaned = String(text || "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return "New conversation";
  }

  const words = cleaned.split(" ");
  let title = words.slice(0, 6).join(" ");

  if (title.length > 42) {
    title = title.slice(0, 39).trimEnd() + "...";
  }

  return title;
}

// ---------- USER CHAT HISTORY ----------

// GET CHAT HISTORY

app.get("/api/history", requireAuth, (req, res) => {
  res.json({
    history: chats[req.user.id] || []
  });
});

// SAVE CHAT HISTORY

app.post("/api/history/:chatId", requireAuth, (req, res) => {
  const chatId = String(req.params.chatId || "");
  const messages = req.body.messages;

  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(chatId)) {
    return res.status(400).json({
      error: "Invalid conversation ID."
    });
  }

  if (!Array.isArray(messages) || messages.length > 500) {
    return res.status(400).json({
      error: "Invalid conversation messages."
    });
  }

  const safeMessages = messages.map((message) => ({
    role: message.role === "assistant"
      ? "assistant"
      : "user",

    text: String(message.text || "").slice(0, 20000)
  }));

  if (!chats[req.user.id]) {
    chats[req.user.id] = [];
  }

  const existing = chats[req.user.id].find(
    (chat) => chat.id === chatId
  );

  const firstUserMessage = safeMessages.find(
    (message) => message.role === "user"
  );

  const savedChat = {
    id: chatId,
    title: makeChatTitle(firstUserMessage?.text),
    messages: safeMessages,
    updatedAt: new Date().toISOString()
  };

  if (existing) {
    // Update existing chat without changing its position.
    chats[req.user.id] = chats[req.user.id].map(
      (chat) => chat.id === chatId
        ? savedChat
        : chat
    );
  } else {
    // New conversations appear at the top.
    chats[req.user.id].unshift(savedChat);
  }

  writeJson(CHATS_FILE, chats);

  res.json({
    message: "Conversation saved."
  });
});

// DELETE CHAT HISTORY

app.delete("/api/history/:chatId", requireAuth, (req, res) => {
  const chatId = String(req.params.chatId || "");

  chats[req.user.id] = (
    chats[req.user.id] || []
  ).filter((chat) => chat.id !== chatId);

  writeJson(CHATS_FILE, chats);

  res.json({
    message: "Conversation deleted."
  });
});

// ---------- GEMINI AI ----------

function getAI() {
  if (
    !process.env.GEMINI_API_KEY ||
    process.env.GEMINI_API_KEY ===
      "PASTE_YOUR_GEMINI_API_KEY_HERE"
  ) {
    const error = new Error(
      "Gemini API key is missing. Add it to the .env file."
    );

    error.status = 500;
    throw error;
  }

  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY
  });
}

function languageName(language) {
  return language === "ta" ? "Tamil" : "English";
}

function supportInstructions(language) {
  return `
You are ECHO AI, a friendly and careful PC and online-meeting technical support assistant.

Reply in ${languageName(language)}.
If the user speaks Tamil, understand it and reply naturally in Tamil.

Help with Windows, laptop/desktop hardware, webcam, microphone,
speakers, headphones, Wi-Fi, Bluetooth, drivers, Zoom, Google Meet,
Microsoft Teams, screen sharing and common software errors.

Give beginner-friendly numbered steps.
Start with the safest and easiest checks.
Ask one clear follow-up question if the information is not enough.

Never claim you have inspected or changed the user's computer.
Do not ask for passwords, OTPs, API keys or private meeting details.

Warn the user before steps that may delete files, reset settings,
uninstall drivers, change registry settings, or require administrator access.

Do not recommend risky registry edits.

If an image is attached, inspect it and explain visible error messages or settings.

If uncertain, say so and suggest a safe way to verify.

Format the response with:
Likely cause,
Steps to fix,
If it still does not work.
`;
}

function safeHistory(history) {
  if (!Array.isArray(history)) return [];

  return history
    .slice(-8)
    .map((item) => ({
      role: item.role === "assistant"
        ? "model"
        : "user",

      parts: [{
        text: String(item.text || "").slice(0, 5000)
      }]
    }))
    .filter((item) => item.parts[0].text.trim());
}

// ---------- HEALTH CHECK ----------

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "ECHO AI backend"
  });
});

// ---------- CHAT API ----------

app.post(
  "/api/chat",
  requireAuth,
  upload.single("image"),
  async (req, res, next) => {
    try {
      const message = String(
        req.body.message || ""
      ).trim();

      const language = req.body.language === "ta"
        ? "ta"
        : "en";

      if (!message && !req.file) {
        return res.status(400).json({
          error: "Type a question or attach an image."
        });
      }

      const ai = getAI();

      const history = safeHistory(
        JSON.parse(req.body.history || "[]")
      );

      const parts = [{
        text: message ||
          "Please inspect this screenshot and help me solve the technical issue."
      }];

      if (req.file) {
        parts.push({
          inlineData: {
            mimeType: req.file.mimetype,
            data: req.file.buffer.toString("base64")
          }
        });
      }

      const response = await ai.models.generateContent({
        model: MODEL,

        contents: [
          ...history,
          {
            role: "user",
            parts
          }
        ],

        config: {
          systemInstruction: supportInstructions(language),
          temperature: 0.3
        }
      });

      res.json({
        answer: response.text ||
          "I could not generate an answer. Please try again."
      });

    } catch (error) {
      next(error);
    }
  }
);

// ---------- VOICE API ----------

app.post(
  "/api/voice",
  requireAuth,
  upload.single("audio"),
  async (req, res, next) => {
    try {
      const language = req.body.language === "ta"
        ? "ta"
        : "en";

      if (!req.file) {
        return res.status(400).json({
          error: "No voice recording was received."
        });
      }

      const ai = getAI();

      const prompt = `
${supportInstructions(language)}

The attached file is a voice recording from the user.
Understand the spoken question (it may be English or Tamil).

First write a short line beginning "You asked:" in the selected language,
then answer the technical question with clear steps.

If the recording is unclear, ask the user to record it again.
`;

      const response = await ai.models.generateContent({
        model: MODEL,

        contents: [{
          role: "user",
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: req.file.mimetype,
                data: req.file.buffer.toString("base64")
              }
            }
          ]
        }],

        config: {
          temperature: 0.3
        }
      });

      res.json({
        answer: response.text ||
          "I could not understand the recording. Please try again."
      });

    } catch (error) {
      next(error);
    }
  }
);

// ---------- ERROR HANDLING ----------

app.use((error, _req, res, _next) => {
  console.error(error);

  const status = error.status ||
    (error instanceof multer.MulterError ? 400 : 500);

  res.status(status).json({
    error: error.message ||
      "Something went wrong on the server."
  });
});

// ---------- START SERVER ----------

app.listen(PORT, "127.0.0.1", () => {
  console.log(
    `ECHO AI backend running at http://127.0.0.1:${PORT}`
  );

  console.log(`Gemini model: ${MODEL}`);
  console.log("Local account storage is enabled.");
});
