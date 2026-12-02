import {
  Shield,
  Layers,
  BookOpen,
  Newspaper,
  Plus,
  Trash2,
  Edit,
  CheckCircle2,
  Loader2,
  AlertCircle,
  LogOut,
  Eye,
  EyeOff,
  UploadCloud,
  Files,
  X,
  Upload,
  FileText,
  RefreshCw,
  Sparkles,
  ArrowDownToLine,
  Search,
  LayoutDashboard,
  BarChart3,
  Sun,
  Moon,
} from "lucide-react";
import { useEffect, useState, useRef, useMemo, useDeferredValue } from "react";

import { type Department } from "@/lib/supabase/queries/departments";
import { type Book, type Journal } from "@/lib/supabase/queries/library";
import { checkAdminSession, loginAdmin, logoutAdmin } from "@/lib/auth";
import {
  fetchAdminDepartments,
  createAdminDepartment,
  updateAdminDepartment,
  deleteAdminDepartment,
  fetchAdminBooks,
  createAdminBook,
  updateAdminBook,
  deleteAdminBook,
  fetchAdminJournals,
  createAdminJournal,
  updateAdminJournal,
  deleteAdminJournal,
  uploadLibraryDocument,
  generateAdminAbstract,
  uploadAdminImage,
  fetchAdminStats,
  updateAdminStats,
  reconcileStorageBucket,
  regenerateAdminMetadata,
  type InstitutionalStats,
} from "@/lib/admin-library";
import { generatePdfThumbnailFromFile, uploadGeneratedPdfThumbnail } from "@/lib/pdf-thumbnail";
import { BookCoverThumbnail } from "@/shared/ui/book-cover-thumbnail";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { CarouselManager } from "../components/carousel-manager";
import { DepartmentDetailView } from "../components/department-detail-view";
import { Button } from "@/shared/ui/button";

const DEFAULT_STATS: InstitutionalStats = {
  totalStudents: '12,500+',
  academicResources: '45,000+',
  activeDepartments: '18+',
  researchCitations: '98%',
};

function isDocumentAttached(filePath?: string | null): boolean {
  if (!filePath) return false;
  const clean = filePath.trim().toLowerCase();
  return clean !== "" && clean !== "null" && clean !== "undefined";
}

