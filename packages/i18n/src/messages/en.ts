export const en = {
  common: {
    appName: "Indisoftpro",
    hello: "Hello",
    save: "Save",
    cancel: "Cancel",
    search: "Search",
    loading: "Loading…",
    empty: "Nothing here yet",
  },
  nav: {
    home: "Home",
    dashboard: "Dashboard",
    sales: "Sales",
    purchases: "Purchases",
    banking: "Banking",
    reports: "Reports",
    settings: "Settings",
  },
  money: {
    lakh: "L",
    crore: "Cr",
  },
  auth: {
    signIn: "Sign in",
    signUp: "Create account",
    email: "Email",
  },
} as const;

type Widen<T> = {
  -readonly [K in keyof T]: T[K] extends string ? string : Widen<T[K]>;
};
export type Messages = Widen<typeof en>;
