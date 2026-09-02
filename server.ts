import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Health check route
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // AI Description Generation API Route (Server-side Gemini)
  app.post("/api/generate-description", async (req, res) => {
    try {
      const { text } = req.body;
      if (!text || typeof text !== "string") {
        return res.status(400).json({ error: "Parameter 'text' wajib diisi." });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: "GEMINI_API_KEY belum dikonfigurasi pada server.",
          fallback: text
        });
      }

      const ai = new GoogleGenAI({ apiKey });
      const prompt = `Saya sedang membuat Surat Tugas perjalanan dinas. Judul singkat perjalanan dinas ini adalah: "${text}". Tolong kembangkan judul singkat ini menjadi deskripsi "Maksud Perjalanan Dinas" yang lebih resmi, formal, dan pantas untuk dokumen pemerintahan/perusahaan. Kembalikan HANYA teks hasilnya tanpa tanda kutip, maksimal 1 kalimat panjang atau 2 kalimat singkat.`;

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
      });

      const generatedText = response.text ? response.text.trim() : text;
      return res.json({ result: generatedText });
    } catch (err: any) {
      console.error("Gemini API Error:", err);
      return res.status(500).json({
        error: err.message || "Gagal mengembangkan deskripsi perjalanan dinas.",
      });
    }
  });

  // Vite middleware for development vs Static files for production
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
