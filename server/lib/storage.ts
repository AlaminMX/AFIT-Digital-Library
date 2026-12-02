import path from "path";
import fs from "fs";

export const DATA_DIR = path.join(process.cwd(), "data");
export const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");
export const CAROUSEL_UPLOADS_DIR = path.join(UPLOADS_DIR, "carousel");
export const DOCS_UPLOADS_DIR = path.join(UPLOADS_DIR, "documents");

export function ensureStorageDirs(): void {
  [DATA_DIR, UPLOADS_DIR, CAROUSEL_UPLOADS_DIR, DOCS_UPLOADS_DIR].forEach((dir) => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
}

// --- FILE STORAGE HELPERS ---
// These back the local-disk fallback used whenever Supabase is not configured
// or a Supabase call fails, so the site keeps working either way.
export function readJsonFile<T>(filename: string, fallback: T): T {
  const filePath = path.join(DATA_DIR, filename);
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, "utf-8");
      return JSON.parse(content) as T;
    }
  } catch (err) {
    console.error(`Error reading ${filename}:`, err);
  }
  // Initialize file with fallback
  try {
    fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2), "utf-8");
  } catch (err) {
    console.error(`Error writing default ${filename}:`, err);
  }
  return fallback;
}

export function writeJsonFile<T>(filename: string, data: T): boolean {
  const filePath = path.join(DATA_DIR, filename);
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
    return true;
  } catch (err) {
    console.error(`Error writing ${filename}:`, err);
    return false;
  }
}

// --- PATH-TRAVERSAL SAFE UPLOAD PATH RESOLUTION ---
// Several routes accept a "/uploads/..." string (from a stored record or a
// query param) and need to read/delete the matching file on disk. A naive
// path.join(process.cwd(), "public", theString) lets "../" segments escape
// the uploads directory entirely (e.g. "/uploads/../../../../etc/passwd"
// resolves outside public/uploads). This resolves the path and verifies the
// result is still inside UPLOADS_DIR before handing it back; callers must
// treat a null return as "reject the request".
export function resolveUploadPath(urlPath: string): string | null {
  if (!urlPath || !urlPath.startsWith("/uploads/")) return null;
  const relative = urlPath.slice("/uploads/".length);
  const resolved = path.resolve(UPLOADS_DIR, relative);
  const withSep = UPLOADS_DIR.endsWith(path.sep) ? UPLOADS_DIR : UPLOADS_DIR + path.sep;
  if (resolved !== UPLOADS_DIR && !resolved.startsWith(withSep)) {
    return null;
  }
  return resolved;
}

// --- REMOTE-FETCH ALLOWLIST (SSRF GUARD) ---
// Routes that fetch a "remote document URL" server-side (streaming/downloading
// a PDF, regenerating metadata) only ever need to reach the Supabase storage
// project this app is configured against. Without an allowlist, those routes
// become an open proxy that will fetch any URL an attacker supplies,
// including internal/private network addresses and cloud metadata endpoints.
export function isAllowedRemoteDocumentUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  return parsed.hostname.endsWith(".supabase.co");
}
