import fs from "node:fs";
import path from "node:path";
import {
  Node,
  Project,
  SyntaxKind,
  type JsxAttributeLike,
  type JsxOpeningElement,
  type JsxSelfClosingElement,
  type SourceFile,
} from "ts-morph";

export interface FieldInventoryRecord {
  file: string;
  formComponent: string;
  fieldName: string;
  inputComponent: string;
  zodSchemaRef: string;
  apiRouteOrAction: string;
  entityGuess: string;
}

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const SCAN_ROOTS = ["apps/app/src", "apps/accounts/src"] as const;

const FORM_INPUT_COMPONENTS = new Set([
  "Input",
  "Textarea",
  "Select",
  "Combobox",
  "HierarchicalCombobox",
  "IndianStateCombobox",
  "AccountGroupCombobox",
  "EntityCombobox",
  "MasterPickerCombobox",
  "OnboardingStateCombobox",
  "CostCentrePicker",
  "ProfitCentrePicker",
  "FefoBatchPicker",
  "GodownPicker",
  "HsnSacCombobox",
  "AllocationEditorPopover",
  "DateField",
  "DatePicker",
  "CurrencyInput",
  "NumericInput",
  "PhoneInput",
  "GstinField",
  "Checkbox",
  "Switch",
  "FileUpload",
  "InlineTextField",
  "InlineSelect",
  "InlineDatePicker",
  "InlineCombobox",
  "InlineCurrencyInput",
  "InlineNumberInput",
  "InlineEditable",
  "Controller",
  "FormField",
  "input",
  "select",
  "textarea",
]);

function toRepoRel(absPath: string): string {
  return path.relative(REPO_ROOT, absPath).replaceAll("\\", "/");
}

function shouldSkipFile(relPath: string): boolean {
  return (
    relPath.includes("/__tests__/") ||
    relPath.includes("/__fixtures__/") ||
    relPath.includes("/dev/") ||
    /\.test\.[jt]sx?$/.test(relPath) ||
    /\.spec\.[jt]sx?$/.test(relPath)
  );
}

function collectSourceFiles(dirAbs: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dirAbs)) return results;
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    const full = path.join(dirAbs, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (entry.isFile() && /\.(?:ts|tsx)$/.test(entry.name)) {
      const rel = toRepoRel(full);
      if (!shouldSkipFile(rel)) results.push(full);
    }
  }
  return results;
}

function findEnclosingComponentOrFn(node: Node): string {
  let cur: Node | undefined = node.getParent();
  while (cur) {
    if (Node.isFunctionDeclaration(cur)) {
      const name = cur.getName();
      if (name) return name;
    }
    if (
      (Node.isArrowFunction(cur) || Node.isFunctionExpression(cur)) &&
      Node.isVariableDeclaration(cur.getParent())
    ) {
      const name = cur
        .getParentOrThrow()
        .asKindOrThrow(SyntaxKind.VariableDeclaration)
        .getName();
      if (/^[A-Z]/.test(name) || /Action$|Handler$|^use[A-Z]/.test(name)) {
        return name;
      }
    }
    cur = cur.getParent();
  }
  return "UNRESOLVED";
}

function findEnclosingFunctionNode(node: Node): Node | undefined {
  let cur: Node | undefined = node.getParent();
  while (cur) {
    if (Node.isFunctionDeclaration(cur)) return cur;
    if (
      (Node.isArrowFunction(cur) || Node.isFunctionExpression(cur)) &&
      Node.isVariableDeclaration(cur.getParent())
    ) {
      const decl = cur
        .getParentOrThrow()
        .asKindOrThrow(SyntaxKind.VariableDeclaration);
      if (/^[A-Z]/.test(decl.getName()) || /Action$/.test(decl.getName())) {
        return cur;
      }
    }
    cur = cur.getParent();
  }
  return undefined;
}

