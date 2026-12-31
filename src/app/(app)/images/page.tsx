"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Sparkles,
  Image as ImageIcon,
  Upload,
  Download,
  Trash2,
  X,
  Loader2,
  AlertTriangle,
  Copy,
  Check,
  Maximize2,
} from "lucide-react";
import { useWorkspace } from "@/components/workspace/WorkspaceProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";
import type { GeneratedImageItem, StoredFileDTO } from "@/types/aster";
import { cn, formatRelativeDate } from "@/lib/utils";

const ASPECT_RATIOS = ["1:1", "16:9", "9:16", "4:3"] as const;
const COUNTS = [1, 2, 3] as const;

interface GalleryImage {
  id: string;
  url: string;
  prompt: string;
  aspectRatio?: string;
  createdAt: string;
}

export default function ImagesStudioPage() {
  const { user, capabilities } = useWorkspace();
  const { toast } = useToast();

  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState<(typeof ASPECT_RATIOS)[number]>("1:1");
  const [count, setCount] = useState<(typeof COUNTS)[number]>(1);
  const [referenceFile, setReferenceFile] = useState<StoredFileDTO | null>(null);
  const [uploadingRef, setUploadingRef] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [loadingGallery, setLoadingGallery] = useState(true);
  const [images, setImages] = useState<GalleryImage[]>([]);
  const [selectedImage, setSelectedImage] = useState<GalleryImage | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const refInputRef = useRef<HTMLInputElement>(null);

  const loadGallery = useCallback(async () => {
    setLoadingGallery(true);
    try {
      const res = await fetch("/api/files?kind=generated_image", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.files)) {
        const mapped: GalleryImage[] = (data.files as StoredFileDTO[]).map((f) => {
          const meta = (f.metadata || {}) as Record<string, unknown>;
          return {
            id: f.id,
            url: f.url,
            prompt:
              typeof meta.prompt === "string" && meta.prompt
                ? meta.prompt
                : f.originalName || f.name,
            aspectRatio:
              typeof meta.aspectRatio === "string" ? meta.aspectRatio : undefined,
            createdAt: f.createdAt,
          };
        });
        setImages(mapped);
      }
    } catch {
      // ignore
    } finally {
      setLoadingGallery(false);
    }
  }, []);

  useEffect(() => {
    loadGallery();
  }, [loadGallery]);

  const handleUploadReference = async (file: File) => {
    setUploadingRef(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/files", { method: "POST", body: formData });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.file) {
        throw new Error(data.error || "Failed to upload reference image");
      }
      setReferenceFile(data.file as StoredFileDTO);
      toast("Reference image attached", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Upload failed", "error");
    } finally {
      setUploadingRef(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || generating) return;

    const sizeMap: Record<(typeof ASPECT_RATIOS)[number], string> = {
      "1:1": "1024x1024",
      "16:9": "1792x1024",
      "9:16": "1024x1792",
      "4:3": "1536x1024",
    };
    const size = sizeMap[aspectRatio] || "1024x1024";
    const fullPrompt = referenceFile
      ? `${trimmed} (Reference image: ${referenceFile.originalName})`
      : trimmed;

    setGenerating(true);
    try {
      const requests = Array.from({ length: count }, () =>
        fetch("/api/images/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: fullPrompt,
            size,
            quality: "standard",
          }),
        }).then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(data.error || "Image generation failed");
          }
          return data;
        })
      );

      const results = await Promise.all(requests);
      const now = new Date().toISOString();
      const added: GalleryImage[] = [];

      for (const data of results) {
        const list: GeneratedImageItem[] = Array.isArray(data.images)
          ? data.images
          : data.image
          ? [data.image]
          : [];
        for (const g of list) {
          added.push({
            id: g.fileId || `gen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            url: g.url,
            prompt: g.prompt || trimmed,
            aspectRatio,
            createdAt: now,
          });
        }
      }

      if (added.length === 0) {
        throw new Error("No images returned by provider");
      }

      setImages((prev) => [...added, ...prev]);
      toast(
        added.length === 1 ? "Image generated" : `Generated ${added.length} images`,
        "success"
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : "Image generation failed", "error");
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (img: GalleryImage) => {
    setImages((prev) => prev.filter((i) => i.id !== img.id));
    if (selectedImage?.id === img.id) setSelectedImage(null);
    try {
      const res = await fetch(`/api/files/${img.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      toast("Image deleted", "info");
    } catch {
      loadGallery();
      toast("Failed to delete image", "error");
    }
  };

  const handleCopyPrompt = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      tabIndex={0}
      className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden aster-atmosphere focus:outline-none"
      data-scroll-container="images"
    >
      <div className="max-w-[1180px] mx-auto px-4 sm:px-8 py-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-[28px] font-medium tracking-[-0.02em] text-[var(--text-primary)]">
              Images
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Generate high-craft visuals and manage your creative gallery.
            </p>
          </div>
          <span className="text-xs text-[var(--text-muted)]">
            {images.length} {images.length === 1 ? "image" : "images"} in gallery
          </span>
        </div>

        {/* Unconfigured Banner */}
        {!capabilities.imageGen && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--status-warning)]/35">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[var(--status-warning)] shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  Image generation model not configured
                </div>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                  {user?.role === "ADMIN"
                    ? "Enable an image-capable model (such as OpenAI DALL-E / gpt-image-1) on a verified provider in Management to generate images."
                    : "Ask your workspace administrator to enable an image generation model in Management."}
                </p>
              </div>
            </div>
            {user?.role === "ADMIN" && (
              <Link
                href="/admin"
                className="shrink-0 inline-flex items-center justify-center px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium hover:bg-[var(--accent-hover)] transition-colors"
              >
                Open Management
              </Link>
            )}
          </div>
        )}

        {/* Prompt Studio Bar */}
        <form
          onSubmit={handleGenerate}
          className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] focus-within:border-[var(--border-strong)] p-4 shadow-[var(--shadow-subtle)] space-y-4"
        >
          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe the image you want Aster to create — lighting, composition, style, mood..."
            disabled={!capabilities.imageGen || generating}
            className="w-full bg-transparent text-[15px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-none focus:outline-none"
          />

          {/* Reference Image Chip */}
          {referenceFile && (
            <div className="inline-flex items-center gap-2.5 pl-2 pr-2 py-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
              <img
                src={referenceFile.url}
                alt={referenceFile.originalName}
                className="w-8 h-8 rounded-md object-cover"
              />
              <div className="text-xs">
                <div className="text-[var(--text-primary)] font-medium truncate max-w-[180px]">
                  {referenceFile.originalName}
                </div>
                <div className="text-[10px] text-[var(--text-muted)]">
                  Reference image
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReferenceFile(null)}
                className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="Remove reference image"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Controls Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Aspect Ratio Selector */}
              <div className="inline-flex items-center p-0.5 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-subtle)]">
                {ASPECT_RATIOS.map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setAspectRatio(ratio)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-xs font-medium transition-colors",
                      aspectRatio === ratio
                        ? "bg-[var(--bg-elevated)] text-[var(--accent)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    {ratio}
                  </button>
                ))}
              </div>

              {/* Count Selector (1-3) */}
              <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-subtle)]">
                <span className="pl-2 pr-1 text-[11px] text-[var(--text-muted)]">
                  Count
                </span>
                {COUNTS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCount(c)}
                    className={cn(
                      "w-7 h-7 rounded-lg text-xs font-medium transition-colors",
                      count === c
                        ? "bg-[var(--bg-elevated)] text-[var(--accent)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    {c}
                  </button>
                ))}
              </div>

              {/* Reference Upload */}
              <input
                ref={refInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadReference(file);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                disabled={uploadingRef || !capabilities.imageGen}
                onClick={() => refInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-subtle)] hover:border-[var(--border-default)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors disabled:opacity-45"
              >
                {uploadingRef ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>Reference</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={!capabilities.imageGen || !prompt.trim() || generating}
              className={cn(
                "inline-flex items-center gap-2 px-5 py-2 rounded-full text-sm font-medium transition-all",
                capabilities.imageGen && prompt.trim() && !generating
                  ? "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] shadow-sm"
                  : "bg-[var(--bg-elevated)] text-[var(--text-muted)] cursor-not-allowed"
              )}
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Generate</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Gallery */}
        {loadingGallery ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-sm text-[var(--text-muted)]">
            <AsterLoadingSpinner size={26} />
            <span>Loading your image gallery...</span>
          </div>
        ) : images.length === 0 ? (
          <div className="py-20 rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)]/40 flex flex-col items-center justify-center text-center px-6">
            <div className="w-12 h-12 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent)] mb-3">
              <ImageIcon className="w-6 h-6" />
            </div>
            <h2 className="text-base font-medium text-[var(--text-primary)]">
              No generated images yet
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-md">
              Enter a prompt above to generate original artwork, product visuals, or UI concepts.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {images.map((img) => (
              <div
                key={img.id}
                className="group relative rounded-2xl overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-all shadow-[var(--shadow-subtle)]"
              >
                <div
                  onClick={() => setSelectedImage(img)}
                  className="aspect-square bg-[var(--bg-sidebar)] overflow-hidden cursor-zoom-in"
                >
                  <img
                    src={img.url}
                    alt={img.prompt}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                  />
                </div>

                {/* Hover Action Overlay */}
                <div className="absolute top-3 right-3 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => setSelectedImage(img)}
                    className="p-2 rounded-lg bg-black/60 hover:bg-black/80 text-white backdrop-blur-sm"
                    title="View fullscreen"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <a
                    href={img.url}
                    download={`aster-${img.id}.png`}
                    className="p-2 rounded-lg bg-black/60 hover:bg-black/80 text-white backdrop-blur-sm"
                    title="Download"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => handleDelete(img)}
                    className="p-2 rounded-lg bg-black/60 hover:bg-red-600/80 text-white backdrop-blur-sm"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="p-3.5">
                  <p className="text-xs text-[var(--text-primary)] line-clamp-2 leading-relaxed">
                    {img.prompt}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span>{formatRelativeDate(img.createdAt)}</span>
                    {img.aspectRatio && (
                      <span className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] font-mono text-[10px]">
                        {img.aspectRatio}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Fullscreen Lightbox Modal */}
      {selectedImage && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
          onClick={() => setSelectedImage(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="relative max-w-4xl w-full flex flex-col items-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedImage(null)}
              className="absolute -top-2 -right-2 p-2 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>

            <img
              src={selectedImage.url}
              alt={selectedImage.prompt}
              className="max-h-[72vh] w-auto rounded-2xl border border-[var(--border-default)] shadow-2xl"
            />

            <div className="w-full max-w-2xl rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                  {selectedImage.prompt}
                </p>
                <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                  {formatRelativeDate(selectedImage.createdAt)}
                  {selectedImage.aspectRatio ? ` · ${selectedImage.aspectRatio}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyPrompt(selectedImage.prompt)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs text-[var(--text-primary)] border border-[var(--border-subtle)]"
                >
                  {copiedPrompt ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[var(--status-success)]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Prompt</span>
                    </>
                  )}
                </button>
                <a
                  href={selectedImage.url}
                  download={`aster-${selectedImage.id}.png`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleDelete(selectedImage)}
                  className="p-1.5 rounded-lg text-[var(--status-error)] hover:bg-[var(--status-error)]/10 border border-[var(--status-error)]/30"
                  title="Delete image"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
