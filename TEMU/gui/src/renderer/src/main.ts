import '@vscode/codicons/dist/codicon.css'
import './assets/main.css'
import '@vscode-elements/elements/dist/vscode-button/index.js'
import '@vscode-elements/elements/dist/vscode-tree/index.js'
import '@vscode-elements/elements/dist/vscode-tree-item/index.js'
//导入vscode的元素包，确保可以使用vscode风格的组件

import { createApp } from 'vue'
import App from './App.vue'

createApp(App).mount('#app') //以App为起点，创建Vue应用 并且将它放进id为app的区域
