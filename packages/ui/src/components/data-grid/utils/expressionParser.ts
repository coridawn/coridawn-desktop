/**
 * Safe expression parser for DataGrid numeric cells.
 * Supports arithmetic (+, -, *, /, parentheses) and Indian shorthand (k, M, L, cr).
 * Uses shunting-yard algorithm to avoid eval().
 */

export interface ParseResult {
  success: boolean;
  value: number;
  error?: string;
}

// Indian number shorthand multipliers
const SHORTHAND_MULTIPLIERS: Record<string, number> = {
  k: 1_000,
  K: 1_000,
  m: 1_000_000,
  M: 1_000_000,
  l: 100_000,
  L: 100_000,
  cr: 10_000_000,
  CR: 10_000_000,
  Cr: 10_000_000,
};

interface Token {
  type: "number" | "operator" | "paren";
  value: string | number;
  precedence?: number;
  associativity?: "left" | "right";
}

const OPERATORS: Record<
  string,
  { precedence: number; associativity: "left" | "right" }
> = {
  "+": { precedence: 1, associativity: "left" },
  "-": { precedence: 1, associativity: "left" },
  "*": { precedence: 2, associativity: "left" },
  "/": { precedence: 2, associativity: "left" },
  "^": { precedence: 3, associativity: "right" },
};

/**
 * Tokenize the input expression
 */
function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const char = input[i]!;

    // Skip whitespace
    if (/\s/.test(char)) {
      i++;
      continue;
    }

    // Number (including decimals and shorthand)
    if (/\d/.test(char) || char === ".") {
      let numStr = "";
      let hasDecimal = false;

      while (i < len && (/\d/.test(input[i]!) || input[i]! === ".")) {
        if (input[i]! === ".") {
          if (hasDecimal) break;
          hasDecimal = true;
        }
        numStr += input[i]!;
        i++;
      }

      // Check for shorthand suffix
      let shorthand = "";
      while (i < len && /[a-zA-Z]/.test(input[i]!)) {
        shorthand += input[i]!;
        i++;
      }

      const multiplier = shorthand
        ? SHORTHAND_MULTIPLIERS[shorthand]
        : undefined;
      if (multiplier !== undefined) {
        const num = parseFloat(numStr);
        if (!isNaN(num)) {
          tokens.push({ type: "number", value: num * multiplier });
        }
      } else {
        const num = parseFloat(numStr);
        if (!isNaN(num)) {
          tokens.push({ type: "number", value: num });
        }
        // If there was a shorthand but not recognized, treat as separate token
        if (shorthand) {
          i -= shorthand.length; // Backtrack to let it be handled as potential variable/error
        }
      }
      continue;
    }

    // Parentheses
    if (char === "(" || char === ")") {
      tokens.push({ type: "paren", value: char });
      i++;
      continue;
    }

    // Operators
    if (OPERATORS[char]) {
      tokens.push({
        type: "operator",
        value: char,
        precedence: OPERATORS[char].precedence,
        associativity: OPERATORS[char].associativity,
      });
      i++;
      continue;
    }

    // Unknown character - could be part of a shorthand we missed
    // Try to match multi-char shorthand like "cr"
    let matched = false;
    for (const [key] of Object.entries(SHORTHAND_MULTIPLIERS)) {
      if (input.slice(i).toLowerCase().startsWith(key.toLowerCase())) {
        // This is a shorthand without a preceding number (e.g., "5k" handled above, but "k" alone)
        const multiplier = SHORTHAND_MULTIPLIERS[key];
        if (multiplier !== undefined) {
          tokens.push({ type: "number", value: multiplier });
          i += key.length;
          matched = true;
          break;
        }
      }
    }

    if (!matched) {
      // Unknown character
      return [{ type: "operator", value: "ERROR" }] as Token[];
    }
  }

  return tokens;
}

/**
 * Convert infix tokens to RPN (Reverse Polish Notation) using shunting-yard algorithm
 */
