import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  plugins: [react()],
  base: './', // Ensures relative paths for zero-config file opening
  server: {
    port: 3000,
    open: true
  }
})
