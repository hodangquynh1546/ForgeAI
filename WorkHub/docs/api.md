# API module Công việc (WorkHub)

<!-- Sinh tự động bởi scripts/gen-api-docs.mjs từ các controller; đừng sửa tay. Chạy lại sau khi đổi controller. -->

199 endpoint trong 27 controller. Mọi endpoint cần `Authorization: Bearer <access token>` trừ
nhóm công khai (đánh dấu 🔓). Lỗi theo RFC 9457 (`application/problem+json`) với `code` ổn định; bảng mã lỗi tiếng Việt
ở `frontend/src/api/errors.ts`. Quyền kiểm tra ở backend qua `AccessService`; người ngoài nhận 404 thay vì 403.

Qua cổng chung của ForgeAI các đường dẫn này có tiền tố `/wh` (ví dụ `/wh/api/projects/{id}`); WebSocket là `/wh/ws`.

## Mục lục

- [AlertController](#alertcontroller) (`alert`, 3)
- [AuditController](#auditcontroller) (`audit`, 4)
- [AuthController](#authcontroller) (`auth`, 8)
- [BoardController](#boardcontroller) (`board`, 3)
- [ChatController](#chatcontroller) (`chat`, 20)
- [CoreEventsController](#coreeventscontroller) (`core`, 1)
- [CoreIssueController](#coreissuecontroller) (`core`, 1)
- [CoreQueryController](#corequerycontroller) (`core`, 1)
- [RequirementChangeController](#requirementchangecontroller) (`core`, 1)
- [DocumentController](#documentcontroller) (`document`, 22)
- [ExportController](#exportcontroller) (`export`, 11)
- [IntegrationController](#integrationcontroller) (`integration`, 7)
- [InvitationController](#invitationcontroller) (`invitation`, 13)
- [IssueCollaborationController](#issuecollaborationcontroller) (`issue`, 7)
- [IssueController](#issuecontroller) (`issue`, 15)
- [MeetingController](#meetingcontroller) (`meeting`, 15)
- [NotificationController](#notificationcontroller) (`notification`, 6)
- [ProjectAvatarController](#projectavatarcontroller) (`project`, 3)
- [ProjectController](#projectcontroller) (`project`, 11)
- [PresenceController](#presencecontroller) (`realtime`, 1)
- [ReportController](#reportcontroller) (`report`, 5)
- [CoreAccountController](#coreaccountcontroller) (`security`, 2)
- [SprintController](#sprintcontroller) (`sprint`, 11)
- [TeamController](#teamcontroller) (`team`, 11)
- [AvatarController](#avatarcontroller) (`user`, 1)
- [ProfileController](#profilecontroller) (`user`, 7)
- [WorkspaceController](#workspacecontroller) (`workspace`, 9)

## AlertController

Gói `com.workhub.alert`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| GET | `/api/projects/{projectId}/alert-settings` |  |  | `Values` |  |
| PUT | `/api/projects/{projectId}/alert-settings` |  | `AlertSettingsService.Request` | `Values` |  |
| GET | `/api/projects/{projectId}/alerts` |  |  | `List<AlertResponse>` |  |

## AuditController

Gói `com.workhub.audit`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| GET | `/api/me/audit-log` | `page`?, `size`? |  | `PageResponse<AuditResponse>` | The caller's own recorded actions, sign-ins included. */ |
| GET | `/api/projects/{projectId}/audit-log` | `actorId`?, `action`?, `q`?, `from`?, `to`?, `page`?, `size`? |  | `PageResponse<AuditResponse>` |  |
| GET | `/api/workspaces/{workspaceId}/audit-log` | `actorId`?, `action`?, `projectId`?, `q`?, `from`?, `to`?, `outcome`?, `page`?, `size`? |  | `PageResponse<AuditResponse>` |  |
| GET | `/api/workspaces/{workspaceId}/audit-log/export` | `format`?, `actorId`?, `action`?, `projectId`?, `q`?, `from`?, `to`?, `outcome`? |  | `byte[]` |  |

## AuthController

Gói `com.workhub.auth`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| POST | `/api/auth/forgot-password` 🔓 |  | `AuthRequests.ForgotPassword` | `Void` |  |
| POST | `/api/auth/login` 🔓 |  | `AuthRequests.Login` | `AuthResponse` |  |
| POST | `/api/auth/logout` 🔓 |  |  | `Void` |  |
| POST | `/api/auth/refresh` 🔓 |  |  | `AuthResponse` |  |
| POST | `/api/auth/register` 🔓 |  | `AuthRequests.Register` | `AuthResponse` |  |
| POST | `/api/auth/reset-password` 🔓 |  | `AuthRequests.ResetPassword` | `Void` |  |
| POST | `/api/auth/sso` 🔓 |  | `Sso` | `AuthResponse` |  |
| POST | `/api/auth/verify-email` 🔓 |  | `AuthRequests.VerifyEmail` | `Void` |  |

## BoardController

Gói `com.workhub.board`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| GET | `/api/projects/{projectId}/board` |  |  | `BoardResponse` |  |
| GET | `/api/projects/{projectId}/workflow` |  |  | `List<WorkflowEntry>` | All five statuses with their display names and whether the project uses them. */ |
| PUT | `/api/projects/{projectId}/workflow` |  | `List<WorkflowEntry>` | `List<WorkflowEntry>` |  |

## ChatController

Gói `com.workhub.chat`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| GET | `/api/chat/attachments/{attachmentId}` |  |  | `org.springframework.http.ResponseEntity<byte[]>` | Always sent as a download; the UI shows images from the blob it fetches here. */ |
| GET | `/api/chat/conversations` |  |  | `List<ConversationSummary>` |  |
| POST | `/api/chat/conversations/{id}/attachments` | `files`, `body`?, `replyToId`? | multipart | `MessageResponse` (201) |  |
| GET | `/api/chat/conversations/{id}/members` |  |  | `List<UserRef>` |  |
| GET | `/api/chat/conversations/{id}/messages` | `before`?, `size`? |  | `MessagePage` | The newest `size` messages, or the ones before `before` (an ISO instant) to page back. */ |
| POST | `/api/chat/conversations/{id}/messages` |  | `ChatRequests.Send` | `MessageResponse` (201) |  |
| POST | `/api/chat/conversations/{id}/read` |  |  | `Map<String, Long>` |  |
| GET | `/api/chat/conversations/{id}/receipts` |  |  | `List<ChatResponses.ReadReceipt>` |  |
| POST | `/api/chat/direct` |  | `ChatRequests.OpenDirect` | `ConversationSummary` |  |
| GET | `/api/chat/find-person` | `email` |  | `com.workhub.issue.IssueResponses.UserRef` | Finds one person by their exact email address, to start a conversation with them. */ |
| POST | `/api/chat/groups` |  | `ChatRequests.CreateGroup` | `ConversationSummary` (201) |  |
| PUT | `/api/chat/groups/{id}` |  | `ChatRequests.Rename` | `ConversationSummary` |  |
| POST | `/api/chat/groups/{id}/leave` |  |  | 204 |  |
| POST | `/api/chat/groups/{id}/members` |  | `ChatRequests.AddMembers` | `ConversationSummary` |  |
| DELETE | `/api/chat/messages/{id}` |  |  | 204 |  |
| PUT | `/api/chat/messages/{id}` |  | `ChatRequests.Edit` | `MessageResponse` |  |
| POST | `/api/chat/messages/{id}/reactions` |  | `ChatRequests.React` | `MessageResponse` |  |
| POST | `/api/chat/projects/{projectId}` |  |  | `ConversationSummary` |  |
| GET | `/api/chat/search` | `q`, `conversationId`? |  | `List<SearchHit>` |  |
| GET | `/api/chat/unread-count` |  |  | `Map<String, Long>` |  |

## CoreEventsController

Gói `com.workhub.core`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| POST | `/api/integrations/core/events` |  | `CoreEvents.Batch` | `CoreEvents.Result` |  |

## CoreIssueController

Gói `com.workhub.core`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| POST | `/api/integrations/core/issues/{issueId}/comments` |  | `CommentRequest` | `Map<String, Object>` |  |

## CoreQueryController

Gói `com.workhub.core`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| GET | `/api/integrations/core/projects/{coreProjectId}/usecase-issues` |  |  | `List<IssueResponse>` |  |

## RequirementChangeController

Gói `com.workhub.core`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| POST | `/api/integrations/core/requirement-changes` |  | `Report` | `Map<String, Object>` |  |

## DocumentController

Gói `com.workhub.document`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| DELETE | `/api/document-folders/{folderId}` |  |  | 204 |  |
| PUT | `/api/document-folders/{folderId}` |  | `DocumentRequests.SaveFolder` | `FolderResponse` |  |
| DELETE | `/api/documents/{documentId}` |  |  | 204 |  |
| GET | `/api/documents/{documentId}` |  |  | `DocumentDetail` |  |
| PUT | `/api/documents/{documentId}` |  | `DocumentRequests.Update` | `DocumentDetail` |  |
| POST | `/api/documents/{documentId}/archive` |  |  | `DocumentDetail` |  |
| POST | `/api/documents/{documentId}/attachments` | `file` | multipart | `AttachmentResponse` (201) |  |
| DELETE | `/api/documents/{documentId}/attachments/{attachmentId}` |  |  | 204 |  |
| GET | `/api/documents/{documentId}/attachments/{attachmentId}` |  |  | `byte[]` | Always sent as a download, never rendered by the browser, whatever type the uploader claimed. */ |
| GET | `/api/documents/{documentId}/collab` |  |  | `CollabService.State` | Everything a client needs to build the live document; the live updates then arrive over the WebSocket. */ |
| PUT | `/api/documents/{documentId}/collab/meta` |  | `Meta` | `DocumentDetail` |  |
| POST | `/api/documents/{documentId}/collab/snapshot` |  | `CollabService.Snapshot` | `CollabService.SnapshotResult` |  |
| POST | `/api/documents/{documentId}/links` |  | `DocumentRequests.AddLink` | `DocumentDetail` |  |
| DELETE | `/api/documents/{documentId}/links/{type}/{targetId}` |  |  | `DocumentDetail` |  |
| POST | `/api/documents/{documentId}/unarchive` |  |  | `DocumentDetail` |  |
| GET | `/api/documents/{documentId}/versions` |  |  | `List<VersionSummary>` |  |
| GET | `/api/documents/{documentId}/versions/{number}` |  |  | `VersionDetail` |  |
| POST | `/api/documents/{documentId}/versions/{number}/restore` |  |  | `DocumentDetail` |  |
| GET | `/api/projects/{projectId}/document-folders` |  |  | `List<FolderResponse>` |  |
| POST | `/api/projects/{projectId}/document-folders` |  | `DocumentRequests.SaveFolder` | `FolderResponse` (201) |  |
| GET | `/api/projects/{projectId}/documents` | `q`?, `type`?, `status`?, `folderId`?, `unfiled`?, `linkedType`?, `linkedId`?, `page`?, `size`? |  | `PageResponse<DocumentSummary>` |  |
| POST | `/api/projects/{projectId}/documents` |  | `DocumentRequests.Create` | `DocumentDetail` (201) |  |

## ExportController

Gói `com.workhub.export`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| GET | `/api/projects/{projectId}/export/bug-trend` | `format`?, `weeks`? |  | `byte[]` |  |
| GET | `/api/projects/{projectId}/export/issues` | `format`?, `q`?, `type`?, `status`?, `priority`?, `assigneeId`?, `unassigned`?, `sprintId`?, `unplanned`?, `epicId`?, `label`?, `refinement`?, `createdFrom`?, `createdTo`? |  | `byte[]` |  |
| GET | `/api/projects/{projectId}/export/lead-time` | `format`?, `days`? |  | `byte[]` |  |
| GET | `/api/projects/{projectId}/export/members` | `format`? |  | `byte[]` |  |
| GET | `/api/projects/{projectId}/export/velocity` | `format`? |  | `byte[]` |  |
| GET | `/api/projects/{projectId}/export/workload` | `format`? |  | `byte[]` |  |
| GET | `/api/sprints/{sprintId}/export` | `format`? |  | `byte[]` |  |
| GET | `/api/sprints/{sprintId}/export/daily` | `format`? |  | `byte[]` |  |
| GET | `/api/teams/{teamId}/export/projects` | `format`? |  | `byte[]` |  |
| GET | `/api/workspaces/{workspaceId}/export/members` | `format`? |  | `byte[]` |  |
| GET | `/api/workspaces/{workspaceId}/export/projects` | `format`? |  | `byte[]` |  |

## IntegrationController

Gói `com.workhub.integration`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| POST | `/api/integrations/connect` 🔓 |  | `Connect` | `Connected` (201) | Signs in (or registers) with email and password and returns a long-lived integration token. */ |
| POST | `/api/integrations/identity/set-password` 🔓 |  | `Identity` | 204 | The other system changed this person's password; only for requests carrying the integration key. */ |
| POST | `/api/integrations/identity/verify` 🔓 |  | `Identity` | `AuthService.CredentialCheck` | The other system asks whether an e-mail/password pair is valid here. Only for requests carrying the integration key. */ |
| POST | `/api/integrations/sso-ticket` 🔓 |  | `SsoRequest` | `SsoTicket` | The other system asks for a one-time ticket that signs this person in here (see `SsoTickets`). */ |
| POST | `/api/integrations/token` 🔓 |  | `Exchange` | `IntegrationTokenService.Exchanged` |  |
| POST | `/api/integrations/tokens` 🔓 |  | `NewToken` | `IntegrationTokenService.Created` (201) |  |
| DELETE | `/api/integrations/tokens/{tokenId}` 🔓 |  |  | 204 |  |

## InvitationController

Gói `com.workhub.invitation`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| DELETE | `/api/invitations/{invitationId}` |  |  | 204 |  |
| POST | `/api/invitations/accept` |  | `InvitationRequests.ByToken` | `InvitationRequests.Accepted` |  |
| POST | `/api/invitations/decline` |  | `InvitationRequests.ByToken` | 204 |  |
| GET | `/api/me/invitations` |  |  | `List<InvitationResponse>` |  |
| POST | `/api/me/invitations/{invitationId}/accept` |  |  | `InvitationRequests.Accepted` |  |
| POST | `/api/me/invitations/{invitationId}/decline` |  |  | 204 |  |
| GET | `/api/projects/{projectId}/invitations` |  |  | `List<InvitationResponse>` |  |
| POST | `/api/projects/{projectId}/invitations` |  | `InvitationRequests.Create` | `InvitationRequests.Created` (201) |  |
| GET | `/api/public/invitations/{token}` 🔓 |  |  | `InvitationResponse` | Public (no sign-in), so the invite page can say what the link is for. */ |
| GET | `/api/teams/{teamId}/invitations` |  |  | `List<InvitationResponse>` |  |
| POST | `/api/teams/{teamId}/invitations` |  | `InvitationRequests.Create` | `InvitationRequests.Created` (201) |  |
| GET | `/api/workspaces/{workspaceId}/invitations` |  |  | `List<InvitationResponse>` |  |
| POST | `/api/workspaces/{workspaceId}/invitations` |  | `InvitationRequests.Create` | `InvitationRequests.Created` (201) |  |

## IssueCollaborationController

Gói `com.workhub.issue`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| DELETE | `/api/checklist/{itemId}` |  |  | 204 |  |
| PUT | `/api/checklist/{itemId}` |  | `IssueRequests.ChecklistUpdate` | `ChecklistItemResponse` |  |
| DELETE | `/api/comments/{commentId}` |  |  | 204 |  |
| PUT | `/api/comments/{commentId}` |  | `IssueRequests.CommentBody` | `CommentResponse` |  |
| POST | `/api/issues/{issueId}/checklist` |  | `IssueRequests.ChecklistAdd` | `ChecklistItemResponse` (201) |  |
| GET | `/api/issues/{issueId}/comments` |  |  | `List<CommentResponse>` |  |
| POST | `/api/issues/{issueId}/comments` |  | `IssueRequests.CommentBody` | `CommentResponse` (201) |  |

## IssueController

Gói `com.workhub.issue`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| DELETE | `/api/issues/{issueId}` |  |  | 204 |  |
| GET | `/api/issues/{issueId}` |  |  | `IssueDetailResponse` |  |
| PUT | `/api/issues/{issueId}` |  | `IssueRequests.Update` | `IssueResponse` |  |
| GET | `/api/issues/{issueId}/activity` |  |  | `List<ActivityResponse>` |  |
| PUT | `/api/issues/{issueId}/assignee` |  | `IssueRequests.Assign` | `IssueResponse` |  |
| PUT | `/api/issues/{issueId}/blocked` |  | `IssueRequests.Block` | `IssueResponse` |  |
| PUT | `/api/issues/{issueId}/rank` |  | `IssueRequests.Rank` | `IssueResponse` |  |
| POST | `/api/issues/{issueId}/requirement-change/ack` |  | `IssueRequests.AcknowledgeRequirement` | `IssueResponse` | After "requirement changed": KEEP (take the new version) or REWORK (also back to To do). */ |
| PUT | `/api/issues/{issueId}/status` |  | `IssueRequests.ChangeStatus` | `IssueResponse` |  |
| PUT | `/api/issues/{issueId}/usecase` |  | `IssueRequests.LinkUsecase` | `IssueResponse` |  |
| GET | `/api/projects/{projectId}/issue-labels` |  |  | `List<String>` |  |
| GET | `/api/projects/{projectId}/issues` | `q`?, `type`?, `status`?, `priority`?, `assigneeId`?, `unassigned`?, `epicId`?, `label`?, `refinement`?, `sprintId`?, `unplanned`?, `sort`?, `page`?, `size`? |  | `PageResponse<IssueResponse>` | Filters are all optional; repeat `type`, `status` or `priority` to match any of several. */ |
| POST | `/api/projects/{projectId}/issues` |  | `IssueRequests.Create` | `IssueResponse` (201) |  |
| GET | `/api/projects/{projectId}/requirement-changes` |  |  | `java.util.List<IssueResponse>` |  |
| GET | `/api/projects/{projectId}/stats` | `today`? |  | `ProjectStats` | `today` lets the browser decide which calendar day it is (overdue is date-based). */ |

## MeetingController

Gói `com.workhub.meeting`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| DELETE | `/api/meeting-action-items/{itemId}` |  |  | `MeetingDetail` |  |
| PUT | `/api/meeting-action-items/{itemId}` |  | `MeetingRequests.UpdateActionItem` | `MeetingDetail` |  |
| POST | `/api/meeting-action-items/{itemId}/create-task` |  |  | `MeetingDetail` |  |
| GET | `/api/meeting-templates` |  |  | `List<Template>` |  |
| DELETE | `/api/meetings/{meetingId}` |  |  | 204 |  |
| GET | `/api/meetings/{meetingId}` |  |  | `MeetingDetail` |  |
| PUT | `/api/meetings/{meetingId}` |  | `MeetingRequests.Save` | `MeetingDetail` |  |
| POST | `/api/meetings/{meetingId}/action-items` |  | `MeetingRequests.ActionItem` | `MeetingDetail` (201) |  |
| POST | `/api/meetings/{meetingId}/cancel` |  |  | `MeetingDetail` |  |
| PUT | `/api/meetings/{meetingId}/minutes` |  | `MeetingRequests.Minutes` | `MeetingDetail` |  |
| POST | `/api/meetings/{meetingId}/reopen` |  |  | `MeetingDetail` |  |
| PUT | `/api/meetings/{meetingId}/response` |  | `MeetingRequests.Respond` | `MeetingDetail` |  |
| GET | `/api/projects/{projectId}/calendar` | `from`, `to`, `personId`? |  | `Calendar` | Window of at most 100 days; dates are calendar days in the server's configured time zone. */ |
| GET | `/api/projects/{projectId}/meetings` | `from`?, `to`?, `type`?, `sprintId`?, `personId`?, `status`?, `newestFirst`? |  | `List<MeetingSummary>` | `from`/`to` are instants (ISO-8601) selecting meetings that overlap the window; `personId` keeps meetings that person organizes or attends; `newestFirst` reverses the order (for past meetings). / |
| POST | `/api/projects/{projectId}/meetings` |  | `MeetingRequests.Save` | `MeetingDetail` (201) |  |

## NotificationController

Gói `com.workhub.notification`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| GET | `/api/notification-preferences` |  |  | `List<PreferenceResponse>` |  |
| PUT | `/api/notification-preferences` |  | `SetPreference` | `List<PreferenceResponse>` |  |
| GET | `/api/notifications` | `unread`?, `page`?, `size`? |  | `NotificationPage` |  |
| POST | `/api/notifications/{id}/read` |  |  | 204 |  |
| POST | `/api/notifications/read-all` |  |  | 204 |  |
| GET | `/api/notifications/unread-count` |  |  | `Map<String, Long>` |  |

## ProjectAvatarController

Gói `com.workhub.project`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| DELETE | `/api/projects/{projectId}/avatar` |  |  | `ProjectResponse` |  |
| PUT | `/api/projects/{projectId}/avatar` | `file` | multipart | `ProjectResponse` |  |
| GET | `/api/public/projects/{projectId}/avatar` 🔓 |  |  | `byte[]` |  |

## ProjectController

Gói `com.workhub.project`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| GET | `/api/me/projects` |  |  | `List<ProjectResponse>` |  |
| GET | `/api/projects/{projectId}` |  |  | `ProjectResponse` |  |
| PUT | `/api/projects/{projectId}` |  | `ProjectRequests.Update` | `ProjectResponse` |  |
| GET | `/api/projects/{projectId}/members` |  |  | `List<ProjectMemberResponse>` |  |
| POST | `/api/projects/{projectId}/members` |  | `ProjectRequests.AddMember` | 204 |  |
| DELETE | `/api/projects/{projectId}/members/{userId}` |  |  | 204 |  |
| PUT | `/api/projects/{projectId}/members/{userId}` |  | `ProjectRequests.ChangeRoles` | 204 |  |
| PUT | `/api/projects/{projectId}/status` |  | `ProjectRequests.ChangeStatus` | `ProjectResponse` |  |
| GET | `/api/teams/{teamId}/projects` |  |  | `List<ProjectResponse>` |  |
| POST | `/api/teams/{teamId}/projects` |  | `ProjectRequests.Create` | `ProjectResponse` (201) |  |
| GET | `/api/workspaces/{workspaceId}/projects` |  |  | `List<ProjectResponse>` |  |

## PresenceController

Gói `com.workhub.realtime`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| GET | `/api/presence` | `userIds` |  | `Map<String, Set<UUID>>` |  |

## ReportController

Gói `com.workhub.report`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| GET | `/api/projects/{projectId}/reports/bug-trend` | `weeks`? |  | `BugTrend` |  |
| GET | `/api/projects/{projectId}/reports/lead-time` | `days`? |  | `LeadTime` |  |
| GET | `/api/projects/{projectId}/reports/velocity` |  |  | `Velocity` |  |
| GET | `/api/projects/{projectId}/reports/workload` |  |  | `Workload` |  |
| GET | `/api/sprints/{sprintId}/charts` |  |  | `SprintCharts` |  |

## CoreAccountController

Gói `com.workhub.security`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| POST | `/api/integrations/core/users/{coreId}/lock` |  | `LockRequest` | `Map<String, Object>` | Lock or unlock; `known` tells whether this module had the account at all. */ |
| POST | `/api/integrations/core/users/{coreId}/revoke-sessions` |  | `SessionsRequest` | `Map<String, Object>` |  |

## SprintController

Gói `com.workhub.sprint`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| GET | `/api/projects/{projectId}/sprints` | `status`? |  | `List<SprintResponse>` |  |
| POST | `/api/projects/{projectId}/sprints` |  | `SprintRequests.Save` | `SprintResponse` (201) |  |
| GET | `/api/sprints/{sprintId}` | `today`? |  | `SprintDetail` | `today` lets the browser decide which calendar day it is (overdue is date-based). */ |
| PUT | `/api/sprints/{sprintId}` |  | `SprintRequests.Save` | `SprintResponse` |  |
| POST | `/api/sprints/{sprintId}/cancel` |  |  | `SprintResponse` |  |
| POST | `/api/sprints/{sprintId}/complete` |  | `SprintRequests.Complete` | `SprintDetail` |  |
| POST | `/api/sprints/{sprintId}/issues` |  | `SprintRequests.AddIssues` | `SprintDetail` |  |
| DELETE | `/api/sprints/{sprintId}/issues/{issueId}` | `includeChildren`? |  | `SprintDetail` |  |
| GET | `/api/sprints/{sprintId}/report` |  |  | `SprintReport` |  |
| GET | `/api/sprints/{sprintId}/snapshots` |  |  | `List<SnapshotResponse>` |  |
| POST | `/api/sprints/{sprintId}/start` |  |  | `SprintDetail` |  |

## TeamController

Gói `com.workhub.team`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| DELETE | `/api/teams/{teamId}` |  | `DeleteConfirmation` | 204 |  |
| GET | `/api/teams/{teamId}` |  |  | `TeamResponse` |  |
| PUT | `/api/teams/{teamId}` |  | `TeamRequests.Save` | `TeamResponse` |  |
| POST | `/api/teams/{teamId}/archive` |  |  | `TeamResponse` |  |
| GET | `/api/teams/{teamId}/members` |  |  | `List<TeamMemberResponse>` |  |
| POST | `/api/teams/{teamId}/members` |  | `TeamRequests.AddMember` | 204 |  |
| DELETE | `/api/teams/{teamId}/members/{userId}` |  |  | 204 |  |
| PUT | `/api/teams/{teamId}/members/{userId}` |  | `TeamRequests.ChangeRole` | 204 |  |
| POST | `/api/teams/{teamId}/unarchive` |  |  | `TeamResponse` |  |
| GET | `/api/workspaces/{workspaceId}/teams` | `archived`? |  | `List<TeamResponse>` |  |
| POST | `/api/workspaces/{workspaceId}/teams` |  | `TeamRequests.Save` | `TeamResponse` (201) |  |

## AvatarController

Gói `com.workhub.user`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| GET | `/api/public/users/{id}/avatar` 🔓 |  |  | `byte[]` |  |

## ProfileController

Gói `com.workhub.user`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| DELETE | `/api/me` |  | `AuthRequests.DeleteAccount` | `Void` | Anonymises the account (see `AccountDeletionService`) and clears the caller's refresh cookie. */ |
| GET | `/api/me` |  |  | `UserProfile` |  |
| PUT | `/api/me` |  | `UpdateProfileRequest` | `UserProfile` |  |
| DELETE | `/api/me/avatar` |  |  | `UserProfile` |  |
| PUT | `/api/me/avatar` | `file` | multipart | `UserProfile` |  |
| POST | `/api/me/email-verification` |  |  | `Void` |  |
| POST | `/api/me/password` |  | `AuthRequests.ChangePassword` | `AuthResponse` | Other sessions are signed out; the caller gets a new session in the response. */ |

## WorkspaceController

Gói `com.workhub.workspace`.

| Method | Đường dẫn | Tham số | Body | Trả về | Ghi chú |
|---|---|---|---|---|---|
| GET | `/api/workspaces` |  |  | `List<WorkspaceResponse>` |  |
| POST | `/api/workspaces` |  | `WorkspaceRequest` | `WorkspaceResponse` (201) |  |
| DELETE | `/api/workspaces/{workspaceId}` |  | `DeleteConfirmation` | 204 |  |
| GET | `/api/workspaces/{workspaceId}` |  |  | `WorkspaceResponse` |  |
| PUT | `/api/workspaces/{workspaceId}` |  | `WorkspaceRequest` | `WorkspaceResponse` |  |
| GET | `/api/workspaces/{workspaceId}/members` |  |  | `List<WorkspaceMemberResponse>` |  |
| DELETE | `/api/workspaces/{workspaceId}/members/{userId}` |  |  | 204 | Removing yourself means leaving the workspace. */ |
| PUT | `/api/workspaces/{workspaceId}/members/{userId}` |  | `ChangeWorkspaceRoleRequest` | 204 |  |
| POST | `/api/workspaces/{workspaceId}/transfer-ownership` |  | `TransferOwnershipRequest` | 204 |  |

## WebSocket `/ws`

Khung đầu tiên `{"type":"auth","token":"<access token>"}` (10 giây), sau đó `subscribe`/`unsubscribe {projectId}`, `ping`.
Sự kiện: `notification`, `project.changed {projectId, area, actorId}`, `structure.changed`, `invitations.changed`, `chat.*`, `doc.*`.
Chi tiết ở `WorkHub/CLAUDE.md` (mục Realtime, Chat, Collaborative editing).
