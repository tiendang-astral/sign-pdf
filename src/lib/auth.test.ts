import { beforeAll, describe, expect, it } from 'vitest';

process.env.DB_PATH = ':memory:';
process.env.LOGIN_LIMIT_PER_IP = '100';

const { getSessionUser, login, logout, upsertUser, hit } = await import('./auth');

describe('auth', () => {
  beforeAll(async () => {
    await upsertUser('alice', 'secret123');
  });

  it('login đúng → có phiên; logout → phiên chết ngay', async () => {
    const r = await login('alice', 'secret123', 'ip-a');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(getSessionUser(r.token)?.username).toBe('alice');
    logout(r.token);
    expect(getSessionUser(r.token)).toBeNull();
  });

  it('user không tồn tại và sai mật khẩu trả cùng thông báo', async () => {
    const a = await login('nobody', 'x', 'ip-b');
    const b = await login('alice', 'wrong', 'ip-b');
    expect(a).toEqual(b);
    await login('alice', 'secret123', 'ip-b'); // reset failed_count
  });

  it('sai 5 lần → khoá, kể cả nhập đúng mật khẩu', async () => {
    for (let i = 0; i < 5; i++) expect((await login('alice', 'wrong', 'ip-c')).ok).toBe(false);
    const r = await login('alice', 'secret123', 'ip-c');
    expect(r).toMatchObject({ ok: false, status: 423 });
  });

  it('5 lần sai gửi song song vẫn khoá tài khoản', async () => {
    await upsertUser('dave', 'secret123');
    await Promise.all(Array.from({ length: 5 }, () => login('dave', 'wrong', 'ip-e')));
    expect(await login('dave', 'secret123', 'ip-e')).toMatchObject({ ok: false, status: 423 });
  });

  it('tài khoản bị khoá + sai mật khẩu vẫn trả 401 chung (không lộ username)', async () => {
    expect(await login('dave', 'wrong', 'ip-e')).toMatchObject({ ok: false, status: 401 });
  });

  it('đổi mật khẩu → mở khoá và đá phiên cũ', async () => {
    await upsertUser('bob', 'secret123');
    const r = await login('bob', 'secret123', 'ip-d');
    expect(await upsertUser('bob', 'newpass456')).toBe('updated');
    if (r.ok) expect(getSessionUser(r.token)).toBeNull();
    expect(await upsertUser('bob', 'newpass456')).toBe('unchanged');
  });

  it('mật khẩu yếu bị từ chối', async () => {
    await expect(upsertUser('carol', 'short1')).rejects.toThrow();
    await expect(upsertUser('carol', 'onlyletters')).rejects.toThrow();
  });

  it('rate limit chặn lượt vượt ngưỡng trong cửa sổ', () => {
    expect([1, 2, 3].map(() => hit('k', 2, 60_000))).toEqual([true, true, false]);
  });
});
