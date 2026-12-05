import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import js from '@eslint/js'
import pluginVue from 'eslint-plugin-vue'
import skipFormatting from '@vue/eslint-config-prettier/skip-formatting'

export default defineConfig([
  {
    name: 'app/files-to-lint',
    files: ['**/*.{js,mjs,jsx,vue}'],
  },

  globalIgnores(['**/dist/**', '**/dist-ssr/**', '**/coverage/**']),

  {
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
  },

  // file chạy bằng Node (cấu hình, script, Playwright): có `process`…
  {
    files: ['*.config.{js,mjs}', 'scripts/**/*.{js,mjs}', 'e2e/**/*.js'],
    languageOptions: { globals: { ...globals.node } },
  },

  js.configs.recommended,
  ...pluginVue.configs['flat/essential'],
  {
    rules: {
      'vue/multi-word-component-names': 'off',
      // console.log dễ làm lộ token/dữ liệu người dùng: chỉ giữ warn/error để dò lỗi
      'no-console': ['error', { allow: ['warn', 'error', 'info'] }],
    }
  },
  {
    // script chạy bằng node (trích chuỗi dịch, chuyển theme…) in kết quả ra terminal
    files: ['scripts/**'],
    rules: { 'no-console': 'off' },
  },
  skipFormatting,
])