function toRPN(tokens: Token[]): Token[] {
  const output: Token[] = [];
  const operatorStack: Token[] = [];

  for (const token of tokens) {
    if (token.type === "number") {
      output.push(token);
    } else if (token.type === "operator" && token.value !== "ERROR") {
      while (
        operatorStack.length > 0 &&
        operatorStack[operatorStack.length - 1]!.type === "operator" &&
        operatorStack[operatorStack.length - 1]!.value !== "("
      ) {
        const topOp = operatorStack[operatorStack.length - 1]!;
        if (
          (token.associativity === "left" &&
            token.precedence! <= topOp.precedence!) ||
          (token.associativity === "right" &&
            token.precedence! < topOp.precedence!)
        ) {
          output.push(operatorStack.pop()!);
        } else {
          break;
        }
      }
      operatorStack.push(token);
    } else if (token.value === "(") {
      operatorStack.push(token);
    } else if (token.value === ")") {
      while (
        operatorStack.length > 0 &&
        operatorStack[operatorStack.length - 1]!.value !== "("
      ) {
        output.push(operatorStack.pop()!);
      }
      if (operatorStack.length === 0) {
        return [{ type: "operator", value: "ERROR" }] as Token[]; // Mismatched parentheses
      }
      operatorStack.pop(); // Remove the "("
    }
  }

  while (operatorStack.length > 0) {
    const op = operatorStack.pop()!;
    if (op.value === "(" || op.value === ")") {
      return [{ type: "operator", value: "ERROR" }] as Token[]; // Mismatched parentheses
    }
    output.push(op);
  }

  return output;
}

/**
 * Evaluate RPN expression
 */
function evaluateRPN(rpn: Token[]): number {
  const stack: number[] = [];

  for (const token of rpn) {
    if (token.type === "number") {
      stack.push(token.value as number);
    } else if (token.type === "operator") {
      if (stack.length < 2) {
        throw new Error("Insufficient operands");
      }
      const b = stack.pop()!;
      const a = stack.pop()!;
      let result: number;

      switch (token.value) {
        case "+":
          result = a + b;
          break;
        case "-":
          result = a - b;
          break;
        case "*":
          result = a * b;
          break;
        case "/":
          if (b === 0) throw new Error("Division by zero");
          result = a / b;
          break;
        case "^":
          result = Math.pow(a, b);
          break;
        default:
          throw new Error(`Unknown operator: ${token.value}`);
      }
      stack.push(result);
    }
  }

  if (stack.length !== 1) {
    throw new Error("Invalid expression");
  }

  return stack[0]!;
}

/**
 * Parse and evaluate a mathematical expression string.
 * Supports: +, -, *, /, ^, parentheses, and Indian shorthand (k, M, L, cr).
 * Returns ParseResult with success flag and value/error.
 */
export function parseExpression(expression: string): ParseResult {
  if (!expression || typeof expression !== "string") {
    return { success: false, value: 0, error: "Empty expression" };
  }

  const trimmed = expression.trim();
  if (!trimmed) {
    return { success: false, value: 0, error: "Empty expression" };
  }

  try {
    const tokens = tokenize(trimmed);

    // Check for errors in tokenization
    if (tokens.some((t) => t.value === "ERROR")) {
      return {
        success: false,
        value: 0,
        error: "Invalid characters in expression",
      };
    }

    if (tokens.length === 0) {
      return { success: false, value: 0, error: "Empty expression" };
    }

    const rpn = toRPN(tokens);

    // Check for errors in RPN conversion
    if (rpn.some((t) => t.value === "ERROR")) {
      return {
        success: false,
        value: 0,
        error: "Mismatched parentheses or invalid expression",
      };
    }

    const value = evaluateRPN(rpn);

    if (!isFinite(value)) {
      return {
        success: false,
        value: 0,
        error: "Result is not a finite number",
      };
    }

    return { success: true, value };
  } catch (error) {
    return {
      success: false,
      value: 0,
      error: error instanceof Error ? error.message : "Parse error",
    };
  }
}

/**
 * Format a number with Indian shorthand (k, L, Cr)
 */
export function formatWithShorthand(value: number, decimals = 2): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";

  if (abs >= 10_000_000) {
    return `${sign}${(abs / 10_000_000).toFixed(decimals)} Cr`;
  }
  if (abs >= 100_000) {
    return `${sign}${(abs / 100_000).toFixed(decimals)} L`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(decimals)} M`;
  }
  if (abs >= 1_000) {
    return `${sign}${(abs / 1_000).toFixed(decimals)} k`;
  }
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
