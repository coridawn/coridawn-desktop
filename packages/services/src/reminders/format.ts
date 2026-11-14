/**
 * Pure formatting and time utilities for payment reminders and WhatsApp links.
 * Client-safe: zero database or server dependencies.
 */

/**
 * Checks whether the current time is within Indian Quiet Hours (20:00 to 09:00 IST).
 * Indian businesses must not send automated customer pings late at night or early morning.
 * IST is UTC+05:30 (330 minutes ahead of UTC).
 */
export function isWithinQuietHoursIST(date: Date): boolean {
  const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes();
  const istMinutes = (utcMinutes + 330) % 1440;
  const istHour = Math.floor(istMinutes / 60);

  // Quiet hours: between 20:00 (8 PM) and 09:00 (9 AM) IST
  return istHour < 9 || istHour >= 20;
}

/**
 * Normalises an Indian phone number to E.164 (10 digits prepended with '91').
 */
export function normalizeIndianPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) {
    return `91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits;
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return `91${digits.slice(1)}`;
  }
  return digits;
}

/**
 * Formats a WhatsApp reminder text suitable for Indian B2B customers.
 */
export function formatWhatsAppReminderText(params: {
  customerName?: string | null;
  companyName: string;
  voucherNumber: string;
  amountDue: string;
  dueDate?: string | null;
  paymentUrl?: string | null;
  upiId?: string | null;
}): string {
  const name = params.customerName?.trim() || "Customer";
  let text = `Dear ${name},\n\nThis is a friendly payment reminder from ${params.companyName} regarding Invoice ${params.voucherNumber} for ₹${params.amountDue}.`;

  if (params.dueDate) {
    text += `\nPayment Due Date: ${params.dueDate}`;
  }

  if (params.paymentUrl) {
    text += `\n\nPay online instantly: ${params.paymentUrl}`;
  } else if (params.upiId) {
    text += `\n\nPay via UPI: ${params.upiId}`;
  }

  text += `\n\nThank you for your prompt business!`;
  return text;
}

/**
 * Generates a WhatsApp deep-link URL (https://wa.me/...).
 */
export function getWhatsAppShareUrl(phone: string, message: string): string {
  const cleanPhone = normalizeIndianPhone(phone);
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}
