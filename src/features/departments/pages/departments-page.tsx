import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  BookOpen,
  Search,
  Newspaper,
  Layers,
} from "lucide-react";
import { useEffect, useState, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";

import { getDepartments, type Department } from "@/lib/supabase/queries/departments";
import { getAllBooks, getAllJournals, type Book, type Journal } from "@/lib/supabase/queries/library";
import { Button, buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { BookCoverThumbnail } from "@/shared/ui/book-cover-thumbnail";

const DEFAULT_ACCENT = "#1d4ed8";

export function DepartmentsPage() {
  const [departments, setDepartments] = useState<Department[] | null>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [journals, setJournals] = useState<Journal[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchTab, setSearchTab] = useState<'all' | 'departments' | 'books' | 'journals'>('all');

  const loadData = async () => {
    setIsLoading(true);
    setHasError(false);
    try {
      const [deptsData, bksData, jrnsData] = await Promise.all([
        getDepartments(),
        getAllBooks(),
        getAllJournals(),
      ]);
      setDepartments(deptsData);
      setBooks(bksData);
      setJournals(jrnsData);
    } catch {
      setHasError(true);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const q = searchQuery.toLowerCase().trim();

  const matchingDepts = departments
    ? departments.filter(d =>
        d.name.toLowerCase().includes(q) ||
        (d.description && d.description.toLowerCase().includes(q)) ||
        d.slug.toLowerCase().includes(q)
      )
    : [];

  const matchingBooks = books.filter(b =>
    b.title.toLowerCase().includes(q) ||
    (b.author && b.author.toLowerCase().includes(q)) ||
    (b.description && b.description.toLowerCase().includes(q)) ||
    (b.category && b.category.toLowerCase().includes(q)) ||
    (b.publisher && b.publisher.toLowerCase().includes(q)) ||
    (b.isbn && b.isbn.toLowerCase().includes(q)) ||
    (b.publication_year && String(b.publication_year).includes(q))
  );

  const matchingJournals = journals.filter(j =>
    j.title.toLowerCase().includes(q) ||
    (j.description && j.description.toLowerCase().includes(q)) ||
    (j.publisher && j.publisher.toLowerCase().includes(q)) ||
    (j.category && j.category.toLowerCase().includes(q)) ||
    (j.issn && j.issn.toLowerCase().includes(q)) ||
    (j.volume && j.volume.toLowerCase().includes(q)) ||
    (j.issue && j.issue.toLowerCase().includes(q))
  );

  const deptMap = new Map(departments?.map(d => [d.id, d]) || []);
  const totalResults = matchingDepts.length + matchingBooks.length + matchingJournals.length;

  const deptBookCounts = useMemo(() => {
    const map = new Map<string, number>();
    books.forEach((b) => {
      if (b.department_id) map.set(b.department_id, (map.get(b.department_id) || 0) + 1);
    });
    return map;
  }, [books]);

  const deptJournalCounts = useMemo(() => {
    const map = new Map<string, number>();
    journals.forEach((j) => {
      if (j.department_id) map.set(j.department_id, (map.get(j.department_id) || 0) + 1);
    });
    return map;
  }, [journals]);

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-20">
      {/* Back to Home navigation */}
      <div className="mb-6">
        <Link
          id="departments-back-to-home-btn"
          to="/"
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "gap-2 inline-flex items-center text-xs font-semibold shadow-2xs hover:bg-muted transition-colors"
          )}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          <span>Back</span>
        </Link>
      </div>

      <div className="mb-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-primary mb-2">Academic Repository</p>
          <h1 className="text-4xl font-extrabold tracking-tight text-primary font-serif sm:text-5xl">Departments & Library Search</h1>
          <p className="mt-3 text-lg leading-relaxed text-muted-foreground">
            Search across all institutional departments, textbooks, research journals, authors, publishers, and metadata.
          </p>
        </div>
        <div className="w-full md:w-96">
          <div className="relative">
            <Search aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search departments, books, journals, authors..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-border bg-card pl-10 pr-4.5 py-3 text-sm text-foreground shadow-2xs focus:outline-hidden focus:ring-2 focus:ring-primary font-sans"
            />
          </div>
        </div>
      </div>

      {hasError ? (
        <DirectoryError onRetry={loadData} />
      ) : isLoading ? (
        <DirectorySkeleton />
      ) : !q ? (
        /* Default View: All Departments */
        departments && departments.length === 0 ? (
          <EmptyDirectory query={q} />
        ) : (
          <div className="grid gap-6 sm:grid-cols-2">
            {departments?.map((department, index) => {
              const isTaller = index % 3 === 0;
              return (
                <DepartmentCard
                  key={department.id}
                  department={department}
                  bookCount={deptBookCounts.get(department.id) || 0}
                  journalCount={deptJournalCounts.get(department.id) || 0}
                  className={isTaller ? "min-h-[380px] sm:min-h-[420px]" : "min-h-[320px] sm:min-h-[360px]"}
                />
              );
            })}
          </div>
        )
      ) : totalResults === 0 ? (
        <EmptyDirectory query={searchQuery} />
      ) : (
        /* General Search Results View */
        <div className="space-y-10">
          {/* Result Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-border pb-4">
            <button
              onClick={() => setSearchTab('all')}
              className={cn(
                "px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer",
                searchTab === 'all'
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted"
              )}
            >
              All Matches ({totalResults})
            </button>
            <button
              onClick={() => setSearchTab('departments')}
              className={cn(
                "px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer",
                searchTab === 'departments'
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted"
              )}
            >
              Departments ({matchingDepts.length})
            </button>
            <button
              onClick={() => setSearchTab('books')}
              className={cn(
                "px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer",
                searchTab === 'books'
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted"
              )}
            >
              Textbooks & Books ({matchingBooks.length})
            </button>
            <button
              onClick={() => setSearchTab('journals')}
              className={cn(
                "px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer",
                searchTab === 'journals'
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted"
              )}
            >
              Research Journals ({matchingJournals.length})
            </button>
          </div>

          {/* Departments Section */}
          {(searchTab === 'all' || searchTab === 'departments') && matchingDepts.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Layers aria-hidden="true" className="size-5 text-primary" />
                <h2 className="text-xl font-bold font-serif text-foreground">Departments ({matchingDepts.length})</h2>
              </div>
              <div className="grid gap-6 sm:grid-cols-2">
                {matchingDepts.map((dept) => (
                  <DepartmentCard
                    key={dept.id}
                    department={dept}
                    bookCount={deptBookCounts.get(dept.id) || 0}
                    journalCount={deptJournalCounts.get(dept.id) || 0}
                    className="min-h-[280px]"
                  />
                ))}
              </div>
            </div>
          )}

          {/* Books Section */}
          {(searchTab === 'all' || searchTab === 'books') && matchingBooks.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <BookOpen aria-hidden="true" className="size-5 text-primary" />
                <h2 className="text-xl font-bold font-serif text-foreground">Textbooks & Books ({matchingBooks.length})</h2>
              </div>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {matchingBooks.map((book) => {
                  const dept = deptMap.get(book.department_id);
                  return (
                    <div
                      key={book.id}
                      className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xs hover:shadow-md transition-all"
                    >
                      <div className="relative w-full h-72 sm:h-80 bg-muted/30 p-4 flex items-center justify-center border-b border-border/60 overflow-hidden">
                        <div className="relative h-full aspect-3/4 max-h-64 sm:max-h-72 rounded shadow-sm overflow-hidden bg-card">
                          <BookCoverThumbnail
                            title={book.title}
                            author={book.author || undefined}
                            coverImage={book.cover_image}
                            filePath={book.file_path}
                            category={book.category}
                            aspectRatio="none"
                            className="h-full w-full object-cover object-top"
                            documentId={book.id}
                            documentType="book"
                          />
                        </div>
                        {dept && (
                          <div className="absolute top-3 left-3">
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-2xs font-semibold uppercase tracking-wider bg-background/95 text-foreground border border-border/70 shadow-2xs">
                              {dept.name}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="p-4 flex flex-col flex-1 justify-between">
                        <div>
                          <h3 className="font-serif font-bold text-sm sm:text-base text-foreground line-clamp-2 leading-snug">
                            {book.title}
                          </h3>
                          {book.author && (
                            <p className="mt-1 text-xs text-muted-foreground font-medium line-clamp-1">
                              By {book.author}
                            </p>
                          )}
                          {book.description && (
                            <p className="mt-2 text-xs text-muted-foreground/80 line-clamp-2">
                              {book.description}
                            </p>
                          )}
                        </div>
                        {dept && (
                          <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between">
                            <span className="text-2xs text-muted-foreground font-medium">Department Library</span>
                            <Link
                              to={`/departments/${dept.slug}/books`}
                              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-7 px-2.5 text-xs gap-1")}
                            >
                              View Book <ArrowRight aria-hidden="true" className="size-3" />
                            </Link>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Journals Section */}
          {(searchTab === 'all' || searchTab === 'journals') && matchingJournals.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Newspaper aria-hidden="true" className="size-5 text-primary" />
                <h2 className="text-xl font-bold font-serif text-foreground">Research Journals ({matchingJournals.length})</h2>
              </div>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {matchingJournals.map((journal) => {
                  const dept = deptMap.get(journal.department_id);
                  return (
                    <div
                      key={journal.id}
                      className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xs hover:shadow-md transition-all"
                    >
                      <div className="relative w-full h-72 sm:h-80 bg-muted/30 p-4 flex items-center justify-center border-b border-border/60 overflow-hidden">
                        <div className="relative h-full aspect-3/4 max-h-64 sm:max-h-72 rounded shadow-sm overflow-hidden bg-card">
                          <BookCoverThumbnail
                            title={journal.title}
                            author={journal.publisher || undefined}
                            coverImage={journal.cover_image}
                            filePath={journal.file_path}
                            category={journal.category || "Journal"}
                            aspectRatio="none"
                            className="h-full w-full object-cover object-top"
                            documentId={journal.id}
                            documentType="journal"
                          />
                        </div>
                        {dept && (
                          <div className="absolute top-3 left-3">
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-2xs font-semibold uppercase tracking-wider bg-background/95 text-foreground border border-border/70 shadow-2xs">
                              {dept.name}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="p-4 flex flex-col flex-1 justify-between">
                        <div>
                          <h3 className="font-serif font-bold text-sm sm:text-base text-foreground line-clamp-2 leading-snug">
                            {journal.title}
                          </h3>
                          {journal.publisher && (
                            <p className="mt-1 text-xs text-muted-foreground font-medium line-clamp-1">
                              Publisher: {journal.publisher}
                            </p>
                          )}
                          {journal.description && (
                            <p className="mt-2 text-xs text-muted-foreground/80 line-clamp-2">
                              {journal.description}
                            </p>
                          )}
                        </div>
                        {dept && (
                          <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between">
                            <span className="text-2xs text-muted-foreground font-medium">Department Journals</span>
                            <Link
                              to={`/departments/${dept.slug}/journals`}
                              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-7 px-2.5 text-xs gap-1")}
                            >
                              View Journal <ArrowRight aria-hidden="true" className="size-3" />
                            </Link>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function DepartmentCard({
  department,
  bookCount = 0,
  journalCount = 0,
  className,
}: {
  department: Department;
  bookCount?: number;
  journalCount?: number;
  className?: string;
}) {
  const accent = department.color || DEFAULT_ACCENT;
  const navigate = useNavigate();

  const handleTileClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // If user clicked inside an inner sub-action button (like Books or Journals count link), do not override that specific link
    const target = e.target as HTMLElement;
    if (target.closest("[data-sub-action]")) {
      return;
    }
    navigate(`/departments/${department.slug}`);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-sub-action]")) {
        e.preventDefault();
        navigate(`/departments/${department.slug}`);
      }
    }
  };

  return (
    <div
      role="link"
      tabIndex={0}
      onClick={handleTileClick}
      onKeyDown={handleKeyDown}
      aria-label={`Open ${department.name} department`}
      className={cn(
        "group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm transition-all duration-300 hover:border-primary/60 hover:shadow-xl cursor-pointer select-none sm:select-auto focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary",
        className || "min-h-[340px]"
      )}
      style={{ "--accent": accent } as React.CSSProperties}
    >
      {/* Accent Color Top Indicator */}
      <div
        className="absolute top-0 inset-x-0 h-1.5 z-20 transition-all duration-300 group-hover:h-2"
        style={{ backgroundColor: accent }}
      />

      {/* Background Cover Image or Academic Pattern */}
      {department.background_image_url ? (
        <>
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-cover bg-center transition-transform duration-700 group-hover:scale-105"
            style={{ backgroundImage: `url(${department.background_image_url})` }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/70 to-black/40 group-hover:via-black/60 transition-colors"
          />
        </>
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950"
        />
      )}

      {/* Top Meta Bar */}
      <div className="relative z-10 p-6 pb-0 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider text-white bg-white/10 backdrop-blur-md border border-white/15">
          <Layers className="size-3 text-sky-300" />
          Academic Department
        </span>

        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold text-white/90 bg-black/40 backdrop-blur-sm border border-white/10">
            <BookOpen className="size-3 text-amber-300" />
            <span>{bookCount} {bookCount === 1 ? "Book" : "Books"}</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold text-white/90 bg-black/40 backdrop-blur-sm border border-white/10">
            <Newspaper className="size-3 text-emerald-300" />
            <span>{journalCount} {journalCount === 1 ? "Journal" : "Journals"}</span>
          </span>
        </div>
      </div>

      {/* Content Area */}
      <div className="relative z-10 p-6 pt-4 flex-1 flex flex-col justify-end">
        <div className="block">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white font-serif tracking-tight group-hover:text-sky-300 transition-colors leading-snug">
            {department.name}
          </h2>
        </div>
        {department.description && (
          <p className="mt-2.5 text-sm sm:text-base leading-relaxed text-white/80 line-clamp-2 font-sans">
            {department.description}
          </p>
        )}

        {/* Action Row */}
        <div className="mt-6 pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 text-sm font-semibold text-white group-hover:text-sky-300 transition-colors">
            <span>Explore Department</span>
            <ArrowRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-1.5" />
          </div>

          <div className="flex items-center gap-2">
            <Link
              to={`/departments/${department.slug}/books`}
              data-sub-action="true"
              onClick={(e) => e.stopPropagation()}
              className="relative z-20 px-2.5 py-1 rounded-md text-xs font-medium text-white/90 bg-white/15 hover:bg-white/25 hover:text-white transition-colors border border-white/10"
            >
              Books ({bookCount})
            </Link>
            <Link
              to={`/departments/${department.slug}/journals`}
              data-sub-action="true"
              onClick={(e) => e.stopPropagation()}
              className="relative z-20 px-2.5 py-1 rounded-md text-xs font-medium text-white/90 bg-white/15 hover:bg-white/25 hover:text-white transition-colors border border-white/10"
            >
              Journals ({journalCount})
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function DirectorySkeleton() {
  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-border bg-card/60 p-8 text-center">
        <div className="mx-auto w-32 h-1 rounded-full bg-muted overflow-hidden mb-4">
          <div className="h-full bg-sky-400 animate-indeterminate-bar rounded-full" />
        </div>
        <p className="text-sm font-medium text-muted-foreground font-serif">Loading academic repository & catalog...</p>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        {Array.from({ length: 4 }, (_, index) => (
          <div className="h-80 animate-pulse rounded-2xl bg-muted/60 border border-border" key={index} />
        ))}
      </div>
    </div>
  );
}

function DirectoryError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="mt-12 rounded-2xl border border-border bg-card p-10 text-center max-w-lg mx-auto shadow-sm" role="alert">
      <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-destructive/10 text-destructive mb-4">
        <RotateCw aria-hidden="true" className="size-7" />
      </div>
      <h2 className="text-xl font-bold font-serif text-foreground">We couldn’t load the library catalog.</h2>
      <p className="mt-2 text-base text-muted-foreground">Check your connection or credentials, then try again.</p>
      <Button className="mt-6 gap-2 text-base px-6 py-3" onClick={onRetry} type="button">
        <RotateCw aria-hidden="true" className="size-4" /> Try again
      </Button>
    </div>
  );
}

function EmptyDirectory({ query }: { query: string }) {
  return (
    <div className="mt-12 rounded-2xl border border-border bg-card p-12 text-center max-w-lg mx-auto">
      <BookOpen aria-hidden="true" className="size-10 text-primary mx-auto mb-4" />
      <h2 className="text-xl font-bold text-foreground font-serif">No library items match your search.</h2>
      <p className="mt-2 text-base text-muted-foreground">
        No departments, books, or journals were found matching "{query}". Try searching with a different keyword or metadata.
      </p>
    </div>
  );
}
