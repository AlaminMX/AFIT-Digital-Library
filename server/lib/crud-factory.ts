import crypto from "crypto";
import fs from "fs";
import type { Router, Request, Response } from "express";
import { supabaseAdmin } from "./supabase.js";
import { readJsonFile, writeJsonFile, resolveUploadPath } from "./storage.js";
import { requireAdminAuth } from "./auth.js";

// --- GENERIC ADMIN CRUD FACTORY ---
export interface CrudOptions {
  resourcePath: string;
  table: string;
  singular: string;
  orderColumn: string;
  ascending?: boolean;
  requiredFields: string[];
  defaultData: Record<string, unknown>[];
}

// Allowed database columns per table to prevent unknown fields from failing inserts
const TABLE_COLUMNS: Record<string, string[]> = {
  books: [
    "id",
    "department_id",
    "title",
    "author",
    "description",
    "cover_image",
    "isbn",
    "publisher",
    "publication_year",
    "edition",
    "category",
    "file_path",
    "file_size",
    "status",
    "uploaded_by",
    "created_at",
    "updated_at",
  ],
  journals: [
    "id",
    "department_id",
    "title",
    "description",
    "cover_image",
    "publisher",
    "issn",
    "volume",
    "issue",
    "publication_date",
    "category",
    "file_path",
    "file_size",
    "status",
    "uploaded_by",
    "created_at",
    "updated_at",
  ],
  departments: [
    "id",
    "faculty_id",
    "name",
    "slug",
    "code",
    "color",
    "icon",
    "background_image_url",
    "description",
    "is_visible",
    "display_order",
    "created_at",
    "updated_at",
  ],
};

function sanitizeRecordForTable(table: string, record: Record<string, unknown>): Record<string, unknown> {
  const allowed = TABLE_COLUMNS[table];
  if (!allowed) return { ...record };

  const sanitized: Record<string, unknown> = {};
  for (const key of allowed) {
    if (key in record) {
      sanitized[key] = record[key];
    }
  }

  // Type coercions
  if (table === "books" && "publication_year" in sanitized) {
    const yr = sanitized.publication_year;
    if (typeof yr === "string") {
      const parsed = parseInt(yr, 10);
      sanitized.publication_year = isNaN(parsed) ? null : parsed;
    }
  }

  return sanitized;
}

