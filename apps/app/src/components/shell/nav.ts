export {
  booksNav,
  businessNav,
  primaryNav,
  type NavChildItem,
  type NavItem,
} from "@/config/navigation";

import { booksNav, businessNav, primaryNav } from "@/config/navigation";

export const moduleNav = [...primaryNav, ...businessNav, ...booksNav].filter(
  (n) => n.description,
);
