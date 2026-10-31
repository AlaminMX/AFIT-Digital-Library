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

// IndexedDB persistent storage for PDF thumbnails so they never have to be re-extracted
const DB_NAME = "afit_library_thumbnails";
const STORE_NAME = "thumbnails";
const DB_VERSION = 1;

let idbPromise: Promise<IDBDatabase | null> | null = null;

function getThumbnailDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !window.indexedDB) {
    return Promise.resolve(null);
  }
  if (!idbPromise) {
    idbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          console.warn("IndexedDB open error for thumbnails:", req.error);
          resolve(null);
        };
      } catch (e) {
        console.warn("IndexedDB initialization skipped:", e);
        resolve(null);
      }
    });
  }
  return idbPromise;
}

/**
 * Returns a cached thumbnail synchronously from memory if available
 */
export function getCachedThumbnailSync(key: string): string | null {
  if (!key) return null;
  return thumbnailCache.get(key) || null;
}

/**
 * Retrieves a thumbnail from memory cache or persistent IndexedDB
 */
export async function getPersistedThumbnail(key: string): Promise<string | null> {
  if (!key) return null;
  if (thumbnailCache.has(key)) {
    return thumbnailCache.get(key)!;
  }
  try {
    const db = await getThumbnailDb();
    if (!db) return null;
    return await new Promise<string | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => {
          const val = req.result as string | undefined;
          if (val) {
            thumbnailCache.set(key, val);
            resolve(val);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

/**
 * Persists a thumbnail into memory and durable IndexedDB storage
 */
export async function setPersistedThumbnail(key: string, dataUrl: string): Promise<void> {
  if (!key || !dataUrl) return;
  thumbnailCache.set(key, dataUrl);
  try {
    const db = await getThumbnailDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        store.put(dataUrl, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {
    // Silent fallback
  }
}

/**
 * Permanently saves a generated cover thumbnail to the backend database / JSON records
 */
export async function saveDocumentCoverToServer(
  id: string,
  type: "book" | "journal",
  coverImage: string
): Promise<boolean> {
  if (!id || !coverImage || coverImage.startsWith("blob:")) return false;
  try {
    const res = await fetch("/api/documents/save-cover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, type, cover_image: coverImage }),
    });
    return res.ok;
  } catch (err) {
    console.warn("Could not sync document cover to server:", err);
    return false;
  }
}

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

const getStandardFontDataUrl = () => {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/pdfjs/standard_fonts/`;
  }
  return "/pdfjs/standard_fonts/";
};

const getCMapUrl = () => {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/pdfjs/cmaps/`;
  }
  return "/pdfjs/cmaps/";
};

/**
 * Helper to race a promise against a timeout
 */
function withTimeout<T>(promise: Promise<T>, ms: number, errorMsg: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(errorMsg)), ms);
    }),
  ]).finally(() => {
    clearTimeout(timer);
  });
}

/**
 * Generates a thumbnail of Page 1 from an ArrayBuffer of a PDF
 */