function getAttr(
  el: JsxOpeningElement | JsxSelfClosingElement,
  attrName: string,
): JsxAttributeLike | undefined {
  return el
    .getAttributes()
    .find(
      (a) => Node.isJsxAttribute(a) && a.getNameNode().getText() === attrName,
    );
}

function getAttrStringLiteral(
  el: JsxOpeningElement | JsxSelfClosingElement,
  attrName: string,
): string | null {
  const attr = getAttr(el, attrName);
  if (!attr || !Node.isJsxAttribute(attr)) return null;
  const init = attr.getInitializer();
  if (!init) return null;
  if (Node.isStringLiteral(init)) return init.getLiteralValue();
  if (Node.isJsxExpression(init)) {
    const expr = init.getExpression();
    if (expr && Node.isStringLiteral(expr)) return expr.getLiteralValue();
  }
  return null;
}

function extractExprFieldName(expr: Node): string | null {
  if (Node.isIdentifier(expr)) {
    const name = expr.getText();
    if (/^(undefined|null|true|false)$/.test(name)) return null;
    return name;
  }
  if (Node.isPropertyAccessExpression(expr)) {
    const raw = expr.getText();
    // Strip common form state container prefixes while keeping meaningful subpaths
    const cleaned = raw
      .replace(
        /^(?:values|form|formData|draft|data|state\.data|flow|line|item|party|ledger|group|category|unit|godown|charge|alloc|split)\./,
        "",
      )
      .replace(/\?\./g, ".");
    const parts = cleaned.split(".").filter(Boolean);
    if (parts.length === 0) return null;
    // Prefer tail for deeply nested state holders like `props.values.foo` -> `foo`
    if (
      parts.length >= 2 &&
      /^(?:values|form|draft|data|state|props|initial|record|row|candidate)$/.test(
        parts[0]!,
      )
    ) {
      return parts.slice(1).join(".");
    }
    return parts.join(".");
  }
  if (Node.isCallExpression(expr) || Node.isBinaryExpression(expr)) {
    // Handles patterns like `values.foo ?? ""` or `String(values.foo ?? "")`
    const prop = expr.getFirstDescendantByKind(
      SyntaxKind.PropertyAccessExpression,
    );
    if (prop) {
      const candidate = extractExprFieldName(prop);
      if (
        candidate &&
        !candidate.endsWith(".length") &&
        !candidate.endsWith(".id")
      ) {
        return candidate;
      }
    }
  }
  return null;
}

function extractFieldFromHandler(
  el: JsxOpeningElement | JsxSelfClosingElement,
): string | null {
  for (const attrName of [
    "onChange",
    "onValueChange",
    "onCheckedChange",
    "onSelect",
    "onAllocationsChange",
  ]) {
    const attr = getAttr(el, attrName);
    if (!attr || !Node.isJsxAttribute(attr)) continue;
    const init = attr.getInitializer();
    if (!init || !Node.isJsxExpression(init)) continue;
    const expr = init.getExpression();
    if (!expr) continue;

    // Look for `update("fieldName", ...)`, `setField("fieldName", ...)`, `dispatch({ type: "SET_FIELD", field: "..." })`
    for (const call of expr.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      const callee = call.getExpression().getText();
      if (
        /^(?:update|setField|updateField|handleFieldChange|onFieldChange)$/.test(
          callee,
        )
      ) {
        const firstArg = call.getArguments()[0];
        if (firstArg && Node.isStringLiteral(firstArg)) {
          return firstArg.getLiteralValue();
        }
      }
      if (callee === "dispatch") {
        const firstArg = call.getArguments()[0];
        if (firstArg && Node.isObjectLiteralExpression(firstArg)) {
          const fieldProp = firstArg.getProperty("field");
          if (fieldProp && Node.isPropertyAssignment(fieldProp)) {
            const val = fieldProp.getInitializer();
            if (val && Node.isStringLiteral(val)) return val.getLiteralValue();
          }
        }
      }
    }

    // Look for `onFooChange` identifier passed directly: e.g. `onChange={onIssueDateChange}`
    if (Node.isIdentifier(expr)) {
      const m = /^on([A-Z][A-Za-z0-9]*)Change$/.exec(expr.getText());
      if (m?.[1]) return m[1].charAt(0).toLowerCase() + m[1].slice(1);
    }
  }
  return null;
}

