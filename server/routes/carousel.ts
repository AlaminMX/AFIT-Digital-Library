import express, { type Request, type Response } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { supabaseAdmin } from "../lib/supabase.js";
import { readJsonFile, writeJsonFile } from "../lib/storage.js";
import { requireAdminAuth } from "../lib/auth.js";
import { DEFAULT_SLIDES, type CarouselSlideRecord } from "../lib/seed-data.js";
import { CAROUSEL_UPLOADS_DIR } from "../lib/storage.js";

const router = express.Router();

const CAROUSEL_BUCKET = "carousel-images";

const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 30 * 1024 * 1024 }, // 30 MB max
});

const handleUploadImage = (req: Request, res: Response, next: express.NextFunction) => {
  uploadImage.single("image")(req, res, (err) => {
    if (err) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ error: "Image file exceeds maximum upload size (30 MB)." });
      }
      return res.status(400).json({ error: err.message || "Failed to process uploaded image." });
    }
    next();
  });
};

// --- PUBLIC CAROUSEL ENDPOINT (active slides only, ordered) ---
router.get("/api/carousel", async (_req: Request, res: Response) => {
  res.setHeader("Cache-Control", "public, max-age=30");
  try {
    if (supabaseAdmin) {
      try {
        const { data, error } = await supabaseAdmin
          .from("carousel_slides")
          .select("*")
          .eq("is_active", true)
          .order("display_order", { ascending: true });

        if (!error && data && data.length > 0) {
          res.json({ slides: data });
          return;
        }
      } catch (err) {
        console.warn("Supabase carousel read error, using local data:", err);
      }
    }

    const slides = readJsonFile<CarouselSlideRecord[]>("carousel_slides.json", DEFAULT_SLIDES);
    const activeSlides = slides
      .filter((s) => s.is_active)
      .sort((a, b) => (Number(a.display_order) || 0) - (Number(b.display_order) || 0));
    res.json({ slides: activeSlides });
  } catch (err) {
    console.warn("Local carousel read fallback:", err);
    res.json({
      slides: DEFAULT_SLIDES.filter((s) => s.is_active).sort(
        (a, b) => (Number(a.display_order) || 0) - (Number(b.display_order) || 0)
      ),
    });
  }
});

// --- ADMIN CAROUSEL ENDPOINTS ---

// Admin — all slides, ordered
router.get("/api/admin/carousel", requireAdminAuth, async (_req: Request, res: Response) => {
  if (supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin
        .from("carousel_slides")
        .select("*")
        .order("display_order", { ascending: true });

      if (!error && data && data.length > 0) {
        res.json({ slides: data });
        return;
      }
    } catch (err) {
      console.warn("Supabase admin carousel read error, using local data:", err);
    }
  }

  const slides = readJsonFile<CarouselSlideRecord[]>("carousel_slides.json", DEFAULT_SLIDES);
  slides.sort((a, b) => (Number(a.display_order) || 0) - (Number(b.display_order) || 0));
  res.json({ slides });
});

