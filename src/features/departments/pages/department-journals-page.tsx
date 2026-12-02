import {
  ArrowLeft,
  BookOpen,
  Newspaper,
  Search,
  FileText,
  Calendar,
  Download,
  Loader2,
  Bookmark,
  X,
  Maximize2,
  Maximize,
  Minimize2,
  User,
  AlertCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { getDepartmentBySlug, type Department } from "@/lib/supabase/queries/departments";
import { getJournalsByDepartment, type Journal } from "@/lib/supabase/queries/library";
import { Button, buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { AcademicLoader } from "@/shared/components/academic-loader";
import { BookCoverThumbnail } from "@/shared/ui/book-cover-thumbnail";

function isDocumentAttached(filePath?: string | null): boolean {
  if (!filePath) return false;
  const trimmed = filePath.trim();
  return trimmed !== "" && trimmed !== "null" && trimmed !== "undefined";
}

export function DepartmentJournalsPage() {
  const { slug = "" } = useParams();
  const [department, setDepartment] = useState<Department | null>(null);
  const [journals, setJournals] = useState<Journal[] | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedJournal, setSelectedJournal] = useState<Journal | null>(null);
  const [previewTab, setPreviewTab] = useState<"both" | "preview" | "metadata">("both");
  const [isQuickViewFullScreen, setIsQuickViewFullScreen] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [downloadingFormat, setDownloadingFormat] = useState<string | null>(null);

  const handleDownloadClick = (id: string, format: "pdf" = "pdf") => {
    const key = `${id}-${format}`;
    setDownloadingFormat(key);
    setTimeout(() => {
      setDownloadingFormat(null);
    }, 3000);
  };

  useEffect(() => {
    if (!selectedJournal || !journals) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedJournal(null);
      } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        const matching = journals.filter(j => j.title.toLowerCase().includes(searchQuery.toLowerCase().trim()));
        const idx = matching.findIndex(j => j.id === selectedJournal.id);
        if (idx !== -1 && matching.length > 1) {
          const nextIdx = (idx + 1) % matching.length;
          setSelectedJournal(matching[nextIdx]);
        }
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        const matching = journals.filter(j => j.title.toLowerCase().includes(searchQuery.toLowerCase().trim()));
        const idx = matching.findIndex(j => j.id === selectedJournal.id);
        if (idx !== -1 && matching.length > 1) {
          const prevIdx = (idx - 1 + matching.length) % matching.length;
          setSelectedJournal(matching[prevIdx]);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedJournal, journals, searchQuery]);

  useEffect(() => {
    setJournals([]);
    setDepartment(null);
    getDepartmentBySlug(slug).then(async (dept) => {
      setDepartment(dept);
      if (dept) {
        const jrns = await getJournalsByDepartment(dept.id);
        setJournals(jrns);
      }
    }).catch((error) => console.error("Could not load department:", error));

    const offline = localStorage.getItem("afit_offline_resources");
    if (offline) {
      try {
        const parsed = JSON.parse(offline);
        setSavedIds(parsed.map((p: { id: string }) => p.id));
      } catch (e) {
        console.warn("Could not parse offline resources:", e);
      }
    }
  }, [slug]);

  const toggleSaveOffline = (journal: Journal) => {
    const offline = JSON.parse(localStorage.getItem("afit_offline_resources") || "[]");
    const exists = offline.some((o: { id: string }) => o.id === journal.id);
    let updated;
    if (exists) {
      updated = offline.filter((o: { id: string }) => o.id !== journal.id);
    } else {
      updated = [...offline, { ...journal, category: 'Journal', saved_at: new Date().toISOString() }];
    }
    localStorage.setItem("afit_offline_resources", JSON.stringify(updated));
    setSavedIds(updated.map((o: { id: string }) => o.id));
  };

  const filteredJournals = journals
    ? journals.filter(j => j.title.toLowerCase().includes(searchQuery.toLowerCase()) || (j.publisher && j.publisher.toLowerCase().includes(searchQuery.toLowerCase())))
    : null;

  if (!department) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-24 text-center">
        <AcademicLoader
          title="Loading Department Journals"
          subtitle="Retrieving peer-reviewed archives and research publications..."
        />
      </div>
    );
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-20">
      <div className="mb-8 flex items-center">
        <Link to={`/departments/${department.slug}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-2 text-xs font-semibold shadow-2xs hover:bg-muted transition-colors")}>
          <ArrowLeft aria-hidden="true" className="size-4" /> <span>Back</span>
        </Link>
      </div>

      <div className="mb-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-primary bg-primary/10 px-3 py-1 rounded-md">
            {department.name} Repository
          </span>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-foreground font-serif sm:text-4xl">Journals & Periodicals</h1>
          <p className="mt-2 text-base text-muted-foreground">Peer-reviewed academic research, bulletins, and conference proceedings.</p>
        </div>
        <div className="w-full md:w-80">
          <div className="relative">
            <Search aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search journals by title..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-border bg-card pl-10 pr-4.5 py-3 text-sm text-foreground shadow-2xs focus:outline-hidden focus:ring-2 focus:ring-primary font-sans"
            />
          </div>
        </div>
      </div>

      {!filteredJournals ? (
        <div className="py-16">
          <AcademicLoader
            title="Searching Journal Catalog"
            subtitle="Formatting research archives and periodical issues..."
          />
        </div>
      ) : filteredJournals.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-12 text-center max-w-lg mx-auto">
          <Newspaper aria-hidden="true" className="size-10 text-primary mx-auto mb-4" />
          <h2 className="text-xl font-bold text-foreground font-serif">No journals have been added to this department yet.</h2>
          <p className="mt-2 text-sm text-muted-foreground">Check back later for newly published scholarly research papers.</p>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredJournals.map((journal) => {
            const isSaved = savedIds.includes(journal.id);
            return (
              <div
                key={journal.id}
                className="group relative flex flex-col justify-end overflow-hidden rounded-2xl border border-border/80 shadow-md hover:shadow-xl transition-all duration-300 h-[480px] sm:h-[520px] bg-slate-950 cursor-pointer"
                onClick={() => {
                  setSelectedJournal(journal);
                  setPreviewTab("both");
                }}
              >
                {/* Full Tile Thumbnail Background */}
                <div className="absolute inset-0 w-full h-full bg-slate-950">
                  <BookCoverThumbnail
                    title={journal.title}
                    author={journal.publisher || undefined}
                    coverImage={journal.cover_image}
                    filePath={journal.file_path}
                    category={journal.category || "Journal"}
                    aspectRatio="none"
                    className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-700"
                  />
                </div>

                {/* Rich Gradient Overlay for Text Readability */}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/75 to-slate-950/20 pointer-events-none" />

                {/* Top Date Badge */}
                {journal.publication_date && (
                  <div className="absolute top-4 right-4 z-10">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-2xs font-semibold bg-slate-950/80 backdrop-blur-md text-white border border-white/20 shadow-sm">
                      <Calendar aria-hidden="true" className="size-3 text-sky-400" /> {journal.publication_date}
                    </span>
                  </div>
                )}

                {/* Bottom Content Overlay */}
                <div className="relative z-10 p-5 sm:p-6 flex flex-col justify-end text-white">
                  <h2 className="font-serif font-bold text-lg sm:text-xl line-clamp-2 leading-snug text-white group-hover:text-sky-300 transition-colors">
                    {journal.title}
                  </h2>

                  {journal.publisher && (
                    <p className="mt-1.5 text-xs text-slate-300 font-medium flex items-center gap-1.5">
                      <User aria-hidden="true" className="size-3.5 shrink-0 text-sky-400" />
                      <span className="line-clamp-1">{journal.publisher}</span>
                    </p>
                  )}

                  {journal.description ? (
                    <p className="mt-2 text-xs text-slate-300/90 line-clamp-2 leading-relaxed">
                      {journal.description}
                    </p>
                  ) : null}

                  {/* Action Toolbar */}
                  <div className="mt-4 pt-3 border-t border-white/20 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      {isDocumentAttached(journal.file_path) ? (
                        <a
                          href={`/api/documents/download?type=journal&id=${journal.id}&format=pdf`}
                          download
                          onClick={() => handleDownloadClick(journal.id, "pdf")}
                          className="inline-flex items-center justify-center gap-1.5 h-8 min-w-16 px-3 rounded-lg text-2xs font-semibold uppercase tracking-wider bg-red-600 text-white hover:bg-red-500 shadow-sm transition-colors cursor-pointer"
                          title="Download PDF Document"
                        >
                          {downloadingFormat === `${journal.id}-pdf` ? (
                            <Loader2 aria-hidden="true" className="size-4 animate-spin text-white" />
                          ) : (
                            <>
                              <Download aria-hidden="true" className="size-3.5" />
                              <span>PDF</span>
                            </>
                          )}
                        </a>
                      ) : (
                        <span
                          className="inline-flex items-center justify-center gap-1 h-8 px-2.5 rounded-lg text-2xs font-medium bg-slate-900/70 text-amber-300 border border-amber-400/30 select-none"
                          title="Digital PDF not yet uploaded by library administrator"
                        >
                          <AlertCircle aria-hidden="true" className="size-3 text-amber-400" />
                          <span>File Pending</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => toggleSaveOffline(journal)}
                        className={cn(
                          "h-8 px-2.5 text-xs gap-1 border-white/20 bg-slate-900/60 backdrop-blur-md text-white hover:bg-slate-800 cursor-pointer",
                          isSaved && "bg-sky-500/20 text-sky-300 border-sky-400/40 font-semibold"
                        )}
                        title={isSaved ? "Saved Offline" : "Save Offline"}
                      >
                        <Bookmark aria-hidden="true" className={cn("size-3.5", isSaved && "fill-current text-sky-400")} />
                      </Button>
                      <Button
                        size="sm"
                        className="h-8 px-3.5 text-xs font-semibold gap-1.5 bg-white text-slate-900 hover:bg-slate-100 shadow-sm cursor-pointer"
                        onClick={() => {
                          setSelectedJournal(journal);
                          setPreviewTab("both");
                        }}
                        title="Read and Preview Document"
                      >
                        <BookOpen aria-hidden="true" className="size-3.5 text-primary" /> Read
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* QUICK VIEW & PDF PREVIEW MODAL */}
      {selectedJournal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-xs p-3 sm:p-6 overflow-hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedJournal(null);
          }}
        >
          <div className={cn(
            "relative w-full rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col transition-all duration-300",
            isQuickViewFullScreen ? "max-w-none w-screen h-screen rounded-none m-0 max-h-none" : "max-w-5xl max-h-[92vh]"
          )}>
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-300 dark:border-slate-800 px-6 py-4 bg-slate-100 dark:bg-slate-950">
              <div className="min-w-0 pr-4">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-2xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Quick View
                  </span>
                </div>
                <h2 className="text-lg sm:text-xl font-bold font-serif text-foreground truncate tracking-tight">
                  {selectedJournal.title}
                </h2>
                {selectedJournal.publisher && (
                  <p className="text-xs text-muted-foreground font-medium truncate mt-0.5">
                    {selectedJournal.publisher}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {/* View Mode Controls */}
                <div className="hidden sm:inline-flex items-center rounded-lg border border-border/80 bg-muted/50 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setPreviewTab("both")}
                    className={cn(
                      "px-3 py-1 rounded-md font-medium text-2xs transition-colors cursor-pointer",
                      previewTab === "both"
                        ? "bg-background text-foreground font-semibold shadow-2xs border border-border/60"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Split View
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab("preview")}
                    className={cn(
                      "px-3 py-1 rounded-md font-medium text-2xs transition-colors cursor-pointer",
                      previewTab === "preview"
                        ? "bg-background text-foreground font-semibold shadow-2xs border border-border/60"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    PDF Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab("metadata")}
                    className={cn(
                      "px-3 py-1 rounded-md font-medium text-2xs transition-colors cursor-pointer",
                      previewTab === "metadata"
                        ? "bg-background text-foreground font-semibold shadow-2xs border border-border/60"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Details
                  </button>
                </div>

                {/* Expand / Fullscreen Toggle */}
                <button
                  type="button"
                  onClick={() => setIsQuickViewFullScreen(!isQuickViewFullScreen)}
                  className="h-8 px-2.5 rounded-lg border border-border/80 bg-muted/50 text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-xs cursor-pointer transition-colors"
                  title={isQuickViewFullScreen ? "Exit Fullscreen" : "Expand Fullscreen"}
                >
                  {isQuickViewFullScreen ? (
                    <>
                      <Minimize2 aria-hidden="true" className="size-3.5" />
                      <span className="hidden sm:inline">Exit Full</span>
                    </>
                  ) : (
                    <>
                      <Maximize aria-hidden="true" className="size-3.5" />
                      <span className="hidden sm:inline">Expand</span>
                    </>
                  )}
                </button>

                {isDocumentAttached(selectedJournal.file_path) && (
                  <a
                    href={`/api/documents/download?type=journal&id=${selectedJournal.id}&format=pdf&inline=true`}
                    target="_blank"
                    rel="noreferrer"
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "h-8 px-2.5 text-xs gap-1.5 border-border/80 text-muted-foreground hover:text-foreground"
                    )}
                    title="Open PDF in new tab"
                  >
                    <Maximize2 aria-hidden="true" className="size-3.5" />
                    <span className="hidden sm:inline text-xs">New Tab</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedJournal(null)}
                  className="h-9 w-9 p-0 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 border border-slate-400 dark:border-slate-700 flex items-center justify-center cursor-pointer shadow-xs transition-colors"
                  title="Close Quick View"
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-card dark:bg-slate-900 text-foreground">
              <div
                className={cn(
                  "gap-6",
                  previewTab === "both" ? "grid lg:grid-cols-12" : "block"
                )}
              >
                {/* METADATA COLUMN */}
                {(previewTab === "both" || previewTab === "metadata") && (
                  <div
                    className={cn(
                      "space-y-4",
                      previewTab === "both" ? "lg:col-span-5" : "max-w-2xl mx-auto"
                    )}
                  >
                    <div className="rounded-xl border border-border/80 bg-muted/20 p-5 space-y-4 shadow-2xs">
                      {/* Properly Proportioned Cover */}
                      <div className="w-full flex justify-center py-2 bg-background/50 rounded-lg border border-border/60">
                        <div className="h-72 sm:h-80 aspect-3/4 rounded-md overflow-hidden shadow-md border border-border/80 bg-card">
                          <BookCoverThumbnail
                            title={selectedJournal.title}
                            author={selectedJournal.publisher}
                            coverImage={selectedJournal.cover_image}
                            filePath={selectedJournal.file_path}
                            category={selectedJournal.category || "Journal"}
                            aspectRatio="none"
                            className="h-full w-full object-cover object-top"
                          />
                        </div>
                      </div>

                      {/* Publication Details */}
                      <div>
                        <h3 className="text-2xs font-bold uppercase tracking-wider text-muted-foreground pb-2 border-b border-border/60">
                          Publication Details
                        </h3>
                        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                          <div>
                            <dt className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Publisher
                            </dt>
                            <dd className="font-medium text-foreground truncate mt-0.5">
                              {selectedJournal.publisher || "AFIT Research"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                              ISSN
                            </dt>
                            <dd className="font-medium text-foreground truncate mt-0.5">
                              {selectedJournal.issn || "N/A"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Volume
                            </dt>
                            <dd className="font-medium text-foreground mt-0.5">
                              {selectedJournal.volume || "N/A"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Issue Number
                            </dt>
                            <dd className="font-medium text-foreground mt-0.5">
                              {selectedJournal.issue || "N/A"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Publication Date
                            </dt>
                            <dd className="font-medium text-foreground mt-0.5">
                              {selectedJournal.publication_date || "N/A"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Review Status
                            </dt>
                            <dd className="mt-0.5">
                              <span className="inline-flex items-center gap-1 text-2xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                                Peer-Reviewed
                              </span>
                            </dd>
                          </div>
                        </dl>
                      </div>

                      {/* Abstract / Overview */}
                      {selectedJournal.description && (
                        <div className="pt-3 border-t border-border/60">
                          <h4 className="text-2xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                            Abstract & Overview
                          </h4>
                          <p className="text-xs leading-relaxed text-foreground/90 max-h-36 overflow-y-auto pr-1">
                            {selectedJournal.description}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Download Formats & Save Actions */}
                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3 shadow-2xs">
                      <h4 className="text-2xs font-bold uppercase tracking-wider text-muted-foreground">
                        Document Actions
                      </h4>
                      {isDocumentAttached(selectedJournal.file_path) ? (
                        <>
                          {downloadingFormat && downloadingFormat.startsWith(selectedJournal.id) && (
                            <div className="bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 rounded-lg text-2xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2 animate-pulse">
                              <div className="size-3 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin shrink-0" />
                              <span>Download starting... Preparing your file.</span>
                            </div>
                          )}
                          <div className="flex flex-col gap-2">
                            <a
                              href={`/api/documents/download?type=journal&id=${selectedJournal.id}&format=pdf`}
                              download
                              onClick={() => handleDownloadClick(selectedJournal.id, "pdf")}
                              className={cn(
                                buttonVariants({ variant: "default", size: "sm" }),
                                "w-full justify-center gap-2 h-9 text-xs font-semibold shadow-xs"
                              )}
                            >
                              {downloadingFormat === `${selectedJournal.id}-pdf` ? (
                                <Loader2 aria-hidden="true" className="size-4 animate-spin text-white" />
                              ) : (
                                <>
                                  <Download aria-hidden="true" className="size-4" />
                                  <span>Download PDF</span>
                                </>
                              )}
                            </a>
                          </div>
                        </>
                      ) : (
                        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 space-y-1 text-xs">
                          <p className="font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                            <AlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
                            Digital Document Pending
                          </p>
                          <p className="text-2xs text-muted-foreground leading-relaxed">
                            The complete electronic PDF file for this journal paper has not yet been uploaded by the department administrator.
                          </p>
                        </div>
                      )}

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleSaveOffline(selectedJournal)}
                        className="w-full gap-1.5 text-xs h-8.5 border-border/80 hover:bg-muted cursor-pointer font-medium"
                      >
                        <Bookmark
                          aria-hidden="true"
                          className={cn(
                            "size-3.5",
                            savedIds.includes(selectedJournal.id)
                              ? "fill-primary text-primary"
                              : "text-muted-foreground"
                          )}
                        />
                        <span>
                          {savedIds.includes(selectedJournal.id)
                            ? "Saved in Offline Library"
                            : "Save for Offline Access"}
                        </span>
                      </Button>
                    </div>
                  </div>
                )}

                {/* PDF PREVIEW COLUMN */}
                {(previewTab === "both" || previewTab === "preview") && (
                  <div
                    className={cn(
                      "flex flex-col",
                      previewTab === "both" ? "lg:col-span-7" : "w-full"
                    )}
                  >
                    <div className="flex items-center justify-between mb-2.5 text-xs font-medium text-muted-foreground">
                      <span className="flex items-center gap-1.5 text-foreground font-semibold text-xs">
                        <FileText aria-hidden="true" className="size-3.5 text-primary" />
                        Embedded PDF Reader
                      </span>
                      <span className="text-2xs text-muted-foreground">
                        {isDocumentAttached(selectedJournal.file_path) ? "Interactive Document Viewer" : "Document Status"}
                      </span>
                    </div>

                    <div className="relative rounded-xl border border-border/80 overflow-hidden bg-slate-100 dark:bg-slate-900 shadow-inner flex-1 min-h-[480px] sm:min-h-[580px] flex flex-col">
                      {isDocumentAttached(selectedJournal.file_path) ? (
                        <iframe
                          src={`/api/documents/download?type=journal&id=${selectedJournal.id}&format=pdf&inline=true#toolbar=1&navpanes=0`}
                          title={`${selectedJournal.title} PDF Document Preview`}
                          className="w-full h-full min-h-[480px] sm:min-h-[580px] border-0 bg-background"
                        />
                      ) : (
                        <div className="flex-1 flex items-center justify-center p-8 text-center bg-slate-950/40">
                          <div className="max-w-md space-y-3.5">
                            <div className="size-14 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-500 mx-auto flex items-center justify-center shadow-xs">
                              <FileText aria-hidden="true" className="size-7" />
                            </div>
                            <h3 className="font-serif font-bold text-lg text-foreground">
                              Digital Document Pending
                            </h3>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                              This publication is cataloged in the institutional repository, but the original electronic PDF paper has not yet been uploaded.
                            </p>
                            <p className="text-2xs text-muted-foreground/80 bg-muted/30 border border-border/60 rounded-lg p-2.5">
                              Faculty administrators can attach the electronic PDF file via the Admin Portal.
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
