import express, { type Request, type Response } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { supabaseAdmin } from "../lib/supabase.js";
import { requireAdminAuth } from "../lib/auth.js";
import { DATA_DIR, DOCS_UPLOADS_DIR, resolveUploadPath, isAllowedRemoteDocumentUrl } from "../lib/storage.js";
import { convertFileToPdf, generateAcademicAbstract, extractDocumentMetadata, extractPdfText } from "../document-service.js";

const router = express.Router();

// --- DOCUMENT CONVERSION & UPLOAD (ANY FORMAT TO PDF) ---
const LIBRARY_BUCKET = "library-documents";

// Multer configured with memory storage without restrictive upload size limits
const uploadAnyDocument = multer({
  storage: multer.memoryStorage(),
});

const handleSingleDocumentUpload = (req: Request, res: Response, next: express.NextFunction) => {
  uploadAnyDocument.single("document")(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || "Failed to process uploaded document." });
    }
    next();
  });
};

const handleBatchDocumentsUpload = (req: Request, res: Response, next: express.NextFunction) => {
  uploadAnyDocument.array("documents")(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || "Failed to process batch documents." });
    }
    next();
  });
};

router.post(
  "/api/admin/upload-document",
  requireAdminAuth,
  handleSingleDocumentUpload,
  async (req: Request, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: "No document file provided." });
      return;
    }

    try {
      // Convert any file format (DOCX, TXT, images, etc.) to standard PDF
      const { pdfBuffer, extractedText } = await convertFileToPdf(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype
      );

      const safeName = `doc-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.pdf`;
      const sizeInMb = (pdfBuffer.length / (1024 * 1024)).toFixed(1);

      // Accurately extract metadata (author, title, year, abstract) from document content
      const docMeta = await extractDocumentMetadata(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype,
        extractedText
      );

      if (supabaseAdmin) {
        try {
          const { error: uploadError } = await supabaseAdmin.storage
            .from(LIBRARY_BUCKET)
            .upload(safeName, pdfBuffer, {
              contentType: "application/pdf",
              upsert: false,
            });

          if (!uploadError) {
            const { data: publicUrlData } = supabaseAdmin.storage
              .from(LIBRARY_BUCKET)
              .getPublicUrl(safeName);

            res.json({
              success: true,
              url: publicUrlData.publicUrl,
              file_size: `${sizeInMb} MB`,
              original_name: req.file.originalname,
              suggested_title: docMeta.title,
              suggested_author: docMeta.author,
              suggested_publisher: docMeta.publisher,
              suggested_year: docMeta.publicationYear,
              abstract: docMeta.abstract,
              extracted_text: extractedText.slice(0, 2500),
            });
            return;
          }
          console.warn("Supabase document storage failed, using local disk:", uploadError);
        } catch (err) {
          console.warn("Supabase document storage threw error, using local disk:", err);
        }
      }

      const filePath = path.join(DOCS_UPLOADS_DIR, safeName);
      if (!fs.existsSync(DOCS_UPLOADS_DIR)) {
        fs.mkdirSync(DOCS_UPLOADS_DIR, { recursive: true });
      }
      fs.writeFileSync(filePath, pdfBuffer);
      res.json({
        success: true,
        url: `/uploads/documents/${safeName}`,
        file_size: `${sizeInMb} MB`,
        original_name: req.file.originalname,
        suggested_title: docMeta.title,
        suggested_author: docMeta.author,
        suggested_publisher: docMeta.publisher,
        suggested_year: docMeta.publicationYear,
        abstract: docMeta.abstract,
        extracted_text: extractedText.slice(0, 2500),
      });
    } catch (err) {
      console.error("Document conversion or save failed:", err);
      res.status(500).json({ error: "Failed to convert and store document as PDF." });
    }
  }
);

