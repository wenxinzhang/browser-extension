/** Options 页入口：挂载 Vue 应用 */
import { createApp } from 'vue'
import OptionsApp from './OptionsApp.vue'
import '../shared/theme.css'

createApp(OptionsApp).mount('#app')
