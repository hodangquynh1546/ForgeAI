package com.workhub.core;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import com.workhub.common.ApiException;
import com.workhub.core.CoreEvents.Member;
import com.workhub.core.CoreEvents.ProjectResult;
import com.workhub.core.CoreEvents.ProjectState;
import com.workhub.core.CoreEvents.UserState;
import com.workhub.project.Methodology;
import com.workhub.project.Project;
import com.workhub.project.ProjectMember;
import com.workhub.project.ProjectMemberRepository;
import com.workhub.project.ProjectRepository;
import com.workhub.project.ProjectRequests;
import com.workhub.project.ProjectResponse;
import com.workhub.project.ProjectRole;
import com.workhub.project.ProjectService;
import com.workhub.project.ProjectStatus;
import com.workhub.security.AccountLockService;
import com.workhub.security.CoreIdentityService;
import com.workhub.team.TeamRequests;
import com.workhub.team.TeamResponse;
import com.workhub.team.TeamService;
import com.workhub.workspace.WorkspaceMember;
import com.workhub.workspace.WorkspaceMemberRepository;
import com.workhub.workspace.WorkspaceRequest;
import com.workhub.workspace.WorkspaceResponse;
import com.workhub.workspace.WorkspaceRole;
import com.workhub.workspace.WorkspaceService;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Applies ForgeAI Core's users and projects here (one-way: Core owns them). Projects Core creates land in the owner's
 * default workspace, one team per project; their membership follows Core's exactly (owner = PROJECT_MANAGER, editor =
 * DEVELOPER, viewer = STAKEHOLDER). Scrum roles given in this module (Product Owner, Scrum Master, QA) are kept as long
 * as Core's class of the person (editor vs viewer) does not change. Changes go through the normal services, acting as
 * the project's manager, so every rule (single holders, workspace guests, notifications, history) still applies.
 */
@Service
public class CoreSyncService {

	private final CoreIdentityService identities;

	private final AccountLockService locks;

	private final ProjectRepository projects;

	private final ProjectMemberRepository projectMembers;

	private final ProjectService projectService;

	private final TeamService teamService;

	private final WorkspaceService workspaceService;

	private final WorkspaceMemberRepository workspaceMembers;

	private final CoreWorkspaceRepository coreWorkspaces;

	CoreSyncService(CoreIdentityService identities, AccountLockService locks, ProjectRepository projects,
			ProjectMemberRepository projectMembers, ProjectService projectService, TeamService teamService,
			WorkspaceService workspaceService, WorkspaceMemberRepository workspaceMembers,
			CoreWorkspaceRepository coreWorkspaces) {
		this.identities = identities;
		this.locks = locks;
		this.projects = projects;
		this.projectMembers = projectMembers;
		this.projectService = projectService;
		this.teamService = teamService;
		this.workspaceService = workspaceService;
		this.workspaceMembers = workspaceMembers;
		this.coreWorkspaces = coreWorkspaces;
	}

	@Transactional
	public void applyUser(UserState user) {
		identities.resolve(user.coreId(), user.email(), user.name());
		locks.setLocked(user.coreId(), user.email(), Boolean.TRUE.equals(user.locked()));
	}

	private UUID userOf(Member m) {
		return identities.resolve(m.coreId(), m.email(), m.name()).id();
	}