// Batch multi-file document upload
router.post(
  "/api/admin/upload-documents",
  requireAdminAuth,
  handleBatchDocumentsUpload,
  async (req: Request, res: Response) => {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      res.status(400).json({ error: "No files provided for batch upload." });
      return;
    }

    try {
      const processSingleBatchFile = async (file: Express.Multer.File) => {
        try {
          const { pdfBuffer, extractedText } = await convertFileToPdf(
            file.buffer,
            file.originalname,
            file.mimetype
          );

          const safeName = `doc-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.pdf`;
          const sizeInMb = (pdfBuffer.length / (1024 * 1024)).toFixed(1);

          const docMeta = await extractDocumentMetadata(
            file.buffer,
            file.originalname,
            file.mimetype,
            extractedText
          );

          let fileUrl = `/uploads/documents/${safeName}`;

          if (supabaseAdmin) {
            try {
              const { error: uploadError } = await supabaseAdmin.storage
                .from(LIBRARY_BUCKET)
                .upload(safeName, pdfBuffer, {
                  contentType: "application/pdf",
                  upsert: false,
                });

              if (!uploadError) {
                const { data: publicUrlData } = supabaseAdmin.storage
                  .from(LIBRARY_BUCKET)
                  .getPublicUrl(safeName);
                fileUrl = publicUrlData.publicUrl;
              }
            } catch (err) {
              console.warn("Supabase batch upload item warning:", err);
            }
          }

          if (!fileUrl.startsWith("http")) {
            const filePath = path.join(DOCS_UPLOADS_DIR, safeName);
            fs.writeFileSync(filePath, pdfBuffer);
          }

          return {
            url: fileUrl,
            file_size: `${sizeInMb} MB`,
            original_name: file.originalname,
            suggested_title: docMeta.title,
            suggested_author: docMeta.author,
            suggested_publisher: docMeta.publisher,
            suggested_year: docMeta.publicationYear,
            abstract: docMeta.abstract,
          };
        } catch (itemError) {
          console.error(`Batch processing failed for file ${file.originalname}:`, itemError);
          return null;
        }
      };

      // Process batch items in concurrent chunks of 4 for maximum speed
      const results = [];
      const CHUNK_SIZE = 4;
      for (let i = 0; i < files.length; i += CHUNK_SIZE) {
        const chunk = files.slice(i, i + CHUNK_SIZE);
        const chunkResults = await Promise.all(chunk.map(processSingleBatchFile));
        for (const item of chunkResults) {
          if (item) results.push(item);
        }
      }

      res.json({ success: true, documents: results });
    } catch (err) {
      console.error("Batch document upload failed:", err);
      res.status(500).json({ error: "Batch document processing failed." });
    }
  }
);

// Auto-generate academic abstract endpoint
router.post(
  "/api/admin/generate-abstract",
  requireAdminAuth,
  async (req: Request, res: Response) => {
    try {
      const { title, author, department, excerpt, type } = req.body;
      const abstract = await generateAcademicAbstract({
        title: String(title || "Academic Research Publication"),
        author: author ? String(author) : undefined,
        department: department ? String(department) : undefined,
        excerpt: excerpt ? String(excerpt) : undefined,
        type: type === "journal" ? "journal" : "book",
      });
      res.json({ success: true, abstract });
    } catch (err) {
      console.error("Generate abstract error:", err);
      res.status(500).json({ error: "Failed to generate abstract." });
    }
  }
);

