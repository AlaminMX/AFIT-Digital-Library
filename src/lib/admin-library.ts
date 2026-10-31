import type { Department } from "@/lib/supabase/queries/departments";
import type { Book, Journal } from "@/lib/supabase/queries/library";

export interface InstitutionalStats {
  totalStudents: string;
  academicResources: string;
  activeDepartments: string;
  researchCitations: string;
}

function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json"
  };
  const token = sessionStorage.getItem("afit_admin_token");
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

async function handleJsonResponse<T>(res: Response, errorFallback: string): Promise<T> {
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || errorFallback);
  }
  return res.json();
}

// --- DEPARTMENTS ---

export async function fetchAdminDepartments(): Promise<Department[]> {
  const res = await fetch("/api/admin/departments", { credentials: "include", headers: getAuthHeaders() });
  const data = await handleJsonResponse<{ departments: Department[] }>(res, "Failed to load departments.");
  return data.departments || [];
}

export async function createAdminDepartment(dept: Partial<Department>): Promise<Department> {
  const res = await fetch("/api/admin/departments", {
    method: "POST",
    credentials: "include",
    headers: getAuthHeaders(),
    body: JSON.stringify(dept)
  });
  const data = await handleJsonResponse<{ department: Department }>(res, "Failed to create department.");
  return data.department;
}

export async function updateAdminDepartment(id: string, dept: Partial<Department>): Promise<Department> {
  const res = await fetch(`/api/admin/departments/${id}`, {
    method: "PUT",
    credentials: "include",
    headers: getAuthHeaders(),
    body: JSON.stringify(dept)
  });
  const data = await handleJsonResponse<{ department: Department }>(res, "Failed to update department.");
  return data.department;
}

export async function deleteAdminDepartment(id: string): Promise<void> {
  const res = await fetch(`/api/admin/departments/${id}`, {
    method: "DELETE",
    credentials: "include",
    headers: getAuthHeaders()
  });
  await handleJsonResponse(res, "Failed to delete department.");
}

// --- BOOKS ---

export async function fetchAdminBooks(): Promise<Book[]> {
  const res = await fetch("/api/admin/books", { credentials: "include", headers: getAuthHeaders() });
  const data = await handleJsonResponse<{ books: Book[] }>(res, "Failed to load books.");
  return data.books || [];
}

export async function createAdminBook(book: Partial<Book>): Promise<Book> {
  const res = await fetch("/api/admin/books", {
    method: "POST",
    credentials: "include",
    headers: getAuthHeaders(),
    body: JSON.stringify(book)
  });
  const data = await handleJsonResponse<{ book: Book }>(res, "Failed to create book.");
  return data.book;
}

export async function updateAdminBook(id: string, book: Partial<Book>): Promise<Book> {
  const res = await fetch(`/api/admin/books/${id}`, {
    method: "PUT",
    credentials: "include",
    headers: getAuthHeaders(),
    body: JSON.stringify(book)
  });
  const data = await handleJsonResponse<{ book: Book }>(res, "Failed to update book.");
  return data.book;
}

export async function deleteAdminBook(id: string): Promise<void> {
  const res = await fetch(`/api/admin/books/${id}`, {
    method: "DELETE",
    credentials: "include",
    headers: getAuthHeaders()
  });
  await handleJsonResponse(res, "Failed to delete book.");
}

// --- JOURNALS ---

export async function fetchAdminJournals(): Promise<Journal[]> {
  const res = await fetch("/api/admin/journals", { credentials: "include", headers: getAuthHeaders() });
  const data = await handleJsonResponse<{ journals: Journal[] }>(res, "Failed to load journals.");
  return data.journals || [];
}

export async function createAdminJournal(journal: Partial<Journal>): Promise<Journal> {
  const res = await fetch("/api/admin/journals", {
    method: "POST",
    credentials: "include",
    headers: getAuthHeaders(),
    body: JSON.stringify(journal)
  });
  const data = await handleJsonResponse<{ journal: Journal }>(res, "Failed to create journal.");
  return data.journal;
}

export async function updateAdminJournal(id: string, journal: Partial<Journal>): Promise<Journal> {
  const res = await fetch(`/api/admin/journals/${id}`, {
    method: "PUT",
    credentials: "include",
    headers: getAuthHeaders(),
    body: JSON.stringify(journal)
  });
  const data = await handleJsonResponse<{ journal: Journal }>(res, "Failed to update journal.");
  return data.journal;
}

