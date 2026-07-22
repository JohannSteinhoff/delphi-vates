import { defineConfig } from 'vite';

// Alpaca calls (quotes, symbol search, order placement) go through Cloud
// Functions in both dev and prod — dev points at the Firebase emulator via
// firebase/functions' connectFunctionsEmulator, not a Vite proxy.
export default defineConfig({
  test: {
    environment: 'node',
  },
});