function DepartmentSkeletonGrid() {
  const accentColors = [
    "#1d4ed8", // AFIT Blue
    "#059669", // Emerald
    "#d97706", // Amber
    "#7c3aed", // Violet
    "#dc2626", // Red
    "#0891b2", // Cyan
  ];

  return (
    <div
      role="status"
      aria-label="Loading academic departments..."
      className="grid grid-cols-2 gap-3 sm:gap-6 animate-pulse"
    >
      {accentColors.map((color, idx) => (
        <div
          key={idx}
          className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border/80 bg-card p-5 sm:p-7 shadow-2xs min-h-[130px] sm:min-h-[150px]"
          style={{ borderTop: `4px solid ${color}` }}
        >
          <div className="space-y-2.5">
            <div
              className="h-5 sm:h-6 bg-muted rounded-lg"
              style={{ width: idx % 3 === 0 ? "84%" : idx % 3 === 1 ? "68%" : "76%" }}
            />
            {idx % 2 === 1 && (
              <div className="h-4 sm:h-5 bg-muted/60 rounded-lg w-1/2" />
            )}
          </div>
          <div className="flex items-center justify-end pt-3 mt-3 border-t border-border/50">
            <div className="h-3.5 w-14 bg-muted/60 rounded-md" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading academic departments...</span>
    </div>
  );
}

export function AdminDashboardPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [adminPassword, setAdminPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);
  const [authErrorMessage, setAuthErrorMessage] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'overview' | 'departments' | 'carousel' | 'stats' | 'books' | 'journals'>('departments');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    return document.documentElement.classList.contains('dark') || localStorage.getItem('theme') === 'dark';
  });

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDarkMode]);

  useEffect(() => {
    const handleToggle = () => setIsSidebarOpen(prev => !prev);
    window.addEventListener('toggle-admin-sidebar', handleToggle as EventListener);
    return () => window.removeEventListener('toggle-admin-sidebar', handleToggle as EventListener);
  }, []);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string | null>(null);
  const [deptSearchQuery, setDeptSearchQuery] = useState("");
  const deferredDeptSearch = useDeferredValue(deptSearchQuery);
  const isFiltering = deptSearchQuery !== deferredDeptSearch;
  const [departments, setDepartments] = useState<Department[]>([]);
  const [isLoadingDepartments, setIsLoadingDepartments] = useState(true);
  const [books, setBooks] = useState<Book[]>([]);
  const [journals, setJournals] = useState<Journal[]>([]);

  // Shared action feedback banner (create/edit/delete/upload across all tabs)
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Auto scroll to top when changing tabs or entering department views
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [activeTab, selectedDepartmentId]);

  // In-app Delete Confirmation Dialog state
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'department' | 'book' | 'journal';
    id: string;
    title: string;
    description: string;
  } | null>(null);
  const [isDeletingTarget, setIsDeletingTarget] = useState(false);

  const flashSuccess = (message: string) => {
    setActionSuccess(message);
    setTimeout(() => setActionSuccess(null), 3000);
  };

  // Institutional Stats — real backend now (Supabase), was localStorage
  const [statsConfig, setStatsConfig] = useState<InstitutionalStats>(DEFAULT_STATS);
  const [isSavingStats, setIsSavingStats] = useState(false);
  const [statsSuccess, setStatsSuccess] = useState(false);

  const handleSaveStats = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingStats(true);
    setActionError(null);
    try {
      const updated = await updateAdminStats(statsConfig);
      setStatsConfig(updated);
      setStatsSuccess(true);
      setTimeout(() => setStatsSuccess(false), 3000);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to save institutional statistics.");
    } finally {
      setIsSavingStats(false);
    }
  };

  // Reconcile Storage Bucket with Database
  const [isReconciling, setIsReconciling] = useState(false);
  const [isRegeneratingBookMeta, setIsRegeneratingBookMeta] = useState(false);
  const [isRegeneratingJournalMeta, setIsRegeneratingJournalMeta] = useState(false);
  const [isDraggingBookBatch, setIsDraggingBookBatch] = useState(false);
  const [isDraggingJournalBatch, setIsDraggingJournalBatch] = useState(false);

  const handleReconcileBucket = async (forceRegenerate = false) => {
    setIsReconciling(true);
    setActionError(null);
    try {
      const result = await reconcileStorageBucket(forceRegenerate);
      await loadData();
      const updatedCount = result.updatedCount ?? result.updated?.length ?? 0;
      const addedBooks = result.items.filter((i) => i.type === 'book').length;
      const addedJournals = result.items.filter((i) => i.type === 'journal').length;
      if (addedBooks > 0 || addedJournals > 0 || updatedCount > 0) {
        flashSuccess(`Storage reconciled! Added ${addedBooks} book(s), ${addedJournals} journal(s), and regenerated ${updatedCount} document title(s).`);
      } else {
        flashSuccess('Bucket scan complete. All documents in the bucket are already synchronized with the catalog.');
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to reconcile storage bucket.");
    } finally {
      setIsReconciling(false);
    }
  };

  // Modal states for CRUD
  const [isAddingDept, setIsAddingDept] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [isAddingBook, setIsAddingBook] = useState(false);
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [isAddingJournal, setIsAddingJournal] = useState(false);
  const [editingJournal, setEditingJournal] = useState<Journal | null>(null);

  // Saving/submitting flags
  const [isSavingDept, setIsSavingDept] = useState(false);
  const [isSavingBook, setIsSavingBook] = useState(false);
  const [isSavingJournal, setIsSavingJournal] = useState(false);

  // Form states
  const [newDeptName, setNewDeptName] = useState("");
  const [newDeptDesc, setNewDeptDesc] = useState("");
  const [newDeptImage, setNewDeptImage] = useState("");
  const [isUploadingDeptImage, setIsUploadingDeptImage] = useState(false);

  const [newBookTitle, setNewBookTitle] = useState("");
  const [newBookAuthor, setNewBookAuthor] = useState("");
  const [newBookDeptId, setNewBookDeptId] = useState("");
  const [newBookDesc, setNewBookDesc] = useState("");
  const [newBookFile, setNewBookFile] = useState<File | null>(null);
  const [newBookThumbnailPreview, setNewBookThumbnailPreview] = useState<string | null>(null);
  const [newBookThumbnailFile, setNewBookThumbnailFile] = useState<File | null>(null);
  const [isGeneratingBookThumbnail, setIsGeneratingBookThumbnail] = useState(false);
  const [bookFileInputKey, setBookFileInputKey] = useState(0);
  const [isGeneratingBookAbstract, setIsGeneratingBookAbstract] = useState(false);

  // Single Book Upload Progress & Cancellation
  const [singleBookProgress, setSingleBookProgress] = useState<{
    percent: number;
    loadedBytes: number;
    totalBytes: number;
    stage: string;
  } | null>(null);
  const singleBookAbortRef = useRef<AbortController | null>(null);
  const singleBookUploadedDocRef = useRef<{ url: string; file_size: string; suggested_title?: string } | null>(null);

  // Batch books state
  const [isBatchAddingBooks, setIsBatchAddingBooks] = useState(false);
  const [batchBookDeptId, setBatchBookDeptId] = useState("");
  const [batchBookItems, setBatchBookItems] = useState<Array<{
    file: File;
    title: string;
    author: string;
    abstract: string;
    status: 'pending' | 'uploading' | 'done' | 'error';
    errorMessage?: string;
  }>>([]);
  const [isProcessingBatchBooks, setIsProcessingBatchBooks] = useState(false);
  const [batchBookInputKey, setBatchBookInputKey] = useState(0);
  const [batchBookProgress, setBatchBookProgress] = useState<{
    percent: number;
    loadedBytes: number;
    totalBytes: number;
    phase: string;
    completedCount: number;
    totalCount: number;
  } | null>(null);
  const batchBookAbortRef = useRef<AbortController | null>(null);

  const [newJournalTitle, setNewJournalTitle] = useState("");
  const [newJournalDeptId, setNewJournalDeptId] = useState("");
  const [newJournalDesc, setNewJournalDesc] = useState("");
  const [newJournalFile, setNewJournalFile] = useState<File | null>(null);
  const [newJournalThumbnailPreview, setNewJournalThumbnailPreview] = useState<string | null>(null);
  const [newJournalThumbnailFile, setNewJournalThumbnailFile] = useState<File | null>(null);
  const [isGeneratingJournalThumbnail, setIsGeneratingJournalThumbnail] = useState(false);
  const [journalFileInputKey, setJournalFileInputKey] = useState(0);
  const [isGeneratingJournalAbstract, setIsGeneratingJournalAbstract] = useState(false);

  // Single Journal Upload Progress & Cancellation
  const [singleJournalProgress, setSingleJournalProgress] = useState<{
    percent: number;
    loadedBytes: number;
    totalBytes: number;
    stage: string;
  } | null>(null);
  const singleJournalAbortRef = useRef<AbortController | null>(null);
  const singleJournalUploadedDocRef = useRef<{ url: string; file_size: string; suggested_title?: string } | null>(null);

  // Batch journals state
  const [isBatchAddingJournals, setIsBatchAddingJournals] = useState(false);
  const [batchJournalDeptId, setBatchJournalDeptId] = useState("");
  const [batchJournalItems, setBatchJournalItems] = useState<Array<{
    file: File;
    title: string;
    publisher: string;
    abstract: string;
    status: 'pending' | 'uploading' | 'done' | 'error';
    errorMessage?: string;
  }>>([]);
  const [isProcessingBatchJournals, setIsProcessingBatchJournals] = useState(false);
  const [batchJournalInputKey, setBatchJournalInputKey] = useState(0);
  const [batchJournalProgress, setBatchJournalProgress] = useState<{
    percent: number;
    loadedBytes: number;
    totalBytes: number;
    phase: string;
    completedCount: number;
    totalCount: number;
  } | null>(null);
  const batchJournalAbortRef = useRef<AbortController | null>(null);

  const loadData = async (showSkeleton = true) => {
    if (showSkeleton) {
      setIsLoadingDepartments(true);
    }
    try {
      const [depts, bks, jrns, stats] = await Promise.all([
        fetchAdminDepartments(),
        fetchAdminBooks(),
        fetchAdminJournals(),
        fetchAdminStats(),
      ]);
      setDepartments(depts);
      setBooks(bks);
      setJournals(jrns);
      setStatsConfig(stats);
      if (depts.length > 0) {
        setNewBookDeptId((prev) => prev || depts[0].id);
        setNewJournalDeptId((prev) => prev || depts[0].id);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to load CMS data.");
    } finally {
      if (showSkeleton) {
        setIsLoadingDepartments(false);
      }
    }
  };

  useEffect(() => {
    let mounted = true;
    checkAdminSession().then((authenticated) => {
      if (mounted) {
        setIsAuthenticated(authenticated);
        setIsCheckingSession(false);
        if (authenticated) {
          loadData();
        }
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminPassword.trim()) return;

    setIsSubmittingAuth(true);
    setAuthErrorMessage(null);

    const result = await loginAdmin(adminPassword);
    setIsSubmittingAuth(false);

    if (result.success) {
      setIsAuthenticated(true);
      setAdminPassword("");
      await loadData();
    } else {
      setAuthErrorMessage(result.message);
    }
  };

  const handleLogout = async () => {
    await logoutAdmin();
    setIsAuthenticated(false);
  };

  // --- DEPARTMENTS: create + edit share one form/modal ---

  const openCreateDept = () => {
    setEditingDept(null);
    setNewDeptName("");
    setNewDeptDesc("");
    setNewDeptImage("");
    setIsAddingDept(true);
  };



  const closeDeptModal = () => {
    setIsAddingDept(false);
    setEditingDept(null);
    setNewDeptName("");
    setNewDeptDesc("");
    setNewDeptImage("");
  };

  const handleDeptImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingDeptImage(true);
    setActionError(null);
    try {
      const url = await uploadAdminImage(file);
      setNewDeptImage(url);
      flashSuccess("Department image uploaded successfully!");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to upload department image.");
    } finally {
      setIsUploadingDeptImage(false);
    }
  };

  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeptName.trim()) return;

    setIsSavingDept(true);
    setActionError(null);

    const slug = newDeptName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

    try {
      if (editingDept) {
        await updateAdminDepartment(editingDept.id, {
          name: newDeptName.trim(),
          slug,
          description: newDeptDesc.trim() || null,
          background_image_url: newDeptImage.trim() || null,
        });
        flashSuccess(`"${newDeptName.trim()}" updated.`);
      } else {
        await createAdminDepartment({
          name: newDeptName.trim(),
          slug,
          description: newDeptDesc.trim() || null,
          background_image_url: newDeptImage.trim() || 'https://images.unsplash.com/photo-1541185933-ef5d8ed016c2?auto=format&fit=crop&w=1200&q=80',
          display_order: departments.length + 1,
          color: '#1d4ed8',
          icon: 'code',
          is_visible: true,
        });
        flashSuccess(`"${newDeptName.trim()}" created.`);
      }
      await loadData();
      closeDeptModal();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to save department.");
    } finally {
      setIsSavingDept(false);
    }
  };

  const handleDeleteDepartment = (dept: Department) => {
    setDeleteTarget({
      type: 'department',
      id: dept.id,
      title: `Delete Department "${dept.name}"`,
      description: `Are you sure you want to delete "${dept.name}"? Move any assigned books and journals to another department before deleting it.`,
    });
  };

  const filteredDepartments = useMemo(() => {
    if (!deferredDeptSearch.trim()) return departments;
    const q = deferredDeptSearch.toLowerCase();
    return departments.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.slug.toLowerCase().includes(q) ||
        (d.description && d.description.toLowerCase().includes(q))
    );
  }, [departments, deferredDeptSearch]);

  const selectedDepartment = useMemo(() => {
    return departments.find((d) => d.id === selectedDepartmentId) || null;
  }, [departments, selectedDepartmentId]);

  // --- BOOKS: create + edit share one form/modal ---

  const openCreateBook = () => {
    setEditingBook(null);
    setNewBookTitle("");
    setNewBookAuthor("");
    setNewBookDeptId(departments[0]?.id || "");
    setNewBookDesc("");
    setNewBookFile(null);
    setNewBookThumbnailPreview(null);
    setNewBookThumbnailFile(null);
    setIsGeneratingBookThumbnail(false);
    setBookFileInputKey((k) => k + 1);
    setIsAddingBook(true);
  };

  const openEditBook = (bk: Book) => {
    setEditingBook(bk);
    setNewBookTitle(bk.title);
    setNewBookAuthor(bk.author || "");
    setNewBookDeptId(bk.department_id || departments[0]?.id || "");
    setNewBookDesc(bk.description || "");
    setNewBookFile(null);
    setNewBookThumbnailPreview(bk.cover_image || null);
    setNewBookThumbnailFile(null);
    setIsGeneratingBookThumbnail(false);
    setBookFileInputKey((k) => k + 1);
    setIsAddingBook(true);
  };

  const closeBookModal = () => {
    setIsAddingBook(false);
    setEditingBook(null);
    setNewBookTitle("");
    setNewBookAuthor("");
    setNewBookDesc("");
    setNewBookFile(null);
    setNewBookThumbnailPreview(null);
    setNewBookThumbnailFile(null);
    setIsGeneratingBookThumbnail(false);
    setBookFileInputKey((k) => k + 1);
    if (singleBookAbortRef.current) {
      singleBookAbortRef.current.abort();
      singleBookAbortRef.current = null;
    }
    setSingleBookProgress(null);
    singleBookUploadedDocRef.current = null;
  };

  const cancelSingleBookUpload = () => {
    if (singleBookAbortRef.current) {
      singleBookAbortRef.current.abort();
      singleBookAbortRef.current = null;
    }
    setSingleBookProgress(null);
    singleBookUploadedDocRef.current = null;
    setNewBookFile(null);
    setNewBookThumbnailPreview(null);
    setNewBookThumbnailFile(null);
    setBookFileInputKey((k) => k + 1);
    flashSuccess("Document upload canceled.");
  };

  const handleBookFileChange = async (file: File | null) => {
    // Abort any existing upload in flight
    if (singleBookAbortRef.current) {
      singleBookAbortRef.current.abort();
      singleBookAbortRef.current = null;
    }
    setSingleBookProgress(null);
    singleBookUploadedDocRef.current = null;
    setNewBookFile(file);
    setNewBookThumbnailPreview(null);
    setNewBookThumbnailFile(null);

    if (!file) return;

    let titleToUse = newBookTitle.trim();
    if (!titleToUse) {
      titleToUse = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
      setNewBookTitle(titleToUse);
    }

    // 1. Automatic Cover Thumbnail Generation from Page 1
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (isPdf) {
      setIsGeneratingBookThumbnail(true);
      generatePdfThumbnailFromFile(file, 600)
        .then((thumb) => {
          setNewBookThumbnailPreview(thumb.dataUrl);
          setNewBookThumbnailFile(thumb.file);
        })
        .catch((err) => {
          console.warn("Could not generate PDF thumbnail:", err);
        })
        .finally(() => {
          setIsGeneratingBookThumbnail(false);
        });
    } else if (file.type.startsWith("image/")) {
      const previewUrl = URL.createObjectURL(file);
      setNewBookThumbnailPreview(previewUrl);
      setNewBookThumbnailFile(file);
    }

    // 2. Upload with accurate byte progress, cancellation, and metadata extraction
    const controller = new AbortController();
    singleBookAbortRef.current = controller;
    setIsGeneratingBookAbstract(true);

    setSingleBookProgress({
      percent: 0,
      loadedBytes: 0,
      totalBytes: file.size,
      stage: "Uploading document file...",
    });

    try {
      const docMeta = await uploadLibraryDocument(file, {
        signal: controller.signal,
        onProgress: (info) => {
          setSingleBookProgress({
            percent: info.percent,
            loadedBytes: info.loadedBytes,
            totalBytes: info.totalBytes || file.size,
            stage: info.percent >= 98 ? "Standardizing PDF & extracting metadata..." : "Uploading document file...",
          });
        },
      });

      singleBookUploadedDocRef.current = {
        url: docMeta.url,
        file_size: docMeta.file_size,
        suggested_title: docMeta.suggested_title,
      };

      setSingleBookProgress({
        percent: 100,
        loadedBytes: file.size,
        totalBytes: file.size,
        stage: "Document upload & processing complete!",
      });
      flashSuccess("Document uploaded successfully!");

      if (docMeta.suggested_title && !newBookTitle.trim()) {
        setNewBookTitle(docMeta.suggested_title);
      }
      if (docMeta.suggested_author && !newBookAuthor.trim()) {
        setNewBookAuthor(docMeta.suggested_author);
      }
      if (docMeta.abstract && !newBookDesc.trim()) {
        setNewBookDesc(docMeta.abstract);
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "AbortError") {
        console.log("Single book upload was canceled.");
        return;
      }
      console.warn("Upload or extraction warning:", err);
      const deptObj = departments.find((d) => d.id === newBookDeptId);
      generateAdminAbstract({
        title: titleToUse || "Academic Publication",
        author: newBookAuthor.trim() || undefined,
        department: deptObj?.name,
        type: "book",
      })
        .then((abstract) => {
          setNewBookDesc((prev) => (prev.trim() ? prev : abstract));
        })
        .catch((e) => console.warn("Fallback abstract failed:", e));
    } finally {
      setIsGeneratingBookAbstract(false);
    }
  };

  const handleGenerateBookAbstract = async () => {
    setIsGeneratingBookAbstract(true);
    setActionError(null);
    try {
      const deptObj = departments.find((d) => d.id === newBookDeptId);
      const titleToUse = newBookTitle.trim() || newBookFile?.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ") || "Academic Monograph";
      const abstract = await generateAdminAbstract({
        title: titleToUse,
        author: newBookAuthor.trim() || undefined,
        department: deptObj?.name,
        type: "book",
      });
      setNewBookDesc(abstract);
      flashSuccess("Abstract generated with AI!");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to generate abstract.");
    } finally {
      setIsGeneratingBookAbstract(false);
    }
  };

  const handleRegenerateBookMetadata = async (bookId: string) => {
    setIsRegeneratingBookMeta(true);
    setActionError(null);
    try {
      const result = await regenerateAdminMetadata({
        document_id: bookId,
        type: "book",
        auto_save: false,
      });
      if (result.metadata) {
        if (result.metadata.title) setNewBookTitle(result.metadata.title);
        if (result.metadata.author) setNewBookAuthor(result.metadata.author);
        if (result.metadata.abstract) setNewBookDesc(result.metadata.abstract);
        flashSuccess(`Metadata re-extracted! Title: "${result.metadata.title}"`);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to re-extract document metadata.");
    } finally {
      setIsRegeneratingBookMeta(false);
    }
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();

    // Title is optional - defaults to file name if not provided
    let effectiveTitle = newBookTitle.trim();
    if (!effectiveTitle && newBookFile) {
      effectiveTitle = newBookFile.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
    }
    if (!effectiveTitle) {
      effectiveTitle = editingBook?.title || "Untitled Publication";
    }

    const effectiveAuthor = newBookAuthor.trim() || null;

    setIsSavingBook(true);
    setActionError(null);

    try {
      let fileFields: { file_path: string | null; file_size: string | null } | undefined;
      let finalCoverImage = editingBook?.cover_image || null;

      // If a new thumbnail file was generated from PDF, upload it
      if (newBookThumbnailFile) {
        try {
          finalCoverImage = await uploadGeneratedPdfThumbnail(newBookThumbnailFile);
        } catch (err) {
          console.warn("Failed to upload generated thumbnail, checking preview:", err);
          if (newBookThumbnailPreview && !newBookThumbnailPreview.startsWith("blob:")) {
            finalCoverImage = newBookThumbnailPreview;
          }
        }
      }

      if (newBookFile) {
        let uploaded = singleBookUploadedDocRef.current;
        if (!uploaded) {
          const controller = new AbortController();
          singleBookAbortRef.current = controller;
          setSingleBookProgress({
            percent: 0,
            loadedBytes: 0,
            totalBytes: newBookFile.size,
            stage: "Uploading document file...",
          });

          const res = await uploadLibraryDocument(newBookFile, {
            signal: controller.signal,
            onProgress: (info) => {
              setSingleBookProgress({
                percent: info.percent,
                loadedBytes: info.loadedBytes,
                totalBytes: info.totalBytes || newBookFile.size,
                stage: info.percent >= 98 ? "Standardizing PDF..." : "Uploading document file...",
              });
            },
          });
          uploaded = { url: res.url, file_size: res.file_size, suggested_title: res.suggested_title };
          singleBookUploadedDocRef.current = uploaded;
        }

        fileFields = { file_path: uploaded.url, file_size: uploaded.file_size };
        if (!newBookTitle.trim() && uploaded.suggested_title) {
          effectiveTitle = uploaded.suggested_title;
        }
      } else if (!editingBook) {
        fileFields = {
          file_path: null,
          file_size: null,
        };
      }

      const basePayload: Partial<Book> = {
        department_id: newBookDeptId || departments[0]?.id || '',
        title: effectiveTitle,
        author: effectiveAuthor,
        description: newBookDesc.trim() || null,
        ...(finalCoverImage ? { cover_image: finalCoverImage } : {}),
        ...(fileFields || {}),
      };

      if (editingBook) {
        await updateAdminBook(editingBook.id, basePayload);
        flashSuccess(`"${effectiveTitle}" updated.`);
      } else {
        await createAdminBook({
          ...basePayload,
          cover_image: finalCoverImage || null,
          isbn: null,
          publisher: 'AFIT Academic Press',
          publication_year: new Date().getFullYear(),
          edition: '1st',
          category: 'Textbook',
          status: 'published',
          uploaded_by: 'Administrator',
        });
        flashSuccess(`"${effectiveTitle}" published with PDF cover page.`);
      }

      await loadData();
      closeBookModal();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to save book.");
    } finally {
      setIsSavingBook(false);
    }
  };

  const handleDeleteBook = (bk: Book) => {
    setDeleteTarget({
      type: 'book',
      id: bk.id,
      title: `Delete Book "${bk.title}"`,
      description: `Are you sure you want to permanently delete "${bk.title}"${bk.author ? ` by ${bk.author}` : ''}? This document will be removed from the catalog.`,
    });
  };

  // --- BATCH BOOKS: multi-upload ---

  const openBatchBookModal = () => {
    setBatchBookDeptId(departments[0]?.id || "");
    setBatchBookItems([]);
    setBatchBookInputKey((k) => k + 1);
    setIsBatchAddingBooks(true);
  };

  const closeBatchBookModal = () => {
    if (batchBookAbortRef.current) {
      batchBookAbortRef.current.abort();
      batchBookAbortRef.current = null;
    }
    setIsProcessingBatchBooks(false);
    setBatchBookProgress(null);
    setIsBatchAddingBooks(false);
    setBatchBookItems([]);
    setBatchBookInputKey((k) => k + 1);
  };

  const cancelBatchBookUpload = () => {
    if (batchBookAbortRef.current) {
      batchBookAbortRef.current.abort();
      batchBookAbortRef.current = null;
    }
    setIsProcessingBatchBooks(false);
    setBatchBookProgress(null);
    setActionError("Bulk upload canceled by administrator.");
  };

  const handleBatchBookFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const items = Array.from(files).map((f) => ({
      file: f,
      title: f.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " "),
      author: "",
      abstract: "",
      status: 'pending' as const,
    }));
    setBatchBookItems((prev) => [...prev, ...items]);
  };

  const handleBatchBookDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingBookBatch(false);
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;
    const items = Array.from(files).map((f) => ({
      file: f,
      title: f.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " "),
      author: "",
      abstract: "",
      status: 'pending' as const,
    }));
    setBatchBookItems((prev) => [...prev, ...items]);
  };

  const handleProcessBatchBooks = async () => {
    if (batchBookItems.length === 0) return;
    setIsProcessingBatchBooks(true);
    setActionError(null);
    const targetDeptId = batchBookDeptId || departments[0]?.id || '';

    const controller = new AbortController();
    batchBookAbortRef.current = controller;

    const totalCount = batchBookItems.length;
    let successfulCount = 0;
    const errors: string[] = [];

    setBatchBookProgress({
      percent: 0,
      loadedBytes: 0,
      totalBytes: totalCount,
      phase: `Preparing ${totalCount} documents for processing...`,
      completedCount: 0,
      totalCount,
    });

    for (let i = 0; i < totalCount; i++) {
      if (controller.signal.aborted) {
        break;
      }

      const itemInfo = batchBookItems[i];

      // Mark current item as uploading
      setBatchBookItems((prev) =>
        prev.map((it, idx) => (idx === i ? { ...it, status: "uploading" as const } : it))
      );

      setBatchBookProgress({
        percent: Math.round((i / totalCount) * 100),
        loadedBytes: i,
        totalBytes: totalCount,
        phase: `Uploading & cataloging "${itemInfo.file.name}" (${i + 1}/${totalCount})...`,
        completedCount: successfulCount,
        totalCount,
      });

      try {
        // Step 1: Upload document to storage and extract text/metadata
        const docResult = await uploadLibraryDocument(itemInfo.file, {
          signal: controller.signal,
          onProgress: (info) => {
            const itemPercent = (i / totalCount) * 100 + (info.percent / totalCount);
            setBatchBookProgress((prev) =>
              prev
                ? {
                    ...prev,
                    percent: Math.min(Math.round(itemPercent), 99),
                    phase:
                      info.percent >= 98
                        ? `Standardizing PDF & extracting metadata (${i + 1}/${totalCount})...`
                        : `Uploading "${itemInfo.file.name}" (${info.percent}%)...`,
                  }
                : null
            );
          },
        });

        // Step 2: Extract PDF Cover Thumbnail
        let batchCoverUrl: string | null = null;
        if (itemInfo.file && (itemInfo.file.type === "application/pdf" || itemInfo.file.name.toLowerCase().endsWith(".pdf"))) {
          try {
            const thumb = await generatePdfThumbnailFromFile(itemInfo.file, 600);
            const uploadedCover = await uploadGeneratedPdfThumbnail(thumb.file);
            if (uploadedCover) batchCoverUrl = uploadedCover;
          } catch (thumbErr) {
            console.warn("Could not generate batch PDF thumbnail:", thumbErr);
          }
        }

        // Step 3: Compute fields
        const title = itemInfo.title.trim() || docResult.suggested_title || itemInfo.file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
        const author = itemInfo.author.trim() || docResult.suggested_author || null;
        const abstract = itemInfo.abstract.trim() || docResult.abstract || "Academic research publication archived in the AFIT Institutional Repository.";

        // Step 4: Create Database Record immediately
        await createAdminBook({
          department_id: targetDeptId,
          title,
          author,
          description: abstract,
          file_path: docResult.url,
          file_size: docResult.file_size,
          cover_image: batchCoverUrl || null,
          isbn: null,
          publisher: docResult.suggested_publisher || 'AFIT Academic Press',
          publication_year: docResult.suggested_year ? parseInt(docResult.suggested_year, 10) || new Date().getFullYear() : new Date().getFullYear(),
          edition: '1st',
          category: 'Textbook',
          status: 'published',
          uploaded_by: 'Administrator',
        });

        successfulCount++;
        setBatchBookItems((prev) =>
          prev.map((it, idx) => (idx === i ? { ...it, status: "done" as const } : it))
        );
      } catch (itemErr: unknown) {
        if (controller.signal.aborted || (itemErr as { name?: string })?.name === "AbortError") {
          console.log("Batch book upload aborted by user.");
          break;
        }
        const msg = itemErr instanceof Error ? itemErr.message : "Processing failed";
        console.error(`Batch book error for ${itemInfo.file.name}:`, itemErr);
        errors.push(`"${itemInfo.file.name}": ${msg}`);
        setBatchBookItems((prev) =>
          prev.map((it, idx) => (idx === i ? { ...it, status: "error" as const, errorMessage: msg } : it))
        );
      }
    }

    await loadData();

    if (controller.signal.aborted) {
      setActionError("Batch upload canceled by administrator.");
    } else if (errors.length === 0 && successfulCount > 0) {
      flashSuccess(`Document uploaded successfully! Published all ${successfulCount} books with PDF cover pages.`);
      closeBatchBookModal();
    } else if (successfulCount > 0) {
      flashSuccess(`Published ${successfulCount} books. ${errors.length} file(s) encountered issues: ${errors.join("; ")}`);
    } else {
      setActionError(`Bulk upload failed: ${errors.join("; ")}`);
    }

    setIsProcessingBatchBooks(false);
    setBatchBookProgress(null);
    batchBookAbortRef.current = null;
  };

  // --- JOURNALS: create + edit share one form/modal ---

  const openCreateJournal = () => {
    setEditingJournal(null);
    setNewJournalTitle("");
    setNewJournalDeptId(departments[0]?.id || "");
    setNewJournalDesc("");
    setNewJournalFile(null);
    setNewJournalThumbnailPreview(null);
    setNewJournalThumbnailFile(null);
    setIsGeneratingJournalThumbnail(false);
    setJournalFileInputKey((k) => k + 1);
    setIsAddingJournal(true);
  };

  const openEditJournal = (jr: Journal) => {
    setEditingJournal(jr);
    setNewJournalTitle(jr.title);
    setNewJournalDeptId(jr.department_id || departments[0]?.id || "");
    setNewJournalDesc(jr.description || "");
    setNewJournalFile(null);
    setNewJournalThumbnailPreview(jr.cover_image || null);
    setNewJournalThumbnailFile(null);
    setIsGeneratingJournalThumbnail(false);
    setJournalFileInputKey((k) => k + 1);
    setIsAddingJournal(true);
  };

  const closeJournalModal = () => {
    if (singleJournalAbortRef.current) {
      singleJournalAbortRef.current.abort();
      singleJournalAbortRef.current = null;
    }
    setSingleJournalProgress(null);
    singleJournalUploadedDocRef.current = null;
    setIsAddingJournal(false);
    setEditingJournal(null);
    setNewJournalTitle("");
    setNewJournalDesc("");
    setNewJournalFile(null);
    setNewJournalThumbnailPreview(null);
    setNewJournalThumbnailFile(null);
    setIsGeneratingJournalThumbnail(false);
    setJournalFileInputKey((k) => k + 1);
  };

  const cancelSingleJournalUpload = () => {
    if (singleJournalAbortRef.current) {
      singleJournalAbortRef.current.abort();
      singleJournalAbortRef.current = null;
    }
    setSingleJournalProgress(null);
    singleJournalUploadedDocRef.current = null;
    setNewJournalFile(null);
    setNewJournalThumbnailPreview(null);
    setNewJournalThumbnailFile(null);
    setJournalFileInputKey((k) => k + 1);
    flashSuccess("Journal upload canceled.");
  };

  const handleJournalFileChange = async (file: File | null) => {
    if (singleJournalAbortRef.current) {
      singleJournalAbortRef.current.abort();
      singleJournalAbortRef.current = null;
    }
    setSingleJournalProgress(null);
    singleJournalUploadedDocRef.current = null;
    setNewJournalFile(file);
    setNewJournalThumbnailPreview(null);
    setNewJournalThumbnailFile(null);

    if (!file) return;

    let titleToUse = newJournalTitle.trim();
    if (!titleToUse) {
      titleToUse = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
      setNewJournalTitle(titleToUse);
    }

    // 1. Automatic Cover Thumbnail Generation from Page 1
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (isPdf) {
      setIsGeneratingJournalThumbnail(true);
      generatePdfThumbnailFromFile(file, 600)
        .then((thumb) => {
          setNewJournalThumbnailPreview(thumb.dataUrl);
          setNewJournalThumbnailFile(thumb.file);
        })
        .catch((err) => {
          console.warn("Could not generate journal PDF thumbnail:", err);
        })
        .finally(() => {
          setIsGeneratingJournalThumbnail(false);
        });
    } else if (file.type.startsWith("image/")) {
      const previewUrl = URL.createObjectURL(file);
      setNewJournalThumbnailPreview(previewUrl);
      setNewJournalThumbnailFile(file);
    }

    // 2. Upload file with progress & auto abstract extraction
    const controller = new AbortController();
    singleJournalAbortRef.current = controller;
    setIsGeneratingJournalAbstract(true);

    setSingleJournalProgress({
      percent: 0,
      loadedBytes: 0,
      totalBytes: file.size,
      stage: "Uploading journal file...",
    });

    try {
      const docMeta = await uploadLibraryDocument(file, {
        signal: controller.signal,
        onProgress: (info) => {
          setSingleJournalProgress({
            percent: info.percent,
            loadedBytes: info.loadedBytes,
            totalBytes: info.totalBytes || file.size,
            stage: info.percent >= 98 ? "Extracting metadata & converting to PDF..." : "Uploading journal file...",
          });
        },
      });

      singleJournalUploadedDocRef.current = {
        url: docMeta.url,
        file_size: docMeta.file_size,
        suggested_title: docMeta.suggested_title,
      };

      setSingleJournalProgress({
        percent: 100,
        loadedBytes: file.size,
        totalBytes: file.size,
        stage: "Journal upload ready!",
      });
      flashSuccess("Document uploaded successfully!");

      if (docMeta.suggested_title && !newJournalTitle.trim()) {
        setNewJournalTitle(docMeta.suggested_title);
      }
      if (docMeta.abstract && !newJournalDesc.trim()) {
        setNewJournalDesc(docMeta.abstract);
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "AbortError") {
        console.log("Journal upload canceled.");
        return;
      }
      console.warn("Journal auto-upload fallback:", err);
      const deptObj = departments.find((d) => d.id === newJournalDeptId);
      generateAdminAbstract({
        title: titleToUse || "Journal Research Paper",
        department: deptObj?.name,
        type: "journal",
      })
        .then((abstract) => {
          setNewJournalDesc((prev) => (prev.trim() ? prev : abstract));
        })
        .catch((e) => console.warn("Fallback abstract failed:", e));
    } finally {
      setIsGeneratingJournalAbstract(false);
    }
  };

  const handleGenerateJournalAbstract = async () => {
    setIsGeneratingJournalAbstract(true);
    setActionError(null);
    try {
      const deptObj = departments.find((d) => d.id === newJournalDeptId);
      const titleToUse = newJournalTitle.trim() || newJournalFile?.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ") || "Journal Research Paper";
      const abstract = await generateAdminAbstract({
        title: titleToUse,
        department: deptObj?.name,
        type: "journal",
      });
      setNewJournalDesc(abstract);
      flashSuccess("Abstract generated with AI!");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to generate abstract.");
    } finally {
      setIsGeneratingJournalAbstract(false);
    }
  };

  const handleRegenerateJournalMetadata = async (journalId: string) => {
    setIsRegeneratingJournalMeta(true);
    setActionError(null);
    try {
      const result = await regenerateAdminMetadata({
        document_id: journalId,
        type: "journal",
        auto_save: false,
      });
      if (result.metadata) {
        if (result.metadata.title) setNewJournalTitle(result.metadata.title);
        if (result.metadata.abstract) setNewJournalDesc(result.metadata.abstract);
        flashSuccess(`Metadata re-extracted! Title: "${result.metadata.title}"`);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to re-extract document metadata.");
    } finally {
      setIsRegeneratingJournalMeta(false);
    }
  };

  const handleSaveJournal = async (e: React.FormEvent) => {
    e.preventDefault();

    // Title is optional - defaults to file name if not provided
    let effectiveTitle = newJournalTitle.trim();
    if (!effectiveTitle && newJournalFile) {
      effectiveTitle = newJournalFile.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
    }
    if (!effectiveTitle) {
      effectiveTitle = editingJournal?.title || "Untitled Research Paper";
    }

    setIsSavingJournal(true);
    setActionError(null);

    try {
      let fileFields: { file_path: string | null; file_size: string | null } | undefined;
      let finalCoverImage = editingJournal?.cover_image || null;

      // If a new thumbnail was generated
      if (newJournalThumbnailFile) {
        try {
          finalCoverImage = await uploadGeneratedPdfThumbnail(newJournalThumbnailFile);
        } catch (err) {
          console.warn("Failed to upload generated thumbnail, checking preview:", err);
          if (newJournalThumbnailPreview && !newJournalThumbnailPreview.startsWith("blob:")) {
            finalCoverImage = newJournalThumbnailPreview;
          }
        }
      }

      if (newJournalFile) {
        let uploaded = singleJournalUploadedDocRef.current;
        if (!uploaded) {
          const controller = new AbortController();
          singleJournalAbortRef.current = controller;
          setSingleJournalProgress({
            percent: 0,
            loadedBytes: 0,
            totalBytes: newJournalFile.size,
            stage: "Uploading journal file...",
          });

          const res = await uploadLibraryDocument(newJournalFile, {
            signal: controller.signal,
            onProgress: (info) => {
              setSingleJournalProgress({
                percent: info.percent,
                loadedBytes: info.loadedBytes,
                totalBytes: info.totalBytes || newJournalFile.size,
                stage: info.percent >= 98 ? "Standardizing PDF..." : "Uploading journal file...",
              });
            },
          });
          uploaded = { url: res.url, file_size: res.file_size, suggested_title: res.suggested_title };
          singleJournalUploadedDocRef.current = uploaded;
        }

        fileFields = { file_path: uploaded.url, file_size: uploaded.file_size };
        if (!newJournalTitle.trim() && uploaded.suggested_title) {
          effectiveTitle = uploaded.suggested_title;
        }
      } else if (!editingJournal) {
        fileFields = {
          file_path: null,
          file_size: null,
        };
      }

      const basePayload: Partial<Journal> = {
        department_id: newJournalDeptId || departments[0]?.id || '',
        title: effectiveTitle,
        description: newJournalDesc.trim() || null,
        ...(finalCoverImage ? { cover_image: finalCoverImage } : {}),
        ...(fileFields || {}),
      };

      if (editingJournal) {
        await updateAdminJournal(editingJournal.id, basePayload);
        flashSuccess(`"${effectiveTitle}" updated.`);
      } else {
        await createAdminJournal({
          ...basePayload,
          cover_image: finalCoverImage || null,
          publisher: 'AFIT Research',
          issn: '2800-1111',
          volume: 'Vol. 6',
          issue: 'Issue 1',
          publication_date: new Date().toISOString().split('T')[0],
          category: 'Journal',
          status: 'published',
          uploaded_by: 'Administrator',
        });
        flashSuccess(`"${effectiveTitle}" published with PDF cover page.`);
      }

      await loadData();
      closeJournalModal();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to save journal.");
    } finally {
      setIsSavingJournal(false);
    }
  };

  const handleDeleteJournal = (jr: Journal) => {
    setDeleteTarget({
      type: 'journal',
      id: jr.id,
      title: `Delete Journal "${jr.title}"`,
      description: `Are you sure you want to permanently delete "${jr.title}" (${jr.publisher || 'AFIT Press'})? This research publication will be removed from the catalog.`,
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeletingTarget(true);
    setActionError(null);
    try {
      if (deleteTarget.type === 'department') {
        await deleteAdminDepartment(deleteTarget.id);
        setDepartments((prev) => prev.filter((d) => d.id !== deleteTarget.id));
        if (selectedDepartmentId === deleteTarget.id) {
          setSelectedDepartmentId(null);
        }
        flashSuccess(`Department deleted successfully.`);
      } else if (deleteTarget.type === 'book') {
        await deleteAdminBook(deleteTarget.id);
        setBooks((prev) => prev.filter((b) => b.id !== deleteTarget.id));
        flashSuccess(`Book "${deleteTarget.title}" deleted successfully.`);
      } else if (deleteTarget.type === 'journal') {
        await deleteAdminJournal(deleteTarget.id);
        setJournals((prev) => prev.filter((j) => j.id !== deleteTarget.id));
        flashSuccess(`Journal deleted successfully.`);
      }
      await loadData();
      setDeleteTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : `Failed to delete ${deleteTarget.type}.`);
    } finally {
      setIsDeletingTarget(false);
    }
  };

  // --- BATCH JOURNALS: multi-upload ---

  const openBatchJournalModal = () => {
    setBatchJournalDeptId(departments[0]?.id || "");
    setBatchJournalItems([]);
    setBatchJournalInputKey((k) => k + 1);
    setIsBatchAddingJournals(true);
  };

  const closeBatchJournalModal = () => {
    if (batchJournalAbortRef.current) {
      batchJournalAbortRef.current.abort();
      batchJournalAbortRef.current = null;
    }
    setIsProcessingBatchJournals(false);
    setBatchJournalProgress(null);
    setIsBatchAddingJournals(false);
    setBatchJournalItems([]);
    setBatchJournalInputKey((k) => k + 1);
  };

  const cancelBatchJournalUpload = () => {
    if (batchJournalAbortRef.current) {
      batchJournalAbortRef.current.abort();
      batchJournalAbortRef.current = null;
    }
    setIsProcessingBatchJournals(false);
    setBatchJournalProgress(null);
    setActionError("Bulk journal upload canceled by administrator.");
  };

  const handleBatchJournalFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const items = Array.from(files).map((f) => ({
      file: f,
      title: f.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " "),
      publisher: "AFIT Research",
      abstract: "",
      status: 'pending' as const,
    }));
    setBatchJournalItems((prev) => [...prev, ...items]);
  };

  const handleBatchJournalDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingJournalBatch(false);
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;
    const items = Array.from(files).map((f) => ({
      file: f,
      title: f.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " "),
      publisher: "AFIT Research",
      abstract: "",
      status: 'pending' as const,
    }));
    setBatchJournalItems((prev) => [...prev, ...items]);
  };

  const handleProcessBatchJournals = async () => {
    if (batchJournalItems.length === 0) return;
    setIsProcessingBatchJournals(true);
    setActionError(null);
    const targetDeptId = batchJournalDeptId || departments[0]?.id || '';

    const controller = new AbortController();
    batchJournalAbortRef.current = controller;

    const totalCount = batchJournalItems.length;
    let successfulCount = 0;
    const errors: string[] = [];

    setBatchJournalProgress({
      percent: 0,
      loadedBytes: 0,
      totalBytes: totalCount,
      phase: `Preparing ${totalCount} journal files for processing...`,
      completedCount: 0,
      totalCount,
    });

    for (let i = 0; i < totalCount; i++) {
      if (controller.signal.aborted) {
        break;
      }

      const itemInfo = batchJournalItems[i];

      // Mark current item as uploading
      setBatchJournalItems((prev) =>
        prev.map((it, idx) => (idx === i ? { ...it, status: "uploading" as const } : it))
      );

      setBatchJournalProgress({
        percent: Math.round((i / totalCount) * 100),
        loadedBytes: i,
        totalBytes: totalCount,
        phase: `Uploading & cataloging "${itemInfo.file.name}" (${i + 1}/${totalCount})...`,
        completedCount: successfulCount,
        totalCount,
      });

      try {
        // Step 1: Upload document to storage and extract metadata
        const docResult = await uploadLibraryDocument(itemInfo.file, {
          signal: controller.signal,
          onProgress: (info) => {
            const itemPercent = (i / totalCount) * 100 + (info.percent / totalCount);
            setBatchJournalProgress((prev) =>
              prev
                ? {
                    ...prev,
                    percent: Math.min(Math.round(itemPercent), 99),
                    phase:
                      info.percent >= 98
                        ? `Standardizing PDF & extracting metadata (${i + 1}/${totalCount})...`
                        : `Uploading "${itemInfo.file.name}" (${info.percent}%)...`,
                  }
                : null
            );
          },
        });

        // Step 2: Extract PDF Cover Thumbnail
        let batchCoverUrl: string | null = null;
        if (itemInfo.file && (itemInfo.file.type === "application/pdf" || itemInfo.file.name.toLowerCase().endsWith(".pdf"))) {
          try {
            const thumb = await generatePdfThumbnailFromFile(itemInfo.file, 600);
            const uploadedCover = await uploadGeneratedPdfThumbnail(thumb.file);
            if (uploadedCover) batchCoverUrl = uploadedCover;
          } catch (err) {
            console.warn("Could not extract batch journal PDF cover page:", err);
          }
        }

        // Step 3: Compute fields
        const title = itemInfo.title.trim() || docResult.suggested_title || itemInfo.file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
        const abstract = itemInfo.abstract.trim() || docResult.abstract || "Peer-reviewed research paper cataloged in AFIT Periodicals.";

        // Step 4: Create Database Record immediately
        await createAdminJournal({
          department_id: targetDeptId,
          title,
          description: abstract,
          file_path: docResult.url,
          file_size: docResult.file_size,
          cover_image: batchCoverUrl || null,
          publisher: itemInfo.publisher.trim() || docResult.suggested_publisher || 'AFIT Research',
          issn: '2800-1111',
          volume: 'Vol. 6',
          issue: 'Issue 1',
          publication_date: docResult.suggested_year ? `${docResult.suggested_year}-01-01` : new Date().toISOString().split('T')[0],
          category: 'Journal',
          status: 'published',
          uploaded_by: 'Administrator',
        });

        successfulCount++;
        setBatchJournalItems((prev) =>
          prev.map((it, idx) => (idx === i ? { ...it, status: "done" as const } : it))
        );
      } catch (itemErr: unknown) {
        if (controller.signal.aborted || (itemErr as { name?: string })?.name === "AbortError") {
          console.log("Batch journal upload aborted by user.");
          break;
        }
        const msg = itemErr instanceof Error ? itemErr.message : "Creation failed";
        console.error(`Batch journal error for ${itemInfo.file.name}:`, itemErr);
        errors.push(`"${itemInfo.file.name}": ${msg}`);
        setBatchJournalItems((prev) =>
          prev.map((it, idx) => (idx === i ? { ...it, status: "error" as const, errorMessage: msg } : it))
        );
      }
    }

    await loadData();

    if (controller.signal.aborted) {
      setActionError("Bulk journal upload canceled by administrator.");
    } else if (errors.length === 0 && successfulCount > 0) {
      flashSuccess(`Document uploaded successfully! Published all ${successfulCount} journal papers as standardized PDFs.`);
      closeBatchJournalModal();
    } else if (successfulCount > 0) {
      flashSuccess(`Published ${successfulCount} journals. ${errors.length} file(s) encountered issues: ${errors.join("; ")}`);
    } else {
      setActionError(`Bulk upload failed: ${errors.join("; ")}`);
    }

    setIsProcessingBatchJournals(false);
    setBatchJournalProgress(null);
    batchJournalAbortRef.current = null;
  };

  if (isCheckingSession) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 aria-hidden="true" className="size-8 animate-spin text-primary" />
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
            Verifying administrative security session...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <section className="mx-auto max-w-md px-4 py-24">
        <div className="rounded-3xl border border-border bg-card p-8 shadow-xl">
          <div className="text-center mb-6">
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground mb-4 shadow-sm">
              <Shield aria-hidden="true" className="size-7" />
            </div>
            <h1 className="text-2xl font-bold font-serif text-foreground">Admin Portal Access</h1>
            <p className="mt-2 text-xs text-muted-foreground uppercase tracking-wider">
              Enter administrator password to continue
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                Administrator Password
              </label>
              <div className="relative">
                <input
                  id="admin-password-input"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  placeholder="Enter administrator password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full rounded-xl border border-border bg-muted/40 pl-4 pr-11 py-3 text-sm text-foreground focus:ring-2 focus:ring-primary outline-hidden"
                />
                <button
                  id="toggle-admin-password-visibility-btn"
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground focus:outline-hidden focus:text-foreground transition-colors cursor-pointer"
                  aria-label={showPassword ? "Hide administrator password" : "Show administrator password"}
                  title={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff aria-hidden="true" className="size-4.5" />
                  ) : (
                    <Eye aria-hidden="true" className="size-4.5" />
                  )}
                </button>
              </div>
              {authErrorMessage && (
                <div className="mt-3 rounded-xl bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive font-medium flex items-center gap-2">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{authErrorMessage}</span>
                </div>
              )}
            </div>
            <Button type="submit" disabled={isSubmittingAuth} className="w-full py-3 font-semibold gap-2">
              {isSubmittingAuth ? (
                <>
                  <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                  <span>Verifying Credentials...</span>
                </>
              ) : (
                <span>Authenticate & Enter CMS</span>
              )}
            </Button>
          </form>
          <div className="mt-6 text-center text-xs text-muted-foreground">
            <p>Authorized AFIT administrative personnel only. All access attempts are logged and monitored.</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Slide-out Sidebar Drawer from the Right */}
      {isSidebarOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-xs animate-in fade-in duration-300"
            onClick={() => setIsSidebarOpen(false)}
          />

          {/* Sidebar Drawer Panel */}
          <div className="absolute inset-y-0 right-0 max-w-full flex pl-10">
            <div className="w-screen max-w-sm bg-background border-l border-border shadow-2xl flex flex-col justify-between p-6 overflow-y-auto animate-in slide-in-from-right duration-300">
              
              {/* Top Header & Close Button */}
              <div>
                <div className="flex items-center justify-between pb-5 border-b border-border">
                  <div className="flex items-center gap-3">
                    <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-2xs">
                      <Shield className="size-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold font-serif text-foreground">CMS Control Center</h3>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-600 border border-emerald-500/25 mt-0.5">
                        <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" /> CMS Session Active
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsSidebarOpen(false)}
                    className="p-2 rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                    aria-label="Close sidebar"
                  >
                    <X className="size-5" />
                  </button>
                </div>

                {/* Navigation Buttons Section */}
                <div className="py-6 space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-1 mb-2">
                    Modules & Catalogs
                  </p>
                  <button
                    type="button"
                    onClick={() => { setActiveTab('departments'); setSelectedDepartmentId(null); setIsSidebarOpen(false); }}
                    className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                      activeTab === 'departments'
                        ? 'bg-primary text-primary-foreground shadow-2xs'
                        : 'text-foreground hover:bg-muted/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <BookOpen className="size-4" />
                      <span>Departments & Library</span>
                    </div>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full font-mono ${activeTab === 'departments' ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                      {departments.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setActiveTab('overview'); setIsSidebarOpen(false); }}
                    className={`w-full flex items-center gap-2.5 px-3.5 py-3 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                      activeTab === 'overview'
                        ? 'bg-primary text-primary-foreground shadow-2xs'
                        : 'text-foreground hover:bg-muted/60'
                    }`}
                  >
                    <LayoutDashboard className="size-4" />
                    <span>Dashboard Overview</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setActiveTab('carousel'); setIsSidebarOpen(false); }}
                    className={`w-full flex items-center gap-2.5 px-3.5 py-3 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                      activeTab === 'carousel'
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-foreground hover:bg-muted/60'
                    }`}
                  >
                    <Layers className="size-4" />
                    <span>Spotlight Carousel</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setActiveTab('stats'); setIsSidebarOpen(false); }}
                    className={`w-full flex items-center gap-2.5 px-3.5 py-3 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                      activeTab === 'stats'
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-foreground hover:bg-muted/60'
                    }`}
                  >
                    <BarChart3 className="size-4" />
                    <span>Institutional Statistics</span>
                  </button>
                </div>
              </div>

              {/* Bottom Actions & Utilities (Dark Mode Toggle, Sync, Logout & Lock) */}
              <div className="pt-6 border-t border-border/60 space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-1 mb-2">
                  Database & Session
                </p>

                <button
                  type="button"
                  onClick={() => setIsDarkMode(!isDarkMode)}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border border-border bg-muted/40 text-foreground hover:bg-muted transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    {isDarkMode ? <Sun className="size-4 text-amber-400" /> : <Moon className="size-4 text-slate-700 dark:text-slate-300" />}
                    <span>{isDarkMode ? "Light Mode" : "Dark Mode"}</span>
                  </div>
                  <span className="text-[10px] font-mono uppercase text-muted-foreground">{isDarkMode ? "Dark" : "Light"}</span>
                </button>
                
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => { handleReconcileBucket(false); setIsSidebarOpen(false); }}
                  disabled={isReconciling}
                  className="w-full justify-start gap-2 text-xs border-primary/30 text-primary hover:bg-primary/10 cursor-pointer"
                  title="Scan Supabase library-documents bucket and import unlinked documents"
                >
                  <RefreshCw aria-hidden="true" className={`size-3.5 ${isReconciling ? 'animate-spin' : ''}`} />
                  <span>{isReconciling ? 'Syncing Storage...' : 'Sync Bucket Files'}</span>
                </Button>

                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => { handleLogout(); setIsSidebarOpen(false); }}
                  className="w-full justify-start gap-2 text-xs cursor-pointer"
                >
                  <LogOut aria-hidden="true" className="size-3.5" />
                  <span>Log Out & Lock</span>
                </Button>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* MAIN CONTENT AREA */}
      <div className="w-full space-y-6">

      {/* SHARED ACTION FEEDBACK BANNER */}
      {actionError && (
        <div className="mb-6 rounded-xl bg-destructive/10 border border-destructive/20 p-4 text-sm text-destructive font-medium flex items-center gap-2">
          <AlertCircle className="size-5 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}
      {actionSuccess && (
        <div className="mb-6 rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-4 text-sm text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="size-5 text-emerald-600 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* CAROUSEL TAB */}
      {activeTab === 'carousel' && (
        <CarouselManager />
      )}

      {/* INSTITUTIONAL STATISTICS TAB */}
      {activeTab === 'stats' && (
        <div className="space-y-6 max-w-2xl">
          <div className="rounded-2xl border border-border bg-card p-8 shadow-sm">
            <h2 className="text-xl font-bold font-serif text-foreground mb-2">Institutional Statistics Manager</h2>
            <p className="text-sm text-muted-foreground mb-6">
              Update the key metrics displayed on the AFIT eLibrary home page hero area. These now save to the server and are visible to every visitor, not just this browser.
            </p>

            {statsSuccess && (
              <div className="mb-6 rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-4 text-sm text-emerald-700 flex items-center gap-2">
                <CheckCircle2 className="size-5 text-emerald-600 shrink-0" />
                <span>Institutional statistics saved and live on the homepage.</span>
              </div>
            )}

            <form onSubmit={handleSaveStats} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Total Enrolled Students</label>
                <input
                  type="text"
                  value={statsConfig.totalStudents}
                  onChange={(e) => setStatsConfig({ ...statsConfig, totalStudents: e.target.value })}
                  className="w-full rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-foreground focus:ring-2 focus:ring-primary"
                  placeholder="e.g. 12,500+"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Academic Library Resources</label>
                <input
                  type="text"
                  value={statsConfig.academicResources}
                  onChange={(e) => setStatsConfig({ ...statsConfig, academicResources: e.target.value })}
                  className="w-full rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-foreground focus:ring-2 focus:ring-primary"
                  placeholder="e.g. 45,000+"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Active Academic Departments</label>
                <input
                  type="text"
                  value={statsConfig.activeDepartments}
                  onChange={(e) => setStatsConfig({ ...statsConfig, activeDepartments: e.target.value })}
                  className="w-full rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-foreground focus:ring-2 focus:ring-primary"
                  placeholder="e.g. 18+"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Research Index Score</label>
                <input
                  type="text"
                  value={statsConfig.researchCitations}
                  onChange={(e) => setStatsConfig({ ...statsConfig, researchCitations: e.target.value })}
                  className="w-full rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-foreground focus:ring-2 focus:ring-primary"
                  placeholder="e.g. 98%"
                />
              </div>

              <div className="pt-4">
                <Button type="submit" size="lg" className="w-full" disabled={isSavingStats}>
                  {isSavingStats ? "Saving..." : "Save Institutional Statistics"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="space-y-8">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Departments</p>
                <Layers aria-hidden="true" className="size-5 text-primary" />
              </div>
              <p className="mt-4 text-3xl font-extrabold font-serif text-foreground">{departments.length}</p>
              <p className="mt-1 text-xs text-muted-foreground">Active academic units</p>
            </div>

            <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Books</p>
                <BookOpen aria-hidden="true" className="size-5 text-primary" />
              </div>
              <p className="mt-4 text-3xl font-extrabold font-serif text-foreground">{books.length}</p>
              <p className="mt-1 text-xs text-muted-foreground">Textbooks & monographs</p>
            </div>

            <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Journals</p>
                <Newspaper aria-hidden="true" className="size-5 text-primary" />
              </div>
              <p className="mt-4 text-3xl font-extrabold font-serif text-foreground">{journals.length}</p>
              <p className="mt-1 text-xs text-muted-foreground">Peer-reviewed papers</p>
            </div>

            <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">System Status</p>
                <CheckCircle2 aria-hidden="true" className="size-5 text-emerald-600" />
              </div>
              <p className="mt-4 text-3xl font-extrabold font-serif text-emerald-600">Online</p>
              <p className="mt-1 text-xs text-muted-foreground">PostgreSQL / Supabase synced</p>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-8">
            <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <h2 className="text-lg font-bold font-serif text-foreground mb-4">Quick Actions</h2>
              <div className="grid gap-3">
                <Button variant="outline" className="justify-start gap-2 border-primary/30 text-primary hover:bg-primary/10" onClick={() => handleReconcileBucket(false)} disabled={isReconciling}>
                  <RefreshCw aria-hidden="true" className={`size-4 ${isReconciling ? 'animate-spin' : ''}`} />
                  <span>{isReconciling ? "Synchronizing Storage Bucket..." : "Sync & Restore Unlinked Bucket Files"}</span>
                </Button>
                <Button variant="outline" className="justify-start gap-2 border-primary/30 text-primary hover:bg-primary/10" onClick={() => handleReconcileBucket(true)} disabled={isReconciling}>
                  <Sparkles aria-hidden="true" className={`size-4 ${isReconciling ? 'animate-spin' : ''} text-primary`} />
                  <span>{isReconciling ? "Re-analyzing & Regenerating Titles..." : "AI Re-Extract & Clean All Document Titles"}</span>
                </Button>
                <Button className="justify-start gap-2" onClick={() => setActiveTab('carousel')}>
                  <Layers aria-hidden="true" className="size-4" /> Manage Homepage Spotlight Carousel
                </Button>
                <Button variant="secondary" className="justify-start gap-2" onClick={() => { setActiveTab('departments'); openCreateDept(); }}>
                  <Plus aria-hidden="true" className="size-4" /> Create New Department
                </Button>
                <Button variant="secondary" className="justify-start gap-2" onClick={() => { setActiveTab('departments'); setSelectedDepartmentId(null); }}>
                  <BookOpen aria-hidden="true" className="size-4" /> Browse Department Repositories & Resources
                </Button>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <h2 className="text-lg font-bold font-serif text-foreground mb-4">Repository Guidelines</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                All resources uploaded through the admin CMS are instantly bound to their respective department records. Ensure correct metadata (ISBN, publisher, author) is entered before publishing.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* DEPARTMENTS & REPOSITORIES TAB */}
      {activeTab === 'departments' && (
        selectedDepartment ? (
          <DepartmentDetailView
            department={selectedDepartment}
            allDepartments={departments}
            books={books}
            journals={journals}
            onBack={() => setSelectedDepartmentId(null)}
            onRefresh={loadData}
            onSelectDepartment={(dept) => setSelectedDepartmentId(dept.id)}
            onDeleteDepartment={(dept) => handleDeleteDepartment(dept)}
            flashSuccess={flashSuccess}
            flashError={(msg) => {
              setActionError(msg);
              setTimeout(() => setActionError(null), 4000);
            }}
          />
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold font-serif text-foreground">
                  Academic Departments
                </h2>
                <p className="text-xs text-muted-foreground mt-1">
                  Select any department tile to customize its branding, or edit documents, textbooks, and research journals under that department.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs border-primary/30 text-primary hover:bg-primary/10"
                  onClick={() => loadData(true)}
                  disabled={isLoadingDepartments}
                  title="Refresh academic departments"
                >
                  <RefreshCw aria-hidden="true" className={`size-3.5 ${isLoadingDepartments ? "animate-spin text-primary" : ""}`} />
                  <span className="hidden sm:inline">{isLoadingDepartments ? "Refreshing..." : "Refresh"}</span>
                </Button>
                <Button className="gap-2" onClick={openCreateDept}>
                  <Plus aria-hidden="true" className="size-4" /> Add Department
                </Button>
              </div>
            </div>

            {/* Department Search & Filter Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card p-3 rounded-2xl border border-border shadow-2xs">
              <div className="relative flex-1 max-w-md">
                {isFiltering ? (
                  <Loader2 aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-primary animate-spin" />
                ) : (
                  <Search aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                )}
                <input
                  type="text"
                  placeholder="Search departments by name or slug..."
                  value={deptSearchQuery}
                  onChange={(e) => setDeptSearchQuery(e.target.value)}
                  className="w-full rounded-xl border border-border bg-muted/30 pl-10 pr-8 py-2 text-xs sm:text-sm text-foreground focus:ring-2 focus:ring-primary"
                />
                {deptSearchQuery && (
                  <button
                    onClick={() => setDeptSearchQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs"
                    aria-label="Clear department filter"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
              <div className="text-xs text-muted-foreground font-medium px-2">
                {isLoadingDepartments ? (
                  <span className="inline-flex items-center gap-1.5 text-primary">
                    <Loader2 className="size-3.5 animate-spin" /> Loading departments...
                  </span>
                ) : isFiltering ? (
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Loader2 className="size-3 animate-spin text-primary" /> Filtering catalog...
                  </span>
                ) : (
                  <>Showing {filteredDepartments.length} of {departments.length} departments (2 per row)</>
                )}
              </div>
            </div>

            {/* Add/Edit Dept Modal */}
            {isAddingDept && (
              <div className="rounded-2xl border border-primary/40 bg-card p-6 shadow-md mb-6 animate-in fade-in duration-200">
                <h3 className="text-base font-bold font-serif text-foreground mb-4">
                  {editingDept ? `Edit "${editingDept.name}"` : "Create New Department"}
                </h3>
                <form onSubmit={handleSaveDepartment} className="space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Department Name</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Mechatronics Engineering"
                        value={newDeptName}
                        onChange={e => setNewDeptName(e.target.value)}
                        className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Department Cover Image</label>
                      <div className="space-y-2">
                        <div className="flex items-center gap-3">
                          <label className="relative flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/30 px-4 py-2 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors">
                            <Upload className="size-3.5 text-primary" />
                            <span>{isUploadingDeptImage ? "Uploading..." : "Upload Any Image"}</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleDeptImageUpload}
                              disabled={isUploadingDeptImage}
                              className="sr-only"
                            />
                          </label>
                          {isUploadingDeptImage && <Loader2 className="size-4 animate-spin text-primary" />}
                          {newDeptImage && (
                            <div className="flex items-center gap-2">
                              <img
                                src={newDeptImage}
                                alt="Preview"
                                className="size-8 rounded-lg object-cover border border-border"
                                referrerPolicy="no-referrer"
                              />
                              <button
                                type="button"
                                onClick={() => setNewDeptImage("")}
                                className="text-muted-foreground hover:text-destructive text-xs"
                                title="Remove image"
                              >
                                <X className="size-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                        <input
                          type="text"
                          placeholder="Or enter image URL (https://...)"
                          value={newDeptImage}
                          onChange={e => setNewDeptImage(e.target.value)}
                          className="w-full rounded-xl border border-border bg-muted/40 px-3 py-1.5 text-xs text-foreground focus:ring-2 focus:ring-primary"
                        />
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Description</label>
                    <textarea
                      rows={2}
                      placeholder="Short summary of research collections..."
                      value={newDeptDesc}
                      onChange={e => setNewDeptDesc(e.target.value)}
                      className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div className="flex justify-end gap-3">
                    <Button type="button" variant="ghost" onClick={closeDeptModal}>Cancel</Button>
                    <Button type="submit" disabled={isSavingDept}>
                      {isSavingDept ? "Saving..." : editingDept ? "Save Changes" : "Save Department"}
                    </Button>
                  </div>
                </form>
              </div>
            )}

            {/* SKELETON LOADING STATE OR TILES */}
            {isLoadingDepartments ? (
              <DepartmentSkeletonGrid />
            ) : (
              <>
                {/* TILES: TWO DEPARTMENTS PER ROW (EVEN ON MOBILE) */}
                <div
                  className={`grid grid-cols-2 gap-3 sm:gap-6 transition-opacity duration-200 ${
                    isFiltering ? "opacity-60" : "opacity-100"
                  }`}
                >
                  {filteredDepartments.map((dept) => {
                    const accentColor = dept.color || "#1d4ed8";

                    return (
                      <div
                        key={dept.id}
                        onClick={() => setSelectedDepartmentId(dept.id)}
                        className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border/80 bg-card p-5 sm:p-7 shadow-2xs hover:shadow-xl hover:border-primary/60 transition-all duration-300 cursor-pointer text-left min-h-[130px] sm:min-h-[150px]"
                        style={{ borderTop: `4px solid ${accentColor}` }}
                      >
                        <div>
                          <h3 className="text-base sm:text-xl font-bold font-serif text-foreground group-hover:text-primary transition-colors leading-snug">
                            {dept.name}
                          </h3>
                        </div>
                        <div className="flex items-center justify-end pt-3 mt-3 border-t border-border/50 text-xs text-muted-foreground">
                          <span className="text-primary font-sans font-semibold group-hover:underline">Open →</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* EMPTY FILTER STATE - ONLY DISPLAYED WHEN SETTLED AND EMPTY */}
                {!isFiltering && filteredDepartments.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center animate-in fade-in duration-200">
                    <p className="text-sm font-medium text-foreground">No departments match your filter.</p>
                    <p className="text-xs text-muted-foreground mt-1">Try searching for a different name or add a new department.</p>
                    <Button variant="secondary" size="sm" className="mt-4 gap-2" onClick={() => setDeptSearchQuery("")}>
                      Reset Filter
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        )
      )}

      {/* BOOKS TAB */}
      {activeTab === 'books' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold font-serif text-foreground">Manage Books Collection</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Upload single books or bulk upload multiple documents in any format</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                className="gap-2 border-primary/30 text-primary hover:bg-primary/10"
                onClick={() => handleReconcileBucket(false)}
                disabled={isReconciling}
                title="Scan storage bucket for any unlinked files"
              >
                <RefreshCw aria-hidden="true" className={`size-4 ${isReconciling ? 'animate-spin' : ''}`} />
                <span>{isReconciling ? 'Syncing...' : 'Sync Bucket'}</span>
              </Button>
              <Button variant="outline" className="gap-2" onClick={openBatchBookModal}>
                <Files aria-hidden="true" className="size-4" /> Bulk Upload Books
              </Button>
              <Button className="gap-2" onClick={openCreateBook}>
                <Plus aria-hidden="true" className="size-4" /> Upload New Book
              </Button>
            </div>
          </div>

          {/* Bulk/Batch Books Modal */}
          {isBatchAddingBooks && (
            <div className="rounded-2xl border border-primary/40 bg-card p-6 shadow-md mb-6 space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div>
                  <h3 className="text-base font-bold font-serif text-foreground">Bulk Upload Multiple Books</h3>
                  <p className="text-xs text-muted-foreground">Select multiple files of any format. Each will be automatically converted to an academic PDF.</p>
                </div>
                <button
                  type="button"
                  onClick={closeBatchBookModal}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Assign Target Department</label>
                <select
                  value={batchBookDeptId}
                  onChange={e => setBatchBookDeptId(e.target.value)}
                  className="w-full sm:w-80 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-primary"
                >
                  {departments.map(d => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>

              {/* Drag and Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingBookBatch(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDraggingBookBatch(false);
                }}
                onDrop={handleBatchBookDrop}
                onClick={() => {
                  const input = document.getElementById("batch-book-file-input") as HTMLInputElement;
                  input?.click();
                }}
                className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all cursor-pointer ${
                  isDraggingBookBatch
                    ? "border-primary bg-primary/10 scale-[1.01]"
                    : "border-border/80 bg-muted/20 hover:border-primary/50 hover:bg-muted/40"
                }`}
              >
                <input
                  id="batch-book-file-input"
                  key={batchBookInputKey}
                  type="file"
                  multiple
                  accept="*/*"
                  onChange={handleBatchBookFilesSelected}
                  className="sr-only"
                />
                <div className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary mb-3">
                  <ArrowDownToLine className="size-7" />
                </div>
                <p className="text-base font-semibold text-foreground font-serif">
                  Drag & drop multiple book files here, or <span className="text-primary underline">browse file explorer</span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground max-w-md">
                  Accepts all file types (PDF, DOCX, TXT, EPUB, etc.) — Files are uploaded, converted to standard academic PDFs, and have metadata automatically extracted.
                </p>
              </div>

              {batchBookItems.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Selected Documents ({batchBookItems.length})
                  </h4>
                  <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                    {batchBookItems.map((item, idx) => (
                      <div key={idx} className="flex flex-col sm:flex-row items-start sm:items-center gap-3 rounded-xl border border-border bg-muted/20 p-3">
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          {item.status === 'uploading' && (
                            <Loader2 className="size-4 animate-spin text-primary shrink-0" />
                          )}
                          {item.status === 'done' && (
                            <CheckCircle2 className="size-4 text-emerald-500 shrink-0" />
                          )}
                          {item.status === 'error' && (
                            <AlertCircle className="size-4 text-destructive shrink-0" />
                          )}
                          {item.status === 'pending' && (
                            <FileText className="size-4 text-muted-foreground shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-foreground truncate">{item.file.name}</p>
                            <p className="text-2xs text-muted-foreground">
                              {(item.file.size / 1024).toFixed(0)} KB
                              {item.errorMessage && (
                                <span className="text-destructive ml-2 font-medium">({item.errorMessage})</span>
                              )}
                            </p>
                          </div>
                        </div>
                        <div className="flex-1 w-full sm:w-auto">
                          <input
                            type="text"
                            placeholder="Title (defaults to filename)"
                            value={item.title}
                            disabled={isProcessingBatchBooks}
                            onChange={(e) => {
                              const updated = [...batchBookItems];
                              updated[idx].title = e.target.value;
                              setBatchBookItems(updated);
                            }}
                            className="w-full rounded-lg border border-border bg-background px-2.5 py-1 text-xs text-foreground disabled:opacity-60"
                          />
                        </div>
                        <div className="w-full sm:w-36">
                          <input
                            type="text"
                            placeholder="Author"
                            value={item.author}
                            disabled={isProcessingBatchBooks}
                            onChange={(e) => {
                              const updated = [...batchBookItems];
                              updated[idx].author = e.target.value;
                              setBatchBookItems(updated);
                            }}
                            className="w-full rounded-lg border border-border bg-background px-2.5 py-1 text-xs text-foreground disabled:opacity-60"
                          />
                        </div>
                        {!isProcessingBatchBooks && (
                          <button
                            type="button"
                            onClick={() => {
                              setBatchBookItems(batchBookItems.filter((_, i) => i !== idx));
                            }}
                            className="text-muted-foreground hover:text-destructive text-xs p-1"
                            title="Remove item"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Real-time Accurate Bulk Upload Progress Bar & Cancel */}
              {isProcessingBatchBooks && batchBookProgress && (
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground flex items-center gap-2">
                      <Loader2 className="size-4 animate-spin text-primary shrink-0" />
                      <span>{batchBookProgress.phase}</span>
                    </span>
                    <span className="font-mono font-bold text-primary text-sm">{batchBookProgress.percent}%</span>
                  </div>

                  <div className="w-full h-3 rounded-full bg-muted/60 overflow-hidden border border-border/50 p-0.5">
                    <div
                      className="h-full bg-primary rounded-full transition-all duration-300 shadow-xs"
                      style={{ width: `${Math.max(batchBookProgress.percent, 3)}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-2xs text-muted-foreground pt-0.5">
                    <span>
                      {(batchBookProgress.loadedBytes / (1024 * 1024)).toFixed(1)} MB / {(batchBookProgress.totalBytes / (1024 * 1024)).toFixed(1)} MB total
                    </span>
                    <button
                      type="button"
                      onClick={cancelBatchBookUpload}
                      className="text-destructive font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="size-3.5" /> Cancel Bulk Upload
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                {isProcessingBatchBooks ? (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={cancelBatchBookUpload}
                    className="gap-1.5"
                  >
                    <X className="size-4" /> Cancel Upload
                  </Button>
                ) : (
                  <Button type="button" variant="ghost" onClick={closeBatchBookModal}>Cancel</Button>
                )}
                <Button
                  type="button"
                  disabled={batchBookItems.length === 0 || isProcessingBatchBooks}
                  onClick={handleProcessBatchBooks}
                >
                  {isProcessingBatchBooks ? (
                    <>
                      <Loader2 className="size-4 animate-spin mr-2" />
                      Processing ({batchBookItems.length} books)...
                    </>
                  ) : (
                    <>
                      <UploadCloud className="size-4 mr-2" />
                      Publish {batchBookItems.length} Books as PDFs
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* Add/Edit Book Modal */}
          {isAddingBook && (
            <div className="rounded-2xl border border-primary/40 bg-card p-6 shadow-md mb-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3 mb-4">
                <h3 className="text-base font-bold font-serif text-foreground">
                  {editingBook ? `Edit "${editingBook.title}"` : "Upload Book Document & Metadata"}
                </h3>
                {editingBook && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleRegenerateBookMetadata(editingBook.id)}
                    disabled={isRegeneratingBookMeta}
                    className="gap-1.5 border-primary/40 text-primary hover:bg-primary/10 text-xs"
                    title="Re-extract genuine book title, author, and description from document file using AI"
                  >
                    {isRegeneratingBookMeta ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="size-3.5 text-primary" />
                    )}
                    <span>{isRegeneratingBookMeta ? "Re-analyzing Book..." : "Regenerate Title & Info with AI"}</span>
                  </Button>
                )}
              </div>
              <form onSubmit={handleSaveBook} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                      Book Title <span className="font-normal lowercase text-muted-foreground">(optional — defaults to file name)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Advanced AI Systems (or leave blank for file name)"
                      value={newBookTitle}
                      onChange={e => setNewBookTitle(e.target.value)}
                      className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                      Author(s) <span className="font-normal lowercase text-muted-foreground">(optional — auto-detected from book, left blank if not specified)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Prof. J. Doe (or leave blank if missing)"
                      value={newBookAuthor}
                      onChange={e => setNewBookAuthor(e.target.value)}
                      className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-primary"
                    />
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Assign Department</label>
                    <select
                      value={newBookDeptId}
                      onChange={e => setNewBookDeptId(e.target.value)}
                      className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-primary"
                    >
                      {departments.map(d => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Document File</label>
                    <input
                      key={bookFileInputKey}
                      type="file"
                      accept="*/*"
                      onChange={e => handleBookFileChange(e.target.files?.[0] ?? null)}
                      className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground file:mr-4 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-primary file:text-primary-foreground"
                    />
                    <p className="mt-1 text-2xs text-muted-foreground">
                      Accepts all file formats (PDF, DOCX, TXT, EPUB) — Page 1 of any PDF is automatically rendered as the official book cover thumbnail!
                    </p>
                    {editingBook && !newBookFile && (
                      isDocumentAttached(editingBook.file_path) ? (
                        <p className="mt-1 text-2xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium">
                          <CheckCircle2 className="size-3 shrink-0" />
                          <span>Attached document: {editingBook.file_size || 'On record'}. Upload a new file only to replace it.</span>
                        </p>
                      ) : (
                        <p className="mt-1 text-2xs text-amber-600 dark:text-amber-400 flex items-center gap-1 font-semibold">
                          <AlertCircle className="size-3 shrink-0" />
                          <span>No document file attached yet. Choose a file above to attach the book PDF.</span>
                        </p>
                      )
                    )}
                  </div>
                </div>

                {/* Single Book Upload Progress Bar & Cancel */}
                {singleBookProgress && (
                  <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-foreground flex items-center gap-2">
                        {singleBookProgress.percent < 100 ? (
                          <Loader2 className="size-4 animate-spin text-primary shrink-0" />
                        ) : (
                          <CheckCircle2 className="size-4 text-emerald-500 shrink-0" />
                        )}
                        <span>{singleBookProgress.stage}</span>
                      </span>
                      <span className="font-mono font-bold text-primary text-sm">{singleBookProgress.percent}%</span>
                    </div>

                    <div className="w-full h-2.5 rounded-full bg-muted/60 overflow-hidden border border-border/50 p-0.5">
                      <div
                        className={`h-full rounded-full transition-all duration-300 shadow-xs ${
                          singleBookProgress.percent === 100 ? "bg-emerald-500" : "bg-primary"
                        }`}
                        style={{ width: `${Math.max(singleBookProgress.percent, 3)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-2xs text-muted-foreground pt-0.5">
                      <span>
                        {(singleBookProgress.loadedBytes / (1024 * 1024)).toFixed(1)} MB / {(singleBookProgress.totalBytes / (1024 * 1024)).toFixed(1)} MB
                      </span>
                      <button
                        type="button"
                        onClick={cancelSingleBookUpload}
                        className="text-destructive font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="size-3.5" /> Cancel Upload
                      </button>
                    </div>
                  </div>
                )}

                {isGeneratingBookThumbnail && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs text-primary font-medium animate-pulse">
                    <Loader2 className="size-4 animate-spin" />
                    <span>Extracting Page 1 cover from PDF...</span>
                  </div>
                )}

                {newBookThumbnailPreview && (
                  <div className="flex items-center gap-4 rounded-xl border border-border bg-muted/30 p-3">
                    <div className="h-24 w-16 overflow-hidden rounded-md border border-border bg-white shadow-xs shrink-0">
                      <img
                        src={newBookThumbnailPreview}
                        alt="Book cover preview"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-2xs font-semibold text-emerald-600">
                        <CheckCircle2 className="size-3" /> PDF Cover Page Extracted
                      </span>
                      <p className="text-xs font-semibold text-foreground">Document Cover Page Ready</p>
                      <p className="text-2xs text-muted-foreground">
                        Page 1 of the uploaded PDF is used directly as the official cover thumbnail.
                      </p>
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Description / Abstract</label>
                    <button
                      type="button"
                      onClick={handleGenerateBookAbstract}
                      disabled={isGeneratingBookAbstract}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-primary/80 transition-colors"
                    >
                      {isGeneratingBookAbstract ? (
                        <>
                          <Loader2 className="size-3.5 animate-spin" />
                          <span>Generating Abstract...</span>
                        </>
                      ) : (
                        <span>Auto-generate Abstract</span>
                      )}
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    placeholder="Book overview or auto-generated abstract..."
                    value={newBookDesc}
                    onChange={e => setNewBookDesc(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="flex justify-end gap-3">
                  <Button type="button" variant="ghost" onClick={closeBookModal}>Cancel</Button>
                  <Button type="submit" disabled={isSavingBook}>
                    {isSavingBook
                      ? (newBookFile ? "Converting to PDF & Saving..." : "Saving...")
                      : editingBook ? "Save Changes" : "Publish Book as PDF"}
                  </Button>
                </div>
              </form>
            </div>
          )}

          <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="p-4 w-20">Cover</th>
                    <th className="p-4">Title</th>
                    <th className="p-4">Author</th>
                    <th className="p-4">Department</th>
                    <th className="p-4">Year</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-sm">
                  {books.map(bk => {
                    const dept = departments.find(d => d.id === bk.department_id);
                    return (
                      <tr key={bk.id} className="hover:bg-muted/30">
                        <td className="p-4">
                          <div className="h-16 w-12 rounded overflow-hidden shadow-2xs border border-border bg-muted">
                            <BookCoverThumbnail
                              title={bk.title}
                              author={bk.author}
                              coverImage={bk.cover_image}
                              filePath={bk.file_path}
                              category={bk.category}
                              className="h-full w-full"
                              showBadge={false}
                            />
                          </div>
                        </td>
                        <td className="p-4 font-bold text-foreground font-serif">
                          <div className="flex flex-col gap-1">
                            <span>{bk.title}</span>
                            <div className="flex items-center gap-1.5">
                              {isDocumentAttached(bk.file_path) ? (
                                <a
                                  href={`/api/documents/download?id=${bk.id}&type=book&inline=true`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-3xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors"
                                  title="Open genuine document PDF in new tab"
                                >
                                  <FileText className="size-2.5" />
                                  <span>PDF Attached ({bk.file_size || 'Ready'})</span>
                                </a>
                              ) : (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-3xs font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20"
                                  title="This record does not have a digital document attached yet"
                                >
                                  <AlertCircle className="size-2.5" />
                                  <span>No File Attached</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="p-4 text-muted-foreground">{bk.author}</td>
                        <td className="p-4 font-medium text-primary">{dept?.name || 'General'}</td>
                        <td className="p-4 text-muted-foreground">{bk.publication_year || '2025'}</td>
                        <td className="p-4 text-right space-x-2">
                          <Button type="button" variant="ghost" size="sm" onClick={() => openEditBook(bk)} title="Edit book">
                            <Edit className="size-4" />
                          </Button>
                          <Button type="button" variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10" onClick={(e) => { e.stopPropagation(); handleDeleteBook(bk); }} title="Delete book">
                            <Trash2 className="size-4" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* JOURNALS TAB */}
      {activeTab === 'journals' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold font-serif text-foreground">Manage Journals & Periodicals</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Upload single research papers or bulk upload multiple papers in any format</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                className="gap-2 border-primary/30 text-primary hover:bg-primary/10"
                onClick={() => handleReconcileBucket(false)}
                disabled={isReconciling}
                title="Scan storage bucket for any unlinked files"
              >
                <RefreshCw aria-hidden="true" className={`size-4 ${isReconciling ? 'animate-spin' : ''}`} />
                <span>{isReconciling ? 'Syncing...' : 'Sync Bucket'}</span>
              </Button>
              <Button variant="outline" className="gap-2" onClick={openBatchJournalModal}>
                <Files aria-hidden="true" className="size-4" /> Bulk Upload Journals
              </Button>
              <Button className="gap-2" onClick={openCreateJournal}>
                <Plus aria-hidden="true" className="size-4" /> Upload New Journal
              </Button>
            </div>
          </div>

          {/* Bulk/Batch Journals Modal */}
          {isBatchAddingJournals && (
            <div className="rounded-2xl border border-primary/40 bg-card p-6 shadow-md mb-6 space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div>
                  <h3 className="text-base font-bold font-serif text-foreground">Bulk Upload Multiple Journals</h3>
                  <p className="text-xs text-muted-foreground">Select multiple research paper files of any format. Each will be automatically converted to an academic PDF.</p>
                </div>
                <button
                  type="button"
                  onClick={closeBatchJournalModal}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Assign Target Department</label>
                <select
                  value={batchJournalDeptId}
                  onChange={e => setBatchJournalDeptId(e.target.value)}
                  className="w-full sm:w-80 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-primary"
                >
                  {departments.map(d => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>

              {/* Drag and Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingJournalBatch(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDraggingJournalBatch(false);
                }}
                onDrop={handleBatchJournalDrop}
                onClick={() => {
                  const input = document.getElementById("batch-journal-file-input") as HTMLInputElement;
                  input?.click();
                }}
                className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all cursor-pointer ${
                  isDraggingJournalBatch
                    ? "border-primary bg-primary/10 scale-[1.01]"
                    : "border-border/80 bg-muted/20 hover:border-primary/50 hover:bg-muted/40"
                }`}
              >
                <input
                  id="batch-journal-file-input"
                  key={batchJournalInputKey}
                  type="file"
                  multiple
                  accept="*/*"
                  onChange={handleBatchJournalFilesSelected}
                  className="sr-only"
                />
                <div className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary mb-3">
                  <ArrowDownToLine className="size-7" />
                </div>
                <p className="text-base font-semibold text-foreground font-serif">
                  Drag & drop multiple journal files here, or <span className="text-primary underline">browse file explorer</span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground max-w-md">
                  Accepts all file formats (PDF, DOCX, TXT, EPUB, etc.) — Papers are uploaded, converted to standard academic PDFs, and have metadata extracted.
                </p>
              </div>

              {batchJournalItems.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Selected Documents ({batchJournalItems.length})
                  </h4>
                  <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                    {batchJournalItems.map((item, idx) => (
                      <div key={idx} className="flex flex-col sm:flex-row items-start sm:items-center gap-3 rounded-xl border border-border bg-muted/20 p-3">
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          {item.status === 'uploading' && (
                            <Loader2 className="size-4 animate-spin text-primary shrink-0" />
                          )}
                          {item.status === 'done' && (
                            <CheckCircle2 className="size-4 text-emerald-500 shrink-0" />
                          )}
                          {item.status === 'error' && (
                            <AlertCircle className="size-4 text-destructive shrink-0" />
                          )}
                          {item.status === 'pending' && (
                            <FileText className="size-4 text-muted-foreground shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-foreground truncate">{item.file.name}</p>
                            <p className="text-2xs text-muted-foreground">
                              {(item.file.size / 1024).toFixed(0)} KB
                              {item.errorMessage && (
                                <span className="text-destructive ml-2 font-medium">({item.errorMessage})</span>
                              )}
                            </p>
                          </div>
                        </div>
                        <div className="flex-1 w-full sm:w-auto">
                          <input
                            type="text"
                            placeholder="Title (defaults to filename)"
                            value={item.title}
                            disabled={isProcessingBatchJournals}
                            onChange={(e) => {
                              const updated = [...batchJournalItems];
                              updated[idx].title = e.target.value;
                              setBatchJournalItems(updated);
                            }}
                            className="w-full rounded-lg border border-border bg-background px-2.5 py-1 text-xs text-foreground disabled:opacity-60"
                          />
                        </div>
                        <div className="w-full sm:w-36">
                          <input
                            type="text"
                            placeholder="Publisher"
                            value={item.publisher}
                            disabled={isProcessingBatchJournals}
                            onChange={(e) => {
                              const updated = [...batchJournalItems];
                              updated[idx].publisher = e.target.value;
                              setBatchJournalItems(updated);
                            }}
                            className="w-full rounded-lg border border-border bg-background px-2.5 py-1 text-xs text-foreground disabled:opacity-60"
                          />
                        </div>
                        {!isProcessingBatchJournals && (
                          <button
                            type="button"
                            onClick={() => {
                              setBatchJournalItems(batchJournalItems.filter((_, i) => i !== idx));
                            }}
                            className="text-muted-foreground hover:text-destructive text-xs p-1"
                            title="Remove item"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Real-time Accurate Bulk Upload Progress Bar & Cancel */}
              {isProcessingBatchJournals && batchJournalProgress && (
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground flex items-center gap-2">
                      <Loader2 className="size-4 animate-spin text-primary shrink-0" />
                      <span>{batchJournalProgress.phase}</span>
                    </span>
                    <span className="font-mono font-bold text-primary text-sm">{batchJournalProgress.percent}%</span>
                  </div>

                  <div className="w-full h-3 rounded-full bg-muted/60 overflow-hidden border border-border/50 p-0.5">
                    <div
                      className="h-full bg-primary rounded-full transition-all duration-300 shadow-xs"
                      style={{ width: `${Math.max(batchJournalProgress.percent, 3)}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-2xs text-muted-foreground pt-0.5">
                    <span>
                      {(batchJournalProgress.loadedBytes / (1024 * 1024)).toFixed(1)} MB / {(batchJournalProgress.totalBytes / (1024 * 1024)).toFixed(1)} MB total
                    </span>
                    <button
                      type="button"
                      onClick={cancelBatchJournalUpload}
                      className="text-destructive font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="size-3.5" /> Cancel Bulk Upload
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                {isProcessingBatchJournals ? (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={cancelBatchJournalUpload}
                    className="gap-1.5"
                  >
                    <X className="size-4" /> Cancel Upload
                  </Button>
                ) : (
                  <Button type="button" variant="ghost" onClick={closeBatchJournalModal}>Cancel</Button>
                )}
                <Button
                  type="button"
                  disabled={batchJournalItems.length === 0 || isProcessingBatchJournals}
                  onClick={handleProcessBatchJournals}
                >
                  {isProcessingBatchJournals ? (
                    <>
                      <Loader2 className="size-4 animate-spin mr-2" />
                      Processing ({batchJournalItems.length} journals)...
                    </>
                  ) : (
                    <>
                      <UploadCloud className="size-4 mr-2" />
                      Publish {batchJournalItems.length} Journals as PDFs
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* Add/Edit Journal Modal */}
          {isAddingJournal && (
            <div className="rounded-2xl border border-primary/40 bg-card p-6 shadow-md mb-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3 mb-4">
                <h3 className="text-base font-bold font-serif text-foreground">
                  {editingJournal ? `Edit "${editingJournal.title}"` : "Upload Journal Research Paper"}
                </h3>
                {editingJournal && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleRegenerateJournalMetadata(editingJournal.id)}
                    disabled={isRegeneratingJournalMeta}
                    className="gap-1.5 border-primary/40 text-primary hover:bg-primary/10 text-xs"
                    title="Re-extract genuine paper title and abstract from document file using AI"
                  >
                    {isRegeneratingJournalMeta ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="size-3.5 text-primary" />
                    )}
                    <span>{isRegeneratingJournalMeta ? "Re-analyzing Paper..." : "Regenerate Title & Info with AI"}</span>
                  </Button>
                )}
              </div>
              <form onSubmit={handleSaveJournal} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                      Journal Title <span className="font-normal lowercase text-muted-foreground">(optional — defaults to file name)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. AFIT Journal of Engineering (or leave blank for file name)"
                      value={newJournalTitle}
                      onChange={e => setNewJournalTitle(e.target.value)}
                      className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Assign Department</label>
                    <select
                      value={newJournalDeptId}
                      onChange={e => setNewJournalDeptId(e.target.value)}
                      className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-primary"
                    >
                      {departments.map(d => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Document File</label>
                  <input
                    key={journalFileInputKey}
                    type="file"
                    accept="*/*"
                    onChange={e => handleJournalFileChange(e.target.files?.[0] ?? null)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground file:mr-4 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-primary file:text-primary-foreground"
                  />
                  <p className="mt-1 text-2xs text-muted-foreground">
                    Accepts all file formats (PDF, DOCX, TXT, EPUB) — Page 1 of any PDF is automatically rendered as the cover thumbnail!
                  </p>
                  {editingJournal && !newJournalFile && (
                    isDocumentAttached(editingJournal.file_path) ? (
                      <p className="mt-1 text-2xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium">
                        <CheckCircle2 className="size-3 shrink-0" />
                        <span>Attached document: {editingJournal.file_size || 'On record'}. Upload a new file only to replace it.</span>
                      </p>
                    ) : (
                      <p className="mt-1 text-2xs text-amber-600 dark:text-amber-400 flex items-center gap-1 font-semibold">
                        <AlertCircle className="size-3 shrink-0" />
                        <span>No document file attached yet. Choose a file above to attach the journal PDF.</span>
                      </p>
                    )
                  )}
                </div>

                {/* Single Journal Upload Progress Bar & Cancel */}
                {singleJournalProgress && (
                  <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-foreground flex items-center gap-2">
                        {singleJournalProgress.percent < 100 ? (
                          <Loader2 className="size-4 animate-spin text-primary shrink-0" />
                        ) : (
                          <CheckCircle2 className="size-4 text-emerald-500 shrink-0" />
                        )}
                        <span>{singleJournalProgress.stage}</span>
                      </span>
                      <span className="font-mono font-bold text-primary text-sm">{singleJournalProgress.percent}%</span>
                    </div>

                    <div className="w-full h-2.5 rounded-full bg-muted/60 overflow-hidden border border-border/50 p-0.5">
                      <div
                        className={`h-full rounded-full transition-all duration-300 shadow-xs ${
                          singleJournalProgress.percent === 100 ? "bg-emerald-500" : "bg-primary"
                        }`}
                        style={{ width: `${Math.max(singleJournalProgress.percent, 3)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-2xs text-muted-foreground pt-0.5">
                      <span>
                        {(singleJournalProgress.loadedBytes / (1024 * 1024)).toFixed(1)} MB / {(singleJournalProgress.totalBytes / (1024 * 1024)).toFixed(1)} MB
                      </span>
                      <button
                        type="button"
                        onClick={cancelSingleJournalUpload}
                        className="text-destructive font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="size-3.5" /> Cancel Upload
                      </button>
                    </div>
                  </div>
                )}

                {isGeneratingJournalThumbnail && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs text-primary font-medium animate-pulse">
                    <Loader2 className="size-4 animate-spin" />
                    <span>Extracting Page 1 cover from PDF...</span>
                  </div>
                )}

                {newJournalThumbnailPreview && (
                  <div className="flex items-center gap-4 rounded-xl border border-border bg-muted/30 p-3">
                    <div className="h-24 w-16 overflow-hidden rounded-md border border-border bg-white shadow-xs shrink-0">
                      <img
                        src={newJournalThumbnailPreview}
                        alt="Journal cover preview"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-2xs font-semibold text-emerald-600">
                        <CheckCircle2 className="size-3" /> PDF Cover Page Extracted
                      </span>
                      <p className="text-xs font-semibold text-foreground">Document Cover Page Ready</p>
                      <p className="text-2xs text-muted-foreground">
                        Page 1 of the uploaded PDF is used directly as the official publication cover image.
                      </p>
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Abstract</label>
                    <button
                      type="button"
                      onClick={handleGenerateJournalAbstract}
                      disabled={isGeneratingJournalAbstract}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-primary/80 transition-colors"
                    >
                      {isGeneratingJournalAbstract ? (
                        <>
                          <Loader2 className="size-3.5 animate-spin" />
                          <span>Generating Abstract...</span>
                        </>
                      ) : (
                        <span>Auto-generate Abstract</span>
                      )}
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    placeholder="Paper abstract or auto-generate with AI..."
                    value={newJournalDesc}
                    onChange={e => setNewJournalDesc(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="flex justify-end gap-3">
                  <Button type="button" variant="ghost" onClick={closeJournalModal}>Cancel</Button>
                  <Button type="submit" disabled={isSavingJournal}>
                    {isSavingJournal
                      ? (newJournalFile ? "Converting to PDF & Saving..." : "Saving...")
                      : editingJournal ? "Save Changes" : "Publish Journal as PDF"}
                  </Button>
                </div>
              </form>
            </div>
          )}

          <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="p-4 w-20">Cover</th>
                    <th className="p-4">Title</th>
                    <th className="p-4">Publisher</th>
                    <th className="p-4">Department</th>
                    <th className="p-4">Volume</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-sm">
                  {journals.map(jr => {
                    const dept = departments.find(d => d.id === jr.department_id);
                    return (
                      <tr key={jr.id} className="hover:bg-muted/30">
                        <td className="p-4">
                          <div className="h-16 w-12 rounded overflow-hidden shadow-2xs border border-border bg-muted">
                            <BookCoverThumbnail
                              title={jr.title}
                              author={jr.publisher}
                              coverImage={jr.cover_image}
                              filePath={jr.file_path}
                              category={jr.category || "Journal"}
                              className="h-full w-full"
                              showBadge={false}
                            />
                          </div>
                        </td>
                        <td className="p-4 font-bold text-foreground font-serif">
                          <div className="flex flex-col gap-1">
                            <span>{jr.title}</span>
                            <div className="flex items-center gap-1.5">
                              {isDocumentAttached(jr.file_path) ? (
                                <a
                                  href={`/api/documents/download?id=${jr.id}&type=journal&inline=true`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-3xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors"
                                  title="Open genuine document PDF in new tab"
                                >
                                  <FileText className="size-2.5" />
                                  <span>PDF Attached ({jr.file_size || 'Ready'})</span>
                                </a>
                              ) : (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-3xs font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20"
                                  title="This record does not have a digital document attached yet"
                                >
                                  <AlertCircle className="size-2.5" />
                                  <span>No File Attached</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="p-4 text-muted-foreground">{jr.publisher || 'AFIT Press'}</td>
                        <td className="p-4 font-medium text-primary">{dept?.name || 'General'}</td>
                        <td className="p-4 text-muted-foreground">{jr.volume || 'Vol. 1'}</td>
                        <td className="p-4 text-right space-x-2">
                          <Button type="button" variant="ghost" size="sm" onClick={() => openEditJournal(jr)} title="Edit journal">
                            <Edit className="size-4" />
                          </Button>
                          <Button type="button" variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10" onClick={(e) => { e.stopPropagation(); handleDeleteJournal(jr); }} title="Delete journal">
                            <Trash2 className="size-4" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      </div>
      {/* Confirmation Dialog for Deletions */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={deleteTarget?.title || "Confirm Deletion"}
        description={deleteTarget?.description || "Are you sure you want to proceed? This action cannot be undone."}
        confirmLabel="Delete Permanently"
        cancelLabel="Cancel"
        isLoading={isDeletingTarget}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
