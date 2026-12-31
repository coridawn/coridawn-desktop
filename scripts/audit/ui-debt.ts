import fs from "node:fs";
import path from "node:path";
import { Node, Project, SyntaxKind, type SourceFile } from "ts-morph";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const UI_ROOTS = [
  "apps/app/src",
  "apps/accounts/src",
  "packages/ui/src",
] as const;
const CAP_SERVICES_ROOTS = [
  "packages/services/src/reports",
  "packages/services/src/stock",
  "packages/services/src/accounts",
  "packages/services/src/cpc",
] as const;

function toRepoRel(absPath: string): string {
  return path.relative(REPO_ROOT, absPath).replaceAll("\\", "/");
}

function shouldSkipFile(relPath: string): boolean {
  return (
    relPath.includes("/__tests__/") ||
    relPath.includes("/__fixtures__/") ||
    /\.test\.[jt]sx?$/.test(relPath) ||
    /\.spec\.[jt]sx?$/.test(relPath)
  );
}

function collectFiles(dirAbs: string, exts = /\.(?:ts|tsx)$/): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dirAbs)) return out;
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    const full = path.join(dirAbs, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full, exts));
    } else if (entry.isFile() && exts.test(entry.name)) {
      const rel = toRepoRel(full);
      if (!shouldSkipFile(rel)) out.push(full);
    }
  }
  return out;
}

function topN<T>(items: T[], score: (x: T) => number, limit = 20): T[] {
  return [...items].sort((a, b) => score(b) - score(a)).slice(0, limit);
}

function extractStaticClassString(el: Node): string {
  if (!Node.isJsxOpeningElement(el) && !Node.isJsxSelfClosingElement(el))
    return "";
  const attr = el
    .getAttributes()
    .find(
      (a) =>
        Node.isJsxAttribute(a) && a.getNameNode().getText() === "className",
    );
  if (!attr || !Node.isJsxAttribute(attr)) return "";
  const init = attr.getInitializer();
  if (!init) return "";
  if (Node.isStringLiteral(init)) return init.getLiteralValue();
  if (Node.isJsxExpression(init)) {
    const expr = init.getExpression();
    if (!expr) return "";
    if (
      Node.isStringLiteral(expr) ||
      Node.isNoSubstitutionTemplateLiteral(expr)
    ) {
      return expr.getLiteralValue();
    }
    // Collect string literals inside cn(...)
    const parts: string[] = [];
    for (const s of expr.getDescendantsOfKind(SyntaxKind.StringLiteral)) {
      parts.push(s.getLiteralValue());
    }
    return parts.join(" ");
  }
  return "";
}

const CARD_COMPONENT_NAMES = new Set([
  "Card",
  "CardPanel",
  "FormCard",
  "Frame",
  "FramePanel",
  "RailCard",
  "DataGridContainer",
]);

