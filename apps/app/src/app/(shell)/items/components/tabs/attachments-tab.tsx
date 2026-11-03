"use client";

import * as React from "react";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { TrashIcon, FileTextIcon, UploadIcon } from "@indisoftpro/ui/components/ui/icons";

export interface ItemAttachment {
  id: string;
  name: string;
  size: string;
  type: string;
  uploadedAt: string;
}

interface AttachmentsTabProps {
  attachments: ItemAttachment[];
  onAttachmentsChange: (attachments: ItemAttachment[]) => void;
}

export function AttachmentsTab({
  attachments,
  onAttachmentsChange,
}: AttachmentsTabProps) {
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const newItems: ItemAttachment[] = Array.from(files).map((f) => ({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: f.name,
      size: `${(f.size / (1024 * 1024)).toFixed(2)} MB`,
      type: f.name.endsWith(".pdf") ? "PDF Document" : "Attachment",
      uploadedAt: new Date().toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    }));
    onAttachmentsChange([...attachments, ...newItems]);
  };

  const removeAttachment = (id: string) => {
    onAttachmentsChange(attachments.filter((a) => a.id !== id));
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Specifications & Compliance Documents</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Attach technical data sheets, BIS certificates, safety data (MSDS), and test reports.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            className="h-8 text-xs gap-1.5"
          >
            <UploadIcon className="size-3.5" />
            Upload Document
          </Button>
          <Input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
            onChange={(e) => handleFiles(e.target.files)}
          />
        </div>

        {/* Drop zone */}
        <div
          onClick={() => fileInputRef.current?.click()}
          className="border border-dashed border-border rounded-lg p-6 flex flex-col items-center justify-center text-center cursor-pointer hover:bg-surface-secondary/40 transition-colors"
        >
          <FileTextIcon className="size-8 text-muted-foreground mb-2" />
          <p className="text-xs font-medium text-foreground">
            Drop spec sheets or certificates here, or click to browse
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Supports PDF, Excel, Word, and images up to 25 MB
          </p>
        </div>

        {/* Attachments List */}
        {attachments.length > 0 && (
          <div className="space-y-2 pt-2">
            <Label className="text-xs font-semibold text-foreground">
              Attached Files ({attachments.length})
            </Label>
            <div className="divide-y divide-border rounded-lg border border-border overflow-hidden">
              {attachments.map((a) => (
                <div key={a.id} className="flex items-center justify-between p-3 bg-card hover:bg-muted/10 text-xs">
                  <div className="flex items-center gap-3">
                    <FileTextIcon className="size-4 text-primary shrink-0" />
                    <div>
                      <p className="font-medium text-foreground">{a.name}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {a.type} · {a.size} · Uploaded on {a.uploadedAt}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => removeAttachment(a.id)}
                    className="size-7 text-muted-foreground hover:text-destructive"
                  >
                    <TrashIcon className="size-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
