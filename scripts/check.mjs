// Terpisah dari worker.mjs supaya coordinator boleh menjalankan pengecekan tanpa izin, sedangkan worker.mjs selalu meminta izin.
import { main } from "./worker.mjs";

await main({ check: true });
