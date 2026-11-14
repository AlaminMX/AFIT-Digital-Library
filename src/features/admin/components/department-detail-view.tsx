import React, { useState, useMemo } from "react";
import {
  ArrowLeft,
  BookOpen,
  Newspaper,
  Upload,
  Plus,
  Search,
  Trash2,
  Edit,
  ExternalLink,
  Sparkles,
  CheckCircle2,
  X,
  Palette,
  Save,
  Loader2,
  FolderUp,
  AlertCircle,
  FileText,
} from "lucide-react";
import { Link } from "react-router-dom";
import type { Department } from "@/lib/supabase/queries/departments";
import type { Book, Journal } from "@/lib/supabase/queries/library";
import {
  uploadLibraryDocument,
  generateAdminAbstract,
  uploadAdminImage,
  createAdminBook,
  updateAdminBook,
  deleteAdminBook,
  createAdminJournal,
  updateAdminJournal,
  deleteAdminJournal,
  updateAdminDepartment,
} from "@/lib/admin-library";
import {
  generatePdfThumbnailFromFile,
  uploadGeneratedPdfThumbnail,
} from "@/lib/pdf-thumbnail";
import { BookCoverThumbnail } from "@/shared/ui/book-cover-thumbnail";
import { Button } from "@/shared/ui/button";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

interface DepartmentDetailViewProps {
  department: Department;
  allDepartments?: Department[];
  books: Book[];
  journals: Journal[];
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onSelectDepartment?: (dept: Department) => void;
  onDeleteDepartment: (dept: Department) => void;
  flashSuccess: (msg: string) => void;
  flashError: (msg: string) => void;
}

const COLOR_PRESETS = [
  { name: "AFIT Blue", value: "#1d4ed8" },
  { name: "Aero Teal", value: "#0d9488" },
  { name: "Strategic Indigo", value: "#4f46e5" },
  { name: "Aerospace Amber", value: "#d97706" },
  { name: "Defense Red", value: "#dc2626" },
  { name: "Avionics Emerald", value: "#059669" },
  { name: "Propulsion Purple", value: "#9333ea" },
  { name: "Tactical Slate", value: "#475569" },
];

function isDocumentAttached(filePath?: string | null): boolean {
  if (!filePath) return false;
  const clean = filePath.trim().toLowerCase();
  return clean !== "" && clean !== "null" && clean !== "undefined";
}

