export interface CardFormFieldErrors {
  cardId?: string;
  fullName?: string;
  birthDate?: string;
  phone?: string;
  identityNumber?: string;
  expiryDate?: string;
  initialBalance?: string;
  pin?: string;
}

export interface ChangePinErrors {
  oldPin?: string;
  newPin?: string;
  confirmPin?: string;
}

const VN_PHONE_REGEX = /^0[35789]\d{8}$/;
const CCCD_12_REGEX = /^\d{12}$/;
const CARD_ID_REGEX = /^[A-Z0-9-]{4,16}$/;
const PIN_REGEX = /^\d{4,8}$/;
const FULL_NAME_REGEX = /^[\p{L}]+(?:\s+[\p{L}]+)*$/u;

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

export function validateProfileFields(
  values: {
    cardId?: string;
    fullName: string;
    birthDate: string;
    phone: string;
    identityNumber: string;
    expiryDate: string;
    initialBalance?: number;
    pin?: string;
  },
  options: { isIssueForm?: boolean } = {}
): CardFormFieldErrors {
  const errors: CardFormFieldErrors = {};
  const today = getTodayIso();

  if (options.isIssueForm && values.cardId && values.cardId.trim() !== '') {
    if (!CARD_ID_REGEX.test(values.cardId.trim())) {
      errors.cardId = 'Chỉ dùng chữ in hoa (A–Z), số và dấu gạch ngang (4–16 ký tự).';
    }
  }

  const cleanName = (values.fullName || '').trim().replace(/\s+/g, ' ');
  if (cleanName.length < 2) {
    errors.fullName = 'Vui lòng nhập họ và tên từ 2 ký tự trở lên.';
  } else if (!FULL_NAME_REGEX.test(cleanName)) {
    errors.fullName = 'Họ và tên chỉ được chứa chữ cái và khoảng trắng.';
  } else if (utf8ByteLength(cleanName) > 36) {
    errors.fullName = 'Họ và tên vượt quá giới hạn 36 byte UTF-8 trên thẻ.';
  }

  const cleanPhone = (values.phone || '').trim();
  if (!cleanPhone) {
    errors.phone = 'Vui lòng nhập số điện thoại.';
  } else if (!VN_PHONE_REGEX.test(cleanPhone)) {
    errors.phone = 'Phải gồm đúng 10 chữ số, bắt đầu bằng 03, 05, 07, 08 hoặc 09.';
  }

  const cleanCccd = (values.identityNumber || '').trim();
  if (!cleanCccd) {
    errors.identityNumber = 'Vui lòng nhập số căn cước công dân.';
  } else if (!CCCD_12_REGEX.test(cleanCccd)) {
    errors.identityNumber = 'Số căn cước công dân phải gồm đúng 12 chữ số.';
  }

  const bDate = (values.birthDate || '').trim();
  if (!isValidIsoDate(bDate)) {
    errors.birthDate = 'Ngày sinh không hợp lệ.';
  } else if (bDate < '1920-01-01' || bDate > today) {
    errors.birthDate = 'Ngày sinh phải từ năm 1920 đến ngày hiện tại.';
  }

  const eDate = (values.expiryDate || '').trim();
  if (!isValidIsoDate(eDate)) {
    errors.expiryDate = 'Hạn sử dụng không hợp lệ.';
  } else if (options.isIssueForm && eDate < today) {
    errors.expiryDate = 'Hạn sử dụng không được nhỏ hơn ngày hiện tại.';
  } else if (isValidIsoDate(bDate) && eDate <= bDate) {
    errors.expiryDate = 'Hạn sử dụng phải lớn hơn ngày sinh.';
  }

  if (options.isIssueForm && values.initialBalance !== undefined) {
    const bal = Number(values.initialBalance);
    if (!Number.isFinite(bal) || bal < 0 || bal > 500_000_000) {
      errors.initialBalance = 'Số dư ban đầu phải từ 0 ₫ đến 500.000.000 ₫.';
    }
  }

  if (options.isIssueForm && values.pin !== undefined) {
    if (!PIN_REGEX.test(values.pin.trim())) {
      errors.pin = 'Mã PIN phải gồm từ 4 đến 8 chữ số (0–9).';
    }
  }

  return errors;
}

export function validateChangePinFields(values: {
  oldPin: string;
  newPin: string;
  confirmPin: string;
}): ChangePinErrors {
  const errors: ChangePinErrors = {};
  const oldPin = (values.oldPin || '').trim();
  const newPin = (values.newPin || '').trim();
  const confirmPin = (values.confirmPin || '').trim();

  if (!PIN_REGEX.test(oldPin)) {
    errors.oldPin = 'PIN hiện tại phải gồm từ 4 đến 8 chữ số.';
  }

  if (!PIN_REGEX.test(newPin)) {
    errors.newPin = 'PIN mới phải gồm từ 4 đến 8 chữ số.';
  } else if (PIN_REGEX.test(oldPin) && newPin === oldPin) {
    errors.newPin = 'PIN mới không được trùng với PIN hiện tại.';
  }

  if (!confirmPin) {
    errors.confirmPin = 'Vui lòng nhập lại PIN mới để xác nhận.';
  } else if (confirmPin !== newPin) {
    errors.confirmPin = 'Mã PIN nhập lại không khớp.';
  }

  return errors;
}

export function hasFieldErrors(errors: object): boolean {
  return Object.values(errors).some(Boolean);
}
