"use client";

import * as React from "react";
import type { EntityReferenceKind, EntityRouteResolver } from "../types";

export interface EntityRouteContextValue extends EntityRouteResolver {
  onNavigate?: (href: string, e: React.MouseEvent<HTMLAnchorElement>) => void;
  onPrefetch?: (href: string) => void;
}

const DEFAULT_RESOLVER: EntityRouteContextValue = {
  resolveRecordHref: (_entity: EntityReferenceKind, _id: string) => null,
  resolveRegisterHref: (_entity: EntityReferenceKind) => null,
};

const EntityRouteContext =
  React.createContext<EntityRouteContextValue>(DEFAULT_RESOLVER);

export function EntityRouteProvider({
  value,
  children,
}: {
  value: EntityRouteContextValue;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <EntityRouteContext.Provider value={value}>
      {children}
    </EntityRouteContext.Provider>
  );
}

export function useEntityRouteResolver(): EntityRouteContextValue {
  return React.useContext(EntityRouteContext);
}
