export async function register() {
  // Điều kiện phải viết thẳng trong `if` để bundle edge loại bỏ được nhánh import code Node.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startup } = await import('./lib/startup');
    await startup();
  }
}
