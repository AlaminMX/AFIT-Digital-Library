import { getSupabaseClient } from "@/lib/supabase/client";

export type Book = {
  id: string;
  department_id: string;
  title: string;
  author: string | null;
  description: string | null;
  cover_image: string | null;
  isbn: string | null;
  publisher: string | null;
  publication_year: number | null;
  edition: string | null;
  category: string | null;
  file_path: string | null;
  file_size: string | null;
  status: 'published' | 'draft';
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Journal = {
  id: string;
  department_id: string;
  title: string;
  description: string | null;
  cover_image: string | null;
  publisher: string | null;
  issn: string | null;
  volume: string | null;
  issue: string | null;
  publication_date: string | null;
  category: string | null;
  file_path: string | null;
  file_size: string | null;
  status: 'published' | 'draft';
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
};

const MOCK_BOOKS: Book[] = [];

const MOCK_JOURNALS: Journal[] = [];

const cachedBooksByDept = new Map<string, Book[]>();
const cachedJournalsByDept = new Map<string, Journal[]>();

export async function getBooksByDepartment(departmentId: string, forceFresh = false): Promise<Book[]> {
  if (!forceFresh && cachedBooksByDept.has(departmentId)) {
    return cachedBooksByDept.get(departmentId)!;
  }

  // 1. Try public fast server API
  try {
    const res = await fetch(`/api/books?department_id=${encodeURIComponent(departmentId)}`);
    if (res.ok) {
      const data = await res.json();
      if (data.books && Array.isArray(data.books)) {
        cachedBooksByDept.set(departmentId, data.books);
        return data.books;
      }
    }
  } catch {
    // Continue
  }

  // 2. Try Supabase client if configured
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("books")
      .select("*")
      .eq("department_id", departmentId)
      .eq("status", "published")
      .order("created_at", { ascending: false });

    if (!error && data) {
      cachedBooksByDept.set(departmentId, data as Book[]);
      return data as Book[];
    }
  } catch {
    // Supabase error/fallback
  }

  const fallback = MOCK_BOOKS.filter(b => b.department_id === departmentId);
  cachedBooksByDept.set(departmentId, fallback);
  return fallback;
}

export async function getJournalsByDepartment(departmentId: string, forceFresh = false): Promise<Journal[]> {
  if (!forceFresh && cachedJournalsByDept.has(departmentId)) {
    return cachedJournalsByDept.get(departmentId)!;
  }

  // 1. Try public fast server API
  try {
    const res = await fetch(`/api/journals?department_id=${encodeURIComponent(departmentId)}`);
    if (res.ok) {
      const data = await res.json();
      if (data.journals && Array.isArray(data.journals)) {
        cachedJournalsByDept.set(departmentId, data.journals);
        return data.journals;
      }
    }
  } catch {
    // Continue
  }

  // 2. Try Supabase client if configured
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("journals")
      .select("*")
      .eq("department_id", departmentId)
      .eq("status", "published")
      .order("created_at", { ascending: false });

    if (!error && data) {
      cachedJournalsByDept.set(departmentId, data as Journal[]);
      return data as Journal[];
    }
  } catch {
    // Supabase error/fallback
  }

  const fallback = MOCK_JOURNALS.filter(j => j.department_id === departmentId);
  cachedJournalsByDept.set(departmentId, fallback);
  return fallback;
}

export async function getAllBooks(): Promise<Book[]> {
  try {
    const res = await fetch(`/api/books`);
    if (res.ok) {
      const data = await res.json();
      if (data.books && Array.isArray(data.books)) {
        return data.books;
      }
    }
  } catch {
    // continue
  }

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("books")
      .select("*")
      .eq("status", "published")
      .order("created_at", { ascending: false });

    if (!error && data) {
      return data as Book[];
    }
  } catch {
    // continue
  }

  return MOCK_BOOKS;
}

export async function getAllJournals(): Promise<Journal[]> {
  try {
    const res = await fetch(`/api/journals`);
    if (res.ok) {
      const data = await res.json();
      if (data.journals && Array.isArray(data.journals)) {
        return data.journals;
      }
    }
  } catch {
    // continue
  }

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("journals")
      .select("*")
      .eq("status", "published")
      .order("created_at", { ascending: false });

    if (!error && data) {
      return data as Journal[];
    }
  } catch {
    // continue
  }

  return MOCK_JOURNALS;
}
