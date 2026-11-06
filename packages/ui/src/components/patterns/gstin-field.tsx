"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  CheckCircle2Icon,
  AlertTriangleIcon,
} from "@indisoftpro/ui/components/ui/icons";

// Official GST state directory (Census 2011 / CBIC State Codes)
const GST_STATES: Record<string, string> = {
  "01": "Jammu & Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "26": "Dadra & Nagar Haveli and Daman & Diu",
  "27": "Maharashtra",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman & Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
  "97": "Other Territory",
};

export interface GstinFieldProps {
  value?: string;
  onChange?: (val: string, stateName?: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

/**
 * GstinField per U15 & Indisoftpro Admin Polaris redesign:
 * Standard 15-character uppercase GSTIN input showing auto-detected state name badge.
 * Uses the shared 36px field height and standard field radius.
 */
export function GstinField({
  value = "",
  onChange,
  disabled,
  placeholder = "e.g. 27AAAAA0000A1Z5",
  className,
}: GstinFieldProps): React.ReactElement {
  const [localVal, setLocalVal] = React.useState<string | null>(null);
  const gstin = localVal ?? value;

  const stateCode = gstin.slice(0, 2);
  const detectedState = GST_STATES[stateCode];

  // Regex format validation: 2 digits, 5 letters, 4 digits, 1 letter, 1 alphanumeric, 'Z', 1 checksum char
  const isValidFormat =
    /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value
      .toUpperCase()
      .replace(/[^0-9A-Z]/g, "")
      .slice(0, 15);
    setLocalVal(raw);
    const code = raw.slice(0, 2);
    onChange?.(raw, GST_STATES[code]);
  };

  return (
    <div
      data-slot="gstin-field"
      className={cn("flex flex-col gap-1.5 w-full", className)}
    >
      <div className="relative flex items-center">
        <Input
          value={gstin}
          onChange={handleChange}
          disabled={disabled}
          placeholder={placeholder}
          maxLength={15}
          className="uppercase tracking-wider font-medium"
        />
        {gstin.length === 15 && (
          <div className="absolute right-2 flex items-center">
            {isValidFormat ? (
              <span title="Valid GSTIN format">
                <CheckCircle2Icon className="size-4 text-success" />
              </span>
            ) : (
              <span title="Format mismatch">
                <AlertTriangleIcon className="size-4 text-warning" />
              </span>
            )}
          </div>
        )}
      </div>

      {detectedState && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span>State:</span>
          <Badge
            variant="outline"
            className="px-2 py-0.5 rounded-full font-medium text-foreground bg-surface-secondary border-border"
          >
            {detectedState} ({stateCode})
          </Badge>
        </div>
      )}
    </div>
  );
}