function extractFieldName(
  el: JsxOpeningElement | JsxSelfClosingElement,
): string {
  const explicitName =
    getAttrStringLiteral(el, "name") ?? getAttrStringLiteral(el, "field");
  if (explicitName) return explicitName;

  for (const valAttr of [
    "value",
    "checked",
    "selectedValue",
    "allocations",
    "date",
  ]) {
    const attr = getAttr(el, valAttr);
    if (attr && Node.isJsxAttribute(attr)) {
      const init = attr.getInitializer();
      if (init && Node.isJsxExpression(init) && init.getExpression()) {
        const extracted = extractExprFieldName(init.getExpression()!);
        if (extracted) return extracted;
      }
    }
  }

  const fromHandler = extractFieldFromHandler(el);
  if (fromHandler) return fromHandler;

  return "UNRESOLVED";
}

function isPureSearchOrFilterInput(
  el: JsxOpeningElement | JsxSelfClosingElement,
  fieldName: string,
): boolean {
  const placeholder = getAttrStringLiteral(el, "placeholder") ?? "";
  const ariaLabel = getAttrStringLiteral(el, "aria-label") ?? "";
  const typeAttr = getAttrStringLiteral(el, "type") ?? "";
  if (typeAttr === "search") return true;
  if (
    /^(?:search|searchQuery|query|filterQuery|tableSearch|findText)$/i.test(
      fieldName,
    ) &&
    !/search/i.test(placeholder) === false
  ) {
    return true;
  }
  if (/^Search\b/i.test(placeholder) || /^Search\b/i.test(ariaLabel)) {
    return /^(?:UNRESOLVED|search|searchQuery|query|filter.*|keyword)$/i.test(
      fieldName,
    );
  }
  return false;
}

interface FileStaticIndex {
  zodImports: Map<string, string>;
  actionImports: Map<string, string>;
  routeApiUrl: string | null;
}

function buildFileStaticIndex(
  sf: SourceFile,
  relPath: string,
): FileStaticIndex {
  const zodImports = new Map<string, string>();
  const actionImports = new Map<string, string>();

  for (const imp of sf.getImportDeclarations()) {
    const mod = imp.getModuleSpecifierValue();
    for (const named of imp.getNamedImports()) {
      const localName = named.getAliasNode()?.getText() ?? named.getName();
      if (
        mod.includes("validation") ||
        /Schema$/.test(localName) ||
        /^validate[A-Z]/.test(localName)
      ) {
        zodImports.set(localName, `${mod}#${named.getName()}`);
      }
      if (mod.includes("actions") || /Action$/.test(localName)) {
        actionImports.set(localName, `${mod}#${named.getName()}`);
      }
    }
  }

  // Local `const fooSchema = z.object(...)`
  for (const v of sf.getVariableDeclarations()) {
    const init = v.getInitializer();
    if (init && init.getText().includes("z.object(")) {
      zodImports.set(v.getName(), `${relPath}#${v.getName()}`);
    }
  }

  let routeApiUrl: string | null = null;
  const routeMatch =
    /^(apps\/(?:app|accounts))\/src\/app(\/api\/.+)\/route\.ts$/.exec(relPath);
  if (routeMatch?.[2]) {
    routeApiUrl = routeMatch[2];
  }

  return { zodImports, actionImports, routeApiUrl };
}