export async function deleteAdminJournal(id: string): Promise<void> {
  const res = await fetch(`/api/admin/journals/${id}`, {
    method: "DELETE",
    credentials: "include",
    headers: getAuthHeaders()
  });
  await handleJsonResponse(res, "Failed to delete journal.");
}

// --- DOCUMENT UPLOAD & BATCH PROCESSING (CONVERTED TO PDF) ---

export interface UploadProgressInfo {
  percent: number;
  loadedBytes: number;
  totalBytes: number;
}

export interface UploadOptions {
  onProgress?: (info: UploadProgressInfo) => void;
  signal?: AbortSignal;
}

function uploadWithProgressXhr<T>(
  url: string,
  formData: FormData,
  options?: UploadOptions
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.withCredentials = true;
    xhr.timeout = 180000; // 3 minutes timeout

    const token = sessionStorage.getItem("afit_admin_token");
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }

    if (options?.signal) {
      if (options.signal.aborted) {
        return reject(new DOMException("Upload canceled by user.", "AbortError"));
      }
      options.signal.addEventListener("abort", () => {
        xhr.abort();
        reject(new DOMException("Upload canceled by user.", "AbortError"));
      });
    }

    if (xhr.upload && options?.onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const rawPercent = (event.loaded / event.total) * 100;
          // While uploading, cap at 98% until server has finished processing
          const percent = Math.min(Math.round(rawPercent), 98);
          options.onProgress?.({
            percent,
            loadedBytes: event.loaded,
            totalBytes: event.total,
          });
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText);
          options?.onProgress?.({
            percent: 100,
            loadedBytes: 100,
            totalBytes: 100,
          });
          resolve(data as T);
        } catch {
          reject(new Error("Invalid server response format."));
        }
      } else {
        try {
          const errData = JSON.parse(xhr.responseText);
          const defaultMsg = xhr.status === 413
            ? "File size exceeds server upload limit (max 4.5MB on Vercel serverless)."
            : `Upload failed with status code ${xhr.status}`;
          reject(new Error(errData.error || defaultMsg));
        } catch {
          if (xhr.status === 413) {
            reject(new Error("Upload rejected: file exceeds server upload limits (max 4.5MB on Vercel)."));
          } else {
            reject(new Error(`Upload failed with status code ${xhr.status}`));
          }
        }
      }
    };

    xhr.onerror = () => {
      reject(new Error("Network transmission error occurred during upload."));
    };

    xhr.ontimeout = () => {
      reject(new Error("Upload request timed out after 3 minutes. Please check file size or network connection."));
    };

    xhr.onabort = () => {
      reject(new DOMException("Upload canceled by user.", "AbortError"));
    };

    xhr.send(formData);
  });
}

export interface UploadDocumentResult {
  url: string;
  file_size: string;
  original_name?: string;
  suggested_title?: string;
  suggested_author?: string | null;
  suggested_publisher?: string | null;
  suggested_year?: string | null;
  abstract?: string;
  extracted_text?: string;
}

export async function uploadLibraryDocument(
  file: File,
  options?: UploadOptions
): Promise<UploadDocumentResult> {
  const formData = new FormData();
  formData.append("document", file);
  return uploadWithProgressXhr<UploadDocumentResult>("/api/admin/upload-document", formData, options);
}

export interface BatchDocumentItem {
  url: string;
  file_size: string;
  original_name: string;
  suggested_title: string;
  suggested_author?: string | null;
  suggested_publisher?: string | null;
  suggested_year?: string | null;
  abstract: string;
}

