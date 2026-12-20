import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  main: {}, //创建和管理桌面窗口
  preload: {}, //给页面提供于桌面功能交互的入口
  renderer: {
    //页面内容、样式与交互
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [
      vue({
        template: {
          compilerOptions: {
            isCustomElement: (tag) => tag.startsWith('vscode-')
          }
        }
      })
    ]
  }
})
