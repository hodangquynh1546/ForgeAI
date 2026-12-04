import { createRouter, createWebHistory } from 'vue-router'
import Homepage from '../views/HomePage.vue'
import UsecaseManagement from '../views/UsecaseManagement.vue'
import OutputManagement from '../views/OutputManagement.vue'
import TestcaseManagement from '../views/TestcaseManagement.vue'
import DatabaseManagement from '../views/DatabaseManagement.vue'
// import ActivityDiagramManagement from '../views/ActivityDiagramManagement.vue'
import UmlManagement from '../views/UmlManagement.vue'
import AICopilotView from '../views/AICopilotView.vue'
import Login from '../pages/Login.vue'
import OauthRedirect from '../pages/OauthRedirect.vue'
import Register from '../pages/Register.vue'
import VerifyEmail from '../pages/VerifyEmail.vue'
import VerifyOtp from '../pages/VerifyOtp.vue'
import ForgotPassword from '../pages/ForgotPassword.vue'
import ResetPassword from '../pages/ResetPassword.vue'
import ChangePasswordRequired from '../pages/ChangePasswordRequired.vue'
import ProjectLayout from '../layouts/ProjectLayout.vue'
import adminRoutes from './admin'
import ConnectClaude from '../views/ConnectClaude.vue'
import { authGuard } from '../utils/authGuard'

