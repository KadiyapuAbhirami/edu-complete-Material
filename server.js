require("dotenv").config();

const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const pdfParse = require("pdf-parse");

const app = express();

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.static("public"));

const PORT = process.env.PORT || 5000;

// Sessions storage
const sessions = new Map();

// Ensure folders
if (!fs.existsSync("uploads")) fs.mkdirSync("uploads");
if (!fs.existsSync("public")) fs.mkdirSync("public");

// ------------------ TOPIC EXTRACTION ------------------
function extractTopicsFromBlock(blockText) {
  // 1. Remove UNIT labels completely
  blockText = blockText.replace(/UNIT\s*[-:]?\s*(\d+|[IVX]+)/gi, "");

  // 2. Normalize text
  blockText = blockText.replace(/\r/g, "");
  
  // 3. Split using multiple separators (VERY IMPORTANT)
  let topics = blockText.split(/,|\n|\.|;/);

  topics = topics
    .map(t => t.trim())
    .filter(t => t.length > 2); // keep all meaningful topics

  // 4. Fix merged words (SearchingScarching → Searching Scarching)
  topics = topics.map(t =>
    t.replace(/([a-z])([A-Z])/g, "$1 $2")
  );

  // 5. Remove special characters
  topics = topics.map(t =>
    t.replace(/[^a-zA-Z0-9\s]/g, "").trim()
  );

  // 6. Remove duplicates
  topics = [...new Set(topics)];

  // ❌ NO SLICE (IMPORTANT)
  return topics;
}

// ------------------ UNIT EXTRACTION ------------------
function extractUnits(text) {
  // Normalize text
  text = text.replace(/\r/g, "");

  // Split based on UNIT keyword
  const parts = text.split(/UNIT\s*[-:]?\s*(\d+|[IVX]+)/gi);

  const units = [];

  for (let i = 1; i < parts.length; i += 2) {
    const unitNumRaw = parts[i];
    const content = parts[i + 1] || "";

    const unitNum = parseInt(unitNumRaw) || (i + 1) / 2;

    const topics = extractTopicsFromBlock(content);

    units.push({
      num: unitNum,
      topics
    });
  }

  // Fallback (if no UNIT found)
  if (units.length === 0) {
    return [{ num: 1, topics: extractTopicsFromBlock(text) }];
  }

  return units;
}

// ------------------ CONTENT GENERATOR ------------------
function generateContent(topic, subject) {

  // CLEAN TOPIC
  topic = topic
    .replace(/UNIT\s*[IVX0-9]*/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  return `
Definition:
${topic} is a fundamental concept in ${subject}. It explains the basic idea and forms the foundation for understanding advanced topics in this subject.

Explanation:
In ${subject}, ${topic} plays a very important role in both theoretical and practical aspects. It helps students understand how systems work, how decisions are made, and how different components interact with each other. This concept is widely used in real-world scenarios and forms the base for solving complex problems.

Key Points:
- ${topic} is a core concept in ${subject}
- Helps in understanding system behavior
- Important for academic exams and interviews
- Used in solving real-world problems
- Connects with multiple concepts in ${subject}
- Improves analytical thinking skills

Applications:
- Used in software development and system design
- Applied in Artificial Intelligence and Machine Learning
- Helps in automation and decision-making systems
- Used in data analysis and prediction models
- Important in industry-level implementations

Conclusion:
Understanding ${topic} gives a strong foundation in ${subject}. It helps in building problem-solving skills and prepares students for both academic and real-world challenges.
`;
}

// ------------------ SESSION KEY ------------------
function getSessionKey(text) {
  return text.substring(0, 50);
}

// ------------------ CORE PROCESS ------------------
function processSyllabus(syllabus, subject, action) {
  const sessionKey = getSessionKey(syllabus);

  let session = sessions.get(sessionKey);

  if (!session || action === "first") {
    const units = extractUnits(syllabus);
    session = { units, currentUnitIndex: 0 };
    sessions.set(sessionKey, session);
  }

  // ✅ FIX: FIRST increment, THEN get unit
  if (action === "next") {
    session.currentUnitIndex = Math.min(
      session.currentUnitIndex + 1,
      session.units.length - 1
    );
  }

  const currentUnit =
    session.units[session.currentUnitIndex] || session.units[0];

  let finalOutput = `# UNIT ${currentUnit.num}: ${subject}\n\n`;

  for (let topic of currentUnit.topics) {
    finalOutput += `## ${topic}\n${generateContent(topic, subject)}\n\n---\n\n`;
  }

  return { session, currentUnit, finalOutput };
}

// ------------------ API ------------------
app.post("/api/generate", (req, res) => {
  try {
    const { syllabus, subject, action } = req.body;

    if (!syllabus) {
      return res.json({ success: false, message: "Syllabus missing" });
    }

    const result = processSyllabus(syllabus, subject, action);

    res.json({
      success: true,
      unit: result.currentUnit.num,
      notes: result.finalOutput
    });

  } catch (error) {
    console.error(error);
    res.json({ success: false, message: error.message });
  }
});
// ----puppeteer---
const puppeteer = require("puppeteer");

app.post("/api/download-pdf", async (req, res) => {
  try {
    const { html } = req.body;

    if (!html) {
      return res.status(400).send("No HTML provided");
    }

    const browser = await puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"]
    });

    const page = await browser.newPage();

    // ✅ SET CONTENT (ENOUGH)
    await page.setContent(html);

    // ❌ NO waitFor / waitForTimeout

    const pdf = await page.pdf({
      format: "A4",
      printBackground: true
    });

    await browser.close();

    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": "attachment; filename=Notes.pdf"
    });

    res.send(pdf);

  } catch (err) {
    console.error("PDF ERROR:", err);
    res.status(500).send("PDF generation failed: " + err.message);
  }
});
app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});