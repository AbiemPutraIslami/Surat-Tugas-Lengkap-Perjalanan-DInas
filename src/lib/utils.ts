import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Generate random ID
export function generateId() {
  return Math.random().toString(36).substring(2, 9);
}

// Calculate duration in days
export function calculateDuration(start: string, end: string): number {
  if (!start || !end) return 0;
  const startDate = new Date(start);
  const endDate = new Date(end);
  const diffTime = endDate.getTime() - startDate.getTime();
  if (diffTime < 0) return 0;
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
}

// Format date to Indonesian locale (e.g. 15 Agustus 2026)
export function formatTanggal(dateString: string): string {
  if (!dateString) return "";
  const date = new Date(dateString);
  const months = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

export function getHari(dateString: string): string {
  if (!dateString) return "";
  const date = new Date(dateString);
  const hari = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  return hari[date.getDay()];
}

export function formatNIP(nip: string): string {
  if (!nip) return "";
  // Remove non-digit characters to check length
  const digitsOnly = nip.replace(/\D/g, "");
  if (digitsOnly.length === 18) {
    return digitsOnly.replace(/(\d{8})(\d{6})(\d{1})(\d{3})/, "$1 $2 $3 $4");
  }
  // Return original text if not exactly 18 digits (might be NIK, PPPK ID or others)
  return nip;
}