export function registerAdminCrudRoutes(router: Router, opts: CrudOptions): void {
  const { resourcePath, table, singular, orderColumn, ascending = true, requiredFields, defaultData } = opts;
  const isDepartment = table === "departments";
  const jsonFilename = `${resourcePath}.json`;

  // List all
  router.get(`/api/admin/${resourcePath}`, requireAdminAuth, async (_req: Request, res: Response) => {
    res.set("Cache-Control", "no-store");
    const localData = isDepartment && supabaseAdmin
      ? []
      : readJsonFile<Record<string, unknown>[]>(jsonFilename, defaultData);

    if (supabaseAdmin) {
      try {
        const { data, error } = await supabaseAdmin
          .from(table)
          .select("*")
          .order(orderColumn, { ascending });

        if (!error && data) {
          if (isDepartment) {
            res.json({ [resourcePath]: data });
            return;
          }
          // If Supabase is active, return Supabase records (merged with local items only if not deleted)
          const supabaseIds = new Set(data.map((item) => String(item.id)));
          const extraLocal = localData.filter((item) => !supabaseIds.has(String(item.id)));
          const merged = [...data, ...extraLocal];
          merged.sort((a, b) => {
            const valA = a[orderColumn];
            const valB = b[orderColumn];
            if (valA === valB) return 0;
            if (valA === undefined || valA === null) return ascending ? 1 : -1;
            if (valB === undefined || valB === null) return ascending ? -1 : 1;
            return ascending ? (valA > valB ? 1 : -1) : (valA < valB ? 1 : -1);
          });
          res.json({ [resourcePath]: merged });
          return;
        } else if (error) {
          console.warn(`Supabase ${table} read returned error:`, error);
        }
      } catch (err) {
        console.warn(`Supabase ${table} read error, using local data:`, err);
      }
    }

    if (isDepartment && supabaseAdmin) {
      res.status(503).json({ error: "Department database unavailable." });
      return;
    }

    localData.sort((a, b) => {
      const valA = a[orderColumn];
      const valB = b[orderColumn];
      if (valA === valB) return 0;
      if (valA === undefined || valA === null) return ascending ? 1 : -1;
      if (valB === undefined || valB === null) return ascending ? -1 : 1;
      return ascending ? (valA > valB ? 1 : -1) : (valA < valB ? 1 : -1);
    });

    res.json({ [resourcePath]: localData });
  });

  // Create
  router.post(`/api/admin/${resourcePath}`, requireAdminAuth, async (req: Request, res: Response) => {
    const body = req.body || {};

    // Auto-resolve optional titles and sanitize empty authors to null
    if (resourcePath === "books") {
      if (!body.title || String(body.title).trim() === "") {
        body.title = body.suggested_title || body.original_name?.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ") || "Untitled Academic Monograph";
      }
      if (!body.author || String(body.author).trim() === "") {
        body.author = null;
      } else {
        body.author = String(body.author).trim();
      }
    } else if (resourcePath === "journals") {
      if (!body.title || String(body.title).trim() === "") {
        body.title = body.suggested_title || body.original_name?.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ") || "Untitled Research Paper";
      }
    }

    const missing = requiredFields.filter((field) => !body[field] || String(body[field]).trim() === "");
    if (missing.length > 0) {
      res.status(400).json({ error: `Missing required field(s): ${missing.join(", ")}` });
      return;
    }

    const id = body.id || crypto.randomUUID();
    const now = new Date().toISOString();
    const newRecord: Record<string, unknown> = {
      ...body,
      id,
      created_at: body.created_at || now,
      updated_at: now,
    };

    if (supabaseAdmin) {
      try {
        const payloadToInsert = sanitizeRecordForTable(table, newRecord);
        const { data, error } = await supabaseAdmin.from(table).insert(payloadToInsert).select().single();
        if (!error && data) {
          if (isDepartment) {
            res.status(201).json({ [singular]: data });
            return;
          }
          const items = readJsonFile<Record<string, unknown>[]>(jsonFilename, defaultData);
          items.unshift(data);
          writeJsonFile(jsonFilename, items);
          res.status(201).json({ [singular]: data });
          return;
        }

        if (error) {
          console.error(`Supabase ${table} insert error details:`, error);
          // If Supabase failed, return error if it was a data integrity issue
          res.status(400).json({
            error: `Failed to save ${singular} to database: ${error.message || "Database insert error"}`,
            details: error,
          });
          return;
        }
      } catch (err: unknown) {
        console.error(`Supabase ${table} insert exception:`, err);
        res.status(500).json({
          error: `Database exception saving ${singular}: ${err instanceof Error ? err.message : "Unknown error"}`,
        });
        return;
      }
    }

    const items = readJsonFile<Record<string, unknown>[]>(jsonFilename, defaultData);
    items.unshift(newRecord);
    if (!writeJsonFile(jsonFilename, items) && isDepartment) {
      res.status(500).json({ error: "Could not save the department." });
      return;
    }
    res.status(201).json({ [singular]: newRecord });
  });

  // Update
  router.put(`/api/admin/${resourcePath}/:id`, requireAdminAuth, async (req: Request, res: Response) => {
    const { id } = req.params;
    const body = req.body || {};
    const now = new Date().toISOString();

    if (supabaseAdmin) {
      try {
        const payloadToUpdate = sanitizeRecordForTable(table, { ...body, updated_at: now });
        delete payloadToUpdate.id; // Do not update primary key
        const query = supabaseAdmin.from(table).update(payloadToUpdate).eq("id", id).select();
        const { data, error } = await (isDepartment ? query.maybeSingle() : query.single());

        if (!error && data) {
          if (isDepartment) {
            res.json({ [singular]: data });
            return;
          }
          const items = readJsonFile<Record<string, unknown>[]>(jsonFilename, defaultData);
          const idx = items.findIndex((item) => String(item.id) === String(id));
          if (idx !== -1) {
            items[idx] = data;
          } else {
            items.unshift(data);
          }
          writeJsonFile(jsonFilename, items);
          res.json({ [singular]: data });
          return;
        }

        if (error) {
          console.error(`Supabase ${table} update error:`, error);
          res.status(400).json({
            error: `Failed to update ${singular}: ${error.message || "Database update error"}`,
          });
          return;
        }
      } catch (err) {
        console.error(`Supabase ${table} update exception:`, err);
        if (isDepartment) {
          res.status(503).json({ error: "Department database unavailable." });
          return;
        }
      }
    }

    if (isDepartment && supabaseAdmin) {
      res.status(404).json({ error: "Department not found." });
      return;
    }

    const items = readJsonFile<Record<string, unknown>[]>(jsonFilename, defaultData);
    const idx = items.findIndex((item) => String(item.id) === String(id));
    if (idx === -1) {
      res.status(404).json({ error: `${singular} not found.` });
      return;
    }

    const updatedRecord = {
      ...items[idx],
      ...body,
      id,
      updated_at: now,
    };
    items[idx] = updatedRecord;
    if (!writeJsonFile(jsonFilename, items) && isDepartment) {
      res.status(500).json({ error: "Could not save the department." });
      return;
    }
    res.json({ [singular]: updatedRecord });
  });

  // Delete
  router.delete(`/api/admin/${resourcePath}/:id`, requireAdminAuth, async (req: Request, res: Response) => {
    const { id } = req.params;

    if (isDepartment && supabaseAdmin) {
      const linked = await Promise.all(
        ["books", "journals"].map((resource) =>
          supabaseAdmin!.from(resource).select("id").eq("department_id", id).limit(1)
        )
      );
      if (linked.some(({ error }) => error)) {
        res.status(503).json({ error: "Could not verify whether the department has assigned records." });
        return;
      }
      if (linked.some(({ data }) => data?.length)) {
        res.status(409).json({ error: "Move the books and journals assigned to this department before deleting it." });
        return;
      }

      const { data, error } = await supabaseAdmin
        .from(table)
        .delete()
        .eq("id", id)
        .select("id")
        .maybeSingle();
      if (error) {
        console.error("Department delete failed:", error);
        if (error.code === "23503") {
          res.status(409).json({ error: "Move the records assigned to this department before deleting it." });
        } else {
          res.status(503).json({ error: "Department deletion could not be confirmed." });
        }
        return;
      }
      if (!data) {
        res.status(404).json({ error: "Department not found." });
        return;
      }
      res.json({ success: true });
      return;
    }

    // 1. Find existing item to extract file paths for storage cleanup
    const items = readJsonFile<Record<string, unknown>[]>(jsonFilename, defaultData);
    const existingItem = items.find((item) => String(item.id) === String(id));

    if (isDepartment) {
      if (!existingItem) {
        res.status(404).json({ error: "Department not found." });
        return;
      }
      const linked = ["books", "journals"].some((resource) =>
        readJsonFile<Record<string, unknown>[]>(`${resource}.json`, [])
          .some((item) => item.department_id === id)
      );
      if (linked) {
        res.status(409).json({ error: "Move the books and journals assigned to this department before deleting it." });
        return;
      }
      if (!writeJsonFile(jsonFilename, items.filter((item) => item !== existingItem))) {
        res.status(500).json({ error: "Could not save the department deletion." });
        return;
      }
      res.json({ success: true });
      return;
    }

    const filePathsToDelete: string[] = [];
    if (existingItem) {
      if (typeof existingItem.file_path === "string" && existingItem.file_path) {
        filePathsToDelete.push(existingItem.file_path);
      }
      if (typeof existingItem.cover_image === "string" && existingItem.cover_image) {
        filePathsToDelete.push(existingItem.cover_image);
      }
    }

    if (supabaseAdmin) {
      try {
        const { data: dbItem } = await supabaseAdmin.from(table).select("*").eq("id", id).maybeSingle();
        if (dbItem) {
          if (typeof dbItem.file_path === "string" && dbItem.file_path && !filePathsToDelete.includes(dbItem.file_path)) {
            filePathsToDelete.push(dbItem.file_path);
          }
          if (typeof dbItem.cover_image === "string" && dbItem.cover_image && !filePathsToDelete.includes(dbItem.cover_image)) {
            filePathsToDelete.push(dbItem.cover_image);
          }
        }
      } catch (err) {
        console.warn(`Error finding ${table} record for storage cleanup:`, err);
      }
    }

    // 2. Clean up files from Supabase storage bucket & local disk
    for (const urlOrPath of filePathsToDelete) {
      if (!urlOrPath) continue;

      // Supabase Storage Cleanup
      if (supabaseAdmin && (urlOrPath.includes("supabase.co/storage") || urlOrPath.includes("library-documents"))) {
        try {
          const urlParts = urlOrPath.split("/");
          const fileName = urlParts[urlParts.length - 1]?.split("?")[0];
          if (fileName && fileName !== ".emptyFolderPlaceholder") {
            const { error: removeErr } = await supabaseAdmin.storage.from("library-documents").remove([fileName]);
            if (removeErr) {
              console.warn(`Supabase storage remove warning for ${fileName}:`, removeErr);
            } else {
              console.log(`Successfully removed document ${fileName} from library-documents bucket.`);
            }
          }
        } catch (err) {
          console.warn(`Error removing storage file ${urlOrPath}:`, err);
        }
      }

      // Local Disk Cleanup
      if (urlOrPath.startsWith("/uploads/")) {
        try {
          const diskPath = resolveUploadPath(urlOrPath);
          if (diskPath && fs.existsSync(diskPath)) {
            fs.unlinkSync(diskPath);
            console.log(`Successfully unlinked local file: ${diskPath}`);
          }
        } catch (err) {
          console.warn(`Error unlinking local disk file ${urlOrPath}:`, err);
        }
      }
    }

    // 3. Delete from Supabase database table
    if (supabaseAdmin) {
      try {
        const { error: deleteErr } = await supabaseAdmin.from(table).delete().eq("id", id);
        if (deleteErr) {
          console.error(`Supabase ${table} delete error:`, deleteErr);
        }
      } catch (err) {
        console.warn(`Supabase ${table} delete exception:`, err);
      }
    }

    // 4. Delete from local JSON file
    const filtered = items.filter((item) => String(item.id) !== String(id));
    writeJsonFile(jsonFilename, filtered);

    res.json({ success: true, message: `${singular} deleted completely.` });
  });
}
