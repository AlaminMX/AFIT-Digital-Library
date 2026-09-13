import * as pdfjsLib from "pdfjs-dist";

// Configure pdfjs worker for Vite
// In modern pdfjs-dist ESM build, we set GlobalWorkerOptions
if (typeof window !== "undefined" && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
  // Use official unpkg CDN worker fallback matching installed version or standard ESM worker
  try {
    // For Vite, new URL with import.meta.url or CDN worker
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;
  } catch {
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;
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
 * Creates a clean, styled canvas fallback cover for documents when PDF rasterization is unavailable
 */
function createFallbackCoverCanvas(title: string, width = 600, height = 850): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // Background Gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#0a2540");
  grad.addColorStop(0.5, "#0d3b66");
  grad.addColorStop(1, "#071e34");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Border Accent
  ctx.strokeStyle = "#d4af37";
  ctx.lineWidth = 6;
  ctx.strokeRect(20, 20, width - 40, height - 40);

  // Sub-border
  ctx.strokeStyle = "rgba(212, 175, 55, 0.4)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(28, 28, width - 56, height - 56);

  // Header
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 16px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("AIR FORCE INSTITUTE OF TECHNOLOGY", width / 2, 80);

  ctx.fillStyle = "#d4af37";
  ctx.font = "italic 13px sans-serif";
  ctx.fillText("Academic Research & Digital Library", width / 2, 105);

  // Decorative Line
  ctx.strokeStyle = "#d4af37";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 120, 125);
  ctx.lineTo(width / 2 + 120, 125);
  ctx.stroke();

  // Title in middle
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 26px sans-serif";
  const displayTitle = (title || "Academic Document").replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
  
  // Word wrap title
  const words = displayTitle.split(" ");
  let line = "";
  let y = height / 2 - 40;
  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + " ";
    const metrics = ctx.measureText(testLine);
    if (metrics.width > width - 100 && n > 0) {
      ctx.fillText(line.trim(), width / 2, y);
      line = words[n] + " ";
      y += 36;
      if (y > height / 2 + 120) break;
    } else {
      line = testLine;
    }
  }
  ctx.fillText(line.trim(), width / 2, y);

  // Footer
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "12px sans-serif";
  ctx.fillText("Official Institutional Repository Record", width / 2, height - 60);

  return canvas;
}

/**
 * Generates a high-quality JPEG thumbnail of page 1 from a PDF File or Blob
 */
export async function generatePdfThumbnailFromFile(
  file: File | Blob,
  targetWidth = 600
): Promise<PdfThumbnailResult> {
  const safeFilename = (file as File).name || "document.pdf";
  try {
    const arrayBuffer = await file.arrayBuffer();
    return await generatePdfThumbnailFromArrayBuffer(arrayBuffer, targetWidth, safeFilename);
  } catch (err) {
    console.warn("Falling back to synthetic cover canvas for:", safeFilename, err);
    // Create styled fallback cover canvas
    const canvas = createFallbackCoverCanvas(safeFilename, targetWidth, Math.floor(targetWidth * 1.414));
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    const blob = await new Promise<Blob>((resolve) => {
      canvas.toBlob((b) => resolve(b || new Blob([], { type: "image/jpeg" })), "image/jpeg", 0.9);
    });
    const safeBaseName = safeFilename.replace(/\.[^/.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_");
    const thumbFile = new File([blob], `${safeBaseName}-thumb.jpg`, { type: "image/jpeg" });
    return { dataUrl, blob, file: thumbFile };
  }
}

/**
 * Generates a thumbnail from an ArrayBuffer of a PDF with timeout protection
 */
export async function generatePdfThumbnailFromArrayBuffer(
  arrayBuffer: ArrayBuffer,
  targetWidth = 600,
  filename = "cover.jpg"
): Promise<PdfThumbnailResult> {
  const pdfPromise = (async () => {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(arrayBuffer),
      cMapUrl: `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/cmaps/`,
      cMapPacked: true,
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
      throw new Error("Unable to create 2D canvas context for PDF thumbnail generation.");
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
    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error("Failed to create blob from thumbnail canvas."));
        },
        "image/jpeg",
        0.88
      );
    });

    const safeBaseName = filename.replace(/\.[^/.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_");
    const thumbFile = new File([blob], `${safeBaseName}-thumb.jpg`, { type: "image/jpeg" });

    return {
      dataUrl,
      blob,
      file: thumbFile,
    };
  })();

  // 3.5s timeout fallback
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("PDF thumbnail generation timed out.")), 3500)
  );

  return Promise.race([pdfPromise, timeoutPromise]);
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

  try {
    const loadingTask = pdfjsLib.getDocument({
      url: pdfUrl,
      cMapUrl: `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/cmaps/`,
      cMapPacked: true,
    });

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

    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    thumbnailCache.set(pdfUrl, dataUrl);
    return dataUrl;
  } catch (err) {
    console.warn("Failed to generate thumbnail from PDF URL:", pdfUrl, err);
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
