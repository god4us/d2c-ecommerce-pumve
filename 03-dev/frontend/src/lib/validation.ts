export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  const email = normalizeEmail(raw);
  if (!email || email.length > 120 || email.includes("..")) {
    return false;
  }
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email);
}

export function sanitizePhoneInput(raw: string): string {
  const trimmed = raw.replace(/[\s()-]/g, "");
  let result = "";
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "+" && result.length === 0) {
      result += ch;
    } else if (ch >= "0" && ch <= "9") {
      if (result.replace(/\+/g, "").length < 15) {
        result += ch;
      }
    }
  }
  return result;
}

export function isValidIndonesianPhone(raw: string): boolean {
  const clean = sanitizePhoneInput(raw);
  if (!/^(08|\+?628)[0-9]{8,13}$/.test(clean)) {
    return false;
  }
  const digits = clean.startsWith("+") ? clean.slice(1) : clean;
  return digits.length >= 10 && digits.length <= 15;
}

export function validatePersonName(raw: string, label: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > 100) {
    return `${label} harus terdiri dari 2–100 karakter.`;
  }
  if (!/\p{L}/u.test(trimmed)) {
    return `${label} harus mengandung huruf dan tidak boleh hanya angka atau simbol.`;
  }
  return null;
}

export interface PasswordChecks {
  minLength: boolean;
  hasLetter: boolean;
  hasDigit: boolean;
  isValid: boolean;
  strengthLabel: "Lemah" | "Cukup" | "Kuat";
  strengthScore: 1 | 2 | 3;
}

export function evaluatePassword(password: string): PasswordChecks {
  const minLength = password.length >= 8 && password.length <= 72;
  const hasLetter = /\p{L}/u.test(password);
  const hasDigit = /\p{N}/u.test(password);
  const isValid = minLength && hasLetter && hasDigit;

  const passedCount = Number(minLength) + Number(hasLetter) + Number(hasDigit);
  if (isValid && password.length >= 12 && /[^A-Za-z0-9]/.test(password)) {
    return {
      minLength,
      hasLetter,
      hasDigit,
      isValid,
      strengthLabel: "Kuat",
      strengthScore: 3,
    };
  }
  if (isValid) {
    return {
      minLength,
      hasLetter,
      hasDigit,
      isValid,
      strengthLabel: password.length >= 10 ? "Kuat" : "Cukup",
      strengthScore: password.length >= 10 ? 3 : 2,
    };
  }
  return {
    minLength,
    hasLetter,
    hasDigit,
    isValid,
    strengthLabel: passedCount >= 2 ? "Cukup" : "Lemah",
    strengthScore: passedCount >= 2 ? 2 : 1,
  };
}

export function isValidPostalCode(raw: string): boolean {
  return /^[0-9]{5}$/.test(raw.trim());
}

export function isValidAddressDetail(raw: string): boolean {
  const len = raw.trim().length;
  return len >= 10 && len <= 300;
}