// Create slide
router.post("/api/admin/carousel", requireAdminAuth, async (req: Request, res: Response) => {
  const { title, description, image_url, cta_text, cta_url, display_order, is_active } = req.body || {};

  if (!title || !description || !image_url) {
    res.status(400).json({ error: "Title, description, and image URL are required." });
    return;
  }

  const id = `c-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  const now = new Date().toISOString();

  const newSlide: CarouselSlideRecord = {
    id,
    title: String(title).trim(),
    description: String(description).trim(),
    image_url: String(image_url).trim(),
    cta_text: cta_text ? String(cta_text).trim() : null,
    cta_url: cta_url ? String(cta_url).trim() : null,
    display_order: Number(display_order) || 1,
    is_active: is_active !== false,
    created_at: now,
    updated_at: now,
  };

  if (supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin.from("carousel_slides").insert(newSlide).select().single();
      if (!error && data) {
        const slides = readJsonFile<CarouselSlideRecord[]>("carousel_slides.json", DEFAULT_SLIDES);
        slides.push(data);
        writeJsonFile("carousel_slides.json", slides);
        res.status(201).json({ slide: data });
        return;
      }
    } catch (err) {
      console.warn("Supabase insert error, falling back to local:", err);
    }
  }

  const slides = readJsonFile<CarouselSlideRecord[]>("carousel_slides.json", DEFAULT_SLIDES);
  slides.push(newSlide);
  writeJsonFile("carousel_slides.json", slides);
  res.status(201).json({ slide: newSlide });
});

// Update slide
router.put("/api/admin/carousel/:id", requireAdminAuth, async (req: Request, res: Response) => {
  const { id } = req.params;
  const body = req.body || {};
  const now = new Date().toISOString();

  if (supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin
        .from("carousel_slides")
        .update({ ...body, updated_at: now })
        .eq("id", id)
        .select()
        .single();

      if (!error && data) {
        const slides = readJsonFile<CarouselSlideRecord[]>("carousel_slides.json", DEFAULT_SLIDES);
        const idx = slides.findIndex((s) => s.id === id);
        if (idx !== -1) slides[idx] = data;
        writeJsonFile("carousel_slides.json", slides);
        res.json({ slide: data });
        return;
      }
    } catch (err) {
      console.warn("Supabase update error, falling back to local:", err);
    }
  }

  const slides = readJsonFile<CarouselSlideRecord[]>("carousel_slides.json", DEFAULT_SLIDES);
  const idx = slides.findIndex((s) => s.id === id);
  if (idx === -1) {
    res.status(404).json({ error: "Carousel slide not found." });
    return;
  }

  const updated: CarouselSlideRecord = {
    ...slides[idx],
    ...body,
    id,
    updated_at: now,
  };
  slides[idx] = updated;
  writeJsonFile("carousel_slides.json", slides);
  res.json({ slide: updated });
});

// Delete slide
router.delete("/api/admin/carousel/:id", requireAdminAuth, async (req: Request, res: Response) => {
  const { id } = req.params;

  if (supabaseAdmin) {
    try {
      await supabaseAdmin.from("carousel_slides").delete().eq("id", id);
    } catch (err) {
      console.warn("Supabase delete error:", err);
    }
  }

  const slides = readJsonFile<CarouselSlideRecord[]>("carousel_slides.json", DEFAULT_SLIDES);
  const filtered = slides.filter((s) => s.id !== id);
  writeJsonFile("carousel_slides.json", filtered);
  res.json({ success: true });
});

// Upload image (for carousel slides, department thumbnails, etc.)
router.post(
  "/api/admin/upload",
  requireAdminAuth,
  handleUploadImage,
  async (req: Request, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: "No image file provided." });
      return;
    }

    try {
      const ext = path.extname(req.file.originalname) || ".jpg";
      const filename = `carousel-${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`;

      if (supabaseAdmin) {
        try {
          const { error: uploadError } = await supabaseAdmin.storage
            .from(CAROUSEL_BUCKET)
            .upload(filename, req.file.buffer, {
              contentType: req.file.mimetype,
              upsert: false,
            });

          if (!uploadError) {
            const { data: publicUrlData } = supabaseAdmin.storage
              .from(CAROUSEL_BUCKET)
              .getPublicUrl(filename);
            res.json({ success: true, url: publicUrlData.publicUrl });
            return;
          }
          console.warn("Supabase storage upload failed, falling back to disk:", uploadError);
        } catch (err) {
          console.warn("Supabase storage exception, falling back to disk:", err);
        }
      }

      const filePath = path.join(CAROUSEL_UPLOADS_DIR, filename);
      fs.writeFileSync(filePath, req.file.buffer);
      res.json({ success: true, url: `/uploads/carousel/${filename}` });
    } catch (err) {
      console.error("Upload error:", err);
      res.status(500).json({ error: "Failed to upload image." });
    }
  }
);

export default router;
