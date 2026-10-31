import fs from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import mammoth from "mammoth";
import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } from "docx";
import { GoogleGenAI } from "@google/genai";

let geminiClient: GoogleGenAI | null = null;
function getGemini(): GoogleGenAI | null {
  if (!geminiClient && process.env.GEMINI_API_KEY) {
    try {
      geminiClient = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    } catch (err) {
      console.warn("Failed to initialize GoogleGenAI client:", err);
    }
  }
  return geminiClient;
}

async function generateWithGeminiFallback(options: {
  contents: unknown;
  config?: Record<string, unknown>;
  timeoutMs?: number;
}): Promise<{ text?: string } | null> {
  const gemini = getGemini();
  if (!gemini) return null;

  const models = ["gemini-3.6-flash", "gemini-flash-latest"];
  const timeoutMs = options.timeoutMs || 9000;

  for (const model of models) {
    try {
      const call = (gemini.models.generateContent as unknown as (params: {
        model: string;
        contents: unknown;
        config?: unknown;
      }) => Promise<{ text?: string }>)({
        model,
        contents: options.contents,
        config: options.config,
      });
      const timeoutPromise = new Promise<null>((_, reject) =>
        setTimeout(() => reject(new Error(`AI model ${model} timeout`)), timeoutMs)
      );
      const res = (await Promise.race([call, timeoutPromise])) as { text?: string } | null;
      if (res?.text) {
        return res;
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.warn(`Model ${model} attempt warning:`, errMsg);
      // If 429 rate limit hit, short pause before trying next fallback model
      if (errMsg.includes("429") || errMsg.includes("quota")) {
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  }
  return null;
}

export interface ConvertResult {
  pdfBuffer: Buffer;
  extractedText: string;
}

/**
 * Wraps text into lines that fit within maxWidth based on character count estimation
 */
function wrapText(text: string, maxCharsPerLine = 75): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    if (!word) continue;
    if ((currentLine + " " + word).trim().length <= maxCharsPerLine) {
      currentLine = (currentLine + " " + word).trim();
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines;
}

function sanitizeForWinAnsi(text: string): string {
  if (!text) return "";
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, "--")
    .replace(/\u2013/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .replace(/[\u2022\u2023\u25E6\u2043\u2219]/g, "*")
    .replace(/[^\t\n\r -~]/g, " ");
}

/**
 * Fast PDF text extractor using pdfjs-dist legacy build for Node.js
 */
export async function extractPdfText(buffer: Buffer, maxPages = 3): Promise<string> {
  let doc: { numPages: number; getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: unknown[] }> }>; destroy?: () => Promise<void> } | null = null;
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const localFontsPath = path.resolve(process.cwd(), "node_modules/pdfjs-dist/standard_fonts") + path.sep;
    const localCmapsPath = path.resolve(process.cwd(), "node_modules/pdfjs-dist/cmaps") + path.sep;
    const publicFontsPath = path.resolve(process.cwd(), "public/pdfjs/standard_fonts") + path.sep;
    const publicCmapsPath = path.resolve(process.cwd(), "public/pdfjs/cmaps") + path.sep;

    const standardFontDataUrl = fs.existsSync(localFontsPath)
      ? localFontsPath
      : fs.existsSync(publicFontsPath)
      ? publicFontsPath
      : undefined;

    const cMapUrl = fs.existsSync(localCmapsPath)
      ? localCmapsPath
      : fs.existsSync(publicCmapsPath)
      ? publicCmapsPath
      : undefined;

    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      ...(standardFontDataUrl ? { standardFontDataUrl } : {}),
      ...(cMapUrl ? { cMapUrl, cMapPacked: true } : {}),
      disableFontFace: true,
    });

    let timer: ReturnType<typeof setTimeout>;
    doc = await Promise.race([
      loadingTask.promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("PDF text extraction timed out")), 6000);
      }),
    ]).finally(() => clearTimeout(timer));

    if (!doc) return "";
    const pagesToRead = Math.min(doc.numPages, maxPages);
    let fullText = "";
    for (let i = 1; i <= pagesToRead; i++) {
      const page = await doc.getPage(i);
      const textContent = await page.getTextContent();
      const pageStr = textContent.items
        .map((item) => ("str" in (item as { str: string }) ? String((item as { str: string }).str) : ""))
        .join(" ");
      fullText += pageStr + "\n";
      if (fullText.length > 4500) break;
    }
    return fullText.trim();
  } catch (err) {
    console.warn("PDF text extraction note:", err);
    return "";
  } finally {
    try {
      if (doc?.destroy) {
        await doc.destroy();
      }
    } catch {
      // Ignore cleanup error
    }
  }
}

