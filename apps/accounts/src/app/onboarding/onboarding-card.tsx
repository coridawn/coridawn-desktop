"use client";

import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@indisoftpro/ui/components/ui/field";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { ArrowRightIcon, BuildingIcon } from "lucide-react";
import { useState } from "react";

const steps = ["Company details", "Tax registration", "Opening balances", "Invite your team"];
const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export function OnboardingCard() {
  const [step, setStep] = useState(0);
  const last = step === steps.length - 1;
  return (
    <div className="flex w-full max-w-5xl flex-col gap-6 rounded-2xl bg-card p-10 shadow-lg/5">
      <ol className="flex flex-wrap items-center gap-3 text-sm">
        {steps.map((s, i) => (
          <li className="flex items-center gap-2" key={s}>
            <span
              className={`flex size-5 items-center justify-center rounded-full text-xs ${i === step ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
            >
              {i + 1}
            </span>
            <span className={i === step ? "font-semibold" : ""}>{s}</span>
            {i < steps.length - 1 && <span aria-hidden="true" className="h-px w-6 bg-border" />}
          </li>
        ))}
      </ol>
      <div className="flex items-center gap-3 border-b pb-6 text-sm">
        <span className="text-muted-foreground">Company</span>
        <code className="rounded-md border bg-muted px-2 py-0.5 font-mono text-xs">Sharma Traders</code>
        <Badge variant="outline">Sample data</Badge>
      </div>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-semibold text-3xl">{steps[step]}</h1>
          <Badge variant="warning">Step {step + 1} of {steps.length}</Badge>
        </div>
        <div className="flex gap-6">
          <BuildingIcon aria-hidden="true" className="size-16 shrink-0 text-primary" />
          {step === 0 ? (
            <div className="grid flex-1 gap-4">
              <Field>
                <FieldLabel>Legal name</FieldLabel>
                <Input defaultValue="Sharma Traders" />
              </Field>
              <Field>
                <FieldLabel>Trade name</FieldLabel>
                <Input placeholder="Optional" />
                <FieldDescription>Printed on invoices if different from the legal name.</FieldDescription>
              </Field>
            </div>
          ) : (
            <p className="flex-1 text-muted-foreground text-sm">This step is a placeholder; its form arrives with the relevant phase.</p>
          )}
        </div>
        <div className="flex items-center gap-2 pt-2">
          <Button render={<a href={appUrl} />} variant="ghost">
            Skip setup
          </Button>
          <div className="ms-auto flex gap-2">
            <Button onClick={() => setStep((s) => Math.min(s + 1, steps.length - 1))} variant="chunky">
              Skip for now
            </Button>
            {last ? (
              <Button render={<a href={appUrl} />}>
                Finish
                <ArrowRightIcon aria-hidden="true" />
              </Button>
            ) : (
              <Button onClick={() => setStep((s) => s + 1)} variant="solid">
                Next
                <ArrowRightIcon aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
