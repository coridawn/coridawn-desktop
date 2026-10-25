"use client";

import { createTranslator } from "@indisoftpro/i18n";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Field, FieldError, FieldLabel } from "@indisoftpro/ui/components/ui/field";
import { Form } from "@indisoftpro/ui/components/ui/form";
import { Input } from "@indisoftpro/ui/components/ui/input";

const t = createTranslator("en");

// Auth wiring (Better Auth) lands in a later phase; this form is presentational.
export function SignInForm() {
  return (
    <Form className="flex flex-col gap-4" onSubmit={(e) => e.preventDefault()}>
      <Field name="email">
        <FieldLabel>{t("auth.email")}</FieldLabel>
        <Input autoComplete="email" placeholder="you@company.in" required type="email" />
        <FieldError>Enter a valid email address.</FieldError>
      </Field>
      <Button className="w-full" type="submit" variant="chunky">
        {t("auth.signIn")}
      </Button>
    </Form>
  );
}
