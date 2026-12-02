import express, { type Request, type Response } from "express";
import { supabaseAdmin } from "../lib/supabase.js";
import { readJsonFile } from "../lib/storage.js";
import { DEFAULT_DEPARTMENTS, DEFAULT_BOOKS, DEFAULT_JOURNALS } from "../lib/seed-data.js";

const router = express.Router();

// --- PUBLIC ACCELERATED ENDPOINTS: DEPARTMENTS, BOOKS, JOURNALS ---

// Helper to map legacy mock IDs to department slugs
function getSlugFromLegacyId(legacyId: string): string | null {
  const match = DEFAULT_DEPARTMENTS.find((d) => d.id === legacyId);
  return match?.slug || null;
}

router.get("/api/departments", async (_req: Request, res: Response) => {
  res.set("Cache-Control", "no-store");
  if (supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from("departments")
      .select("*")
      .eq("is_visible", true)
      .order("display_order", { ascending: true });
    if (error) {
      console.error("Department list failed:", error);
      res.status(503).json({ error: "Department database unavailable." });
      return;
    }
    res.json({ departments: data });
    return;
  }

  const localDepts = readJsonFile("departments.json", DEFAULT_DEPARTMENTS);
  const departments = localDepts
    .filter((d) => d.is_visible !== false)
    .sort((a, b) => a.display_order - b.display_order);
  res.json({ departments });
});

router.get("/api/departments/:slug", async (req: Request, res: Response) => {
  res.set("Cache-Control", "no-store");
  const { slug } = req.params;

  if (supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from("departments")
      .select("*")
      .eq("slug", slug)
      .eq("is_visible", true)
      .maybeSingle();
    if (error) {
      console.error("Department lookup failed:", error);
      res.status(503).json({ error: "Department database unavailable." });
    } else if (data) {
      res.json({ department: data });
    } else {
      res.status(404).json({ error: "Department not found" });
    }
    return;
  }

  const localDepts = readJsonFile("departments.json", DEFAULT_DEPARTMENTS);
  const foundLocal = localDepts.find((d) => d.slug === slug && d.is_visible !== false);
  if (foundLocal) {
    res.json({ department: foundLocal });
  } else {
    res.status(404).json({ error: "Department not found" });
  }
});

router.get("/api/books", async (req: Request, res: Response) => {
  let departmentId = typeof req.query.department_id === "string" ? req.query.department_id : null;
  const slug = typeof req.query.slug === "string" ? req.query.slug : null;

  if (supabaseAdmin) {
    try {
      // Resolve slug to real department ID if provided
      if (slug && !departmentId) {
        const { data: dept, error } = await supabaseAdmin.from("departments").select("id").eq("slug", slug).eq("is_visible", true).maybeSingle();
        if (error) {
          res.status(503).json({ error: "Department database unavailable." });
          return;
        }
        if (!dept) {
          res.json({ books: [] });
          return;
        }
        departmentId = dept.id;
      } else if (departmentId && departmentId.startsWith("d1000000")) {
        // Map legacy mock ID to real Supabase department UUID
        const legacySlug = getSlugFromLegacyId(departmentId);
        if (legacySlug) {
          const { data: dept } = await supabaseAdmin.from("departments").select("id").eq("slug", legacySlug).maybeSingle();
          if (dept?.id) {
            departmentId = dept.id;
          }
        }
      }

      let query = supabaseAdmin
        .from("books")
        .select("*")
        .eq("status", "published")
        .order("created_at", { ascending: false });

      if (departmentId) {
        query = query.eq("department_id", departmentId);
      }

      const { data, error } = await query;
      if (!error && data) {
        res.json({ books: data });
        return;
      }
    } catch (err) {
      console.warn("Supabase public books read error, using local fallback:", err);
    }
  }

  if (slug && !departmentId) {
    const departments = readJsonFile("departments.json", DEFAULT_DEPARTMENTS);
    departmentId = departments.find((d) => d.slug === slug && d.is_visible !== false)?.id ?? null;
    if (!departmentId) {
      res.json({ books: [] });
      return;
    }
  }
  const localBooks = readJsonFile<Record<string, unknown>[]>("books.json", DEFAULT_BOOKS);
  let result = localBooks.filter((b) => b.status !== "draft");
  if (departmentId) {
    result = result.filter((b) => String(b.department_id) === departmentId);
  }
  res.json({ books: result });
});

router.get("/api/journals", async (req: Request, res: Response) => {
  let departmentId = typeof req.query.department_id === "string" ? req.query.department_id : null;
  const slug = typeof req.query.slug === "string" ? req.query.slug : null;

  if (supabaseAdmin) {
    try {
      if (slug && !departmentId) {
        const { data: dept, error } = await supabaseAdmin.from("departments").select("id").eq("slug", slug).eq("is_visible", true).maybeSingle();
        if (error) {
          res.status(503).json({ error: "Department database unavailable." });
          return;
        }
        if (!dept) {
          res.json({ journals: [] });
          return;
        }
        departmentId = dept.id;
      } else if (departmentId && departmentId.startsWith("d1000000")) {
        const legacySlug = getSlugFromLegacyId(departmentId);
        if (legacySlug) {
          const { data: dept } = await supabaseAdmin.from("departments").select("id").eq("slug", legacySlug).maybeSingle();
          if (dept?.id) {
            departmentId = dept.id;
          }
        }
      }

      let query = supabaseAdmin
        .from("journals")
        .select("*")
        .eq("status", "published")
        .order("created_at", { ascending: false });

      if (departmentId) {
        query = query.eq("department_id", departmentId);
      }

      const { data, error } = await query;
      if (!error && data) {
        res.json({ journals: data });
        return;
      }
    } catch (err) {
      console.warn("Supabase public journals read error, using local fallback:", err);
    }
  }

  if (slug && !departmentId) {
    const departments = readJsonFile("departments.json", DEFAULT_DEPARTMENTS);
    departmentId = departments.find((d) => d.slug === slug && d.is_visible !== false)?.id ?? null;
    if (!departmentId) {
      res.json({ journals: [] });
      return;
    }
  }
  const localJournals = readJsonFile<Record<string, unknown>[]>("journals.json", DEFAULT_JOURNALS);
  let result = localJournals.filter((j) => j.status !== "draft");
  if (departmentId) {
    result = result.filter((j) => String(j.department_id) === departmentId);
  }
  res.json({ journals: result });
});

export default router;
