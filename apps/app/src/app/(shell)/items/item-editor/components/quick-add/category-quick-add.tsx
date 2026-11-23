"use client";

import React, { useState } from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { PlusIcon } from "@indisoftpro/ui/components/ui/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import { saveStockCategoryAction } from "../../../actions";
import { useItemEditor } from "../../context/item-context";

export function CategoryQuickAdd({
  onCreated,
}: {
  onCreated?: (categoryId: string) => void;
}) {
  const { bundle, dispatch } = useItemEditor();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSubmitting(true);
    setError(null);

    const res = await saveStockCategoryAction({
      name: name.trim(),
    });

    setIsSubmitting(false);

    if (res.ok) {
      if (res.data) {
        bundle.categories.push(res.data);
        dispatch({
          type: "SET_FIELD",
          field: "stockCategoryId",
          value: res.data.id,
        });
        onCreated?.(res.data.id);
      }
      setName("");
      setOpen(false);
    } else {
      setError(res.error || "Failed to create category");
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            className="h-8 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <PlusIcon className="size-3.5" />
            <span>New category</span>
          </Button>
        }
      />
      <PopoverContent className="w-72 p-4" align="start">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="font-medium text-sm">Add stock category</div>
          {error && <div className="text-destructive text-xs">{error}</div>}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="category-name" className="text-xs">
              Category name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="category-name"
              placeholder="e.g. Bearings, Hardware, Fasteners"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-8 text-xs"
              autoFocus
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setOpen(false)}
              className="h-7 text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting || !name.trim()}
              className="h-7 text-xs"
              loading={isSubmitting}
            >
              Create category
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
