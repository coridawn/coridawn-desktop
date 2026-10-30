/**
 * True when `name` refers to a global rather than a locally declared binding.
 *
 * ESLint 10's `SourceCode#getScope()` returns a scope without eslint-scope's
 * `resolve()`, so the lookup walks the `upper` chain by hand. Only documented
 * Scope properties are used.
 */
export function isGlobalIdentifier(scope, name) {
  for (let current = scope; current; current = current.upper) {
    if (current.variables.some((variable) => variable.name === name))
      return false;
  }
  return true;
}