export async function generatePdfThumbnailFromArrayBuffer(
  arrayBuffer: ArrayBuffer,
  targetWidth = 600,
  filename = "cover.jpg"
): Promise<PdfThumbnailResult> {
  const standardFontDataUrl = getStandardFontDataUrl();
  const cMapUrl = getCMapUrl();
  
  let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;
  let pdf: pdfjsLib.PDFDocumentProxy | null = null;

  try {
    loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(arrayBuffer),
      standardFontDataUrl,
      cMapUrl,
      cMapPacked: true,
      disableFontFace: true,
    });

    pdf = await withTimeout(
      loadingTask.promise,
      12000,
      `Loading PDF timed out for "${filename}"`
    );

    const page = await withTimeout(
      pdf.getPage(1),
      6000,
      `Extracting page 1 timed out for "${filename}"`
    );

    // Calculate viewport to match target width while preserving natural aspect ratio
    const unscaledViewport = page.getViewport({ scale: 1.0 });
    const scale = unscaledViewport.width > 0 ? targetWidth / unscaledViewport.width : 1.0;
    const viewport = page.getViewport({ scale });

    // Create canvas
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));

    const context = canvas.getContext("2d", { alpha: false });
    if (!context) {
      throw new Error("Unable to create 2D canvas context for PDF thumbnail extraction.");
    }

    // Render white background first
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);

    // Render PDF page into canvas
    const renderContext = {
      canvas,
      canvasContext: context,
      viewport: viewport,
    };

    const renderTask = page.render(renderContext);
    await withTimeout(
      renderTask.promise,
      10000,
      `Rendering page 1 timed out for "${filename}"`
    );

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
  } finally {
    // Crucial: always destroy PDF and loadingTask to free up browser & worker memory
    try {
      if (pdf) {
        await pdf.destroy();
      }
    } catch {
      // Ignore cleanup error
    }
    try {
      if (loadingTask) {
        await loadingTask.destroy();
      }
    } catch {
      // Ignore cleanup error
    }
  }
}

/**
 * Renders page 1 of a PDF from a URL and returns a base64 DataURL (cached)
 */
export async function generatePdfThumbnailFromUrl(
  pdfUrl: string,
  targetWidth = 480
): Promise<string> {
  if (!pdfUrl) return "";

  // 1. Check in-memory cache first
  if (thumbnailCache.has(pdfUrl)) {
    return thumbnailCache.get(pdfUrl)!;
  }

  // 2. Check durable IndexedDB persistent cache
  const persisted = await getPersistedThumbnail(pdfUrl);
  if (persisted) {
    thumbnailCache.set(pdfUrl, persisted);
    return persisted;
  }

  const renderFromUrl = async (url: string) => {
    const standardFontDataUrl = getStandardFontDataUrl();
    const cMapUrl = getCMapUrl();
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;
    let pdf: pdfjsLib.PDFDocumentProxy | null = null;

    try {
      loadingTask = pdfjsLib.getDocument({
        url,
        standardFontDataUrl,
        cMapUrl,
        cMapPacked: true,
        disableFontFace: true,
      });
      pdf = await withTimeout(loadingTask.promise, 12000, `Loading PDF URL timed out: ${url}`);
      const page = await withTimeout(pdf.getPage(1), 6000, `Extracting page 1 timed out: ${url}`);

      const unscaledViewport = page.getViewport({ scale: 1.0 });
      const scale = unscaledViewport.width > 0 ? targetWidth / unscaledViewport.width : 1.0;
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("Canvas context creation failed");

      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);

      const renderTask = page.render({
        canvas,
        canvasContext: context,
        viewport: viewport,
      });
      await withTimeout(renderTask.promise, 10000, `Rendering page timed out: ${url}`);

      return canvas.toDataURL("image/jpeg", 0.9);
    } finally {
      try {
        if (pdf) await pdf.destroy();
      } catch {
        // Ignore
      }
      try {
        if (loadingTask) await loadingTask.destroy();
      } catch {
        // Ignore
      }
    }
  };

  try {
    const dataUrl = await renderFromUrl(pdfUrl);
    thumbnailCache.set(pdfUrl, dataUrl);
    // Persist permanently into IndexedDB
    await setPersistedThumbnail(pdfUrl, dataUrl);
    return dataUrl;
  } catch (err) {
    if (pdfUrl.startsWith("http://") || pdfUrl.startsWith("https://")) {
      try {
        const proxiedUrl = `/api/documents/stream?url=${encodeURIComponent(pdfUrl)}`;
        const dataUrl = await renderFromUrl(proxiedUrl);
        thumbnailCache.set(pdfUrl, dataUrl);
        // Persist permanently into IndexedDB
        await setPersistedThumbnail(pdfUrl, dataUrl);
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
