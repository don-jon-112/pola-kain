// Muat .env (jika ada) sebelum modul lain membaca process.env.
try {
  process.loadEnvFile();
} catch {
  // tidak ada .env
}