function resolveZodRefForScope(
  scopeNode: Node | undefined,
  sf: SourceFile,
  idx: FileStaticIndex,
): string {
  const searchIn = scopeNode ?? sf;
  for (const call of searchIn.getDescendantsOfKind(SyntaxKind.CallExpression)) {
    const callee = call.getExpression();
    if (Node.isIdentifier(callee) && callee.getText() === "zodResolver") {
      const arg = call.getArguments()[0];
      if (arg) {
        const key = arg.getText();
        return idx.zodImports.get(key) ?? key;
      }
    }
    if (Node.isPropertyAccessExpression(callee)) {
      const prop = callee.getName();
      if (
        prop === "safeParse" ||
        prop === "parse" ||
        prop === "safeParseAsync" ||
        prop === "parseAsync"
      ) {
        const target = callee.getExpression().getText();
        return idx.zodImports.get(target) ?? target;
      }
    }
    if (Node.isIdentifier(callee) && idx.zodImports.has(callee.getText())) {
      return idx.zodImports.get(callee.getText())!;
    }
  }
  if (idx.zodImports.size === 1) {
    return [...idx.zodImports.values()][0]!;
  }
  return "UNRESOLVED";
}

function resolveApiOrActionForScope(
  scopeNode: Node | undefined,
  sf: SourceFile,
  relPath: string,
  idx: FileStaticIndex,
): string {
  if (idx.routeApiUrl) return idx.routeApiUrl;
  const searchIn = scopeNode ?? sf;

  // Check <form action={...}>
  for (const jsx of searchIn.getDescendantsOfKind(
    SyntaxKind.JsxOpeningElement,
  )) {
    if (jsx.getTagNameNode().getText() === "form") {
      const actionAttr = getAttr(jsx, "action");
      if (actionAttr && Node.isJsxAttribute(actionAttr)) {
        const expr = actionAttr
          .getInitializer()
          ?.asKind(SyntaxKind.JsxExpression)
          ?.getExpression();
        if (expr) {
          const text = expr.getText();
          return idx.actionImports.get(text) ?? `${relPath}#${text}`;
        }
      }
    }
  }

  // Check direct *Action calls and fetch("/api/...") inside the scope
  const matched = new Set<string>();
  for (const call of searchIn.getDescendantsOfKind(SyntaxKind.CallExpression)) {
    const calleeText = call.getExpression().getText();
    if (idx.actionImports.has(calleeText)) {
      matched.add(idx.actionImports.get(calleeText)!);
    }
    if (calleeText === "fetch") {
      const first = call.getArguments()[0];
      if (
        first &&
        Node.isStringLiteral(first) &&
        first.getLiteralValue().startsWith("/api/")
      ) {
        matched.add(first.getLiteralValue());
      } else if (
        first &&
        Node.isNoSubstitutionTemplateLiteral(first) &&
        first.getLiteralValue().startsWith("/api/")
      ) {
        matched.add(first.getLiteralValue());
      }
    }
  }

  if (matched.size > 0) return [...matched].slice(0, 3).join(" | ");
  if (idx.actionImports.size === 1) return [...idx.actionImports.values()][0]!;
  return "UNRESOLVED";
}

