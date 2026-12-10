import { defineConfig } from 'vitest/config'

export default defineConfig({
    test: {
        env: { API_USER: 'admin', API_PASSWORD: 'admin' },
        include: ['src/**/*.test.ts'],
        exclude: ['dist/**', 'node_modules/**'],
    },
})
