/**
 * Indisoftpro icon convention (ADR-006):
 *  - Stroke icons  → Hugeicons  (hugeicons-react)  → `Stroke.*`
 *  - Filled / duotone / anything-but-stroke → Lucide (lucide-react) → `Fill.*`
 *
 * Import from `@indisoftpro/ui/components/ui/icons` and never mix the two
 * libraries inside one component.
 *
 * Usage:
 *   import { Stroke, Fill } from "@indisoftpro/ui/components/ui/icons";
 *   <Stroke.PanelLeftIcon className="..." />
 *   <Fill.SearchIcon className="..." />
 */

export * as Stroke from "hugeicons-react";
export * as Fill from "lucide-react";