function guessEntity(params: {
  relPath: string;
  formComponent: string;
  fieldName: string;
  inputComponent: string;
  zodSchemaRef: string;
  apiRouteOrAction: string;
}): string {
  const pathLower = params.relPath.toLowerCase();
  const ctx =
    `${params.relPath} ${params.formComponent} ${params.zodSchemaRef} ${params.apiRouteOrAction}`.toLowerCase();
  const field = params.fieldName.toLowerCase();

  // Check item editor & item dialogs before charge/tax heuristics
  if (
    pathLower.includes("item-editor") ||
    pathLower.includes("quick-item") ||
    pathLower.includes("quick-create-item") ||
    ctx.includes("stockitem")
  ) {
    if (pathLower.includes("group-quick-add")) return "stock_group";
    if (pathLower.includes("category-quick-add")) return "stock_category";
    if (pathLower.includes("unit-quick-add")) return "unit";
    return "item";
  }

  // Cost / Profit centres & CPC splits
  if (
    params.inputComponent === "ProfitCentrePicker" ||
    pathLower.includes("profit-centres") ||
    field.includes("profitcentre") ||
    field === "formpcid" ||
    field === "defaultprofitcentreid"
  ) {
    return "profit_centre";
  }
  if (
    ctx.includes("allocation-editor-popover") ||
    ctx.includes("cost-allocation") ||
    ctx.includes("needs-allocation") ||
    ctx.includes("allocationsworkspace")
  ) {
    return "cpc_split";
  }
  if (
    pathLower.includes("cost-centres") ||
    params.formComponent.toLowerCase().includes("costcentre")
  ) {
    return "cost_centre";
  }
  if (
    pathLower.includes("centres-workspace") ||
    pathLower.includes("cpc-actions")
  ) {
    if (ctx.includes("settings")) return "settings";
    return "cost_centre";
  }
  if (field.includes("costcentre")) {
    return pathLower.includes("entry-flow") || pathLower.includes("vouchers")
      ? "cpc_split"
      : "cost_centre";
  }

  // Additional charges & bill allocations
  if (
    pathLower.includes("charges/") ||
    field.includes("charges") ||
    (pathLower.includes("entry-flow") && field.includes("charge"))
  ) {
    return "additional_charge";
  }
  if (
    ctx.includes("billwise") ||
    ctx.includes("openbills") ||
    ctx.includes("billalloc") ||
    field.includes("billalloc") ||
    field.includes("againstbill")
  ) {
    return "bill_allocation";
  }

  // Voucher lines vs header
  if (
    ctx.includes("linetable") ||
    ctx.includes("items-section") ||
    ctx.includes("flowline") ||
    /^lines?\./.test(field)
  ) {
    return "voucher_line";
  }
  if (
    ctx.includes("entry-flow") ||
    pathLower.includes("/vouchers/") ||
    pathLower.includes("/sales/orders") ||
    pathLower.includes("/purchases/") ||
    pathLower.includes("/procurement/") ||
    ctx.includes("custom-doc") ||
    pathLower.includes("sales-order")
  ) {
    if (ctx.includes("businessprofile")) return "company_profile";
    return "voucher_header";
  }

  // Stock & inventory masters
  if (ctx.includes("stock-group") || ctx.includes("stockgroup"))
    return "stock_group";
  if (ctx.includes("stock-category") || ctx.includes("stockcategory"))
    return "stock_category";
  if (
    ctx.includes("stock-unit") ||
    ctx.includes("stockunit") ||
    pathLower.includes("/units/")
  ) {
    return "unit";
  }
  if (ctx.includes("godown")) return "godown";
  if (pathLower.includes("/items/") || pathLower.includes("/stock/actions"))
    return "item";

  // Parties & accounting ledgers (exclude apps/accounts/* user auth/onboarding app)
  if (ctx.includes("parties") || pathLower.includes("/party")) return "party";
  if (
    pathLower.includes("apps/app/src/app/(shell)/accounts") ||
    pathLower.includes("apps/app/src/app/(shell)/books/accounts") ||
    ctx.includes("accounts-screen") ||
    ctx.includes("account-group") ||
    ctx.includes("ledger")
  ) {
    return "ledger_account";
  }

  // Company profile & settings
  if (
    ctx.includes("onboarding") ||
    ctx.includes("company-settings") ||
    ctx.includes("businessprofile") ||
    ctx.includes("company_profile")
  ) {
    if (
      field.includes("numbering") ||
      field.includes("security") ||
      field.includes("template") ||
      field.includes("retention") ||
      field.includes("negativestock") ||
      field.includes("policy")
    ) {
      return "settings";
    }
    return "company_profile";
  }
  if (
    pathLower.includes("/settings") ||
    ctx.includes("settings-panel") ||
    ctx.includes("settings-screen") ||
    ctx.includes("bridge-settings") ||
    ctx.includes("cpc-settings") ||
    ctx.includes("ai-settings") ||
    ctx.includes("appearance-settings") ||
    ctx.includes("fiscal-year-settings") ||
    ctx.includes("company-security-settings")
  ) {
    return "settings";
  }

  if (
    pathLower.includes("auth/") ||
    pathLower.includes("sign-in") ||
    pathLower.startsWith("apps/accounts/src/app/account") ||
    pathLower.startsWith("apps/accounts/src/app/api/account")
  ) {
    return "auth_account";
  }
  if (pathLower.includes("capture/")) return "capture";
  if (pathLower.includes("bridge/") || pathLower.includes("/import"))
    return "bridge";

  return "UNRESOLVED";
}

