import { adminGuard } from '../utils/authGuard'

// Trang quản trị: khung chung (thanh bên) + từng mục. Chỉ ADMIN vào được; trang "không có quyền" nằm ngoài guard để
// người không phải quản trị viên không bị chuyển hướng vòng lặp.
const adminRoutes = [
  { path: '/admin/access-denied', name: 'AdminAccessDenied', component: () => import('../components/AdminAccessDenied.vue') },
  {
    path: '/admin',
    component: () => import('../admin/AdminLayout.vue'),
    beforeEnter: adminGuard,
    children: [
      { path: '', name: 'AdminDashboard', component: () => import('../admin/OverviewView.vue') },
      { path: 'users', name: 'AdminUsers', component: () => import('../admin/UsersView.vue') },
      { path: 'users/:id', name: 'AdminUser', component: () => import('../admin/UserDetailView.vue') },
      { path: 'plans', name: 'AdminPlans', component: () => import('../admin/PlansView.vue') },
      { path: 'support', name: 'AdminSupport', component: () => import('../admin/SupportView.vue') },
      { path: 'projects', name: 'AdminProjects', component: () => import('../admin/ProjectsView.vue') },
      { path: 'ai', name: 'AdminAi', component: () => import('../admin/AiView.vue') },
      { path: 'logs', name: 'AdminLogs', component: () => import('../admin/LogsView.vue') },
      { path: 'system', name: 'AdminSystem', component: () => import('../admin/SystemView.vue') },
    ],
  },
]

export default adminRoutes
