import { supabaseAdmin } from "./supabase.js";
import { readJsonFile, writeJsonFile } from "./storage.js";

const PLACEHOLDER_BOOK_IDS = [
  "b1000000-0000-4000-8000-000000000001",
  "b1000000-0000-4000-8000-000000000002",
  "b1000000-0000-4000-8000-000000000003",
];

const PLACEHOLDER_JOURNAL_IDS = [
  "j1000000-0000-4000-8000-000000000001",
  "j1000000-0000-4000-8000-000000000002",
];

const PLACEHOLDER_TITLES = [
  "Foundations of Artificial Intelligence & Neural Systems",
  "Principles of Business Administration & Strategic Management",
  "Advanced Structural Engineering and Reinforced Concrete Design",
  "AFIT Journal of Artificial Intelligence & Autonomous Systems",
  "Nigerian Journal of Cybersecurity & National Security Informatics",
];

export async function purgePlaceholderResources(): Promise<void> {
  // 1. Clean local JSON files
  try {
    const localBooks = readJsonFile<Record<string, unknown>[]>("books.json", []);
    const cleanBooks = localBooks.filter((b) => {
      const id = String(b.id || "");
      const title = String(b.title || "");
      const filePath = String(b.file_path || "");
      if (PLACEHOLDER_BOOK_IDS.includes(id)) return false;
      if (PLACEHOLDER_TITLES.includes(title) && (filePath.includes("dummy.pdf") || filePath.includes("w3.org"))) return false;
      if (filePath.includes("dummy.pdf") || filePath.includes("w3.org")) return false;
      return true;
    });
    if (cleanBooks.length !== localBooks.length) {
      writeJsonFile("books.json", cleanBooks);
    }

    const localJournals = readJsonFile<Record<string, unknown>[]>("journals.json", []);
    const cleanJournals = localJournals.filter((j) => {
      const id = String(j.id || "");
      const title = String(j.title || "");
      const filePath = String(j.file_path || "");
      if (PLACEHOLDER_JOURNAL_IDS.includes(id)) return false;
      if (PLACEHOLDER_TITLES.includes(title)) return false;
      if (filePath.includes("dummy.pdf") || filePath.includes("w3.org")) return false;
      return true;
    });
    if (cleanJournals.length !== localJournals.length) {
      writeJsonFile("journals.json", cleanJournals);
    }
  } catch (err) {
    console.warn("Local JSON placeholder cleanup warning:", err);
  }

  // 2. Clean Supabase database tables if connected
  if (supabaseAdmin) {
    try {
      // Delete mock books by ID
      for (const id of PLACEHOLDER_BOOK_IDS) {
        await supabaseAdmin.from("books").delete().eq("id", id);
      }
      // Delete mock journals by ID
      for (const id of PLACEHOLDER_JOURNAL_IDS) {
        await supabaseAdmin.from("journals").delete().eq("id", id);
      }
      // Delete any books pointing to dummy.pdf
      await supabaseAdmin.from("books").delete().ilike("file_path", "%dummy.pdf%");
      await supabaseAdmin.from("books").delete().ilike("file_path", "%w3.org%");
      // Delete any journals pointing to dummy.pdf
      await supabaseAdmin.from("journals").delete().ilike("file_path", "%dummy.pdf%");
      await supabaseAdmin.from("journals").delete().ilike("file_path", "%w3.org%");

      console.log("Placeholder books and journals purge completed.");
    } catch (err) {
      console.warn("Supabase placeholder purge warning:", err);
    }
  }
}
