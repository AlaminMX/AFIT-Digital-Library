// Polyfill Promise.try for environments/browsers that don't support it yet
if (typeof Promise !== "undefined" && typeof (Promise as unknown as { try?: unknown }).try !== "function") {
  (Promise as unknown as { try: (fn: (...args: unknown[]) => unknown, ...args: unknown[]) => Promise<unknown> }).try = function (fn, ...args) {
    return new Promise((resolve) => resolve(fn(...args)));
  };
}

import * as pdfjsLib from "pdfjs-dist";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// Configure pdfjs worker locally via Vite asset pipeline
if (typeof window !== "undefined") {
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;
  } catch {
    // Fallback if workerSrc already defined or restricted
  }
}

// In-memory cache for rendered thumbnails to avoid repeated PDF parsing
const thumbnailCache = new Map<string, string>();

export interface PdfThumbnailResult {
  dataUrl: string;
  blob: Blob;
  file: File;
}

/**
 * Extracts Page 1 from a PDF File or Blob as the cover thumbnail.
 * Does NOT generate artificial/synthetic covers; only uses the genuine first page of the PDF.
 */
export async function generatePdfThumbnailFromFile(
  file: File | Blob,
  targetWidth = 600
): Promise<PdfThumbnailResult> {
  const safeFilename = (file as File).name || "document.pdf";
  const arrayBuffer = await file.arrayBuffer();
  return await generatePdfThumbnailFromArrayBuffer(arrayBuffer, targetWidth, safeFilename);
}

/**
 * Generates a thumbnail of Page 1 from an ArrayBuffer of a PDF
 */
export async function generatePdfThumbnailFromArrayBuffer(
  arrayBuffer: ArrayBuffer,
  targetWidth = 600,
  filename = "cover.jpg"
): Promise<PdfThumbnailResult> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
  });

  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(1);

  // Calculate viewport to match target width while preserving natural aspect ratio
  const unscaledViewport = page.getViewport({ scale: 1.0 });
  const scale = targetWidth / unscaledViewport.width;
  const viewport = page.getViewport({ scale });

  // Create canvas
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);

  const context = canvas.getContext("2d", { alpha: false });
  if (!context) {
    throw new Error("Unable to create 2D canvas context for PDF thumbnail extraction.");
  }

  // Render white background first
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);

  // Render PDF page into canvas
  const renderContext = {
    canvasContext: context,
    viewport: viewport,
  };

  await page.render(renderContext).promise;

  // Convert canvas to JPEG blob and data URL
  const dataUrl = canvas.toDataURL("image/jpeg", 0.9);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error("Failed to create blob from PDF cover page."));
      },
      "image/jpeg",
      0.9
    );
  });

  const safeBaseName = filename.replace(/\.[^/.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_");
  const thumbFile = new File([blob], `${safeBaseName}-cover.jpg`, { type: "image/jpeg" });

  return {
    dataUrl,
    blob,
    file: thumbFile,
  };
}

/**
 * Renders page 1 of a PDF from a URL and returns a base64 DataURL (cached)
 */
export async function generatePdfThumbnailFromUrl(
  pdfUrl: string,
  targetWidth = 480
): Promise<string> {
  if (!pdfUrl) return "";

  if (thumbnailCache.has(pdfUrl)) {
    return thumbnailCache.get(pdfUrl)!;
  }

  const renderFromUrl = async (url: string) => {
    const loadingTask = pdfjsLib.getDocument({ url });
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);

    const unscaledViewport = page.getViewport({ scale: 1.0 });
    const scale = targetWidth / unscaledViewport.width;
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);

    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvas context creation failed");

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: context,
      viewport: viewport,
    }).promise;

    return canvas.toDataURL("image/jpeg", 0.9);
  };

  try {
    const dataUrl = await renderFromUrl(pdfUrl);
    thumbnailCache.set(pdfUrl, dataUrl);
    return dataUrl;
  } catch (err) {
    if (pdfUrl.startsWith("http://") || pdfUrl.startsWith("https://")) {
      try {
        const proxiedUrl = `/api/documents/stream?url=${encodeURIComponent(pdfUrl)}`;
        const dataUrl = await renderFromUrl(proxiedUrl);
        thumbnailCache.set(pdfUrl, dataUrl);
        return dataUrl;
      } catch (proxyErr) {
        console.warn("Proxy fallback also failed for:", pdfUrl, proxyErr);
      }
    }
    console.warn("Failed to extract cover from PDF URL:", pdfUrl, err);
    throw err;
  }
}

/**
 * Uploads a generated thumbnail file to the admin upload endpoint
 */
export async function uploadGeneratedPdfThumbnail(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("image", file);

  const headers: Record<string, string> = {};
  const token = sessionStorage.getItem("afit_admin_token");
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch("/api/admin/upload", {
    method: "POST",
    credentials: "include",
    headers,
    body: formData,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Failed to upload generated PDF thumbnail.");
  }

  const data = await res.json();
  return data.url;
}