export function DepartmentDetailView({
  department,
  books,
  journals,
  onBack,
  onRefresh,
  onDeleteDepartment,
  flashSuccess,
  flashError,
}: DepartmentDetailViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<"overview" | "books" | "journals" | "tile">("overview");

  // Filter books and journals for this specific department
  const deptBooks = useMemo(
    () => books.filter((b) => b.department_id === department.id),
    [books, department.id]
  );
  const deptJournals = useMemo(
    () => journals.filter((j) => j.department_id === department.id),
    [journals, department.id]
  );

  // Search filters
  const [bookSearch, setBookSearch] = useState("");
  const [journalSearch, setJournalSearch] = useState("");

  // Delete Confirmation Modal State
  const [deleteTarget, setDeleteTarget] = useState<{
    type: "book" | "journal" | "department";
    id: string;
    title: string;
    description: string;
    itemName: string;
  } | null>(null);
  const [isDeletingTarget, setIsDeletingTarget] = useState(false);

  const filteredBooks = useMemo(() => {
    if (!bookSearch.trim()) return deptBooks;
    const q = bookSearch.toLowerCase();
    return deptBooks.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        (b.author && b.author.toLowerCase().includes(q)) ||
        (b.isbn && b.isbn.toLowerCase().includes(q)) ||
        (b.publisher && b.publisher.toLowerCase().includes(q))
    );
  }, [deptBooks, bookSearch]);

  const filteredJournals = useMemo(() => {
    if (!journalSearch.trim()) return deptJournals;
    const q = journalSearch.toLowerCase();
    return deptJournals.filter(
      (j) =>
        j.title.toLowerCase().includes(q) ||
        (j.publisher && j.publisher.toLowerCase().includes(q)) ||
        (j.issn && j.issn.toLowerCase().includes(q))
    );
  }, [deptJournals, journalSearch]);

  // --- TILE EDITING STATE ---
  const [deptName, setDeptName] = useState(department.name);
  const [deptSlug, setDeptSlug] = useState(department.slug);
  const [deptDesc, setDeptDesc] = useState(department.description || "");
  const [deptColor, setDeptColor] = useState(department.color || "#1d4ed8");
  const [deptImage, setDeptImage] = useState(department.background_image_url || "");
  const [deptOrder, setDeptOrder] = useState(department.display_order ?? 1);
  const [deptVisible, setDeptVisible] = useState(department.is_visible !== false);
  const [isSavingTile, setIsSavingTile] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Sync state if department prop changes
  React.useEffect(() => {
    setDeptName(department.name);
    setDeptSlug(department.slug);
    setDeptDesc(department.description || "");
    setDeptColor(department.color || "#1d4ed8");
    setDeptImage(department.background_image_url || "");
    setDeptOrder(department.display_order ?? 1);
    setDeptVisible(department.is_visible !== false);
  }, [department]);

  const handleSaveTile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptName.trim()) {
      flashError("Department name is required.");
      return;
    }
    setIsSavingTile(true);
    try {
      await updateAdminDepartment(department.id, {
        name: deptName.trim(),
        slug: deptSlug.trim() || deptName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        description: deptDesc.trim(),
        color: deptColor,
        background_image_url: deptImage.trim() || undefined,
        display_order: Number(deptOrder) || 1,
        is_visible: deptVisible,
      });
      await onRefresh();
      flashSuccess(`Department tile for "${deptName}" saved successfully.`);
    } catch (err: unknown) {
      flashError((err as Error).message || "Failed to update department tile.");
    } finally {
      setIsSavingTile(false);
    }
  };

  const handleTileImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingImage(true);
    try {
      const url = await uploadAdminImage(file);
      setDeptImage(url);
      flashSuccess("Department cover image uploaded.");
    } catch (err: unknown) {
      flashError((err as Error).message || "Failed to upload image.");
    } finally {
      setIsUploadingImage(false);
      e.target.value = "";
    }
  };

  // --- BOOK MODAL STATE ---
  const [isBookModalOpen, setIsBookModalOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [bookTitle, setBookTitle] = useState("");
  const [bookAuthor, setBookAuthor] = useState("");
  const [bookDesc, setBookDesc] = useState("");
  const [bookPublisher, setBookPublisher] = useState("");
  const [bookYear, setBookYear] = useState<string>("");
  const [bookIsbn, setBookIsbn] = useState("");
  const [bookEdition, setBookEdition] = useState("");
  const [bookCoverUrl, setBookCoverUrl] = useState("");
  const [bookFilePath, setBookFilePath] = useState("");
  const [bookFileSize, setBookFileSize] = useState("");
  const [bookStatus, setBookStatus] = useState<"published" | "draft">("published");
  const [bookFile, setBookFile] = useState<File | null>(null);
  const [isUploadingBookDoc, setIsUploadingBookDoc] = useState(false);
  const [isSavingBook, setIsSavingBook] = useState(false);
  const [isGeneratingBookAbstract, setIsGeneratingBookAbstract] = useState(false);
  const [isGeneratingBookThumb, setIsGeneratingBookThumb] = useState(false);
  const [bookProgress, setBookProgress] = useState<{ percent: number; stage: string } | null>(null);

  const openAddBook = () => {
    setEditingBook(null);
    setBookTitle("");
    setBookAuthor("");
    setBookDesc("");
    setBookPublisher("");
    setBookYear(String(new Date().getFullYear()));
    setBookIsbn("");
    setBookEdition("1st Edition");
    setBookCoverUrl("");
    setBookFilePath("");
    setBookFileSize("");
    setBookStatus("published");
    setBookFile(null);
    setBookProgress(null);
    setIsBookModalOpen(true);
  };

  const openEditBook = (bk: Book) => {
    setEditingBook(bk);
    setBookTitle(bk.title);
    setBookAuthor(bk.author || "");
    setBookDesc(bk.description || "");
    setBookPublisher(bk.publisher || "");
    setBookYear(bk.publication_year ? String(bk.publication_year) : "");
    setBookIsbn(bk.isbn || "");
    setBookEdition(bk.edition || "1st Edition");
    setBookCoverUrl(bk.cover_image || "");
    setBookFilePath(bk.file_path || "");
    setBookFileSize(bk.file_size || "");
    setBookStatus(bk.status === "draft" ? "draft" : "published");
    setBookFile(null);
    setBookProgress(null);
    setIsBookModalOpen(true);
  };

  const handleBookFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBookFile(file);

    if (!bookTitle.trim()) {
      const cleanTitle = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
      setBookTitle(cleanTitle);
    }

    // 1. Generate thumbnail if PDF
    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      setIsGeneratingBookThumb(true);
      generatePdfThumbnailFromFile(file, 500)
        .then(async (thumb) => {
          setBookCoverUrl(thumb.dataUrl);
          // Also upload to cloud storage if possible
          try {
            const uploadedThumbUrl = await uploadGeneratedPdfThumbnail(thumb.file);
            if (uploadedThumbUrl) setBookCoverUrl(uploadedThumbUrl);
          } catch {
            // Keep local dataUrl as fallback
          }
        })
        .catch((err) => console.warn("PDF thumbnail note:", err))
        .finally(() => setIsGeneratingBookThumb(false));
    }

    // 2. Upload document file and extract metadata
    setIsUploadingBookDoc(true);
    setBookProgress({ percent: 10, stage: "Uploading document file..." });

    try {
      const docMeta = await uploadLibraryDocument(file, {
        onProgress: (p) => {
          setBookProgress({ percent: Math.round(p.percent * 0.8), stage: "Uploading document file..." });
        },
      });

      setBookFilePath(docMeta.url);
      setBookFileSize(docMeta.file_size || `${(file.size / (1024 * 1024)).toFixed(1)} MB`);
      if (docMeta.suggested_title && (!bookTitle.trim() || bookTitle.length < 5)) {
        setBookTitle(docMeta.suggested_title);
      }
      if (docMeta.suggested_author && !bookAuthor.trim()) {
        setBookAuthor(docMeta.suggested_author);
      }
      if (docMeta.suggested_publisher && !bookPublisher.trim()) {
        setBookPublisher(docMeta.suggested_publisher);
      }
      if (docMeta.suggested_year && !bookYear) {
        setBookYear(String(docMeta.suggested_year));
      }
      if (docMeta.abstract && !bookDesc.trim()) {
        setBookDesc(docMeta.abstract);
      }
      setBookProgress({ percent: 100, stage: "File ready" });
      flashSuccess("Document uploaded successfully!");
    } catch (err: unknown) {
      flashError((err as Error).message || "Failed to upload document file.");
    } finally {
      setIsUploadingBookDoc(false);
      setTimeout(() => setBookProgress(null), 1200);
      e.target.value = "";
    }
  };

  const handleRegenerateBookAbstract = async () => {
    if (!bookTitle.trim()) {
      flashError("Please enter a book title first.");
      return;
    }
    setIsGeneratingBookAbstract(true);
    try {
      const abstract = await generateAdminAbstract({
        title: bookTitle,
        author: bookAuthor,
        department: department.name,
        type: "book",
      });
      if (abstract) {
        setBookDesc(abstract);
        flashSuccess("Academic summary generated.");
      }
    } catch (err: unknown) {
      flashError((err as Error).message || "Failed to generate abstract.");
    } finally {
      setIsGeneratingBookAbstract(false);
    }
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookTitle.trim()) {
      flashError("Book title is required.");
      return;
    }

    setIsSavingBook(true);
    try {
      const payload: Partial<Book> = {
        title: bookTitle.trim(),
        author: bookAuthor.trim() || "Faculty Editorial Board",
        department_id: department.id,
        category: department.name,
        description: bookDesc.trim(),
        publisher: bookPublisher.trim() || "AFIT Academic Press",
        publication_year: bookYear ? parseInt(bookYear, 10) : new Date().getFullYear(),
        isbn: bookIsbn.trim() || undefined,
        edition: bookEdition.trim() || "1st Edition",
        cover_image: bookCoverUrl.trim() || undefined,
        file_path: bookFilePath.trim() || undefined,
        file_size: bookFileSize.trim() || undefined,
        status: bookStatus,
      };

      if (editingBook) {
        await updateAdminBook(editingBook.id, payload);
        flashSuccess(`Book "${bookTitle}" updated.`);
      } else {
        await createAdminBook(payload);
        flashSuccess(`Book "${bookTitle}" added to ${department.name}.`);
      }

      await onRefresh();
      setIsBookModalOpen(false);
    } catch (err: unknown) {
      flashError((err as Error).message || "Failed to save book.");
    } finally {
      setIsSavingBook(false);
    }
  };

  const handleDeleteBookItem = (bk: Book) => {
    setDeleteTarget({
      type: "book",
      id: bk.id,
      title: `Delete Book "${bk.title}"`,
      description: `Are you sure you want to permanently delete "${bk.title}"${bk.author ? ` by ${bk.author}` : ""}? This book and its associated files will be completely deleted.`,
      itemName: bk.title,
    });
  };

  // --- JOURNAL MODAL STATE ---
  const [isJournalModalOpen, setIsJournalModalOpen] = useState(false);
  const [editingJournal, setEditingJournal] = useState<Journal | null>(null);
  const [journalTitle, setJournalTitle] = useState("");
  const [journalPublisher, setJournalPublisher] = useState("");
  const [journalDesc, setJournalDesc] = useState("");
  const [journalIssn, setJournalIssn] = useState("");
  const [journalVolume, setJournalVolume] = useState("");
  const [journalIssue, setJournalIssue] = useState("");
  const [journalPubDate, setJournalPubDate] = useState("");
  const [journalCoverUrl, setJournalCoverUrl] = useState("");
  const [journalFilePath, setJournalFilePath] = useState("");
  const [journalFileSize, setJournalFileSize] = useState("");
  const [journalStatus, setJournalStatus] = useState<"published" | "draft">("published");
  const [isUploadingJournalDoc, setIsUploadingJournalDoc] = useState(false);
  const [isSavingJournal, setIsSavingJournal] = useState(false);
  const [isGeneratingJournalAbstract, setIsGeneratingJournalAbstract] = useState(false);
  const [isGeneratingJournalThumb, setIsGeneratingJournalThumb] = useState(false);
  const [journalProgress, setJournalProgress] = useState<{ percent: number; stage: string } | null>(null);

  const openAddJournal = () => {
    setEditingJournal(null);
    setJournalTitle("");
    setJournalPublisher("AFIT Research Press");
    setJournalDesc("");
    setJournalIssn("");
    setJournalVolume("Vol. 1");
    setJournalIssue("Issue 1");
    setJournalPubDate(new Date().toISOString().split("T")[0]);
    setJournalCoverUrl("");
    setJournalFilePath("");
    setJournalFileSize("");
    setJournalStatus("published");
    setJournalProgress(null);
    setIsJournalModalOpen(true);
  };

  const openEditJournal = (j: Journal) => {
    setEditingJournal(j);
    setJournalTitle(j.title);
    setJournalPublisher(j.publisher || "");
    setJournalDesc(j.description || "");
    setJournalIssn(j.issn || "");
    setJournalVolume(j.volume || "Vol. 1");
    setJournalIssue(j.issue || "Issue 1");
    setJournalPubDate(j.publication_date || "");
    setJournalCoverUrl(j.cover_image || "");
    setJournalFilePath(j.file_path || "");
    setJournalFileSize(j.file_size || "");
    setJournalStatus(j.status === "draft" ? "draft" : "published");
    setJournalProgress(null);
    setIsJournalModalOpen(true);
  };

  const handleJournalFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!journalTitle.trim()) {
      const cleanTitle = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
      setJournalTitle(cleanTitle);
    }

    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      setIsGeneratingJournalThumb(true);
      generatePdfThumbnailFromFile(file, 500)
        .then(async (thumb) => {
          setJournalCoverUrl(thumb.dataUrl);
          try {
            const uploadedThumbUrl = await uploadGeneratedPdfThumbnail(thumb.file);
            if (uploadedThumbUrl) setJournalCoverUrl(uploadedThumbUrl);
          } catch {
            // Keep local dataUrl
          }
        })
        .catch((err) => console.warn("Journal thumbnail note:", err))
        .finally(() => setIsGeneratingJournalThumb(false));
    }

    setIsUploadingJournalDoc(true);
    setJournalProgress({ percent: 10, stage: "Uploading journal document..." });

    try {
      const docMeta = await uploadLibraryDocument(file, {
        onProgress: (p) => {
          setJournalProgress({ percent: Math.round(p.percent * 0.8), stage: "Uploading journal document..." });
        },
      });

      setJournalFilePath(docMeta.url);
      setJournalFileSize(docMeta.file_size || `${(file.size / (1024 * 1024)).toFixed(1)} MB`);
      if (docMeta.suggested_title && (!journalTitle.trim() || journalTitle.length < 5)) {
        setJournalTitle(docMeta.suggested_title);
      }
      if (docMeta.suggested_publisher && !journalPublisher.trim()) {
        setJournalPublisher(docMeta.suggested_publisher);
      }
      if (docMeta.abstract && !journalDesc.trim()) {
        setJournalDesc(docMeta.abstract);
      }
      setJournalProgress({ percent: 100, stage: "File ready" });
      flashSuccess("Document uploaded successfully!");
    } catch (err: unknown) {
      flashError((err as Error).message || "Failed to upload journal document.");
    } finally {
      setIsUploadingJournalDoc(false);
      setTimeout(() => setJournalProgress(null), 1200);
      e.target.value = "";
    }
  };

  const handleRegenerateJournalAbstract = async () => {
    if (!journalTitle.trim()) {
      flashError("Please enter a journal title first.");
      return;
    }
    setIsGeneratingJournalAbstract(true);
    try {
      const abstract = await generateAdminAbstract({
        title: journalTitle,
        author: journalPublisher,
        department: department.name,
        type: "journal",
      });
      if (abstract) {
        setJournalDesc(abstract);
        flashSuccess("Journal research overview generated.");
      }
    } catch (err: unknown) {
      flashError((err as Error).message || "Failed to generate abstract.");
    } finally {
      setIsGeneratingJournalAbstract(false);
    }
  };

  const handleSaveJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!journalTitle.trim()) {
      flashError("Journal title is required.");
      return;
    }

    setIsSavingJournal(true);
    try {
      const payload: Partial<Journal> = {
        title: journalTitle.trim(),
        publisher: journalPublisher.trim() || "AFIT Research Publications",
        department_id: department.id,
        category: department.name,
        description: journalDesc.trim(),
        issn: journalIssn.trim() || undefined,
        volume: journalVolume.trim() || "Vol. 1",
        issue: journalIssue.trim() || "Issue 1",
        publication_date: journalPubDate || new Date().toISOString().split("T")[0],
        cover_image: journalCoverUrl.trim() || undefined,
        file_path: journalFilePath.trim() || undefined,
        file_size: journalFileSize.trim() || undefined,
        status: journalStatus,
      };

      if (editingJournal) {
        await updateAdminJournal(editingJournal.id, payload);
        flashSuccess(`Journal "${journalTitle}" updated.`);
      } else {
        await createAdminJournal(payload);
        flashSuccess(`Journal "${journalTitle}" added to ${department.name}.`);
      }

      await onRefresh();
      setIsJournalModalOpen(false);
    } catch (err: unknown) {
      flashError((err as Error).message || "Failed to save journal.");
    } finally {
      setIsSavingJournal(false);
    }
  };

  const handleDeleteJournalItem = (j: Journal) => {
    setDeleteTarget({
      type: "journal",
      id: j.id,
      title: `Delete Journal "${j.title}"`,
      description: `Are you sure you want to permanently delete "${j.title}" (${j.publisher || "AFIT Press"})? This publication and its associated files will be completely deleted.`,
      itemName: j.title,
    });
  };

  const handleConfirmDeleteTarget = async () => {
    if (!deleteTarget) return;
    setIsDeletingTarget(true);
    try {
      if (deleteTarget.type === "book") {
        await deleteAdminBook(deleteTarget.id);
        await onRefresh();
        flashSuccess(`Book "${deleteTarget.itemName}" deleted completely.`);
      } else if (deleteTarget.type === "journal") {
        await deleteAdminJournal(deleteTarget.id);
        await onRefresh();
        flashSuccess(`Journal "${deleteTarget.itemName}" deleted completely.`);
      } else if (deleteTarget.type === "department") {
        onDeleteDepartment(department);
      }
      setDeleteTarget(null);
    } catch (err: unknown) {
      flashError((err as Error).message || `Failed to delete ${deleteTarget.type}.`);
    } finally {
      setIsDeletingTarget(false);
    }
  };

  // --- UNIFIED DIRECT UPLOAD (BULK & INDIVIDUAL COMBINED) ---
  const [isProcessingUpload, setIsProcessingUpload] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState<string | null>(null);
  const [uploadProgressPercent, setUploadProgressPercent] = useState<number | null>(null);
  const [uploadBatchSummary, setUploadBatchSummary] = useState<{
    targetType: "book" | "journal";
    total: number;
    success: number;
    failed: Array<{ name: string; reason: string }>;
  } | null>(null);
  const uploadAbortRef = React.useRef<AbortController | null>(null);

  const cancelDirectUpload = () => {
    if (uploadAbortRef.current) {
      uploadAbortRef.current.abort();
      uploadAbortRef.current = null;
    }
    setIsProcessingUpload(false);
    setUploadProgressText(null);
    setUploadProgressPercent(null);
    flashError("Bulk upload was stopped by administrator.");
  };

  const handleDirectUploadFiles = async (fileList: FileList | File[] | null, targetType: "book" | "journal") => {
    if (!fileList || (fileList instanceof FileList && fileList.length === 0) || (Array.isArray(fileList) && fileList.length === 0)) return;
    const files = Array.from(fileList);
    setIsProcessingUpload(true);
    setUploadBatchSummary(null);

    const controller = new AbortController();
    uploadAbortRef.current = controller;

    let successCount = 0;
    const failedFiles: Array<{ name: string; reason: string }> = [];

    for (let i = 0; i < files.length; i++) {
      if (controller.signal.aborted) {
        break;
      }

      const file = files[i];
      setUploadProgressPercent(Math.round((i / files.length) * 100));
      setUploadProgressText(`Uploading ${i + 1} of ${files.length}: "${file.name}"...`);

      try {
        // 1. Upload document file & extract metadata with signal & progress
        const docMeta = await uploadLibraryDocument(file, {
          signal: controller.signal,
          onProgress: (info) => {
            const overallPercent = Math.min(
              99,
              Math.round((i / files.length) * 100 + (info.percent / files.length))
            );
            setUploadProgressPercent(overallPercent);
            setUploadProgressText(
              info.percent >= 98
                ? `Standardizing & extracting metadata for "${file.name}" (${i + 1}/${files.length})...`
                : `Uploading "${file.name}" (${info.percent}% - ${i + 1}/${files.length})...`
            );
          },
        });

        // 2. Generate cover thumbnail if PDF with error fallback
        let coverImageUrl: string | undefined = undefined;
        if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
          try {
            setUploadProgressText(`Extracting cover thumbnail for "${file.name}" (${i + 1}/${files.length})...`);
            const thumb = await generatePdfThumbnailFromFile(file, 480);
            const uploadedThumb = await uploadGeneratedPdfThumbnail(thumb.file);
            coverImageUrl = uploadedThumb || thumb.dataUrl;
          } catch (thumbErr) {
            console.warn(`Could not generate thumbnail for "${file.name}":`, thumbErr);
          }
        }

        const titleToUse = docMeta.suggested_title || file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
        const authorOrPub = docMeta.suggested_author || docMeta.suggested_publisher || (targetType === "book" ? "Faculty Editorial Board" : "AFIT Research Press");
        const yearToUse = docMeta.suggested_year || new Date().getFullYear();

        if (targetType === "book") {
          await createAdminBook({
            title: titleToUse,
            author: authorOrPub,
            department_id: department.id,
            category: department.name,
            description: docMeta.abstract || `Official academic textbook cataloged for ${department.name}.`,
            file_path: docMeta.url,
            file_size: docMeta.file_size || `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
            cover_image: coverImageUrl,
            publication_year: Number(yearToUse) || new Date().getFullYear(),
            publisher: docMeta.suggested_publisher || "AFIT Academic Press",
            edition: "1st Edition",
            status: "published",
          });
        } else {
          await createAdminJournal({
            title: titleToUse,
            publisher: authorOrPub,
            department_id: department.id,
            category: department.name,
            description: docMeta.abstract || `Peer-reviewed proceedings cataloged under ${department.name}.`,
            file_path: docMeta.url,
            file_size: docMeta.file_size || `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
            cover_image: coverImageUrl,
            issn: undefined,
            volume: "Vol. 1",
            issue: "Issue 1",
            publication_date: new Date().toISOString().split("T")[0],
            status: "published",
          });
        }

        successCount++;
      } catch (err: unknown) {
        if (controller.signal.aborted || (err as { name?: string })?.name === "AbortError") {
          break;
        }
        const errorMsg = err instanceof Error ? err.message : "Upload processing failed";
        console.error(`Failed to process "${file.name}":`, err);
        failedFiles.push({ name: file.name, reason: errorMsg });
      }
    }

    uploadAbortRef.current = null;
    setIsProcessingUpload(false);
    setUploadProgressText(null);
    setUploadProgressPercent(null);

    if (successCount > 0) {
      await onRefresh();
    }

    if (failedFiles.length > 0) {
      setUploadBatchSummary({
        targetType,
        total: files.length,
        success: successCount,
        failed: failedFiles,
      });
      if (successCount > 0) {
        flashSuccess(`Cataloged ${successCount} of ${files.length} documents. Review ${failedFiles.length} item(s) that encountered issues below.`);
      } else {
        flashError(`All ${files.length} document(s) encountered issues during upload. Review details below.`);
      }
    } else if (successCount > 0) {
      flashSuccess(`Successfully cataloged all ${successCount} ${targetType === "book" ? "book(s)" : "journal(s)"} with cover page & metadata!`);
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* TOP NAVIGATION & HEADER */}
      <div className="flex flex-col gap-4 border-b border-border pb-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={activeSubTab === "overview" ? onBack : () => setActiveSubTab("overview")}
              className="gap-2 rounded-xl text-xs font-semibold shadow-2xs hover:bg-muted"
            >
              <ArrowLeft className="size-4" />
              <span>Back</span>
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to={`/departments/${department.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-muted/40 hover:bg-muted px-3 py-1.5 text-xs font-semibold text-foreground transition-colors"
            >
              <span>View Public Page</span>
              <ExternalLink className="size-3.5 text-muted-foreground" />
            </Link>
          </div>
        </div>

        {/* DEPARTMENT TITLE HEADER */}
        <div className="pt-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold font-serif text-foreground tracking-tight">
            {department.name}
          </h1>
        </div>
      </div>

      {/* OVERVIEW SCREEN: TWO TILES + LONG EDIT TILE BUTTON */}
      {activeSubTab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-6">
            {/* Books Tile */}
            <div
              onClick={() => setActiveSubTab("books")}
              className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-border/80 bg-card p-6 sm:p-8 shadow-2xs hover:shadow-xl hover:border-primary/60 transition-all duration-300 cursor-pointer text-left"
              style={{ borderTop: `4px solid ${deptColor}` }}
            >
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                  <BookOpen className="size-6 sm:size-7" />
                </div>
                <span className="text-xs font-semibold text-muted-foreground group-hover:text-primary">Open →</span>
              </div>
              <div>
                <h3 className="text-lg sm:text-2xl font-bold font-serif text-foreground">Books</h3>
                <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                  {deptBooks.length} {deptBooks.length === 1 ? "Book" : "Books"} available
                </p>
              </div>
            </div>

            {/* Journals Tile */}
            <div
              onClick={() => setActiveSubTab("journals")}
              className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-border/80 bg-card p-6 sm:p-8 shadow-2xs hover:shadow-xl hover:border-primary/60 transition-all duration-300 cursor-pointer text-left"
              style={{ borderTop: `4px solid ${deptColor}` }}
            >
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <Newspaper className="size-6 sm:size-7" />
                </div>
                <span className="text-xs font-semibold text-muted-foreground group-hover:text-primary">Open →</span>
              </div>
              <div>
                <h3 className="text-lg sm:text-2xl font-bold font-serif text-foreground">Journals</h3>
                <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                  {deptJournals.length} {deptJournals.length === 1 ? "Journal" : "Journals"} available
                </p>
              </div>
            </div>
          </div>

          {/* Long Button for Editing Department Tile and Info */}
          <div
            onClick={() => setActiveSubTab("tile")}
            className="group flex items-center justify-between w-full rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-2xs hover:shadow-lg hover:border-primary/50 transition-all cursor-pointer text-left"
          >
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-primary/10 text-primary">
                <Palette className="size-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold font-serif text-foreground">Edit Department Tile & Info</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Customize department name, slug, description, color, and cover image</p>
              </div>
            </div>
            <span className="text-xs font-semibold text-primary group-hover:translate-x-1 transition-transform">Configure Tile →</span>
          </div>
        </div>
      )}

      {/* SUB-TAB 1: BOOKS COLLECTION (WITH HUGE DRAG & DROP UPLOAD AT TOP) */}
      {activeSubTab === "books" && (
        <div className="space-y-8">
          <div className="space-y-1">
            <h2 className="text-xl font-bold font-serif text-foreground">Books in {department.name}</h2>
            <p className="text-xs text-muted-foreground">
              Drag and drop any PDF or Word documents below to upload instantly, or use individual upload options.
            </p>
          </div>

          {/* Huge Drag and Drop Upload Field */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleDirectUploadFiles(e.dataTransfer.files, "book");
            }}
            className="relative rounded-2xl border-2 border-dashed border-primary/50 bg-primary/5 p-10 text-center transition-all hover:bg-primary/10 cursor-pointer"
            onClick={() => {
              document.getElementById("book-direct-file-input")?.click();
            }}
          >
            <FolderUp className="size-12 text-primary mx-auto mb-3 animate-bounce" />
            <h3 className="text-base sm:text-lg font-bold font-serif text-foreground">
              Drag & Drop Single or Multiple Textbooks Here
            </h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
              Drop one or multiple files to upload instantly under <strong className="text-foreground">{department.name}</strong> as Books. Automatically extracts metadata and generates cover pages. Recommended under 4.5MB per document.
            </p>

            {isProcessingUpload && uploadProgressText && (
              <div className="mt-4 p-4 bg-primary/10 rounded-2xl text-xs font-medium text-primary max-w-lg mx-auto border border-primary/20 space-y-2.5" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <Loader2 className="size-4 animate-spin shrink-0 text-primary" />
                    <span className="font-semibold truncate">{uploadProgressText}</span>
                  </div>
                  {uploadProgressPercent !== null && (
                    <span className="font-bold text-xs shrink-0 text-primary/80">{uploadProgressPercent}%</span>
                  )}
                </div>
                {uploadProgressPercent !== null && (
                  <div className="w-full h-1.5 bg-primary/20 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-300 rounded-full"
                      style={{ width: `${Math.max(5, uploadProgressPercent)}%` }}
                    />
                  </div>
                )}
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={cancelDirectUpload}
                    className="text-[11px] font-semibold text-destructive hover:underline"
                  >
                    Cancel Remaining Uploads
                  </button>
                </div>
              </div>
            )}

            {uploadBatchSummary && uploadBatchSummary.targetType === "book" && (
              <div
                className="mt-4 p-4 bg-card rounded-2xl text-xs text-foreground max-w-lg mx-auto border border-border shadow-md text-left space-y-2 animate-in fade-in"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-bold">
                    <CheckCircle2 className="size-4 text-emerald-600" />
                    <span>Upload Batch Finished: {uploadBatchSummary.success} of {uploadBatchSummary.total} saved</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUploadBatchSummary(null)}
                    className="text-muted-foreground hover:text-foreground text-xs p-1"
                    title="Dismiss"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                {uploadBatchSummary.failed.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-semibold text-destructive flex items-center gap-1">
                      <AlertCircle className="size-3.5 shrink-0" />
                      <span>{uploadBatchSummary.failed.length} document(s) could not be uploaded:</span>
                    </p>
                    <div className="max-h-28 overflow-y-auto space-y-1 rounded-lg bg-destructive/5 p-2 border border-destructive/15">
                      {uploadBatchSummary.failed.map((f, idx) => (
                        <div key={idx} className="text-[11px] text-destructive/90 flex justify-between gap-2">
                          <span className="font-medium truncate max-w-[200px]" title={f.name}>• {f.name}</span>
                          <span className="text-muted-foreground text-[10px] shrink-0">{f.reason}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-center gap-3" onClick={(e) => e.stopPropagation()}>
              <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-2xs hover:bg-primary/90 transition-colors">
                <Upload className="size-3.5" />
                <span>Select File(s)</span>
                <input
                  id="book-direct-file-input"
                  type="file"
                  multiple
                  accept=".pdf,.doc,.docx"
                  onChange={(e) => handleDirectUploadFiles(e.target.files, "book")}
                  disabled={isProcessingUpload}
                  className="sr-only"
                />
              </label>
              <Button variant="outline" onClick={openAddBook} className="gap-2 text-xs">
                <Plus className="size-4" /> Manual Book Entry
              </Button>
            </div>
          </div>

          {/* Book Search Bar & List */}
          <div className="space-y-4 pt-4 border-t border-border">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <h3 className="text-base font-bold font-serif text-foreground">Cataloged Books ({deptBooks.length})</h3>
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search books..."
                  value={bookSearch}
                  onChange={(e) => setBookSearch(e.target.value)}
                  className="w-full rounded-xl border border-border bg-card pl-10 pr-4 py-2 text-xs sm:text-sm text-foreground shadow-2xs focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {filteredBooks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-muted/20 p-12 text-center">
                <BookOpen className="size-10 text-muted-foreground/50 mx-auto mb-3" />
                <h4 className="text-sm font-bold text-foreground">No books cataloged yet</h4>
                <p className="text-xs text-muted-foreground mt-1">Use the drag and drop area above to add books.</p>
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-border bg-muted/40 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        <th className="p-4 w-20">Cover</th>
                        <th className="p-4">Title & Details</th>
                        <th className="p-4">Author</th>
                        <th className="p-4">Year</th>
                        <th className="p-4">File</th>
                        <th className="p-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border text-xs sm:text-sm">
                      {filteredBooks.map((bk) => (
                        <tr key={bk.id} className="hover:bg-muted/20 transition-colors">
                          <td className="p-4">
                            <div className="w-12 h-16 rounded overflow-hidden shadow-2xs bg-muted/50 border border-border/80">
                              <BookCoverThumbnail
                                title={bk.title}
                                author={bk.author || undefined}
                                coverImage={bk.cover_image}
                                filePath={bk.file_path}
                                category={bk.category}
                                aspectRatio="none"
                                className="h-full w-full object-cover"
                                documentId={bk.id}
                                documentType="book"
                              />
                            </div>
                          </td>
                          <td className="p-4 max-w-xs">
                            <p className="font-bold text-foreground font-serif line-clamp-2">{bk.title}</p>
                            {bk.description && <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">{bk.description}</p>}
                          </td>
                          <td className="p-4 text-foreground/90">{bk.author || "Faculty Board"}</td>
                          <td className="p-4 text-muted-foreground">{bk.publication_year || "—"}</td>
                          <td className="p-4 text-xs">
                            {isDocumentAttached(bk.file_path) ? (
                              <a
                                href={`/api/documents/download?id=${bk.id}&type=book&inline=true`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-2xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors"
                                title="Open document PDF in new tab"
                              >
                                <FileText className="size-3" />
                                <span>{bk.file_size || "PDF"}</span>
                              </a>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-2xs font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20"
                                title="No digital file attached yet"
                              >
                                <AlertCircle className="size-3 text-amber-500" />
                                <span>Missing File</span>
                              </span>
                            )}
                          </td>
                          <td className="p-4 text-right space-x-1 whitespace-nowrap">
                            <Button type="button" variant="ghost" size="sm" onClick={() => openEditBook(bk)} title="Edit">
                              <Edit className="size-4" />
                            </Button>
                            <Button type="button" variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10" onClick={(e) => { e.stopPropagation(); handleDeleteBookItem(bk); }} title="Delete">
                              <Trash2 className="size-4" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: RESEARCH JOURNALS (WITH HUGE DRAG & DROP UPLOAD AT TOP) */}
      {activeSubTab === "journals" && (
        <div className="space-y-8">
          <div className="space-y-1">
            <h2 className="text-xl font-bold font-serif text-foreground">Research Journals in {department.name}</h2>
            <p className="text-xs text-muted-foreground">
              Drag and drop research papers or periodicals below, or use individual upload options.
            </p>
          </div>

          {/* Huge Drag and Drop Upload Field */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleDirectUploadFiles(e.dataTransfer.files, "journal");
            }}
            className="relative rounded-2xl border-2 border-dashed border-emerald-500/50 bg-emerald-500/5 p-10 text-center transition-all hover:bg-emerald-500/10 cursor-pointer"
            onClick={() => {
              document.getElementById("journal-direct-file-input")?.click();
            }}
          >
            <FolderUp className="size-12 text-emerald-600 mx-auto mb-3 animate-bounce" />
            <h3 className="text-base sm:text-lg font-bold font-serif text-foreground">
              Drag & Drop Single or Multiple Journal Papers Here
            </h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
              Drop one or multiple files to upload instantly under <strong className="text-foreground">{department.name}</strong> as Journals. Automatically extracts metadata and generates cover pages. Recommended under 4.5MB per document.
            </p>

            {isProcessingUpload && uploadProgressText && (
              <div className="mt-4 p-4 bg-emerald-500/10 rounded-2xl text-xs font-medium text-emerald-700 dark:text-emerald-300 max-w-lg mx-auto border border-emerald-500/20 space-y-2.5" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <Loader2 className="size-4 animate-spin shrink-0 text-emerald-600" />
                    <span className="font-semibold truncate">{uploadProgressText}</span>
                  </div>
                  {uploadProgressPercent !== null && (
                    <span className="font-bold text-xs shrink-0 text-emerald-700/80 dark:text-emerald-300/80">{uploadProgressPercent}%</span>
                  )}
                </div>
                {uploadProgressPercent !== null && (
                  <div className="w-full h-1.5 bg-emerald-500/20 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all duration-300 rounded-full"
                      style={{ width: `${Math.max(5, uploadProgressPercent)}%` }}
                    />
                  </div>
                )}
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={cancelDirectUpload}
                    className="text-[11px] font-semibold text-destructive hover:underline"
                  >
                    Cancel Remaining Uploads
                  </button>
                </div>
              </div>
            )}

            {uploadBatchSummary && uploadBatchSummary.targetType === "journal" && (
              <div
                className="mt-4 p-4 bg-card rounded-2xl text-xs text-foreground max-w-lg mx-auto border border-border shadow-md text-left space-y-2 animate-in fade-in"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-bold">
                    <CheckCircle2 className="size-4 text-emerald-600" />
                    <span>Upload Batch Finished: {uploadBatchSummary.success} of {uploadBatchSummary.total} saved</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUploadBatchSummary(null)}
                    className="text-muted-foreground hover:text-foreground text-xs p-1"
                    title="Dismiss"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                {uploadBatchSummary.failed.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-semibold text-destructive flex items-center gap-1">
                      <AlertCircle className="size-3.5 shrink-0" />
                      <span>{uploadBatchSummary.failed.length} document(s) could not be uploaded:</span>
                    </p>
                    <div className="max-h-28 overflow-y-auto space-y-1 rounded-lg bg-destructive/5 p-2 border border-destructive/15">
                      {uploadBatchSummary.failed.map((f, idx) => (
                        <div key={idx} className="text-[11px] text-destructive/90 flex justify-between gap-2">
                          <span className="font-medium truncate max-w-[200px]" title={f.name}>• {f.name}</span>
                          <span className="text-muted-foreground text-[10px] shrink-0">{f.reason}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-center gap-3" onClick={(e) => e.stopPropagation()}>
              <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-700 transition-colors">
                <Upload className="size-3.5" />
                <span>Select File(s)</span>
                <input
                  id="journal-direct-file-input"
                  type="file"
                  multiple
                  accept=".pdf,.doc,.docx"
                  onChange={(e) => handleDirectUploadFiles(e.target.files, "journal")}
                  disabled={isProcessingUpload}
                  className="sr-only"
                />
              </label>
              <Button variant="outline" onClick={openAddJournal} className="gap-2 text-xs">
                <Plus className="size-4" /> Manual Journal Entry
              </Button>
            </div>
          </div>

          {/* Journal Search Bar & List */}
          <div className="space-y-4 pt-4 border-t border-border">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <h3 className="text-base font-bold font-serif text-foreground">Cataloged Journals ({deptJournals.length})</h3>
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search journals..."
                  value={journalSearch}
                  onChange={(e) => setJournalSearch(e.target.value)}
                  className="w-full rounded-xl border border-border bg-card pl-10 pr-4 py-2 text-xs sm:text-sm text-foreground shadow-2xs focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {filteredJournals.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-muted/20 p-12 text-center">
                <Newspaper className="size-10 text-muted-foreground/50 mx-auto mb-3" />
                <h4 className="text-sm font-bold text-foreground">No journals cataloged yet</h4>
                <p className="text-xs text-muted-foreground mt-1">Use the drag and drop area above to add research papers.</p>
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-border bg-muted/40 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        <th className="p-4 w-20">Cover</th>
                        <th className="p-4">Journal Title</th>
                        <th className="p-4">Publisher</th>
                        <th className="p-4">Vol / Issue</th>
                        <th className="p-4">File</th>
                        <th className="p-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border text-xs sm:text-sm">
                      {filteredJournals.map((j) => (
                        <tr key={j.id} className="hover:bg-muted/20 transition-colors">
                          <td className="p-4">
                            <div className="w-12 h-16 rounded overflow-hidden shadow-2xs bg-muted/50 border border-border/80">
                              <BookCoverThumbnail
                                title={j.title}
                                author={j.publisher || undefined}
                                coverImage={j.cover_image}
                                filePath={j.file_path}
                                category="Journal"
                                aspectRatio="none"
                                className="h-full w-full object-cover"
                                documentId={j.id}
                                documentType="journal"
                              />
                            </div>
                          </td>
                          <td className="p-4 max-w-xs">
                            <p className="font-bold text-foreground font-serif line-clamp-2">{j.title}</p>
                            {j.description && <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">{j.description}</p>}
                          </td>
                          <td className="p-4 text-foreground/90">{j.publisher || "AFIT Press"}</td>
                          <td className="p-4 text-muted-foreground text-xs">{j.volume || "Vol. 1"} {j.issue ? `• ${j.issue}` : ""}</td>
                          <td className="p-4 text-xs">
                            {isDocumentAttached(j.file_path) ? (
                              <a
                                href={`/api/documents/download?id=${j.id}&type=journal&inline=true`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-2xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors"
                                title="Open document PDF in new tab"
                              >
                                <FileText className="size-3" />
                                <span>{j.file_size || "PDF"}</span>
                              </a>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-2xs font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20"
                                title="No digital file attached yet"
                              >
                                <AlertCircle className="size-3 text-amber-500" />
                                <span>Missing File</span>
                              </span>
                            )}
                          </td>
                          <td className="p-4 text-right space-x-1 whitespace-nowrap">
                            <Button type="button" variant="ghost" size="sm" onClick={() => openEditJournal(j)} title="Edit">
                              <Edit className="size-4" />
                            </Button>
                            <Button type="button" variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10" onClick={(e) => { e.stopPropagation(); handleDeleteJournalItem(j); }} title="Delete">
                              <Trash2 className="size-4" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: EDIT DEPARTMENT TILE & INFO */}
      {activeSubTab === "tile" && (
        <div className="grid lg:grid-cols-3 gap-8">
          {/* Left Form (2 cols) */}
          <div className="lg:col-span-2 rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h2 className="text-lg font-bold font-serif text-foreground mb-1">
              Edit Department Tile Settings
            </h2>
            <p className="text-xs text-muted-foreground mb-6">
              Update how this department tile appears across the admin dashboard and public directories.
            </p>

            <form onSubmit={handleSaveTile} className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Department Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={deptName}
                    onChange={(e) => setDeptName(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-primary font-medium"
                    placeholder="e.g. Artificial Intelligence"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Slug / URL Path
                  </label>
                  <input
                    type="text"
                    value={deptSlug}
                    onChange={(e) => setDeptSlug(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-sm font-mono text-foreground focus:ring-2 focus:ring-primary"
                    placeholder="e.g. artificial-intelligence"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                  Research & Academic Description
                </label>
                <textarea
                  rows={3}
                  value={deptDesc}
                  onChange={(e) => setDeptDesc(e.target.value)}
                  className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-primary leading-relaxed"
                  placeholder="Summary of research focus, laboratories, and degree program literature..."
                />
              </div>

              {/* Accent Theme Color */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                  Department Accent Color
                </label>
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setDeptColor(preset.value)}
                      className={`h-8 px-3 rounded-lg text-xs font-semibold text-white flex items-center gap-1.5 transition-transform ${
                        deptColor === preset.value ? "scale-105 ring-2 ring-foreground ring-offset-2" : "opacity-85 hover:opacity-100"
                      }`}
                      style={{ backgroundColor: preset.value }}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={deptColor}
                    onChange={(e) => setDeptColor(e.target.value)}
                    className="size-9 rounded-lg border border-border cursor-pointer p-0.5 bg-card"
                  />
                  <input
                    type="text"
                    value={deptColor}
                    onChange={(e) => setDeptColor(e.target.value)}
                    className="w-32 rounded-xl border border-border bg-muted/30 px-3 py-1.5 text-xs font-mono text-foreground focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>

              {/* Cover / Background Image */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                  Department Tile Background Image
                </label>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                  <label className="relative flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/30 px-4 py-2.5 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors">
                    <Upload className="size-3.5 text-primary" />
                    <span>{isUploadingImage ? "Uploading..." : "Upload New Image"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleTileImageUpload}
                      disabled={isUploadingImage}
                      className="sr-only"
                    />
                  </label>
                  {isUploadingImage && <Loader2 className="size-4 animate-spin text-primary" />}

                  {deptImage && (
                    <div className="flex items-center gap-2">
                      <img
                        src={deptImage}
                        alt="Preview"
                        className="size-10 rounded-lg object-cover border border-border shadow-2xs"
                        referrerPolicy="no-referrer"
                      />
                      <button
                        type="button"
                        onClick={() => setDeptImage("")}
                        className="text-xs text-destructive hover:underline"
                      >
                        Remove image
                      </button>
                    </div>
                  )}
                </div>
                <input
                  type="text"
                  placeholder="Or enter image URL (https://...)"
                  value={deptImage}
                  onChange={(e) => setDeptImage(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs text-foreground focus:ring-2 focus:ring-primary font-mono"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Display Order
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={deptOrder}
                    onChange={(e) => setDeptOrder(parseInt(e.target.value, 10) || 1)}
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-sm text-foreground focus:ring-2 focus:ring-primary"
                  />
                </div>

                <div className="flex items-center h-full pt-6">
                  <label className="relative flex items-center gap-3 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={deptVisible}
                      onChange={(e) => setDeptVisible(e.target.checked)}
                      className="size-4 rounded border-border text-primary focus:ring-primary"
                    />
                    <span className="text-sm font-semibold text-foreground">
                      Visible in Public Catalog & Directory
                    </span>
                  </label>
                </div>
              </div>

              <div className="pt-4 border-t border-border flex justify-end">
                <Button type="submit" disabled={isSavingTile} className="gap-2 px-6">
                  {isSavingTile ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                  <span>{isSavingTile ? "Saving..." : "Save Department Tile"}</span>
                </Button>
              </div>
            </form>

            {/* Danger Zone: Delete Department */}
            <div className="mt-8 pt-6 border-t border-destructive/20">
              <h3 className="text-sm font-bold font-serif text-destructive mb-1">Danger Zone</h3>
              <p className="text-xs text-muted-foreground mb-4">
                Permanently remove this department and its configuration.
              </p>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => onDeleteDepartment(department)}
                className="gap-2 text-xs"
              >
                <Trash2 className="size-4" />
                <span>Delete Department</span>
              </Button>
            </div>
          </div>

          {/* Right Live Tile Preview (1 col) */}
          <div className="space-y-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                Live Tile Preview (Admin & Public)
              </h3>
              <p className="text-xs text-muted-foreground">
                This is how the department tile will appear in the 2-per-row grid and directory:
              </p>
            </div>

            {/* Simulated 2-per-row admin tile */}
            <div
              className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-all"
              style={{ borderTop: `4px solid ${deptColor}` }}
            >
              {deptImage && (
                <div className="relative h-28 w-full overflow-hidden bg-muted/40">
                  <img
                    src={deptImage}
                    alt={deptName}
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                  <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-white text-xs font-medium">
                    <span className="bg-black/50 px-2 py-0.5 rounded backdrop-blur-xs font-mono text-[10px]">
                      /{deptSlug}
                    </span>
                    <span className="bg-black/50 px-2 py-0.5 rounded backdrop-blur-xs text-[10px]">
                      {deptVisible ? "Visible" : "Hidden"}
                    </span>
                  </div>
                </div>
              )}

              <div className="p-4 space-y-2">
                <h4 className="font-bold text-base font-serif text-foreground leading-snug">
                  {deptName || "Department Title"}
                </h4>
                <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                  {deptDesc || "Department description will appear here..."}
                </p>

                <div className="pt-3 border-t border-border/70 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground font-medium">
                    📚 {deptBooks.length} Books • 📄 {deptJournals.length} Journals
                  </span>
                  <span className="text-primary font-semibold">Active Hub →</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}



      {/* ADD / EDIT BOOK MODAL */}
      {isBookModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-4 mb-4">
              <div>
                <h3 className="text-lg font-bold font-serif text-foreground">
                  {editingBook ? `Edit Book: "${editingBook.title}"` : `Add Book to ${department.name}`}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Assigned directly to the {department.name} catalog.
                </p>
              </div>
              <button
                onClick={() => setIsBookModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBook} className="space-y-4">
              {/* Document File Uploader */}
              <div className="rounded-xl border border-dashed border-border bg-muted/20 p-4">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Upload Book Document (PDF / DOCX)
                </label>
                <div className="flex items-center gap-3">
                  <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors">
                    <Upload className="size-3.5" />
                    <span>{isUploadingBookDoc ? "Extracting..." : "Choose File"}</span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx"
                      onChange={handleBookFileSelect}
                      disabled={isUploadingBookDoc}
                      className="sr-only"
                    />
                  </label>
                  {isUploadingBookDoc && <Loader2 className="size-4 animate-spin text-primary" />}
                  {bookFile && (
                    <span className="text-xs text-foreground font-mono truncate max-w-xs">
                      {bookFile.name}
                    </span>
                  )}
                  {isDocumentAttached(bookFilePath) ? (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium truncate max-w-xs flex items-center gap-1">
                      <CheckCircle2 className="size-3.5 shrink-0" /> File uploaded & ready
                    </span>
                  ) : editingBook ? (
                    <span className="text-xs text-amber-600 dark:text-amber-400 font-semibold truncate max-w-xs flex items-center gap-1">
                      <AlertCircle className="size-3.5 shrink-0" /> No document file attached yet
                    </span>
                  ) : null}
                </div>
                {bookProgress && (
                  <div className="mt-2 space-y-1">
                    <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                      <div
                        className="bg-primary h-full transition-all duration-300"
                        style={{ width: `${bookProgress.percent}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-muted-foreground">{bookProgress.stage}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Book Title *
                </label>
                <input
                  type="text"
                  required
                  value={bookTitle}
                  onChange={(e) => setBookTitle(e.target.value)}
                  className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary"
                  placeholder="e.g. Advanced Autonomous Flight Control"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Author(s)
                  </label>
                  <input
                    type="text"
                    value={bookAuthor}
                    onChange={(e) => setBookAuthor(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary"
                    placeholder="e.g. Dr. A. Vance, Col. T. Smith"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Publisher
                  </label>
                  <input
                    type="text"
                    value={bookPublisher}
                    onChange={(e) => setBookPublisher(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary"
                    placeholder="e.g. AFIT Academic Press"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Publication Year
                  </label>
                  <input
                    type="number"
                    value={bookYear}
                    onChange={(e) => setBookYear(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary"
                    placeholder="e.g. 2026"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    ISBN
                  </label>
                  <input
                    type="text"
                    value={bookIsbn}
                    onChange={(e) => setBookIsbn(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary font-mono"
                    placeholder="978-..."
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Edition
                  </label>
                  <input
                    type="text"
                    value={bookEdition}
                    onChange={(e) => setBookEdition(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary"
                    placeholder="1st Edition"
                  />
                </div>
              </div>

              {/* Cover Image & Abstract */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Abstract / Summary
                  </label>
                  <button
                    type="button"
                    onClick={handleRegenerateBookAbstract}
                    disabled={isGeneratingBookAbstract}
                    className="text-xs text-primary hover:underline font-semibold flex items-center gap-1"
                  >
                    {isGeneratingBookAbstract ? <Loader2 className="size-3 animate-spin" /> : <Sparkles className="size-3" />}
                    <span>AI Generate Abstract</span>
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={bookDesc}
                  onChange={(e) => setBookDesc(e.target.value)}
                  className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary"
                  placeholder="Comprehensive description of book contents and curriculum coverage..."
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Cover Image URL (or Auto-Extracted from PDF Page 1)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={bookCoverUrl}
                    onChange={(e) => setBookCoverUrl(e.target.value)}
                    placeholder="https://... or auto-extracted"
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-xs text-foreground focus:ring-2 focus:ring-primary font-mono"
                  />
                  {bookCoverUrl && (
                    <img
                      src={bookCoverUrl}
                      alt="Cover"
                      className="size-9 rounded object-cover border border-border shrink-0"
                    />
                  )}
                </div>
                {isGeneratingBookThumb && (
                  <p className="text-[10px] text-primary flex items-center gap-1 mt-1">
                    <Loader2 className="size-3 animate-spin" /> Generating cover thumbnail from PDF page 1...
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-border">
                <Button type="button" variant="ghost" onClick={() => setIsBookModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isSavingBook} className="gap-2">
                  {isSavingBook ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                  <span>{isSavingBook ? "Saving..." : editingBook ? "Save Changes" : "Create Book"}</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT JOURNAL MODAL */}
      {isJournalModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-4 mb-4">
              <div>
                <h3 className="text-lg font-bold font-serif text-foreground">
                  {editingJournal ? `Edit Journal: "${editingJournal.title}"` : `Add Journal to ${department.name}`}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Assigned directly to the {department.name} catalog.
                </p>
              </div>
              <button
                onClick={() => setIsJournalModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-5" />
              </button>
            </div>

            <form onSubmit={handleSaveJournal} className="space-y-4">
              {/* Document File Uploader */}
              <div className="rounded-xl border border-dashed border-border bg-muted/20 p-4">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Upload Journal Document (PDF / DOCX)
                </label>
                <div className="flex items-center gap-3">
                  <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors">
                    <Upload className="size-3.5" />
                    <span>{isUploadingJournalDoc ? "Extracting..." : "Choose File"}</span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx"
                      onChange={handleJournalFileSelect}
                      disabled={isUploadingJournalDoc}
                      className="sr-only"
                    />
                  </label>
                  {isUploadingJournalDoc && <Loader2 className="size-4 animate-spin text-primary" />}
                  {isDocumentAttached(journalFilePath) ? (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium truncate max-w-xs flex items-center gap-1">
                      <CheckCircle2 className="size-3.5 shrink-0" /> File uploaded & ready
                    </span>
                  ) : editingJournal ? (
                    <span className="text-xs text-amber-600 dark:text-amber-400 font-semibold truncate max-w-xs flex items-center gap-1">
                      <AlertCircle className="size-3.5 shrink-0" /> No document file attached yet
                    </span>
                  ) : null}
                </div>
                {journalProgress && (
                  <div className="mt-2 space-y-1">
                    <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                      <div
                        className="bg-primary h-full transition-all duration-300"
                        style={{ width: `${journalProgress.percent}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-muted-foreground">{journalProgress.stage}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Journal / Monograph Title *
                </label>
                <input
                  type="text"
                  required
                  value={journalTitle}
                  onChange={(e) => setJournalTitle(e.target.value)}
                  className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary"
                  placeholder="e.g. Journal of Aerospace Propulsion & Space Dynamics"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Publisher / Editorial Board
                  </label>
                  <input
                    type="text"
                    value={journalPublisher}
                    onChange={(e) => setJournalPublisher(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary"
                    placeholder="e.g. AFIT Research Press"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    ISSN
                  </label>
                  <input
                    type="text"
                    value={journalIssn}
                    onChange={(e) => setJournalIssn(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary font-mono"
                    placeholder="e.g. 2456-7890"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Volume
                  </label>
                  <input
                    type="text"
                    value={journalVolume}
                    onChange={(e) => setJournalVolume(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary"
                    placeholder="Vol. 12"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Issue
                  </label>
                  <input
                    type="text"
                    value={journalIssue}
                    onChange={(e) => setJournalIssue(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary"
                    placeholder="Issue 3"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Publication Date
                  </label>
                  <input
                    type="date"
                    value={journalPubDate}
                    onChange={(e) => setJournalPubDate(e.target.value)}
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Abstract / Research Scope
                  </label>
                  <button
                    type="button"
                    onClick={handleRegenerateJournalAbstract}
                    disabled={isGeneratingJournalAbstract}
                    className="text-xs text-primary hover:underline font-semibold flex items-center gap-1"
                  >
                    {isGeneratingJournalAbstract ? <Loader2 className="size-3 animate-spin" /> : <Sparkles className="size-3" />}
                    <span>AI Generate Scope</span>
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={journalDesc}
                  onChange={(e) => setJournalDesc(e.target.value)}
                  className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary"
                  placeholder="Abstract of peer-reviewed articles contained in this publication volume..."
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Cover Image URL (or Auto-Extracted)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={journalCoverUrl}
                    onChange={(e) => setJournalCoverUrl(e.target.value)}
                    placeholder="https://... or auto-extracted"
                    className="w-full rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-xs text-foreground focus:ring-2 focus:ring-primary font-mono"
                  />
                  {journalCoverUrl && (
                    <img
                      src={journalCoverUrl}
                      alt="Cover"
                      className="size-9 rounded object-cover border border-border shrink-0"
                    />
                  )}
                </div>
                {isGeneratingJournalThumb && (
                  <p className="text-[10px] text-primary flex items-center gap-1 mt-1">
                    <Loader2 className="size-3 animate-spin" /> Generating cover thumbnail from PDF page 1...
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-border">
                <Button type="button" variant="ghost" onClick={() => setIsJournalModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isSavingJournal} className="gap-2">
                  {isSavingJournal ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                  <span>{isSavingJournal ? "Saving..." : editingJournal ? "Save Changes" : "Create Journal"}</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Deletions */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={deleteTarget?.title || "Confirm Deletion"}
        description={deleteTarget?.description || "Are you sure you want to proceed? This action cannot be undone."}
        confirmLabel="Delete Permanently"
        cancelLabel="Cancel"
        isLoading={isDeletingTarget}
        onConfirm={handleConfirmDeleteTarget}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