//import ProjectSharing from '@./components/ProjectSharingManagement.vue'
const routes = [
  { path: '/', redirect: '/login' },
  { path: '/login', component: Login },
  { path: '/register', component: Register },
  { path: '/oauth/redirect', component: OauthRedirect },
  { path: '/verify-email', component: VerifyEmail },
  { path: '/verify-otp', component: VerifyOtp },
  { path: '/forgot-password', component: ForgotPassword },
  { path: '/reset-password', component: ResetPassword },
  { path: '/change-password', component: ChangePasswordRequired },
  { path: '/devices', name: 'DeviceApprove', component: () => import('@/pages/DeviceApprove.vue'), beforeEnter: authGuard },
  { path: '/org', name: 'Org', component: () => import('@/work/org/OrgView.vue'), beforeEnter: authGuard },
  { path: '/org/activity', name: 'OrgActivity', component: () => import('@/work/org/OrgAuditView.vue'), beforeEnter: authGuard },
  { path: '/org/workspaces/:workspaceId', name: 'OrgWorkspace', component: () => import('@/work/org/WorkspaceView.vue'), beforeEnter: authGuard },
  { path: '/org/workspaces/:workspaceId/audit', name: 'OrgWorkspaceAudit', component: () => import('@/work/org/OrgAuditView.vue'), beforeEnter: authGuard },
  { path: '/org/teams/:teamId', name: 'OrgTeam', component: () => import('@/work/org/TeamView.vue'), beforeEnter: authGuard },
  { path: '/invitations/:token', name: 'Invitation', component: () => import('@/work/org/InvitationView.vue'), beforeEnter: authGuard },
  { path: '/notifications', name: 'WorkNotifications', component: () => import('@/work/NotificationsView.vue'), beforeEnter: authGuard },
  { path: '/connect-claude', name: 'ConnectClaude', component: ConnectClaude, beforeEnter: authGuard },
  { 
    path: '/dashboard', 
    name: 'Home', 
    component: Homepage,
    beforeEnter: authGuard
  },
  // ✅ Project Layout với children routes - giữ ProjectHeader không bị reload
  {
    path: '/project/:id',
    component: ProjectLayout,
    props: true,
    beforeEnter: authGuard,
    children: [
      {
        path: '',
        redirect: (to) => `/editor/${to.params.id}`
      },
      {
        path: 'editor',
    name: 'Editor',
    component: UsecaseManagement,
    props: true,
  },
  {
        path: 'output',
    name: 'OutputManagement',
    component: OutputManagement,
    props: true,
  },
  {
        path: 'testcases',
    name: 'TestcaseManagement',
    component: TestcaseManagement,
    props: true,
  },
  {
        path: 'database',
    name: 'DatabaseManagement',
    component: DatabaseManagement,
    props: true,
  },
  {
        path: 'uml',
    name: 'UmlManagement',
    component: UmlManagement,
    props: true,
      },
      // Phân hệ Công việc (chuyển từ WorkHub sang ứng dụng chung)
      {
        path: 'work',
        component: () => import('@/work/WorkLayout.vue'),
        children: [
          { path: '', name: 'WorkOverview', component: () => import('@/work/OverviewView.vue') },
          { path: 'backlog', name: 'WorkBacklog', component: () => import('@/work/BacklogView.vue') },
          { path: 'plan', name: 'WorkPlan', component: () => import('@/work/plan/PlanView.vue') },
          { path: 'runs', name: 'WorkRuns', component: () => import('@/work/runs/RunsView.vue') },
          { path: 'testing', name: 'WorkTesting', component: () => import('@/work/runs/TestingView.vue') },
          { path: 'releases', name: 'WorkReleases', component: () => import('@/work/release/ReleasesView.vue') },
          { path: 'deploys', name: 'WorkDeploys', component: () => import('@/work/release/DeploysView.vue') },
          { path: 'errors', name: 'WorkDeployErrors', component: () => import('@/work/release/ErrorsView.vue') },
          { path: 'issues/:issueId', name: 'WorkIssue', component: () => import('@/work/IssueView.vue') },
          { path: 'sprints', name: 'WorkSprints', component: () => import('@/work/SprintsView.vue') },
          { path: 'sprints/:sprintId', name: 'WorkSprint', component: () => import('@/work/SprintView.vue') },
          { path: 'reports', name: 'WorkReports', component: () => import('@/work/ReportsView.vue') },
          { path: 'documents', name: 'WorkDocuments', component: () => import('@/work/documents/DocumentsView.vue') },
          { path: 'documents/:documentId', name: 'WorkDocument', component: () => import('@/work/documents/DocumentView.vue') },
          { path: 'chat/:conversationId?', name: 'WorkChat', component: () => import('@/work/chat/ChatView.vue') },
          { path: 'audit', name: 'WorkAudit', component: () => import('@/work/AuditView.vue') },
          { path: 'meetings', name: 'WorkMeetings', component: () => import('@/work/meetings/MeetingsView.vue') },
          { path: 'meetings/:meetingId', name: 'WorkMeeting', component: () => import('@/work/meetings/MeetingView.vue') },
          { path: 'calendar', name: 'WorkCalendar', component: () => import('@/work/meetings/CalendarView.vue') },
          { path: 'board', name: 'WorkBoard', component: () => import('@/work/BoardView.vue') },
          { path: 'members', name: 'WorkMembers', component: () => import('@/work/MembersView.vue') },
          { path: 'settings', name: 'WorkSettings', component: () => import('@/work/SettingsView.vue') },
          { path: 'usecases', name: 'WorkhubTasks', component: () => import('@/views/WorkhubTasks.vue') },
        ],
      },
      { path: 'tasks', redirect: (to) => `/project/${to.params.id}/work/usecases` },
      // Đường dẫn con không tồn tại (ví dụ /usecases) → trang use case của dự án thay vì trang trắng.
      { path: ':pathMatch(.*)*', redirect: (to) => `/project/${to.params.id}` },
      {
        path: 'ai-copilot',
        name: 'AICopilot',
        component: AICopilotView,
        props: true,
      },
    ]
  },
  // ✅ Giữ route cũ để backward compatibility
  {
    path: '/editor/:id',
    redirect: (to) => `/project/${to.params.id}/editor`
  },
  ...adminRoutes,
  { path: '/:pathMatch(.*)*', name: 'NotFound', component: () => import('@/pages/NotFound.vue') },
]


const router = createRouter({
  history: createWebHistory(),
  routes,
})

// Global navigation guard
// Token của người còn giữ mật khẩu tạm (claim pwd_change) chỉ dùng được ở trang đổi mật khẩu.
function mustChangePassword() {
  const token = localStorage.getItem('accessToken')
  if (!token) return false
  try { return JSON.parse(atob(token.split('.')[1])).pwd_change === true } catch { return false }
}

// Tài khoản quản trị (duy nhất) chỉ quản lý hệ thống, không làm việc trong dự án: các trang của người dùng chuyển về /admin.
const USER_AREA = /^\/(dashboard|project|editor|org|connect-claude|devices|notifications|invitations)(\/|$)/
function isAdminSession() {
  const token = localStorage.getItem('accessToken')
  if (!token) return false
  try { return JSON.parse(atob(token.split('.')[1])).system_role === 'ADMIN' } catch { return false }
}

router.beforeEach((to, from, next) => {
  if (mustChangePassword() && to.path !== '/change-password' && to.path !== '/login') {
    next({ path: '/change-password', query: { next: to.fullPath } })
    return
  }
  if (USER_AREA.test(to.path) && isAdminSession()) {
    next('/admin')
    return
  }
  next()
})

export default router