function isCardLikeElement(el: Node): {
  isCard: boolean;
  reason: string;
  classStr: string;
} {
  if (!Node.isJsxOpeningElement(el) && !Node.isJsxSelfClosingElement(el)) {
    return { isCard: false, reason: "", classStr: "" };
  }
  const tag = el.getTagNameNode().getText();
  const classStr = extractStaticClassString(el);

  if (CARD_COMPONENT_NAMES.has(tag)) {
    return { isCard: true, reason: `component:${tag}`, classStr };
  }

  const hasBorder =
    /\bborder(?:-(?!0\b|none\b|collapse\b|separate\b|spacing\b|b\b|t\b|l\b|r\b|x\b|y\b)[^\s"']*)?\b/.test(
      classStr,
    );
  const hasRounded = /\brounded(?:-[^\s"']+)?\b/.test(classStr);
  if (hasBorder && hasRounded) {
    return { isCard: true, reason: "class:border+rounded", classStr };
  }

  return { isCard: false, reason: "", classStr };
}

function getLineText(
  sf: SourceFile,
  pos: number,
): { line: number; text: string } {
  const lc = sf.getLineAndColumnAtPos(pos);
  const fullLines = sf.getFullText().split(/\r?\n/);
  const text = (fullLines[lc.line - 1] ?? "").trim().slice(0, 140);
  return { line: lc.line, text };
}

function main(): void {
  const uiFiles = UI_ROOTS.flatMap((r) =>
    collectFiles(path.join(REPO_ROOT, r)),
  );
  const capServiceFiles = CAP_SERVICES_ROOTS.flatMap((r) =>
    collectFiles(path.join(REPO_ROOT, r)),
  );

  const project = new Project({
    skipAddingFilesFromTsConfig: true,
    compilerOptions: { jsx: 4, allowJs: true },
  });

  const allFiles = [...new Set([...uiFiles, ...capServiceFiles])];
  for (const f of allFiles) {
    project.addSourceFileAtPath(f);
  }

  // (a) *Select*, *Combobox*, *Dropdown*, *Picker*
  const pickerComponentDefs = new Map<
    string,
    { name: string; file: string; usageCount: number }
  >();
  const pickerUsageCounts = new Map<string, number>();
  const PICKER_NAME_RE =
    /(?:Select|Combobox|Dropdown|Picker)$|(?:Select|Combobox|Dropdown|Picker)[A-Z]/;

  // (b) Nested Card-like containers
  const nestedCards: Array<{
    file: string;
    line: number;
    element: string;
    reason: string;
    ancestorElement: string;
    ancestorLine: number;
  }> = [];

  // (c) Tailwind arbitrary values & hex/rgb/hsl literals
  const styleDebtByFile: Array<{
    file: string;
    arbitraryCount: number;
    colorLiteralCount: number;
    total: number;
  }> = [];

  // (d) Text truncation utilities
  const truncationTotals = {
    truncate: 0,
    "text-ellipsis": 0,
    "line-clamp": 0,
    "overflow-hidden-text": 0,
  };
  const truncationByFile: Array<{
    file: string;
    truncate: number;
    textEllipsis: number;
    lineClamp: number;
    overflowHiddenOnText: number;
    total: number;
  }> = [];

  // (e) Table implementations & sticky/resize/pinning
  const tableUsage = {
    dataGrid: [] as Array<{ file: string; count: number }>,
    recordDataGrid: [] as Array<{ file: string; count: number }>,
    uiTableComponent: [] as Array<{ file: string; count: number }>,
    rawHtmlTable: [] as Array<{ file: string; count: number }>,
    stickyOrPinOrResizeFiles: [] as Array<{ file: string; signals: string[] }>,
  };

  // (f) .limit( / .slice( / take:
  const capOccurrences: Array<{
    scope: "services" | "ui";
    kind: "limit" | "slice" | "take";
    file: string;
    line: number;
    snippet: string;
  }> = [];
  const capCountByFile = new Map<
    string,
    { scope: "services" | "ui"; limit: number; slice: number; take: number }
  >();

  // (g) Number & Date formatting
  const formattingTotals = {
    toFixed: 0,
    intlNumberFormat: 0,
    toLocaleString: 0,
    toLocaleDateString: 0,
    dateFnsOrDayjsFormat: 0,
  };
  const formattingByFile: Array<{
    file: string;
    toFixed: number;
    intlNumberFormat: number;
    toLocaleString: number;
    toLocaleDateString: number;
    dateFnsOrDayjsFormat: number;
    total: number;
  }> = [];
  const dateFormatStrings = new Map<string, number>();

  // (h) Naming / copy-leak strings
  const namingTermTotals = {
    Indi: 0,
    Copilot: 0,
    Assistant: 0,
    Sidekick: 0,
    FreshBooks: 0,
  };
  const namingOccurrences: Array<{
    term: keyof typeof namingTermTotals;
    file: string;
    line: number;
    text: string;
  }> = [];
  const namingByFile = new Map<string, number>();

  const uiSet = new Set(uiFiles.map(toRepoRel));
  const svcCapSet = new Set(capServiceFiles.map(toRepoRel));

  // Pass 1 across UI files: definitions of picker/select/combobox/dropdown components
  for (const sf of project.getSourceFiles()) {
    const rel = toRepoRel(sf.getFilePath());
    if (!uiSet.has(rel)) continue;

    for (const fn of sf.getFunctions()) {
      const name = fn.getName();
      if (name && PICKER_NAME_RE.test(name) && /^[A-Z]/.test(name)) {
        const key = `${rel}#${name}`;
        pickerComponentDefs.set(key, { name, file: rel, usageCount: 0 });
      }
    }
    for (const v of sf.getVariableDeclarations()) {
      const name = v.getName();
      if (PICKER_NAME_RE.test(name) && /^[A-Z]/.test(name)) {
        const key = `${rel}#${name}`;
        if (!pickerComponentDefs.has(key)) {
          pickerComponentDefs.set(key, { name, file: rel, usageCount: 0 });
        }
      }
    }
  }

  // Pass 2 across all collected files
  for (const sf of project.getSourceFiles()) {
    const rel = toRepoRel(sf.getFilePath());
    const text = sf.getFullText();

    // --- (f) .limit(, .slice(, take: ---
    const isServicesCapScope = svcCapSet.has(rel);
    const isUiCapScope =
      uiSet.has(rel) &&
      /(?:reports?|stock|accounts|cpc|vouchers?|parties|items|transactions|procurement|modules|components)/.test(
        rel,
      );

    if (isServicesCapScope || isUiCapScope) {
      const scope: "services" | "ui" = isServicesCapScope ? "services" : "ui";
      const fileEntry = capCountByFile.get(rel) ?? {
        scope,
        limit: 0,
        slice: 0,
        take: 0,
      };

      for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
        const expr = call.getExpression();
        if (Node.isPropertyAccessExpression(expr)) {
          const prop = expr.getName();
          if (prop === "limit" || prop === "slice") {
            const info = getLineText(sf, call.getStart());
            capOccurrences.push({
              scope,
              kind: prop,
              file: rel,
              line: info.line,
              snippet: info.text,
            });
            fileEntry[prop] += 1;
          }
        }
      }
      for (const prop of sf.getDescendantsOfKind(
        SyntaxKind.PropertyAssignment,
      )) {
        if (prop.getName() === "take") {
          const info = getLineText(sf, prop.getStart());
          capOccurrences.push({
            scope,
            kind: "take",
            file: rel,
            line: info.line,
            snippet: info.text,
          });
          fileEntry.take += 1;
        }
      }
      if (fileEntry.limit + fileEntry.slice + fileEntry.take > 0) {
        capCountByFile.set(rel, fileEntry);
      }
    }

    if (!uiSet.has(rel)) continue;

    // --- (a) & (b) & (d) & (e) JSX scans ---
    let dataGridCount = 0;
    let recordDataGridCount = 0;
    let uiTableCount = 0;
    let rawHtmlTableCount = 0;

    if (rel.endsWith(".tsx")) {
      const checkJsxTag = (tag: string, el: Node) => {
        if (PICKER_NAME_RE.test(tag) && /^[A-Z]/.test(tag)) {
          pickerUsageCounts.set(tag, (pickerUsageCounts.get(tag) ?? 0) + 1);
        }
        if (tag === "DataGrid") dataGridCount += 1;
        if (tag === "RecordDataGrid") recordDataGridCount += 1;
        if (tag === "Table") uiTableCount += 1;
        if (tag === "table") rawHtmlTableCount += 1;

        const cls = extractStaticClassString(el);
        if (cls) {
          const truncMatches = cls.match(/\btruncate\b/g)?.length ?? 0;
          const ellipsisMatches = cls.match(/\btext-ellipsis\b/g)?.length ?? 0;
          const clampMatches =
            cls.match(/\bline-clamp-(?:\d+|none)\b/g)?.length ?? 0;
          const hasOverflowHidden = /\boverflow-hidden\b/.test(cls);
          const isTextEl =
            /^(?:p|span|h1|h2|h3|h4|h5|h6|label|Label|a|Link|TableCell|TableHead|td|th)$/.test(
              tag,
            ) || /\b(?:text-|font-|whitespace-nowrap|truncate)/.test(cls);
          const overflowOnText = hasOverflowHidden && isTextEl ? 1 : 0;

          if (
            truncMatches + ellipsisMatches + clampMatches + overflowOnText >
            0
          ) {
            truncationTotals.truncate += truncMatches;
            truncationTotals["text-ellipsis"] += ellipsisMatches;
            truncationTotals["line-clamp"] += clampMatches;
            truncationTotals["overflow-hidden-text"] += overflowOnText;

            let fEntry = truncationByFile.find((x) => x.file === rel);
            if (!fEntry) {
              fEntry = {
                file: rel,
                truncate: 0,
                textEllipsis: 0,
                lineClamp: 0,
                overflowHiddenOnText: 0,
                total: 0,
              };
              truncationByFile.push(fEntry);
            }
            fEntry.truncate += truncMatches;
            fEntry.textEllipsis += ellipsisMatches;
            fEntry.lineClamp += clampMatches;
            fEntry.overflowHiddenOnText += overflowOnText;
            fEntry.total +=
              truncMatches + ellipsisMatches + clampMatches + overflowOnText;
          }
        }
      };

      for (const el of sf.getDescendantsOfKind(
        SyntaxKind.JsxSelfClosingElement,
      )) {
        checkJsxTag(el.getTagNameNode().getText(), el);
      }
      for (const el of sf.getDescendantsOfKind(SyntaxKind.JsxOpeningElement)) {
        checkJsxTag(el.getTagNameNode().getText(), el);
      }

      // (b) Recursive nested-card walk
      const walkNestedCards = (
        node: Node,
        ancestor: { element: string; line: number } | null,
      ) => {
        let nextAncestor = ancestor;
        if (Node.isJsxElement(node)) {
          const open = node.getOpeningElement();
          const info = isCardLikeElement(open);
          if (info.isCard) {
            const line = sf.getLineAndColumnAtPos(open.getStart()).line;
            const tag = open.getTagNameNode().getText();
            if (ancestor) {
              nestedCards.push({
                file: rel,
                line,
                element: tag,
                reason: info.reason,
                ancestorElement: ancestor.element,
                ancestorLine: ancestor.line,
              });
            }
            nextAncestor = { element: tag, line };
          }
        } else if (Node.isJsxSelfClosingElement(node)) {
          const info = isCardLikeElement(node);
          if (info.isCard && ancestor) {
            const line = sf.getLineAndColumnAtPos(node.getStart()).line;
            nestedCards.push({
              file: rel,
              line,
              element: node.getTagNameNode().getText(),
              reason: info.reason,
              ancestorElement: ancestor.element,
              ancestorLine: ancestor.line,
            });
          }
        }
        for (const child of node.getChildren()) {
          walkNestedCards(child, nextAncestor);
        }
      };
      walkNestedCards(sf, null);
    }

    if (dataGridCount > 0)
      tableUsage.dataGrid.push({ file: rel, count: dataGridCount });
    if (recordDataGridCount > 0)
      tableUsage.recordDataGrid.push({ file: rel, count: recordDataGridCount });
    if (uiTableCount > 0)
      tableUsage.uiTableComponent.push({ file: rel, count: uiTableCount });
    if (rawHtmlTableCount > 0)
      tableUsage.rawHtmlTable.push({ file: rel, count: rawHtmlTableCount });

    const stickySignals: string[] = [];
    if (/columnResizeMode|getCanResize|getSize\(|setColumnSizing/.test(text))
      stickySignals.push("resize");
    if (
      /columnPinning|getIsPinned|enableColumnPinning|getStart\(['"](?:left|right)['"]\)/.test(
        text,
      )
    ) {
      stickySignals.push("pinning");
    }
    if (
      /(?:className|style)[^\n]*\bsticky\b/.test(text) &&
      /(?:Table|th|td|DataGrid|column)/i.test(text)
    ) {
      stickySignals.push("sticky");
    }
    if (/useTable\(|useReactTable\(/.test(text))
      stickySignals.push("tanstack-table");
    if (stickySignals.length > 0) {
      tableUsage.stickyOrPinOrResizeFiles.push({
        file: rel,
        signals: stickySignals,
      });
    }

    // --- (c) Tailwind `-[` and hex/rgb/hsl literals inside class strings or style objects ---
    let arbitraryCount = 0;
    let colorLiteralCount = 0;
    const scanStringForStyleDebt = (
      rawStr: string,
      isStyleOrClassContext: boolean,
    ) => {
      if (!isStyleOrClassContext) return;
      const arb = rawStr.match(/(?:^|[\s:"'])[a-zA-Z0-9:/_-]+-\[[^\]]+\]/g);
      if (arb) arbitraryCount += arb.length;
      const color = rawStr.match(
        /#(?:[0-9a-fA-F]{3,8})\b|\brgba?\s*\(|\bhsla?\s*\(/g,
      );
      if (color) colorLiteralCount += color.length;
    };

    for (const str of [
      ...sf.getDescendantsOfKind(SyntaxKind.StringLiteral),
      ...sf.getDescendantsOfKind(SyntaxKind.NoSubstitutionTemplateLiteral),
    ]) {
      const parentAttr = str.getFirstAncestorByKind(SyntaxKind.JsxAttribute);
      const attrName = parentAttr?.getNameNode().getText();
      const inStyleOrClass =
        attrName === "className" ||
        attrName === "style" ||
        Boolean(
          str
            .getFirstAncestorByKind(SyntaxKind.CallExpression)
            ?.getExpression()
            .getText()
            .match(/^(?:cn|cva|clsx)$/),
        );
      scanStringForStyleDebt(str.getLiteralValue(), inStyleOrClass);
    }
    if (arbitraryCount + colorLiteralCount > 0) {
      styleDebtByFile.push({
        file: rel,
        arbitraryCount,
        colorLiteralCount,
        total: arbitraryCount + colorLiteralCount,
      });
    }

    // --- (g) Number / Date formatting ---
    let toFixed = 0;
    let intlNumberFormat = 0;
    let toLocaleString = 0;
    let toLocaleDateString = 0;
    let dateFnsOrDayjsFormat = 0;

    for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      const exprText = call.getExpression().getText();
      if (exprText.endsWith(".toFixed")) toFixed += 1;
      else if (exprText.endsWith(".toLocaleString")) toLocaleString += 1;
      else if (exprText.endsWith(".toLocaleDateString"))
        toLocaleDateString += 1;
      else if (exprText === "format" || exprText.endsWith(".format")) {
        const arg1 = call.getArguments()[1] ?? call.getArguments()[0];
        if (arg1 && Node.isStringLiteral(arg1)) {
          const fmt = arg1.getLiteralValue();
          if (/[dyMmhHs]/.test(fmt) && /[-/:\s]/.test(fmt)) {
            dateFnsOrDayjsFormat += 1;
            dateFormatStrings.set(fmt, (dateFormatStrings.get(fmt) ?? 0) + 1);
          }
        }
      }
    }
    for (const newExpr of sf.getDescendantsOfKind(SyntaxKind.NewExpression)) {
      if (newExpr.getExpression().getText() === "Intl.NumberFormat") {
        intlNumberFormat += 1;
      }
    }
    if (
      toFixed +
        intlNumberFormat +
        toLocaleString +
        toLocaleDateString +
        dateFnsOrDayjsFormat >
      0
    ) {
      formattingTotals.toFixed += toFixed;
      formattingTotals.intlNumberFormat += intlNumberFormat;
      formattingTotals.toLocaleString += toLocaleString;
      formattingTotals.toLocaleDateString += toLocaleDateString;
      formattingTotals.dateFnsOrDayjsFormat += dateFnsOrDayjsFormat;
      formattingByFile.push({
        file: rel,
        toFixed,
        intlNumberFormat,
        toLocaleString,
        toLocaleDateString,
        dateFnsOrDayjsFormat,
        total:
          toFixed +
          intlNumberFormat +
          toLocaleString +
          toLocaleDateString +
          dateFnsOrDayjsFormat,
      });
    }

    // --- (h) UI copy strings matching Indi | Copilot | Assistant | Sidekick | FreshBooks ---
    const TERM_CHECKS: Array<{
      term: keyof typeof namingTermTotals;
      re: RegExp;
    }> = [
      { term: "Indi", re: /\bIndi\b/ },
      { term: "Copilot", re: /\bCopilot\b/i },
      { term: "Assistant", re: /\bAssistant\b/i },
      { term: "Sidekick", re: /\bSidekick\b/i },
      { term: "FreshBooks", re: /\bFreshBooks\b/i },
    ];
    const inspectUiTextNode = (rawText: string, pos: number) => {
      const trimmed = rawText.trim();
      if (!trimmed || trimmed.length > 240) return;
      for (const { term, re } of TERM_CHECKS) {
        if (re.test(trimmed)) {
          namingTermTotals[term] += 1;
          namingByFile.set(rel, (namingByFile.get(rel) ?? 0) + 1);
          const { line } = getLineText(sf, pos);
          namingOccurrences.push({
            term,
            file: rel,
            line,
            text: trimmed.slice(0, 120),
          });
        }
      }
    };

    for (const jt of sf.getDescendantsOfKind(SyntaxKind.JsxText)) {
      inspectUiTextNode(jt.getText(), jt.getStart());
    }
    for (const sl of sf.getDescendantsOfKind(SyntaxKind.StringLiteral)) {
      // Ignore import paths and TS object/type properties unrelated to UI copy
      if (sl.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)) continue;
      if (sl.getFirstAncestorByKind(SyntaxKind.LiteralType)) continue;
      inspectUiTextNode(sl.getLiteralValue(), sl.getStart());
    }
  }

  // Reconcile component definitions with JSX usage counts
  const pickerComponents = [...pickerComponentDefs.values()].map((def) => ({
    ...def,
    usageCount: pickerUsageCounts.get(def.name) ?? 0,
  }));
  const pickerUsagesSummary = [...pickerUsageCounts.entries()]
    .map(([component, usageCount]) => ({ component, usageCount }))
    .sort((a, b) => b.usageCount - a.usageCount);

  const nestedByFileMap = new Map<string, number>();
  for (const nc of nestedCards) {
    nestedByFileMap.set(nc.file, (nestedByFileMap.get(nc.file) ?? 0) + 1);
  }
  const nestedByFile = [...nestedByFileMap.entries()]
    .map(([file, count]) => ({ file, count }))
    .sort((a, b) => b.count - a.count);

  const capByFileList = [...capCountByFile.entries()].map(([file, counts]) => ({
    file,
    ...counts,
    total: counts.limit + counts.slice + counts.take,
  }));

  const summary = {
    scannedUiFiles: uiFiles.length,
    scannedServicesCapFiles: capServiceFiles.length,
    totals: {
      pickerDefinitions: pickerComponents.length,
      pickerJsxUsages: [...pickerUsageCounts.values()].reduce(
        (a, b) => a + b,
        0,
      ),
      nestedCardCandidates: nestedCards.length,
      arbitraryTailwindValues: styleDebtByFile.reduce(
        (s, x) => s + x.arbitraryCount,
        0,
      ),
      rawColorLiterals: styleDebtByFile.reduce(
        (s, x) => s + x.colorLiteralCount,
        0,
      ),
      truncationUtilities:
        truncationTotals.truncate +
        truncationTotals["text-ellipsis"] +
        truncationTotals["line-clamp"] +
        truncationTotals["overflow-hidden-text"],
      rawHtmlTables: tableUsage.rawHtmlTable.reduce((s, x) => s + x.count, 0),
      dataGridUsages: tableUsage.dataGrid.reduce((s, x) => s + x.count, 0),
      recordDataGridUsages: tableUsage.recordDataGrid.reduce(
        (s, x) => s + x.count,
        0,
      ),
      uiTableUsages: tableUsage.uiTableComponent.reduce(
        (s, x) => s + x.count,
        0,
      ),
      limitSliceTakeInServices: capOccurrences.filter(
        (x) => x.scope === "services",
      ).length,
      limitSliceTakeInUi: capOccurrences.filter((x) => x.scope === "ui").length,
      formattingCalls:
        formattingTotals.toFixed +
        formattingTotals.intlNumberFormat +
        formattingTotals.toLocaleString +
        formattingTotals.toLocaleDateString +
        formattingTotals.dateFnsOrDayjsFormat,
      namingAndCopyOccurrences: namingOccurrences.length,
    },
  };

  const jsonReport = {
    generatedAt: new Date().toISOString(),
    ...summary,
    a_pickerComponents: pickerComponents.sort(
      (a, b) => b.usageCount - a.usageCount,
    ),
    a_pickerJsxUsages: pickerUsagesSummary,
    b_nestedCards: nestedCards,
    c_styleDebtByFile: styleDebtByFile.sort((a, b) => b.total - a.total),
    d_truncationTotals: truncationTotals,
    d_truncationByFile: truncationByFile.sort((a, b) => b.total - a.total),
    e_tables: tableUsage,
    f_caps: capOccurrences,
    f_capsByFile: capByFileList.sort((a, b) => b.total - a.total),
    g_formattingTotals: formattingTotals,
    g_dateFormatStrings: Object.fromEntries(dateFormatStrings.entries()),
    g_formattingByFile: formattingByFile.sort((a, b) => b.total - a.total),
    h_namingTermTotals: namingTermTotals,
    h_namingOccurrences: namingOccurrences,
  };

  const outJsonPath = path.join(REPO_ROOT, "docs/audit/ui-debt.json");
  const outMdPath = path.join(REPO_ROOT, "docs/audit/ui-debt.md");
  fs.mkdirSync(path.dirname(outJsonPath), { recursive: true });
  fs.writeFileSync(
    outJsonPath,
    `${JSON.stringify(jsonReport, null, 2)}\n`,
    "utf8",
  );

  const md: string[] = [
    "# UI & Data-Debt Inventory (`0.4`)",
    "",
    `- **Scanned UI files:** ${String(uiFiles.length)} (\`apps/app/src\`, \`apps/accounts/src\`, \`packages/ui/src\`)`,
    `- **Scanned service cap files:** ${String(capServiceFiles.length)} (\`packages/services/src/{reports,stock,accounts,cpc}\`)`,
    "",
    "## Summary Totals",
    "",
    "| Category | Metric | Total |",
    "| --- | --- | ---: |",
    `| a | Select/Combobox/Dropdown/Picker component definitions | ${String(summary.totals.pickerDefinitions)} |`,
    `| a | Select/Combobox/Dropdown/Picker JSX usages | ${String(summary.totals.pickerJsxUsages)} |`,
    `| b | Nested Card-like containers (\`border + rounded\` or Card/Frame) | ${String(summary.totals.nestedCardCandidates)} |`,
    `| c | Tailwind arbitrary values (\`-[\`) in class strings | ${String(summary.totals.arbitraryTailwindValues)} |`,
    `| c | Hex/RGB/HSL literals in className/style | ${String(summary.totals.rawColorLiterals)} |`,
    `| d | Truncation utilities (\`truncate\`, \`text-ellipsis\`, \`line-clamp\`, text \`overflow-hidden\`) | ${String(summary.totals.truncationUtilities)} |`,
    `| e | Shared \`DataGrid\` / \`RecordDataGrid\` / \`<Table>\` / raw \`<table>\` JSX usages | ${String(summary.totals.dataGridUsages)} / ${String(summary.totals.recordDataGridUsages)} / ${String(summary.totals.uiTableUsages)} / ${String(summary.totals.rawHtmlTables)} |`,
    `| f | \`.limit(\` / \`.slice(\` / \`take:\` in \`packages/services/{reports,stock,accounts,cpc}\` | ${String(summary.totals.limitSliceTakeInServices)} |`,
    `| f | \`.limit(\` / \`.slice(\` / \`take:\` in report/list UI | ${String(summary.totals.limitSliceTakeInUi)} |`,
    `| g | Number/date formatting calls (\`toFixed\`, \`Intl.NumberFormat\`, \`toLocale*\`, date \`format()\`) | ${String(summary.totals.formattingCalls)} |`,
    `| h | Naming / copy strings (\`Indi\`, \`Copilot\`, \`Assistant\`, \`Sidekick\`, \`FreshBooks\`) | ${String(summary.totals.namingAndCopyOccurrences)} |`,
    "",
    "## (a) Select / Combobox / Dropdown / Picker Components (Top 20 Definitions by JSX Usage)",
    "",
    "| Component | Definition File | JSX Usages |",
    "| --- | --- | ---: |",
    ...topN(pickerComponents, (x) => x.usageCount, 20).map(
      (c) => `| \`${c.name}\` | \`${c.file}\` | ${String(c.usageCount)} |`,
    ),
    "",
    "## (b) Nested Card-Like Containers (Top 20 Files + Sample `file:line`)",
    "",
    "| File | Nested Hits |",
    "| --- | ---: |",
    ...nestedByFile
      .slice(0, 20)
      .map((x) => `| \`${x.file}\` | ${String(x.count)} |`),
    "",
    "Sample occurrences (first 20):",
    ...nestedCards
      .slice(0, 20)
      .map(
        (n) =>
          `- \`${n.file}:${String(n.line)}\`: \`<${n.element}>\` (${n.reason}) inside \`<${n.ancestorElement}>\` (line ${String(n.ancestorLine)})`,
      ),
    "",
    "## (c) Tailwind Arbitrary Values (`-[`) & Color Literals (Top 20 Files)",
    "",
    "| File | Arbitrary `-[` | Hex/RGB/HSL | Total |",
    "| --- | ---: | ---: | ---: |",
    ...topN(styleDebtByFile, (x) => x.total, 20).map(
      (s) =>
        `| \`${s.file}\` | ${String(s.arbitraryCount)} | ${String(s.colorLiteralCount)} | ${String(s.total)} |`,
    ),
    "",
    "## (d) Text Truncation Utilities (Top 20 Files)",
    "",
    `Breakdown: \`truncate\`=${String(truncationTotals.truncate)}, \`text-ellipsis\`=${String(truncationTotals["text-ellipsis"])}, \`line-clamp\`=${String(truncationTotals["line-clamp"])}, text \`overflow-hidden\`=${String(truncationTotals["overflow-hidden-text"])}`,
    "",
    "| File | `truncate` | `text-ellipsis` | `line-clamp` | `overflow-hidden` | Total |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
    ...topN(truncationByFile, (x) => x.total, 20).map(
      (t) =>
        `| \`${t.file}\` | ${String(t.truncate)} | ${String(t.textEllipsis)} | ${String(t.lineClamp)} | ${String(t.overflowHiddenOnText)} | ${String(t.total)} |`,
    ),
    "",
    "## (e) Table Implementations & Sticky/Resize/Pinning Files",
    "",
    `- \`DataGrid\` files: ${String(tableUsage.dataGrid.length)}, \`RecordDataGrid\` files: ${String(tableUsage.recordDataGrid.length)}, UI \`<Table>\` files: ${String(tableUsage.uiTableComponent.length)}, Raw \`<table>\` files: ${String(tableUsage.rawHtmlTable.length)}`,
    `- Files with sticky/resize/pinning/tanstack-table code (${String(tableUsage.stickyOrPinOrResizeFiles.length)}):`,
    ...tableUsage.stickyOrPinOrResizeFiles
      .slice(0, 20)
      .map((x) => `- \`${x.file}\`: ${x.signals.join(", ")}`),
    "",
    "## (f) `.limit(` / `.slice(` / `take:` in Services & Report/List UI (Top 20 Files)",
    "",
    "| File | Scope | `.limit(` | `.slice(` | `take:` | Total |",
    "| --- | --- | ---: | ---: | ---: | ---: |",
    ...topN(capByFileList, (x) => x.total, 20).map(
      (c) =>
        `| \`${c.file}\` | ${c.scope} | ${String(c.limit)} | ${String(c.slice)} | ${String(c.take)} | ${String(c.total)} |`,
    ),
    "",
    "## (g) Number & Date Formatting Calls (Top 20 Files)",
    "",
    `Breakdown: \`toFixed\`=${String(formattingTotals.toFixed)}, \`Intl.NumberFormat\`=${String(formattingTotals.intlNumberFormat)}, \`toLocaleString\`=${String(formattingTotals.toLocaleString)}, \`toLocaleDateString\`=${String(formattingTotals.toLocaleDateString)}, \`format()\`=${String(formattingTotals.dateFnsOrDayjsFormat)}`,
    "",
    "| File | `toFixed` | `Intl.NumberFormat` | `toLocaleString` | `toLocaleDateString` | `format()` | Total |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...topN(formattingByFile, (x) => x.total, 20).map(
      (f) =>
        `| \`${f.file}\` | ${String(f.toFixed)} | ${String(f.intlNumberFormat)} | ${String(f.toLocaleString)} | ${String(f.toLocaleDateString)} | ${String(f.dateFnsOrDayjsFormat)} | ${String(f.total)} |`,
    ),
    "",
    "## (h) UI Copy Terms (`Indi`, `Copilot`, `Assistant`, `Sidekick`, `FreshBooks`)",
    "",
    `Breakdown: \`Indi\`=${String(namingTermTotals.Indi)}, \`Copilot\`=${String(namingTermTotals.Copilot)}, \`Assistant\`=${String(namingTermTotals.Assistant)}, \`Sidekick\`=${String(namingTermTotals.Sidekick)}, \`FreshBooks\`=${String(namingTermTotals.FreshBooks)}`,
    "",
    "Top 20 occurrences:",
    ...namingOccurrences
      .slice(0, 20)
      .map(
        (n) =>
          `- [${n.term}] \`${n.file}:${String(n.line)}\`: ${JSON.stringify(n.text)}`,
      ),
  ];

  fs.writeFileSync(outMdPath, `${md.join("\n")}\n`, "utf8");
  console.log("[audit:ui] Totals:", JSON.stringify(summary.totals));
}

main();
