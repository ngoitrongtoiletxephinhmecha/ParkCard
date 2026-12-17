import jpeg from 'jpeg-js';
import type { CustomerCardData } from '../smartcard/cardCodec';

export class ValidationError extends Error {}
export const today = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ValidationError(message);
}
function date(value: string) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function validateSecret(value: string, admin = false) {
  check(
    typeof value === 'string' && (admin ? /^\d{8}$/ : /^\d{4,8}$/).test(value),
    admin ? 'PUK phải gồm 8 chữ số.' : 'PIN phải gồm 4 đến 8 chữ số.',
  );
  return value;
}
export function validateAmount(amount: number, initial = false) {
  check(
    Number.isSafeInteger(amount) &&
      amount >= (initial ? 0 : 2000) &&
      amount <= (initial ? 50000000 : 20000000),
    initial ? 'Số dư ban đầu từ 0 đến 50.000.000 ₫.' : 'Số tiền nạp từ 2.000 đến 20.000.000 ₫.',
  );
  return amount;
}
export function validateProfile(p: CustomerCardData) {
  check(/^PK-\d{8}-\d{4}$/.test(p.cardId), 'Sai mã thẻ.');
  check(
    typeof p.fullName === 'string' &&
      /^\p{L}+(?: +\p{L}+)*$/u.test(p.fullName) &&
      Buffer.byteLength(p.fullName) >= 2 &&
      Buffer.byteLength(p.fullName) <= 36,
    'Họ tên phải gồm chữ cái và khoảng trắng, 2–36 byte UTF-8.',
  );
  check(
    typeof p.phone === 'string' && /^0[35789]\d{8}$/.test(p.phone),
    'Số di động Việt Nam không hợp lệ.',
  );
  check(
    typeof p.identityNumber === 'string' && /^\d{12}$/.test(p.identityNumber),
    'CCCD phải gồm 12 chữ số.',
  );
  check(
    date(p.birthDate) && p.birthDate >= '1920-01-01' && p.birthDate <= today(),
    'Ngày sinh không hợp lệ.',
  );
  check(date(p.expiryDate) && p.expiryDate > today(), 'Ngày hết hạn phải sau hôm nay.');
  check(
    [1, 2, 3, 4].includes(p.tier) &&
      [1, 2, 3].includes(p.status) &&
      [0, 1, 2].includes(p.gender) &&
      [1, 2, 3, 4, 5, 6].includes(p.themeId),
    'Hạng, trạng thái, giới tính hoặc giao diện không hợp lệ.',
  );
  check(
    [p.balance, p.points, p.gamesPlayed].every(
      (n) => Number.isInteger(n) && n >= 0 && n <= 2147483647,
    ) && p.gamesPlayed <= 65535,
    'Số dư, điểm hoặc lượt chơi vượt giới hạn.',
  );
}
export function avatarBytes(value: string) {
  check(typeof value === 'string', 'Thiếu ảnh JPEG.');
  const encoded = value.replace(/^data:image\/jpeg;base64,/, '');
  const bytes = Buffer.from(encoded, 'base64');
  check(
    bytes.length <= 6144 &&
      bytes.toString('base64') === encoded &&
      bytes.subarray(0, 3).toString('hex') === 'ffd8ff' &&
      bytes.subarray(-2).toString('hex') === 'ffd9',
    'Ảnh phải là JPEG tối đa 6.144 byte.',
  );
  try {
    jpeg.decode(bytes, { maxResolutionInMP: 1, maxMemoryUsageInMB: 16, tolerantDecoding: false });
  } catch {
    throw new ValidationError('Không giải mã được ảnh JPEG.');
  }
  return bytes;
}