export async function uploadLibraryDocuments(
  files: File[],
  options?: UploadOptions
): Promise<BatchDocumentItem[]> {
  if (files.length === 0) return [];

  // Single file optimization
  if (files.length === 1) {
    const single = await uploadLibraryDocument(files[0], options);
    return [
      {
        url: single.url,
        file_size: single.file_size,
        original_name: single.original_name || files[0].name,
        suggested_title: single.suggested_title || files[0].name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " "),
        suggested_author: single.suggested_author || null,
        suggested_publisher: single.suggested_publisher || null,
        suggested_year: single.suggested_year || null,
        abstract: single.abstract || "",
      },
    ];
  }

  // To prevent HTTP 413 (Payload Too Large) caused by bundling many large documents
  // into a single monolithic request that exceeds hosting/proxy payload limits (e.g. Vercel 4.5MB),
  // we upload each document individually while tracking smooth aggregate byte progress.
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  let cumulativeLoaded = 0;
  const results: BatchDocumentItem[] = [];

  for (let i = 0; i < files.length; i++) {
    if (options?.signal?.aborted) {
      throw new DOMException("Upload canceled by user.", "AbortError");
    }

    const file = files[i];
    const docResult = await uploadLibraryDocument(file, {
      signal: options?.signal,
      onProgress: (fileInfo) => {
        const overallLoaded = cumulativeLoaded + (fileInfo.loadedBytes || 0);
        const overallPercent = totalBytes > 0
          ? Math.min(Math.round((overallLoaded / totalBytes) * 100), 98)
          : Math.min(Math.round(((i + (fileInfo.percent / 100)) / files.length) * 100), 98);

        options?.onProgress?.({
          percent: overallPercent,
          loadedBytes: overallLoaded,
          totalBytes,
        });
      },
    });

    cumulativeLoaded += file.size;
    results.push({
      url: docResult.url,
      file_size: docResult.file_size,
      original_name: docResult.original_name || file.name,
      suggested_title: docResult.suggested_title || file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " "),
      suggested_author: docResult.suggested_author || null,
      suggested_publisher: docResult.suggested_publisher || null,
      suggested_year: docResult.suggested_year || null,
      abstract: docResult.abstract || "",
    });
  }

  options?.onProgress?.({
    percent: 100,
    loadedBytes: totalBytes,
    totalBytes,
  });

  return results;
}

export async function generateAdminAbstract(params: {
  title: string;
  author?: string;
  department?: string;
  excerpt?: string;
  type?: "book" | "journal";
}): Promise<string> {
  const token = sessionStorage.getItem("afit_admin_token");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch("/api/admin/generate-abstract", {
    method: "POST",
    credentials: "include",
    headers,
    body: JSON.stringify(params),
  });

  const data = await handleJsonResponse<{ success: boolean; abstract: string }>(
    res,
    "Failed to auto-generate abstract."
  );
  return data.abstract;
}

export async function uploadAdminImage(file: File): Promise<string> {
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

  const data = await handleJsonResponse<{ url: string }>(res, "Failed to upload image.");
  return data.url;
}

// --- INSTITUTIONAL STATS ---
// GET is public (no auth headers needed) since the homepage also reads it.

export async function fetchAdminStats(): Promise<InstitutionalStats> {
  const res = await fetch("/api/stats");
  return handleJsonResponse<InstitutionalStats>(res, "Failed to load institutional stats.");
}

export async function updateAdminStats(stats: InstitutionalStats): Promise<InstitutionalStats> {
  const res = await fetch("/api/admin/stats", {
    method: "PUT",
    credentials: "include",
    headers: getAuthHeaders(),
    body: JSON.stringify(stats)
  });
  return handleJsonResponse<InstitutionalStats>(res, "Failed to update institutional stats.");
}

// --- BUCKET RECONCILIATION ---
export interface ReconcileResult {
  success: boolean;
  reconciledCount: number;
  updatedCount?: number;
  items: Array<{
    id: string;
    title: string;
    type: "book" | "journal";
    department: string;
    file_path: string;
    file_size: string;
  }>;
  updated?: Array<{
    id: string;
    old_title: string;
    new_title: string;
    type: "book" | "journal";
  }>;
}

export async function reconcileStorageBucket(forceRegenerate?: boolean): Promise<ReconcileResult> {
  const res = await fetch("/api/admin/reconcile-bucket", {
    method: "POST",
    credentials: "include",
    headers: getAuthHeaders(),
    body: JSON.stringify({ force_regenerate: Boolean(forceRegenerate) }),
  });
  return handleJsonResponse<ReconcileResult>(res, "Failed to reconcile storage bucket.");
}

// --- DOCUMENT METADATA REGENERATION ---
export interface RegenerateMetadataResult {
  success: boolean;
  metadata: {
    title: string;
    author: string;
    publisher: string;
    publicationYear: string;
    abstract: string;
  };
  updatedRecord?: Record<string, unknown>;
}

export async function regenerateAdminMetadata(options: {
  file_url?: string;
  document_id?: string;
  type?: "book" | "journal";
  auto_save?: boolean;
}): Promise<RegenerateMetadataResult> {
  const res = await fetch("/api/admin/regenerate-metadata", {
    method: "POST",
    credentials: "include",
    headers: getAuthHeaders(),
    body: JSON.stringify(options),
  });
  return handleJsonResponse<RegenerateMetadataResult>(res, "Failed to regenerate document metadata.");
}

