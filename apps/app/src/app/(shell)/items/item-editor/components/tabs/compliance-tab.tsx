"use client";

import React from "react";
import { FormField } from "@coridawn/ui/components/ui/field";
import {
  FormCard,
  FormCardBody,
  FormCardHeader,
} from "@coridawn/ui/components/ui/form-card";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { useItemEditor } from "../../context/item-context";

const COUNTRY_ORIGIN_OPTIONS = [
  { value: "IN", label: "India (IN)" },
  { value: "US", label: "United States (US)" },
  { value: "DE", label: "Germany (DE)" },
  { value: "JP", label: "Japan (JP)" },
  { value: "CN", label: "China (CN)" },
  { value: "KR", label: "South Korea (KR)" },
  { value: "GB", label: "United Kingdom (GB)" },
];

export function ComplianceTab() {
  const { state, dispatch } = useItemEditor();
  const { data } = state;

  return (
    <div className="grid grid-cols-1 gap-5 @3xl/main:grid-cols-2">
      <FormCard id="card-identifiers">
        <FormCardHeader
          title="Product Identifiers"
          description="Barcodes and manufacturer part numbers for scanner lookup."
        />
        <FormCardBody className="flex flex-col gap-4">
          <FormField
            id="item-barcode"
            label="Barcode / EAN-13 / UPC"
            hint="Supported by USB, Bluetooth, and phone camera scanners."
          >
            <Input
              id="item-barcode"
              placeholder="e.g. 8901234567890"
              value={data.barcode || ""}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "barcode",
                  value: e.target.value || null,
                })
              }
              className="tabular-nums"
            />
          </FormField>

          <FormField id="item-mpn" label="Manufacturer Part Number (MPN)">
            <Input
              id="item-mpn"
              placeholder="e.g. SKF-6204-ZZ/C3"
              value={data.mpn || ""}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "mpn",
                  value: e.target.value || null,
                })
              }
            />
          </FormField>
        </FormCardBody>
      </FormCard>

      <FormCard id="card-brand-origin">
        <FormCardHeader
          title="Brand & Origin"
          description="Manufacturer label and trade origin for exports."
        />
        <FormCardBody className="flex flex-col gap-4">
          <FormField id="item-brand" label="Brand / Manufacturer">
            <Input
              id="item-brand"
              placeholder="e.g. Havells, Polycab, SKF"
              value={data.brand || ""}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "brand",
                  value: e.target.value || null,
                })
              }
            />
          </FormField>

          <FormField
            id="item-country-origin"
            label="Country of origin (ISO 3166-1)"
            hint="Required for foreign exports and customs declarations."
          >
            <Select
              value={data.countryOfOrigin || "IN"}
              items={COUNTRY_ORIGIN_OPTIONS}
              onValueChange={(next) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "countryOfOrigin",
                  value: next ? String(next) : null,
                })
              }
            >
              <SelectTrigger id="item-country-origin">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {COUNTRY_ORIGIN_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </FormField>
        </FormCardBody>
      </FormCard>
    </div>
  );
}