/**
 * Converts any uploaded document, image, or text file into a standard, clean academic PDF.
 */
export async function convertFileToPdf(
  buffer: Buffer,
  filename: string,
  mimetype: string
): Promise<ConvertResult> {
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  const isPdf = mimetype === "application/pdf" || ext === "pdf" || buffer.slice(0, 5).toString() === "%PDF-";

  // If already PDF, extract text from the first pages fast and return as is
  if (isPdf) {
    let extractedText = "";
    try {
      extractedText = await extractPdfText(buffer, 3);
    } catch (err) {
      console.warn("Failed to parse PDF text:", err);
    }

    return {
      pdfBuffer: buffer,
      extractedText: extractedText || `Archived PDF Document: ${filename}`,
    };
  }

  let extractedText = "";

  // 1. If DOCX, extract text with mammoth
  if (ext === "docx" || mimetype.includes("wordprocessingml") || ext === "doc") {
    try {
      const mammothResult = await mammoth.extractRawText({ buffer });
      extractedText = mammothResult.value.trim();
    } catch (err) {
      console.warn("Mammoth extraction warning:", err);
    }
  }

  // 2. If image (PNG, JPG, WEBP, etc.), embed in PDF
  const isPng = ext === "png" || mimetype === "image/png";
  const isJpg = ext === "jpg" || ext === "jpeg" || mimetype === "image/jpeg";

  if (isPng || isJpg) {
    try {
      const pdfDoc = await PDFDocument.create();
      let embeddedImage;
      if (isPng) {
        embeddedImage = await pdfDoc.embedPng(buffer);
      } else {
        embeddedImage = await pdfDoc.embedJpg(buffer);
      }

      const pageWidth = 595.28; // A4
      const pageHeight = 841.89;
      const margin = 40;
      const maxWidth = pageWidth - margin * 2;
      const maxHeight = pageHeight - margin * 2 - 60;

      const { width: origWidth, height: origHeight } = embeddedImage;
      const scale = Math.min(maxWidth / origWidth, maxHeight / origHeight, 1);
      const drawWidth = origWidth * scale;
      const drawHeight = origHeight * scale;

      const page = pdfDoc.addPage([pageWidth, pageHeight]);
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

      // Header
      page.drawText("AIR FORCE INSTITUTE OF TECHNOLOGY", {
        x: margin,
        y: pageHeight - 35,
        size: 11,
        font: boldFont,
        color: rgb(0.02, 0.18, 0.36),
      });
      page.drawText(`Institutional Archive Document • ${filename.slice(0, 40)}`, {
        x: margin,
        y: pageHeight - 48,
        size: 8,
        font: font,
        color: rgb(0.4, 0.4, 0.4),
      });

      // Draw image
      const imageX = margin + (maxWidth - drawWidth) / 2;
      const imageY = margin + (maxHeight - drawHeight) / 2;
      page.drawImage(embeddedImage, {
        x: imageX,
        y: imageY,
        width: drawWidth,
        height: drawHeight,
      });

      const pdfBytes = await pdfDoc.save();
      return {
        pdfBuffer: Buffer.from(pdfBytes),
        extractedText: `Digitized Graphic / Document Sheet: ${filename}`,
      };
    } catch (err) {
      console.warn("Image PDF embed warning, falling back to text wrapper:", err);
    }
  }

  // 3. If plain text, markdown, CSV, or extracted docx text
  if (!extractedText) {
    try {
      extractedText = buffer.toString("utf-8");
      // Check if it's binary or printable
      const nonPrintable = extractedText.slice(0, 500).replace(/[\x20-\x7E\t\r\n]/g, "").length;
      if (nonPrintable > 50) {
        extractedText = `Binary Document Record: ${filename}\n\nArchived in the AFIT Institutional Repository. This resource has been standardized into PDF format.`;
      }
    } catch {
      extractedText = `Archived Document Record: ${filename}`;
    }
  }

  // Generate clean, multi-page academic PDF
  const pdfDoc = await PDFDocument.create();
  const timesRoman = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const timesBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28; // A4
  const pageHeight = 841.89;
  const margin = 50;

  const sanitizedFull = sanitizeForWinAnsi(extractedText);
  const rawParagraphs = sanitizedFull.split(/\r?\n\r?\n|\r?\n/);
  const lines: { text: string; isHeading?: boolean; isSpacer?: boolean }[] = [];

  for (const para of rawParagraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push({ text: "", isSpacer: true });
      continue;
    }
    const wrapped = wrapText(trimmed, 78);
    for (const w of wrapped) {
      lines.push({ text: w });
    }
    lines.push({ text: "", isSpacer: true });
    // Safety cap at 800 lines (~15-20 pages) for fast response
    if (lines.length > 800) {
      lines.push({ text: "[... Document continues in institutional repository archive ...]" });
      break;
    }
  }

  let currentPage = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;
  let pageNum = 1;

  const drawHeader = (page: typeof currentPage) => {
    page.drawText("AIR FORCE INSTITUTE OF TECHNOLOGY", {
      x: margin,
      y: pageHeight - 32,
      size: 9,
      font: helveticaBold,
      color: rgb(0.04, 0.2, 0.42),
    });
    page.drawText("DIGITAL LIBRARY & ACADEMIC REPOSITORY", {
      x: margin,
      y: pageHeight - 42,
      size: 7,
      font: helvetica,
      color: rgb(0.45, 0.45, 0.45),
    });
    // Divider
    page.drawLine({
      start: { x: margin, y: pageHeight - 47 },
      end: { x: pageWidth - margin, y: pageHeight - 47 },
      thickness: 0.5,
      color: rgb(0.75, 0.75, 0.8),
    });
  };

  const drawFooter = (page: typeof currentPage, pNum: number) => {
    page.drawLine({
      start: { x: margin, y: 40 },
      end: { x: pageWidth - margin, y: 40 },
      thickness: 0.5,
      color: rgb(0.8, 0.8, 0.8),
    });
    page.drawText(`Page ${pNum}`, {
      x: pageWidth / 2 - 15,
      y: 28,
      size: 8,
      font: helvetica,
      color: rgb(0.5, 0.5, 0.5),
    });
    page.drawText("Official Academic Publication Record", {
      x: margin,
      y: 28,
      size: 7,
      font: helvetica,
      color: rgb(0.5, 0.5, 0.5),
    });
  };

  // Page 1 Header
  drawHeader(currentPage);
  y = pageHeight - 70;

  // Document Title Header on first page
  const cleanTitle = sanitizeForWinAnsi(filename.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ").slice(0, 60));
  try {
    currentPage.drawText(cleanTitle.toUpperCase(), {
      x: margin,
      y,
      size: 14,
      font: timesBold,
      color: rgb(0.05, 0.05, 0.05),
    });
  } catch {
    currentPage.drawText("ACADEMIC PUBLICATION", {
      x: margin,
      y,
      size: 14,
      font: timesBold,
      color: rgb(0.05, 0.05, 0.05),
    });
  }
  y -= 22;

  try {
    currentPage.drawText(`Archived Resource • Original Source: ${sanitizeForWinAnsi(filename.slice(0, 45))}`, {
      x: margin,
      y,
      size: 8.5,
      font: helvetica,
      color: rgb(0.45, 0.45, 0.45),
    });
  } catch {
    // Ignore subtitle error
  }
  y -= 25;

  for (const line of lines) {
    if (y < 60) {
      drawFooter(currentPage, pageNum);
      pageNum++;
      currentPage = pdfDoc.addPage([pageWidth, pageHeight]);
      drawHeader(currentPage);
      y = pageHeight - 65;
    }

    if (line.isSpacer) {
      y -= 8;
      continue;
    }

    try {
      currentPage.drawText(line.text, {
        x: margin,
        y,
        size: 10,
        font: timesRoman,
        color: rgb(0.12, 0.12, 0.12),
      });
    } catch {
      // Fallback with clean ascii
      try {
        const cleanAscii = line.text.replace(/[^\x20-\x7E]/g, " ");
        currentPage.drawText(cleanAscii, {
          x: margin,
          y,
          size: 10,
          font: helvetica,
          color: rgb(0.12, 0.12, 0.12),
        });
      } catch {
        // Skip line if un-renderable
      }
    }
    y -= 14;
  }

  drawFooter(currentPage, pageNum);

  const pdfBytes = await pdfDoc.save();
  return {
    pdfBuffer: Buffer.from(pdfBytes),
    extractedText,
  };
}