	@Transactional
	public ProjectResult applyProject(ProjectState state) {
		if (state.owner() == null || state.coreProjectId() == null || state.name() == null || state.name().isBlank()) {
			throw ApiException.badRequest("INVALID_EVENT", "A project needs coreProjectId, name and owner");
		}
		UUID ownerId = userOf(state.owner());
		Project project = projects.findByCoreProjectId(state.coreProjectId()).orElse(null);
		boolean created = false;
		if (project == null && state.workProjectId() != null) {
			project = projects.findById(state.workProjectId()).orElse(null);
			if (project != null && project.getCoreProjectId() != null && !project.getCoreProjectId().equals(state.coreProjectId())) {
				throw ApiException.conflict("PROJECT_LINKED_ELSEWHERE", "This project already belongs to another Core project");
			}
			if (project != null) {
				project.linkCore(state.coreProjectId());
			}
		}
		if (project == null) {
			project = create(state, ownerId);
			created = true;
		}
		UUID projectId = project.getId();

		Map<UUID, String> desired = new HashMap<>();
		desired.put(ownerId, "owner");
		for (Member m : (state.members() == null) ? List.<Member>of() : state.members()) {
			UUID id = userOf(m);
			if (!desired.containsKey(id)) {
				desired.put(id, "viewer".equals(m.role()) ? "viewer" : "editor");
			}
		}
		boolean wasArchived = project.getStatus() == ProjectStatus.ARCHIVED;
		if (wasArchived && Boolean.TRUE.equals(state.archived())) {
			// archived on both sides: read-only, nothing to apply
			return new ProjectResult(state.coreProjectId(), projectId, project.getProjectKey(), project.getWorkspaceId(),
					project.getTeamId(), created);
		}
		if (wasArchived) {
			projectService.changeStatus(managerOf(projectId, ownerId), projectId, ProjectStatus.ACTIVE); // restored in Core
		}
		syncMembers(project, ownerId, desired);
		UUID manager = managerOf(projectId, ownerId);
		if (!created && (!state.name().strip().equals(project.getName())
				|| !java.util.Objects.equals(blankToNull(state.description()), project.getDescription()))) {
			projectService.update(manager, projectId, new ProjectRequests.Update(state.name().strip(),
					blankToNull(state.description()), project.getStartDate(), project.getEndDate(), project.getMethodology()));
		}
		if (Boolean.TRUE.equals(state.archived())) {
			projectService.changeStatus(manager, projectId, ProjectStatus.ARCHIVED);
		}
		return new ProjectResult(state.coreProjectId(), projectId, project.getProjectKey(), project.getWorkspaceId(),
				project.getTeamId(), created);
	}

	private Project create(ProjectState state, UUID ownerId) {
		UUID workspaceId = coreWorkspaces.findById(state.owner().coreId())
			.map(CoreWorkspace::getWorkspaceId)
			.filter((id) -> workspaceMembers.existsByWorkspaceIdAndUserId(id, ownerId))
			.orElseGet(() -> {
				String label = (state.owner().name() == null || state.owner().name().isBlank()) ? state.owner().email() : state.owner().name();
				WorkspaceResponse ws = workspaceService.create(ownerId, new WorkspaceRequest(trim("ForgeAI · " + label, 100), null, null));
				coreWorkspaces.save(new CoreWorkspace(state.owner().coreId(), ws.id()));
				return ws.id();
			});
		TeamResponse team = teamService.create(ownerId, workspaceId,
				new TeamRequests.Save(uniqueTeamName(ownerId, workspaceId, state.name()), null));
		String key = uniqueKey(workspaceId, state.name());
		ProjectResponse response = projectService.create(ownerId, team.id(), new ProjectRequests.Create(key, trim(state.name().strip(), 100),
				blankToNull(state.description()), null, null, Methodology.SCRUM, List.of()));
		Project project = projects.findById(response.id()).orElseThrow();
		project.linkCore(state.coreProjectId());
		return project;
	}

