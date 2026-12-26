import { resolve } from 'path'
import { defineConfig } from 'vite'

export default defineConfig({
    build: {
        rollupOptions: {
            input: {
                main: resolve(__dirname, 'index.html'),
                favorit: resolve(__dirname, 'favorit.html'),
                lirik: resolve(__dirname, 'lirik.html'),
            },
        },
    },
})