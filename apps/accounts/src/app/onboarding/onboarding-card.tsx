"use client";

import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@indisoftpro/ui/components/ui/field";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { ArrowRightIcon, BuildingIcon } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { completeOnboarding, type OnboardingData } from "@/lib/onboarding-actions";

const steps = ["Company details", "GSTIN", "Fiscal year", "State", "Chart of accounts"];

export function OnboardingCard() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Partial<OnboardingData>>({});
  const last = step === steps.length - 1;

  const handleNext = async () => {
    if (last) {
      setLoading(true);
      try {
        const result = await completeOnboarding(formData as OnboardingData);
        if (result.success) {
          router.push(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000");
        }
      } catch (error) {
        console.error("Onboarding failed:", error);
        alert("Onboarding failed. Please try again.");
      } finally {
        setLoading(false);
      }
    } else {
      setStep((s) => s + 1);
    }
  };

  const handleChange = (field: keyof OnboardingData, value: string) => {
    setFormData((prev: Partial<OnboardingData>) => ({ ...prev, [field]: value }));
  };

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
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-semibold text-3xl">{steps[step]}</h1>
          <Badge variant="warning">Step {step + 1} of {steps.length}</Badge>
        </div>
        <div className="flex gap-6">
          <BuildingIcon aria-hidden="true" className="size-16 shrink-0 text-primary" />
          {step === 0 && (
            <div className="grid flex-1 gap-4">
              <Field>
                <FieldLabel>Legal name</FieldLabel>
                <Input
                  value={formData.legalName || ""}
                  onChange={(e) => handleChange("legalName", e.target.value)}
                  placeholder="e.g., Sharma Traders Pvt Ltd"
                />
              </Field>
              <Field>
                <FieldLabel>Trade name</FieldLabel>
                <Input
                  value={formData.tradeName || ""}
                  onChange={(e) => handleChange("tradeName", e.target.value)}
                  placeholder="Optional"
                />
                <FieldDescription>Printed on invoices if different from the legal name.</FieldDescription>
              </Field>
            </div>
          )}
          {step === 1 && (
            <div className="grid flex-1 gap-4">
              <Field>
                <FieldLabel>GSTIN</FieldLabel>
                <Input
                  value={formData.gstin || ""}
                  onChange={(e) => handleChange("gstin", e.target.value)}
                  placeholder="15-character GSTIN"
                  maxLength={15}
                />
                <FieldDescription>GSTIN checksum validation will be added per CBIC official specification.</FieldDescription>
              </Field>
            </div>
          )}
          {step === 2 && (
            <div className="grid flex-1 gap-4">
              <Field>
                <FieldLabel>Fiscal year start date</FieldLabel>
                <Input
                  type="date"
                  value={formData.fiscalYearStart || ""}
                  onChange={(e) => handleChange("fiscalYearStart", e.target.value)}
                />
                <FieldDescription>Indian fiscal years typically start April 1.</FieldDescription>
              </Field>
            </div>
          )}
          {step === 3 && (
            <div className="grid flex-1 gap-4">
              <Field>
                <FieldLabel>State</FieldLabel>
                <Input
                  value={formData.state || ""}
                  onChange={(e) => handleChange("state", e.target.value)}
                  placeholder="e.g., Maharashtra"
                />
              </Field>
            </div>
          )}
          {step === 4 && (
            <div className="grid flex-1 gap-4">
              <Field>
                <FieldLabel>Chart of accounts template</FieldLabel>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  value={formData.chartTemplate || ""}
                  onChange={(e) => handleChange("chartTemplate", e.target.value)}
                >
                  <option value="">Select a template</option>
                  <option value="retail">Retail</option>
                  <option value="service">Service</option>
                  <option value="manufacturing">Manufacturing</option>
                  <option value="trading">Trading</option>
                </select>
                <FieldDescription>Choose a chart of accounts template suitable for your business type.</FieldDescription>
              </Field>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 pt-2">
          <Button
            onClick={() => setStep((s) => Math.max(s - 1, 0))}
            variant="ghost"
            disabled={step === 0}
          >
            Back
          </Button>
          <div className="ms-auto flex gap-2">
            {last ? (
              <Button onClick={handleNext} variant="solid" disabled={loading}>
                {loading ? "Finishing..." : "Finish"}
                <ArrowRightIcon aria-hidden="true" />
              </Button>
            ) : (
              <Button onClick={handleNext} variant="solid">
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
