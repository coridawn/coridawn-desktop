import { normalizeIndianPhone } from "../reminders/format";
import {
  isDemoCommunicationSinkTarget,
  recordDemoCommunication,
} from "./demo-sink";

export interface DltTemplateConfig {
  entityId: string; // 19-digit PE ID
  header: string; // 6-character registered sender header (e.g. INDSPT)
  templateId: string; // 19-digit Content Template ID
  templateText: string; // Registered text with {#var#} placeholders
}

export interface SmsEncodingInfo {
  isUnicode: boolean;
  charCount: number;
  segmentCount: number;
  maxCharsPerSegment: number;
}

export interface SendDltSmsInput {
  toPhone: string;
  template: DltTemplateConfig;
  variables: Record<string, string>;
}

export interface SendSmsResult {
  ok: boolean;
  messageId?: string;
  segments: number;
  error?: string;
  isSandboxMock?: boolean;
}

// GSM-7 128 standard character set regex
const GSM_7_REGEX = /^[A-Za-z0-9\s!@#$%^&*()-_+=~`[\]{}|\\:;"'<>,.?/€\n\r]*$/;

/**
 * Calculates character length, encoding (GSM-7 vs Unicode), and billable SMS segments
 * per Indian TRAI and telecom operator rules.
 */
export function calculateSmsSegments(text: string): SmsEncodingInfo {
  const isUnicode = !GSM_7_REGEX.test(text);
  const charCount = text.length;

  let segmentCount = 1;
  let maxCharsPerSegment = isUnicode ? 70 : 160;

  if (isUnicode) {
    if (charCount > 70) {
      maxCharsPerSegment = 67; // Multi-part concatenated SMS header reduces payload
      segmentCount = Math.ceil(charCount / 67);
    }
  } else {
    if (charCount > 160) {
      maxCharsPerSegment = 153; // Multi-part concatenated SMS header reduces payload
      segmentCount = Math.ceil(charCount / 153);
    }
  }

  return {
    isUnicode,
    charCount,
    segmentCount,
    maxCharsPerSegment,
  };
}

/**
 * Fills variable values into a TRAI DLT template text.
 * Registered DLT templates use `{#var#}` or `{%var%}` as variable placeholders.
 */
export function renderDltTemplate(
  templateText: string,
  variables: Record<string, string>,
): string {
  let rendered = templateText;

  // Replace indexed/named {#var#} placeholders
  rendered = rendered.replace(
    /\{#var#\}|\{#[a-zA-Z0-9_]+#\}|\{%[a-zA-Z0-9_]+%\}/g,
    (match) => {
      const key = match
        .replace(/^\{[#%]/, "")
        .replace(/[#%}]$/, "")
        .trim();
      if (key && key in variables) {
        return variables[key]!;
      }
      // If generic {#var#}, use next unused variable
      const firstKey = Object.keys(variables)[0];
      if (firstKey) {
        const val = variables[firstKey]!;
        delete variables[firstKey];
        return val;
      }
      return match;
    },
  );

  return rendered;
}

/**
 * Validates TRAI DLT parameters before dispatch to prevent telecom gateway rejection.
 */
export function validateDltParameters(config: DltTemplateConfig): {
  valid: boolean;
  error?: string;
} {
  if (
    !config.header ||
    config.header.length !== 6 ||
    !/^[A-Za-z0-9]{6}$/.test(config.header)
  ) {
    return {
      valid: false,
      error: `Invalid DLT Header "${config.header}": Must be exactly 6 alphanumeric characters registered on DLT portal.`,
    };
  }

  if (!config.entityId || !/^\d{15,20}$/.test(config.entityId)) {
    return {
      valid: false,
      error: `Invalid DLT Principal Entity ID "${config.entityId}": Must be a 19-digit numerical ID.`,
    };
  }

  if (!config.templateId || !/^\d{15,20}$/.test(config.templateId)) {
    return {
      valid: false,
      error: `Invalid DLT Content Template ID "${config.templateId}": Must be a registered numerical ID.`,
    };
  }

  return { valid: true };
}

/**
 * Dispatches an SMS via TRAI DLT gateway with fallback mock when credentials are not configured.
 */
export async function sendDltSms(
  input: SendDltSmsInput,
): Promise<SendSmsResult> {
  const dltCheck = validateDltParameters(input.template);
  if (!dltCheck.valid) {
    return {
      ok: false,
      segments: 0,
      error: dltCheck.error,
    };
  }

  const cleanPhone = normalizeIndianPhone(input.toPhone);
  const messageText = renderDltTemplate(input.template.templateText, {
    ...input.variables,
  });
  const encoding = calculateSmsSegments(messageText);

  const apiKey = process.env.SMS_DLT_API_KEY;
  const gatewayUrl = process.env.SMS_DLT_GATEWAY_URL;

  // In demo/sandbox or unconfigured environment, return verified mock
  if (isDemoCommunicationSinkTarget(null) || !apiKey || !gatewayUrl) {
    const entry = isDemoCommunicationSinkTarget(null)
      ? recordDemoCommunication({
          channel: "sms",
          recipient: cleanPhone,
          summary: messageText.slice(0, 140),
        })
      : null;
    return {
      ok: true,
      messageId:
        entry?.id ??
        `dlt_msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      segments: encoding.segmentCount,
      isSandboxMock: true,
    };
  }

  try {
    const res = await fetch(gatewayUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        peId: input.template.entityId,
        senderId: input.template.header,
        templateId: input.template.templateId,
        mobile: cleanPhone,
        message: messageText,
        unicode: encoding.isUnicode,
      }),
    });

    if (!res.ok) {
      return {
        ok: false,
        segments: encoding.segmentCount,
        error: `DLT Gateway HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as { messageId?: string };
    return {
      ok: true,
      messageId: data.messageId ?? `dlt_${Date.now()}`,
      segments: encoding.segmentCount,
    };
  } catch (err) {
    return {
      ok: false,
      segments: encoding.segmentCount,
      error:
        err instanceof Error ? err.message : "Failed to contact SMS gateway",
    };
  }
}
