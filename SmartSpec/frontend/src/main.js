import './assets/main.css';

import { createApp } from 'vue';
import { priorityLabel, testTypeLabel, statusLabel } from './utils/fieldLabels';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import Toast from 'vue-toastification';
import 'vue-toastification/dist/index.css'; // Đảm bảo import CSS của toast
import './assets/theme.css'; // token WorkHub (đặt sau CSS toast để ghi đè)
import './assets/polish.css'; // chuẩn hoá thành phần dùng chung giữa các view
import './assets/sticky.css'; // tiêu đề/bộ lọc đứng yên khi cuộn
import { installSelectMenu } from './utils/selectMenu'
import { initPreferences } from './utils/preferences'
import { installErrorReporter } from './utils/errorReporter'
initPreferences() // nền sáng/tối + ngôn ngữ đã chọn, áp trước khi mount để không nháy màu
installSelectMenu() // menu select gọn, thay menu gốc của hệ điều hành


const app = createApp(App);
installErrorReporter(app); // lỗi JS trên trình duyệt → trang quản trị (Hệ thống → Lỗi giao diện)
app.config.globalProperties.$priority = priorityLabel;
app.config.globalProperties.$testType = testTypeLabel;
app.config.globalProperties.$status = statusLabel;

// Thiết lập Pinia
app.use(createPinia());

// Thiết lập Vue Router
app.use(router);

// Thiết lập Vue Toastification
const toastOptions = {
    // Tùy chọn tùy chỉnh nếu cần
    position: "top-right",
    timeout: 2000,
    closeOnClick: true,
    pauseOnHover: true,
    draggable: true,
};

app.use(Toast, toastOptions);

// Mount ứng dụng
app.mount('#app');

// Dịch giao diện sang ngôn ngữ đã chọn (vi/en/ja), xem src/i18n/index.js
import('./i18n').then((m) => m.installI18n());