import { upsertUser } from './auth';

// Thiếu cấu hình thì dừng hẳn để deploy.sh báo lỗi, thay vì chạy lên rồi mọi request POST bị 403.
export async function startup() {
  const username = process.env.APP_USERNAME?.trim();
  const password = process.env.APP_PASSWORD;
  try {
    const origin = process.env.APP_ORIGIN ?? '';
    // So khớp header Origin là so chuỗi tuyệt đối — dư "/" hay sai hoa/thường là mọi POST bị 403.
    if (!URL.canParse(origin) || new URL(origin).origin !== origin) {
      throw new Error(`APP_ORIGIN phải có dạng https://ten-mien (không có / ở cuối), đang là "${origin}"`);
    }
    if (!username || !password) throw new Error('Thiếu APP_USERNAME / APP_PASSWORD');
    const result = await upsertUser(username, password);
    console.log(JSON.stringify({ event: 'seed-user', username, result }));
  } catch (error) {
    console.error(`[startup] ${(error as Error).message}`);
    process.exit(1);
  }
}
