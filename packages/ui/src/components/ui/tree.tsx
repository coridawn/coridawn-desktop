"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ChevronRightIcon,
  ChevronDownIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface TreeNode {
  id: string;
  label: string;
  meta?: React.ReactNode;
  icon?: React.ReactNode;
  children?: TreeNode[];
}

export interface TreeProps {
  nodes: TreeNode[];
  selectedId?: string;
  defaultExpandedIds?: string[];
  onSelect?: (node: TreeNode) => void;
  className?: string;
}

export function Tree({
  nodes,
  selectedId,
  defaultExpandedIds = [],
  onSelect,
  className,
}: TreeProps) {
  const [expanded, setExpanded] = React.useState<Set<string>>(
    () => new Set(defaultExpandedIds),
  );

  const toggleNode = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderNode = (node: TreeNode, depth: number) => {
    const hasChildren = Boolean(node.children && node.children.length > 0);
    const isExpanded = expanded.has(node.id);
    const isSelected = selectedId === node.id;

    return (
      <li
        key={node.id}
        role="treeitem"
        aria-expanded={hasChildren ? isExpanded : undefined}
        aria-selected={isSelected}
      >
        <div
          className={cn(
            "flex h-8 items-center justify-between rounded-md px-2 text-sm transition-colors hover:bg-muted/60",
            isSelected && "bg-muted font-medium text-foreground",
          )}
          style={{ paddingLeft: `${depth * 16 + 8}px` }}
        >
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {hasChildren ? (
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                aria-label={
                  isExpanded ? `Collapse ${node.label}` : `Expand ${node.label}`
                }
                onClick={() => toggleNode(node.id)}
              >
                {isExpanded ? (
                  <ChevronDownIcon className="size-3.5 text-muted-foreground" />
                ) : (
                  <ChevronRightIcon className="size-3.5 text-muted-foreground" />
                )}
              </Button>
            ) : (
              <span className="inline-block size-5 shrink-0" />
            )}
            {node.icon ? (
              <span className="shrink-0 text-muted-foreground">
                {node.icon}
              </span>
            ) : null}
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              className="h-auto flex-1 justify-start truncate px-1 py-0.5 font-normal"
              onClick={() => onSelect?.(node)}
            >
              <span className="truncate">{node.label}</span>
            </Button>
          </div>
          {node.meta ? (
            <div className="shrink-0 pl-2 text-xs tabular-nums text-muted-foreground">
              {node.meta}
            </div>
          ) : null}
        </div>
        {hasChildren && isExpanded ? (
          <ul role="group" className="flex flex-col">
            {node.children!.map((child) => renderNode(child, depth + 1))}
          </ul>
        ) : null}
      </li>
    );
  };

  return (
    <ul
      role="tree"
      data-slot="tree"
      className={cn("flex flex-col gap-0.5", className)}
    >
      {nodes.map((node) => renderNode(node, 0))}
    </ul>
  );
}
