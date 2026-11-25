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
  mastersImport: {
    importEverythingTitle: "Import Everything",
    basicMode: "Basic Mode",
    advancedMode: "Advanced Mode",
    includeSampleRows: "Include sample rows",
    downloadTemplate: "Download Template (.xlsx)",
    downloadPrefilled: "Prefilled (.xlsx)",
    downloadErrors: "Download Error Rows (.xlsx)",
    quickAddGoods: "Goods (Physical stock)",
    quickAddService: "Service (SAC / No stock)",
    treeView: "Tree",
    tableView: "Table",
    includeExcludedGodowns: "Include quarantine / third-party",
  },
} as const;

type Widen<T> = {
  -readonly [K in keyof T]: T[K] extends string ? string : Widen<T[K]>;
};
export type Messages = Widen<typeof en>;