export interface DocumentMetadata {
  title: string;
  author?: string | null;
  publisher?: string | null;
  departmentName?: string | null;
  description?: string | null;
  year?: string | number | null;
  isbn?: string | null;
  issn?: string | null;
  volume?: string | null;
  issue?: string | null;
  type?: "book" | "journal";
  textContent?: string | null;
}

/**
 * Generates a valid, formatted Microsoft Word (.docx) document
 */
export async function generateDocxDocument(meta: DocumentMetadata): Promise<Buffer> {
  const isJournal = meta.type === "journal";
  const authorOrPub = meta.author || meta.publisher || null;
  const doc = new Document({
    sections: [
      {
        properties: {},
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: "AIR FORCE INSTITUTE OF TECHNOLOGY",
                bold: true,
                size: 24,
                color: "0A3663",
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: "Digital Library & Academic Research Repository",
                italics: true,
                size: 18,
                color: "666666",
              }),
            ],
          }),
          new Paragraph({
            text: "",
            spacing: { after: 200 },
          }),
          new Paragraph({
            heading: HeadingLevel.TITLE,
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: meta.title || "Academic Publication",
                bold: true,
                size: 32,
                color: "111111",
              }),
            ],
            spacing: { after: 300 },
          }),

          // Metadata block
          ...(authorOrPub
            ? [
                new Paragraph({
                  children: [
                    new TextRun({ text: isJournal ? "Publication: " : "Author: ", bold: true, size: 20 }),
                    new TextRun({ text: authorOrPub, size: 20 }),
                  ],
                  spacing: { after: 100 },
                }),
              ]
            : []),
          new Paragraph({
            children: [
              new TextRun({ text: "Department: ", bold: true, size: 20 }),
              new TextRun({ text: meta.departmentName || "General Academic Programs", size: 20 }),
            ],
            spacing: { after: 100 },
          }),
          new Paragraph({
            children: [
              new TextRun({ text: "Publication Year / Date: ", bold: true, size: 20 }),
              new TextRun({ text: String(meta.year || new Date().getFullYear()), size: 20 }),
            ],
            spacing: { after: 100 },
          }),
          ...(meta.isbn
            ? [
                new Paragraph({
                  children: [
                    new TextRun({ text: "ISBN: ", bold: true, size: 20 }),
                    new TextRun({ text: meta.isbn, size: 20 }),
                  ],
                  spacing: { after: 100 },
                }),
              ]
            : []),
          ...(meta.issn
            ? [
                new Paragraph({
                  children: [
                    new TextRun({ text: "ISSN: ", bold: true, size: 20 }),
                    new TextRun({ text: meta.issn, size: 20 }),
                  ],
                  spacing: { after: 100 },
                }),
              ]
            : []),
          ...(meta.volume
            ? [
                new Paragraph({
                  children: [
                    new TextRun({ text: "Volume: ", bold: true, size: 20 }),
                    new TextRun({ text: meta.volume, size: 20 }),
                    ...(meta.issue ? [new TextRun({ text: ` | Issue: ${meta.issue}`, size: 20 })] : []),
                  ],
                  spacing: { after: 100 },
                }),
              ]
            : []),

          new Paragraph({
            text: "",
            spacing: { after: 200 },
          }),

          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            children: [
              new TextRun({
                text: isJournal ? "ABSTRACT & EXECUTIVE SUMMARY" : "BOOK OVERVIEW & SYNOPSIS",
                bold: true,
                size: 24,
                color: "0A3663",
              }),
            ],
            spacing: { before: 200, after: 150 },
          }),

          new Paragraph({
            children: [
              new TextRun({
                text:
                  meta.description ||
                  "This publication represents official research and academic scholarship cataloged in the AFIT institutional library repository. It complies with collegiate defense science curricula and institutional peer-review protocols.",
                size: 22,
              }),
            ],
            spacing: { after: 300, line: 320 },
          }),

          ...(meta.textContent
            ? [
                new Paragraph({
                  heading: HeadingLevel.HEADING_2,
                  children: [
                    new TextRun({
                      text: "DOCUMENT CONTENT & TRANSCRIPT",
                      bold: true,
                      size: 22,
                      color: "0A3663",
                    }),
                  ],
                  spacing: { before: 200, after: 150 },
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: meta.textContent.slice(0, 10000),
                      size: 20,
                    }),
                  ],
                  spacing: { after: 300, line: 280 },
                }),
              ]
            : []),

          new Paragraph({
            text: "",
            spacing: { after: 400 },
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: "— End of Document Summary • Air Force Institute of Technology —",
                italics: true,
                size: 16,
                color: "888888",
              }),
            ],
          }),
        ],
      },
    ],
  });

  return await Packer.toBuffer(doc);
}

