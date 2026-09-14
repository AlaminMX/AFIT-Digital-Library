import {
  ArrowLeft,
  BookOpen,
  Search,
  FileText,
  Download,
  Calendar,
  User,
  FileCode,
  Bookmark,
  X,
  Maximize2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { getDepartmentBySlug, type Department } from "@/lib/supabase/queries/departments";
import { getBooksByDepartment, type Book } from "@/lib/supabase/queries/library";
import { Button, buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { AcademicLoader } from "@/shared/components/academic-loader";
import { BookCoverThumbnail } from "@/shared/ui/book-cover-thumbnail";

export function DepartmentBooksPage() {
  const { slug = "" } = useParams();
  const [department, setDepartment] = useState<Department | null>(null);
  const [books, setBooks] = useState<Book[] | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [previewTab, setPreviewTab] = useState<"both" | "preview" | "metadata">("both");
  const [savedIds, setSavedIds] = useState<string[]>([]);

  useEffect(() => {
    getDepartmentBySlug(slug).then(async (dept) => {
      setDepartment(dept);
      if (dept) {
        const bks = await getBooksByDepartment(dept.id);
        setBooks(bks);
      }
    });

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

  const toggleSaveOffline = (book: Book) => {
    const offline = JSON.parse(localStorage.getItem("afit_offline_resources") || "[]");
    const exists = offline.some((o: { id: string }) => o.id === book.id);
    let updated;
    if (exists) {
      updated = offline.filter((o: { id: string }) => o.id !== book.id);
    } else {
      updated = [...offline, { ...book, saved_at: new Date().toISOString() }];
    }
    localStorage.setItem("afit_offline_resources", JSON.stringify(updated));
    setSavedIds(updated.map((o: { id: string }) => o.id));
  };

  const filteredBooks = books
    ? books.filter(b => b.title.toLowerCase().includes(searchQuery.toLowerCase()) || b.author.toLowerCase().includes(searchQuery.toLowerCase()) || (b.category && b.category.toLowerCase().includes(searchQuery.toLowerCase())))
    : null;

  if (!department) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-24 text-center">
        <AcademicLoader
          title="Loading Department Books"
          subtitle="Retrieving catalog, digital textbooks, and monographs..."
        />
      </div>
    );
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-20">
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <Link to="/" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-2 text-xs font-semibold shadow-2xs")}>
          <ArrowLeft aria-hidden="true" className="size-4" /> Back to Home
        </Link>
        <Link to={`/departments/${department.slug}`} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1 text-xs text-muted-foreground hover:text-foreground")}>
          {department.name} Hub
        </Link>
      </div>

      <div className="mb-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-primary bg-primary/10 px-3 py-1 rounded-md">
            {department.name} Library
          </span>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-foreground font-serif sm:text-4xl">Books Collection</h1>
          <p className="mt-2 text-base text-muted-foreground">Authorized textbooks, reference monographs, and study manuals.</p>
        </div>
        <div className="w-full md:w-80">
          <div className="relative">
            <Search aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search books by title, author..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-border bg-card pl-10 pr-4.5 py-3 text-sm text-foreground shadow-2xs focus:outline-hidden focus:ring-2 focus:ring-primary font-sans"
            />
          </div>
        </div>
      </div>

      {!filteredBooks ? (
        <div className="py-16">
          <AcademicLoader
            title="Searching Department Catalog"
            subtitle="Formatting textbook monographs and repository items..."
          />
        </div>
      ) : filteredBooks.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-12 text-center max-w-lg mx-auto">
          <BookOpen aria-hidden="true" className="size-10 text-primary mx-auto mb-4" />
          <h2 className="text-xl font-bold text-foreground font-serif">No books have been added to this department yet.</h2>
          <p className="mt-2 text-sm text-muted-foreground">Check back later or contact the institutional librarian for updates.</p>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredBooks.map((book) => {
            const isSaved = savedIds.includes(book.id);
            return (
              <div
                key={book.id}
                className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xs hover:shadow-md hover:border-border/90 transition-all duration-200"
              >
                {/* 1. Dedicated Cover Presentation Showcase */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setSelectedBook(book);
                    setPreviewTab("both");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      setSelectedBook(book);
                      setPreviewTab("both");
                    }
                  }}
                  className="relative w-full h-64 bg-muted/30 p-5 flex items-center justify-center border-b border-border/60 overflow-hidden cursor-pointer group/img"
                  title="Click to open Quick View"
                >
                  <div className="absolute inset-0 bg-radial from-primary/5 via-transparent to-transparent pointer-events-none" />

                  {/* Physical Book Cover Elevation */}
                  <div className="relative h-full aspect-3/4 max-h-56 rounded-md shadow-md border border-border/50 overflow-hidden transition-transform duration-300 group-hover:scale-102 group-hover:shadow-lg bg-card">
                    <BookCoverThumbnail
                      title={book.title}
                      author={book.author || undefined}
                      coverImage={book.cover_image}
                      filePath={book.file_path}
                      category={book.category}
                      aspectRatio="none"
                      className="h-full w-full object-cover"
                    />
                  </div>

                  {/* Top Badges */}
                  <div className="absolute top-3 left-3">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-2xs font-semibold uppercase tracking-wider bg-background/95 text-foreground border border-border/70 shadow-2xs">
                      {book.category || 'Textbook'}
                    </span>
                  </div>
                  {book.publication_year && (
                    <div className="absolute top-3 right-3">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-2xs font-medium bg-background/95 text-muted-foreground border border-border/70 shadow-2xs">
                        <Calendar aria-hidden="true" className="size-3 text-muted-foreground/80" /> {book.publication_year}
                      </span>
                    </div>
                  )}
                </div>

                {/* 2. Clear Structured Metadata & Typography */}
                <div className="p-4.5 sm:p-5 flex flex-col flex-1">
                  <h2
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedBook(book);
                      setPreviewTab("both");
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        setSelectedBook(book);
                        setPreviewTab("both");
                      }
                    }}
                    className="font-serif font-bold text-base sm:text-lg text-foreground line-clamp-2 leading-snug hover:text-primary transition-colors cursor-pointer"
                    title="Click to open Quick View"
                  >
                    {book.title}
                  </h2>

                  {book.author ? (
                    <p className="mt-1.5 text-xs text-muted-foreground font-medium flex items-center gap-1.5">
                      <User aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground/70" />
                      <span className="line-clamp-1">{book.author}</span>
                    </p>
                  ) : null}

                  {book.description ? (
                    <p className="mt-2 text-xs text-muted-foreground/90 line-clamp-2 leading-relaxed">
                      {book.description}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-muted-foreground/50 italic">
                      No synopsis available.
                    </p>
                  )}

                  {/* 3. Action Toolbar */}
                  <div className="mt-4 pt-3.5 border-t border-border/60 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <a
                        href={`/api/documents/download?type=book&id=${book.id}&format=pdf`}
                        download
                        className="inline-flex items-center gap-1 h-7.5 px-2.5 rounded-md text-2xs font-semibold uppercase tracking-wider bg-red-500/10 text-red-700 dark:text-red-400 hover:bg-red-500/20 border border-red-500/20 transition-colors cursor-pointer"
                        title="Download PDF Document"
                      >
                        <Download aria-hidden="true" className="size-3" /> PDF
                      </a>
                      <a
                        href={`/api/documents/download?type=book&id=${book.id}&format=docx`}
                        download
                        className="inline-flex items-center gap-1 h-7.5 px-2.5 rounded-md text-2xs font-semibold uppercase tracking-wider bg-blue-500/10 text-blue-700 dark:text-blue-400 hover:bg-blue-500/20 border border-blue-500/20 transition-colors cursor-pointer"
                        title="Download Word (.DOCX) Document"
                      >
                        <Download aria-hidden="true" className="size-3" /> DOCX
                      </a>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => toggleSaveOffline(book)}
                        className={cn(
                          "h-7.5 px-2.5 text-xs gap-1 border-border/80 text-muted-foreground hover:text-foreground cursor-pointer",
                          isSaved && "bg-primary/10 text-primary border-primary/40 font-semibold"
                        )}
                        title={isSaved ? "Saved Offline" : "Save Offline"}
                      >
                        <Bookmark aria-hidden="true" className={cn("size-3.5", isSaved && "fill-current text-primary")} />
                      </Button>
                      <Button
                        size="sm"
                        className="h-7.5 px-3 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-2xs cursor-pointer"
                        onClick={() => {
                          setSelectedBook(book);
                          setPreviewTab("both");
                        }}
                        title="Read and Preview Document"
                      >
                        <BookOpen aria-hidden="true" className="size-3.5" /> Read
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
      {selectedBook && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-xs p-3 sm:p-6 overflow-hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedBook(null);
          }}
        >
          <div className="relative w-full max-w-5xl rounded-2xl bg-white text-slate-900 border border-slate-300 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-300 px-6 py-4 bg-slate-100">
              <div className="min-w-0 pr-4">
                <div className="flex items-center gap-2 mb-1">
                  <span className="inline-flex items-center gap-1.5 text-2xs font-bold uppercase tracking-wider text-muted-foreground bg-muted px-2.5 py-0.5 rounded-md border border-border/80">
                    <BookOpen aria-hidden="true" className="size-3 text-primary" />
                    <span>{selectedBook.category || "Book"}</span>
                  </span>
                  <span className="text-2xs font-semibold text-muted-foreground">
                    Quick View
                  </span>
                </div>
                <h2 className="text-lg sm:text-xl font-bold font-serif text-foreground truncate tracking-tight">
                  {selectedBook.title}
                </h2>
                {selectedBook.author && (
                  <p className="text-xs text-muted-foreground font-medium truncate mt-0.5">
                    By {selectedBook.author}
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

                <a
                  href={`/api/documents/download?type=book&id=${selectedBook.id}&format=pdf&inline=true`}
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
                <button
                  type="button"
                  onClick={() => setSelectedBook(null)}
                  className="h-9 w-9 p-0 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-900 border border-slate-400 flex items-center justify-center cursor-pointer shadow-xs transition-colors"
                  title="Close Quick View"
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-white text-slate-900">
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
                      {/* Properly Proportioned Physical Book Cover */}
                      <div className="w-full flex justify-center py-2 bg-background/50 rounded-lg border border-border/60">
                        <div className="h-52 aspect-3/4 rounded-md overflow-hidden shadow-md border border-border/80 bg-card">
                          <BookCoverThumbnail
                            title={selectedBook.title}
                            author={selectedBook.author}
                            coverImage={selectedBook.cover_image}
                            filePath={selectedBook.file_path}
                            category={selectedBook.category}
                            aspectRatio="none"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      </div>

                      {/* Document Details Definition List */}
                      <div>
                        <h3 className="text-2xs font-bold uppercase tracking-wider text-muted-foreground pb-2 border-b border-border/60">
                          Document Metadata
                        </h3>
                        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                          <div>
                            <dt className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Author
                            </dt>
                            <dd className="font-medium text-foreground truncate mt-0.5">
                              {selectedBook.author || "Unspecified"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Publisher
                            </dt>
                            <dd className="font-medium text-foreground truncate mt-0.5">
                              {selectedBook.publisher || "AFIT Press"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Publication Year
                            </dt>
                            <dd className="font-medium text-foreground mt-0.5">
                              {selectedBook.publication_year || "N/A"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                              ISBN
                            </dt>
                            <dd className="font-medium text-foreground mt-0.5">
                              {selectedBook.isbn || "N/A"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Edition
                            </dt>
                            <dd className="font-medium text-foreground mt-0.5">
                              {selectedBook.edition || "1st Edition"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Access Status
                            </dt>
                            <dd className="mt-0.5">
                              <span className="inline-flex items-center gap-1 text-2xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                                Institutional Access
                              </span>
                            </dd>
                          </div>
                        </dl>
                      </div>

                      {/* Abstract / Synopsis */}
                      {selectedBook.description && (
                        <div className="pt-3 border-t border-border/60">
                          <h4 className="text-2xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                            Abstract & Summary
                          </h4>
                          <p className="text-xs leading-relaxed text-foreground/90 max-h-36 overflow-y-auto pr-1">
                            {selectedBook.description}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Download Formats & Save Actions */}
                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3 shadow-2xs">
                      <h4 className="text-2xs font-bold uppercase tracking-wider text-muted-foreground">
                        Document Actions
                      </h4>
                      <div className="grid grid-cols-2 gap-2">
                        <a
                          href={`/api/documents/download?type=book&id=${selectedBook.id}&format=pdf`}
                          download
                          className={cn(
                            buttonVariants({ variant: "default", size: "sm" }),
                            "justify-center gap-1.5 h-8.5 text-xs font-semibold shadow-xs"
                          )}
                        >
                          <FileText aria-hidden="true" className="size-3.5" />
                          <span>PDF Format</span>
                        </a>
                        <a
                          href={`/api/documents/download?type=book&id=${selectedBook.id}&format=docx`}
                          download
                          className={cn(
                            buttonVariants({ variant: "outline", size: "sm" }),
                            "justify-center gap-1.5 h-8.5 text-xs font-semibold border-border/80 hover:bg-muted"
                          )}
                        >
                          <FileCode aria-hidden="true" className="size-3.5 text-blue-600 dark:text-blue-400" />
                          <span>Word (.DOCX)</span>
                        </a>
                      </div>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleSaveOffline(selectedBook)}
                        className="w-full gap-1.5 text-xs h-8.5 border-border/80 hover:bg-muted cursor-pointer font-medium"
                      >
                        <Bookmark
                          aria-hidden="true"
                          className={cn(
                            "size-3.5",
                            savedIds.includes(selectedBook.id)
                              ? "fill-primary text-primary"
                              : "text-muted-foreground"
                          )}
                        />
                        <span>
                          {savedIds.includes(selectedBook.id)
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
                        Interactive Document Viewer
                      </span>
                    </div>

                    <div className="relative rounded-xl border border-border/80 overflow-hidden bg-slate-100 dark:bg-slate-900 shadow-inner flex-1 min-h-[480px] sm:min-h-[580px]">
                      <iframe
                        src={`/api/documents/download?type=book&id=${selectedBook.id}&format=pdf&inline=true#toolbar=1&navpanes=0`}
                        title={`${selectedBook.title} PDF Document Preview`}
                        className="w-full h-full min-h-[480px] sm:min-h-[580px] border-0 bg-background"
                      />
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