function scanSourceFile(sf: SourceFile): FieldInventoryRecord[] {
  const relPath = toRepoRel(sf.getFilePath());
  const idx = buildFileStaticIndex(sf, relPath);
  const records: FieldInventoryRecord[] = [];
  const seenKeys = new Set<string>();

  const pushRecord = (rec: FieldInventoryRecord) => {
    const key = `${rec.file}|${rec.formComponent}|${rec.fieldName}|${rec.inputComponent}|${rec.entityGuess}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    records.push(rec);
  };

  // Pass 1: JSX form inputs in .tsx files
  if (relPath.endsWith(".tsx")) {
    const jsxElements: Array<JsxOpeningElement | JsxSelfClosingElement> = [
      ...sf.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
      ...sf.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
    ];

    for (const el of jsxElements) {
      const tag = el.getTagNameNode().getText();
      if (!FORM_INPUT_COMPONENTS.has(tag)) continue;

      const fieldName = extractFieldName(el);
      if (isPureSearchOrFilterInput(el, fieldName)) continue;

      const formComponent = findEnclosingComponentOrFn(el);
      const scopeNode = findEnclosingFunctionNode(el);
      const zodSchemaRef = resolveZodRefForScope(scopeNode, sf, idx);
      const apiRouteOrAction = resolveApiOrActionForScope(
        scopeNode,
        sf,
        relPath,
        idx,
      );
      const entityGuess = guessEntity({
        relPath,
        formComponent,
        fieldName,
        inputComponent: tag,
        zodSchemaRef,
        apiRouteOrAction,
      });

      pushRecord({
        file: relPath,
        formComponent,
        fieldName,
        inputComponent: tag,
        zodSchemaRef,
        apiRouteOrAction,
        entityGuess,
      });
    }
  }

  // Pass 2: Local `z.object({ ... })` definitions in apps/*
  for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
    const callee = call.getExpression().getText();
    if (callee !== "z.object") continue;
    const arg = call.getArguments()[0];
    if (!arg || !Node.isObjectLiteralExpression(arg)) continue;

    let schemaVar = "UNRESOLVED";
    const parentVar = call.getFirstAncestorByKind(
      SyntaxKind.VariableDeclaration,
    );
    if (parentVar) schemaVar = `${relPath}#${parentVar.getName()}`;

    const enclosingFn = findEnclosingComponentOrFn(call);
    const scopeNode = findEnclosingFunctionNode(call);
    const apiRouteOrAction = resolveApiOrActionForScope(
      scopeNode,
      sf,
      relPath,
      idx,
    );

    for (const prop of arg.getProperties()) {
      const fieldName = Node.isPropertyAssignment(prop)
        ? prop.getName().replace(/^["']|["']$/g, "")
        : Node.isShorthandPropertyAssignment(prop)
          ? prop.getName()
          : "UNRESOLVED";
      const entityGuess = guessEntity({
        relPath,
        formComponent: enclosingFn,
        fieldName,
        inputComponent: "zod:z.object",
        zodSchemaRef: schemaVar,
        apiRouteOrAction,
      });
      pushRecord({
        file: relPath,
        formComponent: enclosingFn,
        fieldName,
        inputComponent: "zod:z.object",
        zodSchemaRef: schemaVar,
        apiRouteOrAction,
        entityGuess,
      });
    }
  }

  // Pass 3: Server actions ("use server") and Route Handlers receiving FormData
  for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
    const callee = call.getExpression().getText();
    if (callee.endsWith(".get") || callee.endsWith(".getAll")) {
      const receiver =
        call
          .getExpression()
          .asKind(SyntaxKind.PropertyAccessExpression)
          ?.getExpression()
          .getText() ?? "";
      if (/formData|fd/i.test(receiver)) {
        const arg0 = call.getArguments()[0];
        const fieldName =
          arg0 && Node.isStringLiteral(arg0)
            ? arg0.getLiteralValue()
            : "UNRESOLVED";
        const enclosingFn = findEnclosingComponentOrFn(call);
        const scopeNode = findEnclosingFunctionNode(call);
        const zodSchemaRef = resolveZodRefForScope(scopeNode, sf, idx);
        const apiRouteOrAction = idx.routeApiUrl ?? `${relPath}#${enclosingFn}`;
        const entityGuess = guessEntity({
          relPath,
          formComponent: enclosingFn,
          fieldName,
          inputComponent: "FormData.get",
          zodSchemaRef,
          apiRouteOrAction,
        });
        pushRecord({
          file: relPath,
          formComponent: enclosingFn,
          fieldName,
          inputComponent: "FormData.get",
          zodSchemaRef,
          apiRouteOrAction,
          entityGuess,
        });
      }
    }
  }

  return records;
}

const TARGET_ENTITIES_TO_CONFIRM = [
  "voucher_header",
  "voucher_line",
  "additional_charge",
  "bill_allocation",
  "cpc_split",
  "item",
  "stock_group",
  "stock_category",
  "unit",
  "godown",
  "party",
  "ledger_account",
  "cost_centre",
  "profit_centre",
  "company_profile",
  "settings",
] as const;

function main(): void {
  const project = new Project({
    skipAddingFilesFromTsConfig: true,
    compilerOptions: {
      jsx: 4, // react-jsx
      allowJs: true,
    },
  });

  const filePaths = SCAN_ROOTS.flatMap((root) =>
    collectSourceFiles(path.join(REPO_ROOT, root)),
  );
  for (const filePath of filePaths) {
    project.addSourceFileAtPath(filePath);
  }

  const allRecords: FieldInventoryRecord[] = [];
  for (const sf of project.getSourceFiles()) {
    allRecords.push(...scanSourceFile(sf));
  }

  allRecords.sort(
    (a, b) =>
      a.entityGuess.localeCompare(b.entityGuess) ||
      a.file.localeCompare(b.file) ||
      a.fieldName.localeCompare(b.fieldName),
  );

  const entityCounts: Record<string, number> = {};
  for (const r of allRecords) {
    entityCounts[r.entityGuess] = (entityCounts[r.entityGuess] ?? 0) + 1;
  }

  const unresolvedFields = allRecords.filter(
    (r) => r.fieldName === "UNRESOLVED",
  );
  const unresolvedEntity = allRecords.filter(
    (r) => r.entityGuess === "UNRESOLVED",
  );
  const unresolvedZod = allRecords.filter(
    (r) => r.zodSchemaRef === "UNRESOLVED",
  );
  const unresolvedApi = allRecords.filter(
    (r) => r.apiRouteOrAction === "UNRESOLVED",
  );

  const jsonOut = {
    generatedAt: new Date().toISOString(),
    scannedRoots: SCAN_ROOTS,
    scannedFilesCount: filePaths.length,
    totalFields: allRecords.length,
    entityCounts,
    unresolvedSummary: {
      fieldName: unresolvedFields.length,
      entityGuess: unresolvedEntity.length,
      zodSchemaRef: unresolvedZod.length,
      apiRouteOrAction: unresolvedApi.length,
    },
    fields: allRecords,
  };

  const outJsonPath = path.join(REPO_ROOT, "docs/audit/field-inventory.json");
  const outMdPath = path.join(REPO_ROOT, "docs/audit/field-inventory.md");
  fs.mkdirSync(path.dirname(outJsonPath), { recursive: true });
  fs.writeFileSync(
    outJsonPath,
    `${JSON.stringify(jsonOut, null, 2)}\n`,
    "utf8",
  );

  const mdLines: string[] = [
    "# Form Field Inventory (`apps/app/src` + `apps/accounts/src`)",
    "",
    `- **Scanned files:** ${String(filePaths.length)}`,
    `- **Total extracted field bindings/schemas:** ${String(allRecords.length)}`,
    `- **Unresolved counts:** \`fieldName\`=${String(unresolvedFields.length)}, \`entityGuess\`=${String(unresolvedEntity.length)}, \`zodSchemaRef\`=${String(unresolvedZod.length)}, \`apiRouteOrAction\`=${String(unresolvedApi.length)}`,
    "",
    "## Counts per Entity",
    "",
    "| Entity | Field Entries | Distinct Files | Target Checklist |",
    "| --- | ---: | ---: | --- |",
  ];

  const sortedEntities = Object.entries(entityCounts).sort(
    (a, b) => b[1] - a[1],
  );
  for (const [entity, count] of sortedEntities) {
    const distinctFiles = new Set(
      allRecords.filter((r) => r.entityGuess === entity).map((r) => r.file),
    ).size;
    const isTarget = (TARGET_ENTITIES_TO_CONFIRM as readonly string[]).includes(
      entity,
    )
      ? "Required entity"
      : "Module / auxiliary";
    mdLines.push(
      `| \`${entity}\` | ${String(count)} | ${String(distinctFiles)} | ${isTarget} |`,
    );
  }

  mdLines.push(
    "",
    "## Required Entity Confirmation Checklist",
    "",
    "| Target Entity | Status | Count | Sample Files |",
    "| --- | --- | ---: | --- |",
  );

  for (const target of TARGET_ENTITIES_TO_CONFIRM) {
    const matches = allRecords.filter((r) => r.entityGuess === target);
    const sampleFiles = [...new Set(matches.map((m) => `\`${m.file}\``))]
      .slice(0, 3)
      .join(", ");
    mdLines.push(
      `| \`${target}\` | ${matches.length > 0 ? "PRESENT" : "MISSING"} | ${String(matches.length)} | ${sampleFiles || "—"} |`,
    );
  }

  mdLines.push(
    "",
    "## `UNRESOLVED` Field Bindings",
    "",
    '### `fieldName === "UNRESOLVED"`',
    "",
  );
  if (unresolvedFields.length === 0) {
    mdLines.push("_None._");
  } else {
    for (const r of unresolvedFields.slice(0, 100)) {
      mdLines.push(
        `- \`${r.file}\` (\`${r.formComponent}\` / \`<${r.inputComponent}>\`, entity=\`${r.entityGuess}\`)`,
      );
    }
    if (unresolvedFields.length > 100) {
      mdLines.push(
        `- ... and ${String(unresolvedFields.length - 100)} more in \`field-inventory.json\``,
      );
    }
  }

  mdLines.push("", '### `entityGuess === "UNRESOLVED"`', "");
  if (unresolvedEntity.length === 0) {
    mdLines.push("_None._");
  } else {
    for (const r of unresolvedEntity.slice(0, 100)) {
      mdLines.push(
        `- \`${r.file}\` (\`${r.formComponent}\` / \`${r.fieldName}\` via \`${r.inputComponent}\`)`,
      );
    }
    if (unresolvedEntity.length > 100) {
      mdLines.push(
        `- ... and ${String(unresolvedEntity.length - 100)} more in \`field-inventory.json\``,
      );
    }
  }

  fs.writeFileSync(outMdPath, `${mdLines.join("\n")}\n`, "utf8");
  console.log(
    `[audit:fields] Scanned ${String(filePaths.length)} files -> ${String(allRecords.length)} entries written to docs/audit/field-inventory.{json,md}`,
  );
  console.log("[audit:fields] Entity counts:", JSON.stringify(entityCounts));
}

main();