/**
 * Auto-generates a high quality academic abstract using Gemini AI, with a dependable heuristic fallback
 */
export async function generateAcademicAbstract(params: {
  title: string;
  author?: string | null;
  department?: string | null;
  excerpt?: string | null;
  type?: string;
}): Promise<string> {
  const { title, author, department, excerpt, type } = params;
  const isJournal = type === "journal";

  const authorTrimmed = author && author.trim().length > 0 && !author.toLowerCase().includes("faculty") ? author.trim() : null;

  try {
    const prompt = `You are a distinguished academic archivist and research editor at the Air Force Institute of Technology (AFIT).
Write a professional, concise academic ${isJournal ? "abstract" : "synopsis"} (approximately 90-140 words) for the following ${isJournal ? "journal research paper" : "academic book"}:
- Title: "${title}"
${authorTrimmed ? `- Author/Publisher: "${authorTrimmed}"` : "- Author: (Unspecified / Institutional Repository)"}
${department ? `- Department: "${department}"` : ""}
${excerpt ? `- Text sample/notes: "${excerpt.slice(0, 1800)}"` : ""}

Rules:
1. Write in a formal, scholarly third-person tone.
2. Highlight the core theoretical methodology, research scope, and practical implications for defense systems or academic curricula.
3. If no author is specified, do NOT invent, assume, or guess any author name.
4. Output ONLY the abstract text directly without any introductory conversational remarks or quotes.`;

    const response = await generateWithGeminiFallback({
      contents: prompt,
      timeoutMs: 8000,
    });

    const generated = response?.text?.trim();
    if (generated && generated.length > 40) {
      return generated;
    }
  } catch (err) {
    console.warn("Gemini abstract generation fallback warning:", err);
  }

  // Fallback intelligent academic abstract generator
  const deptClause = department ? `under the academic auspices of the Department of ${department}` : "within the AFIT institutional research archives";
  const authorClause = authorTrimmed ? `authored by ${authorTrimmed}` : "cataloged in the institutional research collection";

  if (isJournal) {
    return `This peer-reviewed paper examines critical theoretical and empirical paradigms concerning ${title}. Conducted ${deptClause} and ${authorClause}, the study delineates advanced analytical methodologies, operational frameworks, and investigative outcomes relevant to aerospace and defense systems. Comprehensive evaluations substantiate the findings, offering strategic technological insights for researchers and practitioners in institutional aeronautical environments.`;
  }

  return `This comprehensive textbook and reference volume addresses foundational principles, advanced methodologies, and practical applications in ${title}. Curated ${deptClause} and ${authorClause}, the treatise serves as an essential instructional foundation for undergraduate and postgraduate scholars. It combines rigorous analytical derivations with case studies, technological standardizations, and exercises tailored to modern aerospace engineering and technological mastery.`;
}

