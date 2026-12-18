import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getDb } from './db';

const num = (v: string | undefined, d: number) => Number(v) || d;
const LOGIN_LIMIT_PER_IP = num(process.env.LOGIN_LIMIT_PER_IP, 5);
const LOCK_AFTER_FAILS = num(process.env.LOCK_AFTER_FAILS, 5);
const LOCK_MS = num(process.env.LOCK_MINUTES, 15) * 60_000;
const SESSION_MS = num(process.env.SESSION_TTL_HOURS, 8) * 3_600_000;
const BCRYPT_COST = 12;
const RATE_RETENTION_MS = 3_600_000;

export const SESSION_COOKIE = 'sid';

export type SessionUser = { id: number; username: string };

type LoginResult =
  | { ok: true; token: string; expires: Date }
  | { ok: false; status: number; message: string };

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

let dummyHash: string | null = null;

/** Ghi 1 lượt và trả false nếu key đã vượt `limit` trong cửa sổ `windowMs`. */
export function hit(key: string, limit: number, windowMs: number): boolean {
  const db = getDb();
  const now = Date.now();
  db.prepare('DELETE FROM rate_hits WHERE at < ?').run(now - RATE_RETENTION_MS);
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM rate_hits WHERE key = ? AND at >= ?').get(key, now - windowMs) as {
    n: number;
  };
  if (n >= limit) return false;
  db.prepare('INSERT INTO rate_hits (key, at) VALUES (?, ?)').run(key, now);
  return true;
}

export function validatePasswordPolicy(password: string): string | null {
  // bcrypt cắt ở 72 byte (không phải ký tự) — tiếng Việt có dấu tốn 2–3 byte/ký tự.
  if (password.length < 8 || Buffer.byteLength(password) > 72) return 'Mật khẩu phải dài 8–72 ký tự (không dấu)';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Mật khẩu phải có cả chữ và số';
  return null;
}

export async function login(username: string, password: string, ip: string): Promise<LoginResult> {
  if (!hit(`login:${ip}`, LOGIN_LIMIT_PER_IP, 60_000)) {
    return { ok: false, status: 429, message: 'Bạn đã thao tác quá nhiều lần. Vui lòng đợi khoảng 1 phút rồi thử lại.' };
  }

  const db = getDb();
  const now = Date.now();
  const user = db
    .prepare('SELECT id, password_hash, failed_count, locked_until FROM users WHERE username = ?')
    .get(username) as { id: number; password_hash: string; failed_count: number; locked_until: number | null } | undefined;

  // Luôn chạy bcrypt (kể cả khi không có user) để thời gian phản hồi không lộ username có tồn tại.
  dummyHash ??= bcrypt.hashSync('dummy-password', BCRYPT_COST);
  const match = await bcrypt.compare(password, user?.password_hash ?? dummyHash);

  if (!user || !match) {
    // Tăng đếm ngay trong SQL: đọc lại giá trị cũ sau `await` sẽ để các request song song ghi đè lẫn nhau.
    if (user) {
      db.prepare(
        `UPDATE users SET
           locked_until = CASE WHEN failed_count + 1 >= ? THEN ? ELSE locked_until END,
           failed_count = CASE WHEN failed_count + 1 >= ? THEN 0 ELSE failed_count + 1 END,
           updated_at = ?
         WHERE id = ? AND (locked_until IS NULL OR locked_until <= ?)`,
      ).run(LOCK_AFTER_FAILS, now + LOCK_MS, LOCK_AFTER_FAILS, now, user.id, now);
    }
    return { ok: false, status: 401, message: 'Sai tên đăng nhập hoặc mật khẩu' };
  }

  // Chỉ báo khoá khi đã nhập ĐÚNG mật khẩu — báo sớm hơn sẽ lộ username nào tồn tại.
  if (user.locked_until && user.locked_until > now) {
    const minutes = Math.ceil((user.locked_until - now) / 60_000);
    return { ok: false, status: 423, message: `Tài khoản tạm khoá do đăng nhập sai nhiều lần. Thử lại sau ${minutes} phút.` };
  }

  db.prepare('UPDATE users SET failed_count = 0, locked_until = NULL, updated_at = ? WHERE id = ?').run(now, user.id);
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  const token = randomBytes(32).toString('base64url');
  const expires = now + SESSION_MS;
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    sha256(token),
    user.id,
    expires,
    now,
  );
  return { ok: true, token, expires: new Date(expires) };
}

export function getSessionUser(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const row = getDb()
    .prepare(
      'SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?',
    )
    .get(sha256(token), Date.now()) as SessionUser | undefined;
  return row ? { id: row.id, username: row.username } : null;
}

export function logout(token: string | undefined): void {
  if (token) getDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

/** Tạo hoặc cập nhật tài khoản từ .env lúc khởi động; đổi mật khẩu thì đá mọi phiên cũ. */
export async function upsertUser(username: string, password: string): Promise<'created' | 'updated' | 'unchanged'> {
  const policyError = validatePasswordPolicy(password);
  if (policyError) throw new Error(policyError);
  const db = getDb();
  const now = Date.now();
  const existing = db.prepare('SELECT id, password_hash FROM users WHERE username = ?').get(username) as
    | { id: number; password_hash: string }
    | undefined;
  if (!existing) {
    db.prepare('INSERT INTO users (username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)').run(
      username,
      await bcrypt.hash(password, BCRYPT_COST),
      now,
      now,
    );
    return 'created';
  }
  if (await bcrypt.compare(password, existing.password_hash)) return 'unchanged';
  db.prepare('UPDATE users SET password_hash = ?, failed_count = 0, locked_until = NULL, updated_at = ? WHERE id = ?').run(
    await bcrypt.hash(password, BCRYPT_COST),
    now,
    existing.id,
  );
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(existing.id);
  return 'updated';
}
