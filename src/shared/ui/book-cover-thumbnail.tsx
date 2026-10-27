import { useState, useEffect } from "react";
import { BookOpen, Loader2 } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import {
  generatePdfThumbnailFromUrl,
  getCachedThumbnailSync,
  getPersistedThumbnail,
  saveDocumentCoverToServer,
} from "@/lib/pdf-thumbnail";

interface BookCoverThumbnailProps {
  title: string;
  author?: string | null;
  coverImage?: string | null;
  filePath?: string | null;
  category?: string | null;
  className?: string;
  aspectRatio?: "portrait" | "standard" | "square" | "fill" | "none";
  showBadge?: boolean;
  documentId?: string;
  documentType?: "book" | "journal";
}

export function BookCoverThumbnail({
  title,
  author,
  coverImage,
  filePath,
  category,
  className,
  aspectRatio = "portrait",
  documentId,
  documentType = "book",
}: BookCoverThumbnailProps) {
  const [imageSrc, setImageSrc] = useState<string | null>(() => {
    if (coverImage && coverImage.trim().length > 0) return coverImage;
    if (filePath) {
      const syncCached = getCachedThumbnailSync(filePath);
      if (syncCached) return syncCached;
    }
    return null;
  });
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let isMounted = true;

    // 1. If we have a cover image provided, ALWAYS use it directly as the thumbnail
    if (coverImage && coverImage.trim().length > 0) {
      setImageSrc(coverImage);
      setHasError(false);
      setIsLoadingPdf(false);
      return;
    }

    // 2. If no cover image exists, but we have a PDF file, check persistent cache first
    const targetPdfUrl = filePath || null;
    const isPdf = Boolean(
      targetPdfUrl &&
        (targetPdfUrl.toLowerCase().includes(".pdf") ||
          targetPdfUrl.includes("/documents/") ||
          targetPdfUrl.includes("/uploads/"))
    );

    if (targetPdfUrl && isPdf) {
      // Check memory cache synchronously
      const syncMemory = getCachedThumbnailSync(targetPdfUrl);
      if (syncMemory) {
        setImageSrc(syncMemory);
        setIsLoadingPdf(false);
        setHasError(false);
        return;
      }

      // Check durable IndexedDB storage before any network fetching or canvas rendering
      getPersistedThumbnail(targetPdfUrl)
        .then((persisted) => {
          if (!isMounted) return;
          if (persisted) {
            setImageSrc(persisted);
            setIsLoadingPdf(false);
            setHasError(false);
            // If document record didn't have cover_image saved on server, sync it now
            if (documentId && documentType) {
              saveDocumentCoverToServer(documentId, documentType, persisted).catch(() => {});
            }
            return;
          }

          // If not in persistent cache either, extract Page 1 from PDF
          setIsLoadingPdf(true);
          setHasError(false);

          generatePdfThumbnailFromUrl(targetPdfUrl, 500)
            .then((dataUrl) => {
              if (isMounted) {
                if (dataUrl) {
                  setImageSrc(dataUrl);
                  // Save back to document record in database/json so all visitors have it
                  if (documentId && documentType) {
                    saveDocumentCoverToServer(documentId, documentType, dataUrl).catch(() => {});
                  }
                }
                setIsLoadingPdf(false);
              }
            })
            .catch(() => {
              if (isMounted) {
                setIsLoadingPdf(false);
                setHasError(true);
              }
            });
        })
        .catch(() => {
          if (isMounted) {
            setIsLoadingPdf(false);
          }
        });
    } else {
      setImageSrc(null);
      setIsLoadingPdf(false);
    }

    return () => {
      isMounted = false;
    };
  }, [coverImage, filePath, documentId, documentType]);

  const isFill = aspectRatio === "fill" || aspectRatio === "none";
  const aspectClass = isFill
    ? "h-full w-full rounded-none border-0 shadow-none"
    : aspectRatio === "portrait" || aspectRatio === "square"
    ? "aspect-3/4 rounded-lg border border-border/80 shadow-sm"
    : "aspect-16/10 rounded-lg border border-border/80 shadow-sm";

  return (
    <div
      className={cn(
        "group relative w-full overflow-hidden bg-muted/40 transition-all select-none",
        aspectClass,
        className
      )}
    >
      {/* 1. Real Book / Journal Cover (Image or Page 1 of PDF) */}
      {imageSrc && !hasError ? (
        <div className="relative h-full w-full bg-card overflow-hidden">
          <img
            src={imageSrc}
            alt={`Cover for ${title}`}
            className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-102"
            onError={() => setHasError(true)}
            loading="lazy"
          />

          {/* Authentic Book Spine & Inset Shadow (Like real physical hardcover / paperback) */}
          <div className="pointer-events-none absolute inset-y-0 left-0 w-2.5 bg-gradient-to-r from-black/30 via-black/10 to-transparent" />
          <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-black/10" />
        </div>
      ) : isLoadingPdf ? (
        /* Loading PDF Page 1 state */
        <div className="relative flex h-full w-full flex-col items-center justify-center bg-muted/50 p-4 text-center">
          <Loader2 className="size-6 animate-spin text-primary mb-2" />
          <p className="text-xs font-medium text-muted-foreground">Loading document cover...</p>
        </div>
      ) : (
        /* 2. Authentic Library Volume Bound Hardcover Fallback (Only when no cover image & no PDF exists) */
        <div className="relative h-full w-full bg-slate-800 p-5 flex flex-col justify-between text-slate-100 overflow-hidden border-l-4 border-slate-950">
          {/* Subtle cloth / paper texture overlay */}
          <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-black/20 pointer-events-none" />
          
          {/* Spine crease shadow */}
          <div className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/40 to-transparent" />

          {/* Header imprint */}
          <div className="relative z-10">
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-300/80">
              {category || "Academic Publication"}
            </span>
            <div className="mt-1.5 h-px w-full bg-slate-600/60" />
          </div>

          {/* Center Book Title & Author */}
          <div className="relative z-10 my-auto py-2">
            <h4 className="font-serif font-bold text-sm sm:text-base text-white line-clamp-3 leading-tight">
              {title}
            </h4>
            {author && (
              <p className="mt-2 text-xs text-slate-300 font-sans line-clamp-2">
                {author}
              </p>
            )}
          </div>

          {/* Institutional imprint */}
          <div className="relative z-10 pt-2 border-t border-slate-600/60 flex items-center justify-between text-[10px] text-slate-300/70">
            <span className="font-serif italic">AFIT Press</span>
            <BookOpen className="size-3.5 opacity-60" />
          </div>
        </div>
      )}
    </div>
  );
}