// Helper to escape HTML characters for inline fallback error display
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Download document in PDF or DOCX format
router.get("/api/documents/download", async (req: Request, res: Response) => {
  try {
    let type = req.query.type === "journal" ? "journal" : "book";
    const id = String(req.query.id || "");

    if (!id) {
      res.status(400).json({ error: "Missing document id." });
      return;
    }

    let item: Record<string, unknown> | null = null;
    let deptName = "Academic Department";

    // 1. Fetch record from Supabase or local files
    if (supabaseAdmin) {
      const primaryTable = type === "journal" ? "journals" : "books";
      const { data } = await supabaseAdmin.from(primaryTable).select("*").eq("id", id).maybeSingle();
      if (data) {
        item = data as Record<string, unknown>;
      } else {
        // Fallback: Check the opposite table in case type query param was omitted or mismatched
        const secondaryTable = type === "journal" ? "books" : "journals";
        const { data: secondData } = await supabaseAdmin.from(secondaryTable).select("*").eq("id", id).maybeSingle();
        if (secondData) {
          item = secondData as Record<string, unknown>;
          type = secondaryTable === "journals" ? "journal" : "book";
        }
      }
    }

    if (!item) {
      const primaryPath = path.join(DATA_DIR, `${type}s.json`);
      if (fs.existsSync(primaryPath)) {
        const list = JSON.parse(fs.readFileSync(primaryPath, "utf-8")) as Array<Record<string, unknown>>;
        item = list.find((x) => String(x.id) === id) ?? null;
      }
      if (!item) {
        const secondaryType = type === "journal" ? "book" : "journal";
        const secondaryPath = path.join(DATA_DIR, `${secondaryType}s.json`);
        if (fs.existsSync(secondaryPath)) {
          const list = JSON.parse(fs.readFileSync(secondaryPath, "utf-8")) as Array<Record<string, unknown>>;
          item = list.find((x) => String(x.id) === id) ?? null;
          if (item) type = secondaryType;
        }
      }
    }

    if (!item) {
      res.status(404).json({ error: "Document not found." });
      return;
    }

    // Resolve department name
    if (item.department_id) {
      if (supabaseAdmin) {
        const { data: dept } = await supabaseAdmin.from("departments").select("name").eq("id", item.department_id).maybeSingle();
        if (dept?.name) deptName = dept.name;
      }
      if (deptName === "Academic Department") {
        const deptPath = path.join(DATA_DIR, "departments.json");
        if (fs.existsSync(deptPath)) {
          const depts = JSON.parse(fs.readFileSync(deptPath, "utf-8")) as Array<Record<string, unknown>>;
          const d = depts.find((x) => String(x.id) === String(item?.department_id));
          if (d?.name && typeof d.name === "string") deptName = d.name;
        }
      }
    }

    const rawTitle = String(item.title || "document").trim();
    const cleanTitle = rawTitle.replace(/[/\\?%*:|"<>]/g, "").trim() || "document";
    const encodedTitle = encodeURIComponent(cleanTitle);

    // Format PDF headers
    const isInline = req.query.inline === "true" || req.query.preview === "true";
    const pdfDisposition = isInline
      ? `inline; filename="${cleanTitle.replace(/"/g, '')}.pdf"; filename*=UTF-8''${encodedTitle}.pdf`
      : `attachment; filename="${cleanTitle.replace(/"/g, '')}.pdf"; filename*=UTF-8''${encodedTitle}.pdf`;

    const rawFilePath = item.file_path;
    let filePath = typeof rawFilePath === "string" ? rawFilePath.trim() : "";
    if (filePath === "null" || filePath === "undefined") filePath = "";

    // Extract potential Supabase storage filename (e.g. "doc-1789264159461-8884f22f44e2.pdf")
    let storageObjectName = "";
    if (filePath) {
      if (filePath.startsWith("http")) {
        try {
          const parsed = new URL(filePath);
          const parts = parsed.pathname.split("/");
          storageObjectName = parts[parts.length - 1] || "";
        } catch {
          // ignore
        }
      } else if (filePath.startsWith("/uploads/")) {
        storageObjectName = path.basename(filePath);
      } else if (filePath.includes("/")) {
        storageObjectName = path.basename(filePath);
      } else if (filePath.startsWith("doc-")) {
        storageObjectName = filePath;
      }
    }

    // 1. Direct authenticated Supabase storage download (bypasses CDN/network/redirect restrictions)
    if (supabaseAdmin && storageObjectName) {
      try {
        const { data: blob, error: dlErr } = await supabaseAdmin.storage
          .from(LIBRARY_BUCKET)
          .download(storageObjectName);

        if (!dlErr && blob) {
          const arrayBuffer = await blob.arrayBuffer();
          res.setHeader("Content-Type", "application/pdf");
          res.setHeader("Content-Disposition", pdfDisposition);
          if (isInline) res.setHeader("X-Frame-Options", "SAMEORIGIN");
          res.send(Buffer.from(arrayBuffer));
          return;
        }
      } catch (sbErr) {
        console.warn("Direct Supabase storage download note:", sbErr);
      }
    }

    // 2. Local disk file lookup
    if (filePath && filePath.startsWith("/uploads/")) {
      const localDiskPath = resolveUploadPath(filePath);
      if (localDiskPath && fs.existsSync(localDiskPath)) {
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", pdfDisposition);
        if (isInline) res.setHeader("X-Frame-Options", "SAMEORIGIN");
        fs.createReadStream(localDiskPath).pipe(res);
        return;
      }
    }

    // Also check local documents uploads directory by storageObjectName if present
    if (storageObjectName) {
      const localDirectPath = path.join(DOCS_UPLOADS_DIR, storageObjectName);
      if (fs.existsSync(localDirectPath)) {
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", pdfDisposition);
        if (isInline) res.setHeader("X-Frame-Options", "SAMEORIGIN");
        fs.createReadStream(localDirectPath).pipe(res);
        return;
      }
    }

    // 3. Remote HTTP fetch (for allowed remote origins)
    if (filePath && filePath.startsWith("http") && isAllowedRemoteDocumentUrl(filePath)) {
      try {
        const fetchRes = await fetch(filePath, { signal: AbortSignal.timeout(15000) });
        if (fetchRes.ok && fetchRes.body) {
          res.setHeader("Content-Type", "application/pdf");
          res.setHeader("Content-Disposition", pdfDisposition);
          if (isInline) res.setHeader("X-Frame-Options", "SAMEORIGIN");
          const arrayBuffer = await fetchRes.arrayBuffer();
          res.send(Buffer.from(arrayBuffer));
          return;
        }
      } catch (e) {
        console.warn("Could not pipe remote PDF, checking fallbacks:", e);
      }
    }

    // 4. Check if an unlinked file in Supabase storage matches this document's exact title
    if (supabaseAdmin && (!filePath || storageObjectName)) {
      try {
        const { data: bucketFiles } = await supabaseAdmin.storage
          .from(LIBRARY_BUCKET)
          .list("", { limit: 50 });

        if (bucketFiles && bucketFiles.length > 0) {
          // If any file contains a matching title prefix or match
          for (const bf of bucketFiles) {
            if (bf.name && bf.name.endsWith(".pdf") && bf.name === storageObjectName) {
              const { data: bBlob } = await supabaseAdmin.storage.from(LIBRARY_BUCKET).download(bf.name);
              if (bBlob) {
                const arrayBuffer = await bBlob.arrayBuffer();
                res.setHeader("Content-Type", "application/pdf");
                res.setHeader("Content-Disposition", pdfDisposition);
                if (isInline) res.setHeader("X-Frame-Options", "SAMEORIGIN");
                res.send(Buffer.from(arrayBuffer));
                return;
              }
            }
          }
        }
      } catch {
        // Continue
      }
    }

    // 5. Explicit metadata summary sheet only if requested via format=summary
    if (req.query.format === "summary") {
      const authorLine = item.author ? `Author(s): ${item.author}\n` : (item.publisher ? `Publisher: ${item.publisher}\n` : "");
      const summaryText = `ACADEMIC CITATION & METADATA SUMMARY\n\nTitle: ${item.title}\n${authorLine}Department: ${deptName}\n\nAbstract:\n${item.description || "Official institutional publication record archived in the AFIT eLibrary catalog."}`;
      const { pdfBuffer } = await convertFileToPdf(Buffer.from(summaryText), `${cleanTitle}-summary.txt`, "text/plain");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", pdfDisposition);
      if (isInline) res.setHeader("X-Frame-Options", "SAMEORIGIN");
      res.send(pdfBuffer);
      return;
    }

    // 6. NO FILE ATTACHED: Do NOT generate a fake 5-line replica PDF disguised as the book!
    // Instead, return an informative error for downloads, or a clean notice page for in-browser readers.
    if (isInline) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("X-Frame-Options", "SAMEORIGIN");
      res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(rawTitle)} - Document File Pending</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #090d16;
      color: #f1f5f9;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 24px;
    }
    .card {
      max-width: 520px;
      width: 100%;
      background: #111827;
      border: 1px solid #1f293d;
      border-radius: 16px;
      padding: 32px 28px;
      text-align: center;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.7);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 12px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      background: rgba(234, 179, 8, 0.12);
      border: 1px solid rgba(234, 179, 8, 0.3);
      color: #facc15;
      margin-bottom: 16px;
    }
    h1 {
      font-family: "Georgia", serif;
      font-size: 19px;
      font-weight: 700;
      line-height: 1.4;
      color: #ffffff;
      margin-bottom: 10px;
    }
    .author {
      font-size: 13px;
      color: #94a3b8;
      margin-bottom: 16px;
    }
    .desc {
      font-size: 13px;
      line-height: 1.6;
      color: #cbd5e1;
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 10px;
      padding: 16px;
      margin-bottom: 20px;
      text-align: left;
    }
    .info {
      font-size: 12px;
      line-height: 1.5;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">Electronic Document Pending</div>
    <h1>${escapeHtml(rawTitle)}</h1>
    ${item.author ? `<div class="author">By ${escapeHtml(String(item.author))}</div>` : ""}
    <div class="desc">
      ${escapeHtml(String(item.description || "This academic publication is registered in the institutional repository catalog, but its electronic PDF file has not yet been uploaded."))}
    </div>
    <p class="info">
      This publication record is cataloged without an attached digital PDF file. Department librarians and administrators can upload the full publication file directly via the Admin Portal.
    </p>
  </div>
</body>
</html>`);
      return;
    }

    res.status(404).json({
      error: "This publication does not have a digital PDF document attached yet. Please attach the book file in the Admin Portal.",
      document_id: id,
      title: rawTitle,
    });
  } catch (err) {
    console.error("Download document failed:", err);
    res.status(500).json({ error: "Failed to locate and serve document file." });
  }
});

// Stream document bytes with permissive CORS for client-side PDF rendering & cover extraction
router.get("/api/documents/stream", async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.query.url || req.query.path || "").trim();
    if (!rawUrl || rawUrl === "null" || rawUrl === "undefined") {
      res.status(400).json({ error: "Missing document URL or path." });
      return;
    }

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");

    // Extract storage object name if this points to Supabase storage or doc-*.pdf
    let storageObjectName = "";
    if (rawUrl.startsWith("http")) {
      try {
        const parsed = new URL(rawUrl);
        const parts = parsed.pathname.split("/");
        storageObjectName = parts[parts.length - 1] || "";
      } catch {
        // ignore
      }
    } else if (rawUrl.startsWith("doc-")) {
      storageObjectName = rawUrl;
    } else if (rawUrl.includes("/")) {
      storageObjectName = path.basename(rawUrl);
    }

    // 1. Direct Supabase Storage download if active
    if (supabaseAdmin && storageObjectName) {
      try {
        const { data: blob, error } = await supabaseAdmin.storage
          .from(LIBRARY_BUCKET)
          .download(storageObjectName);

        if (!error && blob) {
          const arrayBuffer = await blob.arrayBuffer();
          res.send(Buffer.from(arrayBuffer));
          return;
        }
      } catch {
        // Fall through to other handlers
      }
    }

    // 2. Local file path
    if (rawUrl.startsWith("/uploads/")) {
      const localDiskPath = resolveUploadPath(rawUrl);
      if (localDiskPath && fs.existsSync(localDiskPath)) {
        fs.createReadStream(localDiskPath).pipe(res);
        return;
      }
    }

    if (storageObjectName) {
      const localDirectPath = path.join(DOCS_UPLOADS_DIR, storageObjectName);
      if (fs.existsSync(localDirectPath)) {
        fs.createReadStream(localDirectPath).pipe(res);
        return;
      }
    }

    // 3. Remote HTTP / HTTPS URL
    if (isAllowedRemoteDocumentUrl(rawUrl)) {
      const response = await fetch(rawUrl, { signal: AbortSignal.timeout(15000) });
      if (response.ok && response.body) {
        const arrayBuffer = await response.arrayBuffer();
        res.send(Buffer.from(arrayBuffer));
        return;
      }
    }

    res.status(404).json({ error: "Document could not be located." });
  } catch (err) {
    console.warn("Document stream failed:", err);
    res.status(500).json({ error: "Failed to stream document." });
  }
});


// Reconcile and synchronize unlinked storage files in Supabase bucket into library catalog
router.post("/api/admin/reconcile-bucket", requireAdminAuth, async (req: Request, res: Response) => {
  if (!supabaseAdmin) {
    res.status(400).json({ error: "Supabase cloud client is not active." });
    return;
  }

  const forceRegenerate = Boolean(req.body?.force_regenerate);

  try {
    // 1. List all files in library-documents bucket
    const { data: files, error: listError } = await supabaseAdmin.storage
      .from(LIBRARY_BUCKET)
      .list("", { limit: 1000, sortBy: { column: "created_at", order: "asc" } });

    if (listError) {
      res.status(500).json({ error: `Failed to list storage bucket: ${listError.message}` });
      return;
    }

    // 2. Fetch all current books and journals
    const { data: currentBooks } = await supabaseAdmin.from("books").select("id, title, author, description, file_path, publisher, publication_year, department_id");
    const { data: currentJournals } = await supabaseAdmin.from("journals").select("id, title, description, file_path, publisher, publication_date, department_id");
    const { data: depts } = await supabaseAdmin.from("departments").select("id, name, slug").order("display_order", { ascending: true });

    const registeredMap = new Map<string, { id: string; type: "book" | "journal"; title: string; record: unknown }>();

    (currentBooks || []).forEach((b) => {
      if (b.file_path) {
        const trimmed = String(b.file_path).trim();
        registeredMap.set(trimmed, { id: b.id, type: "book", title: b.title || "", record: b });
        const fileName = path.basename(trimmed.split("?")[0]);
        if (fileName) registeredMap.set(fileName, { id: b.id, type: "book", title: b.title || "", record: b });
      }
    });

    (currentJournals || []).forEach((j) => {
      if (j.file_path) {
        const trimmed = String(j.file_path).trim();
        registeredMap.set(trimmed, { id: j.id, type: "journal", title: j.title || "", record: j });
        const fileName = path.basename(trimmed.split("?")[0]);
        if (fileName) registeredMap.set(fileName, { id: j.id, type: "journal", title: j.title || "", record: j });
      }
    });

    const defaultDeptId = depts && depts.length > 0 ? depts[0].id : "";

    const reconciledItems: Array<{
      id: string;
      title: string;
      type: "book" | "journal";
      department: string;
      file_path: string;
      file_size: string;
    }> = [];

    const updatedItems: Array<{
      id: string;
      old_title: string;
      new_title: string;
      type: "book" | "journal";
    }> = [];

    for (const file of files || []) {
      if (!file.name || file.name === ".emptyFolderPlaceholder") continue;

      const { data: pubData } = supabaseAdmin.storage.from(LIBRARY_BUCKET).getPublicUrl(file.name);
      const publicUrl = pubData.publicUrl;

      const existing = registeredMap.get(publicUrl) || registeredMap.get(file.name);
      const isGenericTitle = existing && (/^doc[\s\-_0-9a-f]+/i.test(existing.title) || /^doc\s+\d+/i.test(existing.title) || !existing.title.trim());

      // If already registered and has a valid title, skip unless forced
      if (existing && !isGenericTitle && !forceRegenerate) {
        continue;
      }

      console.log(`Processing bucket document: ${file.name} (existing: ${!!existing}, isGeneric: ${isGenericTitle})`);

      try {
        const { data: blob, error: dlError } = await supabaseAdmin.storage.from(LIBRARY_BUCKET).download(file.name);
        if (dlError || !blob) {
          console.warn(`Could not download document ${file.name}:`, dlError);
          continue;
        }

        const buffer = Buffer.from(await blob.arrayBuffer());
        const sizeInMb = (buffer.length / (1024 * 1024)).toFixed(1);
        const text = await extractPdfText(buffer, 3);
        const meta = await extractDocumentMetadata(buffer, file.name, "application/pdf", text);

        // If this was an existing record with a generic title or forced regeneration, update it
        if (existing) {
          const now = new Date().toISOString();
          if (existing.type === "book") {
            const updatePayload: Record<string, unknown> = {
              title: meta.title,
              updated_at: now,
            };
            if (meta.author) updatePayload.author = meta.author;
            if (meta.publisher) updatePayload.publisher = meta.publisher;
            if (meta.publicationYear) {
              const yr = parseInt(meta.publicationYear, 10);
              if (!isNaN(yr)) updatePayload.publication_year = yr;
            }
            if (meta.abstract) updatePayload.description = meta.abstract;

            await supabaseAdmin.from("books").update(updatePayload).eq("id", existing.id);
            updatedItems.push({
              id: existing.id,
              old_title: existing.title,
              new_title: meta.title,
              type: "book",
            });
          } else {
            const updatePayload: Record<string, unknown> = {
              title: meta.title,
              updated_at: now,
            };
            if (meta.publisher) updatePayload.publisher = meta.publisher;
            if (meta.publicationYear) updatePayload.publication_date = `${meta.publicationYear}-01-01`;
            if (meta.abstract) updatePayload.description = meta.abstract;

            await supabaseAdmin.from("journals").update(updatePayload).eq("id", existing.id);
            updatedItems.push({
              id: existing.id,
              old_title: existing.title,
              new_title: meta.title,
              type: "journal",
            });
          }
          continue;
        }

        // Otherwise insert as a brand new item
        // Department matching heuristics
        const lowerText = (text + " " + meta.title).toLowerCase();
        let matchedDept = depts?.find((d) => lowerText.includes(d.name.toLowerCase()));
        if (!matchedDept && lowerText.includes("mechanical")) {
          matchedDept = depts?.find((d) => d.name.toLowerCase().includes("mechanical"));
        } else if (!matchedDept && (lowerText.includes("artificial intelligence") || lowerText.includes("ai-enabled") || lowerText.includes("5g network") || lowerText.includes("neural") || lowerText.includes("machine learning"))) {
          matchedDept = depts?.find((d) => d.name.toLowerCase().includes("artificial intelligence") || d.name.toLowerCase().includes("computer"));
        } else if (!matchedDept && (lowerText.includes("economic") || lowerText.includes("macroeconomic") || lowerText.includes("strategy&") || lowerText.includes("business"))) {
          matchedDept = depts?.find((d) => d.name.toLowerCase().includes("economics") || d.name.toLowerCase().includes("business"));
        } else if (!matchedDept && (lowerText.includes("cyber") || lowerText.includes("security") || lowerText.includes("cryptograph"))) {
          matchedDept = depts?.find((d) => d.name.toLowerCase().includes("cybersecurity"));
        } else if (!matchedDept && (lowerText.includes("civil") || lowerText.includes("concrete") || lowerText.includes("structure"))) {
          matchedDept = depts?.find((d) => d.name.toLowerCase().includes("civil"));
        } else if (!matchedDept && (lowerText.includes("aerospace") || lowerText.includes("aircraft") || lowerText.includes("aeronautic"))) {
          matchedDept = depts?.find((d) => d.name.toLowerCase().includes("aerospace"));
        }

        const targetDeptId = matchedDept ? matchedDept.id : defaultDeptId;
        const targetDeptName = matchedDept ? matchedDept.name : (depts?.[0]?.name || "Institutional Department");

        // Determine whether this document is a journal article or a book
        const isJournal =
          lowerText.includes("journal of") ||
          lowerText.includes("peer-reviewed") ||
          lowerText.includes("issn") ||
          lowerText.includes("vol.") ||
          lowerText.includes("issue 1") ||
          lowerText.includes("issue 2");

        const now = new Date().toISOString();
        const recordId = crypto.randomUUID();

        if (isJournal) {
          const journalRecord = {
            id: recordId,
            department_id: targetDeptId,
            title: meta.title,
            description: meta.abstract,
            cover_image: null,
            publisher: meta.publisher || "AFIT Academic Press",
            issn: "2756-9901",
            volume: "Vol. 6",
            issue: "Issue 1",
            publication_date: meta.publicationYear ? `${meta.publicationYear}-01-01` : now.split("T")[0],
            category: "Research Journal",
            file_path: publicUrl,
            file_size: `${sizeInMb} MB`,
            status: "published",
            uploaded_by: "Administrator",
            created_at: now,
            updated_at: now,
          };

          const { error: insErr } = await supabaseAdmin.from("journals").insert(journalRecord);
          if (insErr) {
            console.error(`Failed to insert reconciled journal ${meta.title}:`, insErr);
          } else {
            registeredMap.set(publicUrl, { id: recordId, type: "journal", title: meta.title, record: journalRecord });
            reconciledItems.push({
              id: recordId,
              title: meta.title,
              type: "journal",
              department: targetDeptName,
              file_path: publicUrl,
              file_size: `${sizeInMb} MB`,
            });
          }
        } else {
          const bookRecord = {
            id: recordId,
            department_id: targetDeptId,
            title: meta.title,
            author: meta.author || "AFIT Academic Faculty",
            description: meta.abstract,
            cover_image: null,
            isbn: null,
            publisher: meta.publisher || "AFIT Academic Press",
            publication_year: meta.publicationYear ? parseInt(meta.publicationYear, 10) || new Date().getFullYear() : new Date().getFullYear(),
            edition: "1st Edition",
            category: "Monograph / Textbook",
            file_path: publicUrl,
            file_size: `${sizeInMb} MB`,
            status: "published",
            uploaded_by: "Administrator",
            created_at: now,
            updated_at: now,
          };

          const { error: insErr } = await supabaseAdmin.from("books").insert(bookRecord);
          if (insErr) {
            console.error(`Failed to insert reconciled book ${meta.title}:`, insErr);
          } else {
            registeredMap.set(publicUrl, { id: recordId, type: "book", title: meta.title, record: bookRecord });
            reconciledItems.push({
              id: recordId,
              title: meta.title,
              type: "book",
              department: targetDeptName,
              file_path: publicUrl,
              file_size: `${sizeInMb} MB`,
            });
          }
        }
      } catch (fileErr) {
        console.error(`Error reconciling file ${file.name}:`, fileErr);
      }
    }

    res.json({
      success: true,
      reconciledCount: reconciledItems.length,
      updatedCount: updatedItems.length,
      items: reconciledItems,
      updated: updatedItems,
    });
  } catch (err) {
    console.error("Bucket reconciliation failed:", err);
    res.status(500).json({ error: "Failed to reconcile storage bucket." });
  }
});

// Regenerate metadata (title, author, publisher, year, abstract) for any document URL or existing record
router.post("/api/admin/regenerate-metadata", requireAdminAuth, async (req: Request, res: Response) => {
  const { file_url, document_id, type, auto_save } = req.body || {};

  let targetUrl = file_url;
  const targetType = type || "book";

  try {
    if (document_id && supabaseAdmin) {
      const table = targetType === "journal" ? "journals" : "books";
      const { data: docRecord, error: docErr } = await supabaseAdmin
        .from(table)
        .select("*")
        .eq("id", document_id)
        .single();

      if (!docErr && docRecord?.file_path) {
        targetUrl = docRecord.file_path;
      }
    }

    if (!targetUrl) {
      res.status(400).json({ error: "No document file URL or valid document ID provided." });
      return;
    }

    let buffer: Buffer | null = null;
    const filename = path.basename(targetUrl.split("?")[0]) || "document.pdf";

    // Attempt to download from Supabase storage if it's a Supabase URL
    if (supabaseAdmin && targetUrl.includes(LIBRARY_BUCKET)) {
      const parts = targetUrl.split(`/${LIBRARY_BUCKET}/`);
      const objectPath = parts[1] ? decodeURIComponent(parts[1].split("?")[0]) : filename;
      const { data: blob, error: dlErr } = await supabaseAdmin.storage.from(LIBRARY_BUCKET).download(objectPath);
      if (!dlErr && blob) {
        buffer = Buffer.from(await blob.arrayBuffer());
      }
    }

    // Attempt local file if not in Supabase storage
    if (!buffer && targetUrl.startsWith("/uploads/")) {
      const localPath = resolveUploadPath(targetUrl);
      if (localPath && fs.existsSync(localPath)) {
        buffer = fs.readFileSync(localPath);
      }
    }

    // Attempt direct fetch if still null (restricted to this app's own
    // Supabase storage project — this is admin-only, but targetUrl can come
    // straight from the request body, so it still shouldn't be an open fetch)
    if (!buffer && isAllowedRemoteDocumentUrl(targetUrl)) {
      const fetchRes = await fetch(targetUrl);
      if (fetchRes.ok) {
        buffer = Buffer.from(await fetchRes.arrayBuffer());
      }
    }

    if (!buffer) {
      res.status(404).json({ error: "Could not access or download document file." });
      return;
    }

    const text = await extractPdfText(buffer, 3);
    const meta = await extractDocumentMetadata(buffer, filename, "application/pdf", text);

    let updatedRecord: unknown = null;

    if (auto_save && document_id && supabaseAdmin) {
      const now = new Date().toISOString();
      if (targetType === "journal") {
        const updatePayload: Record<string, unknown> = {
          title: meta.title,
          updated_at: now,
        };
        if (meta.publisher) updatePayload.publisher = meta.publisher;
        if (meta.publicationYear) updatePayload.publication_date = `${meta.publicationYear}-01-01`;
        if (meta.abstract) updatePayload.description = meta.abstract;

        const { data: updated, error: updErr } = await supabaseAdmin
          .from("journals")
          .update(updatePayload)
          .eq("id", document_id)
          .select("*")
          .single();

        if (!updErr) updatedRecord = updated;
      } else {
        const updatePayload: Record<string, unknown> = {
          title: meta.title,
          updated_at: now,
        };
        if (meta.author) updatePayload.author = meta.author;
        if (meta.publisher) updatePayload.publisher = meta.publisher;
        if (meta.publicationYear) {
          const yr = parseInt(meta.publicationYear, 10);
          if (!isNaN(yr)) updatePayload.publication_year = yr;
        }
        if (meta.abstract) updatePayload.description = meta.abstract;

        const { data: updated, error: updErr } = await supabaseAdmin
          .from("books")
          .update(updatePayload)
          .eq("id", document_id)
          .select("*")
          .single();

        if (!updErr) updatedRecord = updated;
      }
    }

    res.json({
      success: true,
      metadata: meta,
      updatedRecord,
    });
  } catch (err) {
    console.error("Regenerate document metadata failed:", err);
    res.status(500).json({ error: "Failed to regenerate document metadata." });
  }
});

// Save / cache a generated cover thumbnail permanently to a document record.
// Deliberately unauthenticated: any visitor's browser can be the one that
// renders page 1 of a PDF into a thumbnail, and the result is cached back
// so later visitors don't regenerate it. Because it's unauthenticated,
// cover_image is restricted to the exact shape the client's canvas render
// produces (a small base64 JPEG data URL) — this route must never accept an
// arbitrary URL/string, or any visitor could overwrite any document's cover
// with attacker-controlled content.
const COVER_DATA_URL_PATTERN = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/]+=*$/;
const MAX_COVER_DATA_URL_LENGTH = 3 * 1024 * 1024; // ~3MB of base64, generous for a thumbnail

router.post("/api/documents/save-cover", async (req: Request, res: Response) => {
  try {
    const { id, type, cover_image } = req.body || {};
    if (!id || typeof id !== "string" || !cover_image || typeof cover_image !== "string") {
      res.status(400).json({ error: "Missing document id or cover_image data." });
      return;
    }
    if (cover_image.length > MAX_COVER_DATA_URL_LENGTH || !COVER_DATA_URL_PATTERN.test(cover_image)) {
      res.status(400).json({ error: "cover_image must be a base64 image data URL." });
      return;
    }

    const table = type === "journal" ? "journals" : "books";
    const now = new Date().toISOString();
    let updatedSomewhere = false;

    if (supabaseAdmin) {
      try {
        const { data: existing } = await supabaseAdmin.from(table).select("id").eq("id", id).maybeSingle();
        if (existing) {
          await supabaseAdmin
            .from(table)
            .update({ cover_image, updated_at: now })
            .eq("id", id);
          updatedSomewhere = true;
        }
      } catch (err) {
        console.warn("Supabase cover update notice:", err);
      }
    }

    const filePath = path.join(DATA_DIR, `${table}.json`);
    if (fs.existsSync(filePath)) {
      try {
        const list = JSON.parse(fs.readFileSync(filePath, "utf-8")) as Array<Record<string, unknown>>;
        const item = list.find((x) => String(x.id) === String(id));
        if (item) {
          item.cover_image = cover_image;
          item.updated_at = now;
          fs.writeFileSync(filePath, JSON.stringify(list, null, 2));
          updatedSomewhere = true;
        }
      } catch (err) {
        console.warn("Local storage cover update notice:", err);
      }
    }

    if (!updatedSomewhere) {
      res.status(404).json({ error: "No matching document found for that id." });
      return;
    }

    res.json({ success: true, cover_image });
  } catch (err) {
    console.error("Save cover endpoint failed:", err);
    res.status(500).json({ error: "Failed to save document cover." });
  }
});

export default router;