	/** Membership = Core's: add the missing, fix the class (editor/viewer), move the manager role to the owner, remove the rest. */
	private void syncMembers(Project project, UUID ownerId, Map<UUID, String> desired) {
		UUID projectId = project.getId();
		for (UUID userId : desired.keySet()) {
			if (!workspaceMembers.existsByWorkspaceIdAndUserId(project.getWorkspaceId(), userId)) {
				// like accepting a project invitation: in the workspace as a guest, only this project is visible
				workspaceMembers.save(new WorkspaceMember(project.getWorkspaceId(), userId, WorkspaceRole.MEMBER, true));
			}
		}
		UUID actor = managerOf(projectId, ownerId);
		if (!rolesOf(projectId, ownerId).contains(ProjectRole.PROJECT_MANAGER)) {
			Set<ProjectRole> roles = new HashSet<>(rolesOf(projectId, ownerId));
			// the manager role covers everything a developer or stakeholder may do; Scrum roles (PO, SM, QA) stay
			roles.removeIf((r) -> r == ProjectRole.STAKEHOLDER || r == ProjectRole.DEVELOPER);
			roles.add(ProjectRole.PROJECT_MANAGER);
			if (rolesOf(projectId, ownerId).isEmpty()) {
				projectService.addMember(actor, projectId, new ProjectRequests.AddMember(ownerId, ProjectRole.PROJECT_MANAGER));
			}
			else {
				projectService.changeMemberRoles(actor, projectId, ownerId, roles);
			}
			actor = ownerId;
		}
		for (Map.Entry<UUID, String> e : desired.entrySet()) {
			UUID userId = e.getKey();
			if (userId.equals(ownerId)) {
				continue;
			}
			Set<ProjectRole> held = rolesOf(projectId, userId);
			boolean viewer = "viewer".equals(e.getValue());
			if (held.isEmpty()) {
				projectService.addMember(actor, projectId,
						new ProjectRequests.AddMember(userId, viewer ? ProjectRole.STAKEHOLDER : ProjectRole.DEVELOPER));
			}
			else if (viewer && !held.equals(Set.of(ProjectRole.STAKEHOLDER))) {
				projectService.changeMemberRoles(actor, projectId, userId, Set.of(ProjectRole.STAKEHOLDER));
			}
			else if (!viewer && held.equals(Set.of(ProjectRole.STAKEHOLDER))) {
				projectService.changeMemberRoles(actor, projectId, userId, Set.of(ProjectRole.DEVELOPER));
			}
		}
		Set<UUID> current = projectMembers.findAllByProjectId(projectId).stream().map(ProjectMember::getUserId)
			.collect(Collectors.toSet());
		for (UUID userId : current) {
			if (!desired.containsKey(userId)) {
				projectService.removeMember(actor, projectId, userId);
			}
		}
	}

	private Set<ProjectRole> rolesOf(UUID projectId, UUID userId) {
		return projectMembers.findAllByProjectIdAndUserId(projectId, userId).stream().map(ProjectMember::getRole)
			.collect(Collectors.toSet());
	}

	/** Who acts for Core on this project: its manager, else the Core owner. */
	private UUID managerOf(UUID projectId, UUID fallback) {
		List<ProjectMember> managers = projectMembers.findAllByProjectIdAndRole(projectId, ProjectRole.PROJECT_MANAGER);
		return managers.isEmpty() ? fallback : managers.get(0).getUserId();
	}

	private String uniqueTeamName(UUID ownerId, UUID workspaceId, String name) {
		String base = trim(name.strip(), 90);
		Set<String> taken = teamService.list(ownerId, workspaceId, true).stream().map((t) -> t.name().toLowerCase(Locale.ROOT))
			.collect(Collectors.toSet());
		taken.addAll(teamService.list(ownerId, workspaceId, false).stream().map((t) -> t.name().toLowerCase(Locale.ROOT)).toList());
		String candidate = base;
		for (int i = 2; taken.contains(candidate.toLowerCase(Locale.ROOT)); i++) {
			candidate = base + " (" + i + ")";
		}
		return candidate;
	}

	/** 2–10 letters/digits from the name (accents removed), unique in the workspace: SHOP, SHOP2, … */
	String uniqueKey(UUID workspaceId, String name) {
		String ascii = java.text.Normalizer.normalize(name, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "")
			.replace('đ', 'd').replace('Đ', 'D').toUpperCase(Locale.ROOT);
		String words = java.util.Arrays.stream(ascii.split("[^A-Z0-9]+")).filter((w) -> !w.isEmpty())
			.collect(Collectors.joining());
		String letters = words.replaceFirst("^[0-9]+", "");
		String base = letters.length() >= 2 ? letters.substring(0, Math.min(8, letters.length())) : "PRJ";
		String key = base;
		for (int i = 2; projects.existsByWorkspaceIdAndProjectKey(workspaceId, key); i++) {
			key = base + i;
		}
		return key;
	}

	private static String blankToNull(String s) {
		return (s == null || s.isBlank()) ? null : s.strip();
	}

	private static String trim(String s, int max) {
		return (s.length() > max) ? s.substring(0, max) : s;
	}


}