export interface ExtractedDocumentMetadata {
  title: string;
  author: string | null;
  publisher: string | null;
  publicationYear: string | null;
  abstract: string;
}

/**
 * Accurately extracts metadata (author, title, publisher, year, abstract) directly from the uploaded document.
 * If author is missing or not explicitly stated in the document, author is strictly returned as null.
 */
export async function extractDocumentMetadata(
  buffer: Buffer,
  filename: string,
  mimetype: string,
  extractedText: string
): Promise<ExtractedDocumentMetadata> {
  const isGenericDocName = /^doc[\s\-_0-9a-f]+/i.test(filename) || /^doc\s+\d+/i.test(filename);
  let cleanTitle = filename.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ").trim();

  try {
    const promptText = `You are an academic document parser for a university digital library.
Analyze this uploaded academic document (book or research paper).
Extract:
1. "title": The ACTUAL, true scholarly title of the publication or research paper found in the document. (Note: the filename "${filename}" might be an automated timestamp/hash; you MUST discover the REAL title from the document text).
2. "author": The EXACT author(s) name as written in the document (e.g. "Dr. John Doe, Prof. Jane Smith"). If NO author is explicitly written or stated in the document, return null. DO NOT guess, invent, assume, or write placeholder names (never return "AFIT Faculty", "Anonymous", "Staff", or similar assumptions).
3. "publisher": The publisher or institution name if explicitly stated in the document, otherwise null.
4. "publicationYear": The 4-digit publication year if found (e.g. "2024"), otherwise null.
5. "abstract": A concise, formal scholarly academic abstract or synopsis (90-130 words) summarizing the core subject, methodology, and relevance.

Respond ONLY with valid JSON conforming to this schema:
{
  "title": string,
  "author": string | null,
  "publisher": string | null,
  "publicationYear": string | null,
  "abstract": string
}`;

    const textSample = extractedText ? extractedText.slice(0, 4500) : `Filename: ${filename}`;
    const contents = [`Document text excerpt from opening pages:\n${textSample}\n\n${promptText}`];

    const response = await generateWithGeminiFallback({
      contents,
      config: {
        responseMimeType: "application/json",
      },
      timeoutMs: 5000,
    });

    const responseText = response?.text?.trim();
    if (responseText) {
      const parsed = JSON.parse(responseText);
      const rawAuthor = parsed.author && typeof parsed.author === "string" ? parsed.author.trim() : null;
      const isInvalidAuthor =
        !rawAuthor ||
        rawAuthor.toLowerCase().includes("faculty") ||
        rawAuthor.toLowerCase().includes("unknown") ||
        rawAuthor.toLowerCase().includes("anonymous") ||
        rawAuthor.toLowerCase().includes("afit");

      const parsedAuthor = isInvalidAuthor ? null : rawAuthor;
      const parsedTitle = parsed.title?.trim();
      const effectiveTitle = parsedTitle && !/^doc[\s\-_0-9a-f]+/i.test(parsedTitle) ? parsedTitle : cleanTitle;

      return {
        title: effectiveTitle,
        author: parsedAuthor,
        publisher: parsed.publisher && typeof parsed.publisher === "string" ? parsed.publisher.trim() : null,
        publicationYear:
          parsed.publicationYear && typeof parsed.publicationYear === "string"
            ? parsed.publicationYear.trim()
            : null,
        abstract:
          parsed.abstract?.trim() ||
          (await generateAcademicAbstract({ title: effectiveTitle, author: parsedAuthor, excerpt: extractedText })),
      };
    }
  } catch (err) {
    console.warn("AI metadata extraction skipped/timed out, using fast heuristic parser:", err);
  }

  // Enhanced heuristic extraction fallback
  let detectedAuthor: string | null = null;
  let detectedYear: string | null = null;
  let detectedPublisher: string | null = null;

  if (extractedText) {
    const textHead = extractedText.slice(0, 3000);

    // If filename was generic "doc ...", attempt to find first prominent heading or line
    if (isGenericDocName || /^doc[\s\-_0-9a-f]+/i.test(cleanTitle)) {
      const lines = extractedText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => {
          if (l.length < 5 || l.length > 180) return false;
          const lower = l.toLowerCase();
          if (/^(page\s+\d+|\d+|chapter\s+\d+|contents|table of contents|http|www|copyright|all rights|issn|isbn|doi:|vol\.|volume|issue)/i.test(lower)) {
            return false;
          }
          if (lower.startsWith("air force institute") || lower.startsWith("department of") || lower.startsWith("faculty of")) {
            return false;
          }
          return true;
        });

      if (lines.length > 0) {
        // Take the first clean title line or combine first two if short
        let candidate = lines[0];
        if (candidate.length < 35 && lines[1] && lines[1].length < 60 && !lines[1].includes(":")) {
          candidate = `${candidate} - ${lines[1]}`;
        }
        if (candidate) {
          cleanTitle = candidate;
        }
      }
    }

    // 1. Author detection patterns
    const authorPatterns = [
      /(?:Offered and Curated by|Curated by|Authored by|Written by|By)\s*(?:the\s+)?([A-Z][a-zA-Z\s.,&'-]+?)(?:\r?\n|–|—|\.|$)/i,
      /(?:Author|Authors|Editor|Editors):\s*([A-Z][a-zA-Z\s.,&'-]+?)(?:\r?\n|$)/i,
      /([A-Z][a-z]+(?:\s+[A-Z]\.?)?\s+[A-Z][a-z]+),\s*(?:ASCCC|Chair|PhD|Professor|Prof\.|Dr\.|Dean|Director)/,
    ];

    for (const pat of authorPatterns) {
      const match = textHead.match(pat);
      if (match && match[1]) {
        const candidate = match[1].trim();
        const candidateLower = candidate.toLowerCase();
        if (
          !candidateLower.includes("faculty") &&
          !candidateLower.includes("unknown") &&
          !candidateLower.includes("afit") &&
          !candidateLower.includes("table of contents") &&
          candidate.length >= 3 &&
          candidate.length <= 80
        ) {
          detectedAuthor = candidate;
          break;
        }
      }
    }

    // 2. Year detection
    const yearMatch = textHead.match(/\b(19\d\d|20\d\d)\b/);
    if (yearMatch) {
      detectedYear = yearMatch[1];
    }

    // 3. Publisher detection
    const pubMatch = textHead.match(/(?:Published by|Publisher|Press|Academic Senate):\s*([A-Z][a-zA-Z\s.,'-]+?)(?:\r?\n|$)/i);
    if (pubMatch && pubMatch[1]) {
      detectedPublisher = pubMatch[1].trim();
    }
  }

  const abstract = await generateAcademicAbstract({
    title: cleanTitle,
    author: detectedAuthor,
    excerpt: extractedText,
  });

  return {
    title: cleanTitle,
    author: detectedAuthor,
    publisher: detectedPublisher,
    publicationYear: detectedYear,
    abstract,
  };
}

