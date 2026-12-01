package com.workhub.core;

import java.util.List;
import java.util.Map;

import com.workhub.common.ApiException;
import com.workhub.integration.IntegrationGate;
import com.workhub.issue.IssueService;
import com.workhub.project.Project;
import com.workhub.project.ProjectMember;
import com.workhub.project.ProjectMemberRepository;
import com.workhub.project.ProjectRepository;
import com.workhub.project.ProjectRole;

import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * Core reports use cases that changed in a new spec version (header {@code X-Integration-Key}); tasks linked to them
 * and built on an older version are flagged "requirement changed" with the diff.
 */
@RestController
public class RequirementChangeController {

	private final IntegrationGate gate;

	private final ProjectRepository projects;

	private final IssueService issues;

	private final ProjectMemberRepository members;

	RequirementChangeController(IntegrationGate gate, ProjectRepository projects, IssueService issues,
			ProjectMemberRepository members) {
		this.members = members;
		this.gate = gate;
		this.projects = projects;
		this.issues = issues;
	}

	public record Change(String usecaseId, String name, Boolean removed, String diff) {
	}

	/** {@code workProjectId}: while ForgeBridge still links projects (phase 1) this module may not know the Core id yet. */
	public record Report(String coreProjectId, String workProjectId, String version, List<Change> changes) {
	}

	@PostMapping("/api/integrations/core/requirement-changes")
	@Transactional
	public Map<String, Object> report(@RequestBody Report report) {
		if (!gate.trusted()) {
			throw ApiException.forbidden("FORBIDDEN", "Only ForgeAI Core may call this endpoint");
		}
		Project project = projects.findByCoreProjectId(report.coreProjectId())
			.or(() -> byWorkId(report))
			.orElseThrow(() -> ApiException.notFound("PROJECT_NOT_FOUND", "No project for this Core project"));
		// the history needs an actor: the project manager stands in for Core
		java.util.UUID actor = members.findAllByProjectIdAndRole(project.getId(), ProjectRole.PROJECT_MANAGER).stream()
			.map(ProjectMember::getUserId).findFirst().orElse(project.getCreatedBy());
		int flagged = 0;
		for (Change c : (report.changes() == null) ? List.<Change>of() : report.changes()) {
			if (c.usecaseId() == null || c.usecaseId().isBlank()) {
				continue;
			}
			flagged += issues.flagRequirementChange(project.getId(), actor, c.usecaseId(), report.version(), Boolean.TRUE.equals(c.removed()),
					truncate(c.diff()), c.name());
		}
		return Map.of("flagged", flagged);
	}

	/** Fallback by this module's id, only for a project not yet tied to another Core project; ties it now. */
	private java.util.Optional<Project> byWorkId(Report report) {
		if (report.workProjectId() == null || report.coreProjectId() == null) {
			return java.util.Optional.empty();
		}
		java.util.UUID id;
		try {
			id = java.util.UUID.fromString(report.workProjectId());
		}
		catch (IllegalArgumentException ex) {
			return java.util.Optional.empty();
		}
		return projects.findById(id).filter((p) -> p.getCoreProjectId() == null).map((p) -> {
			p.linkCore(report.coreProjectId());
			return p;
		});
	}

	/** Diffs are for reading, not storage: at most 20 000 characters per task. */
	private static String truncate(String diff) {
		return (diff == null || diff.length() <= 20_000) ? diff : diff.substring(0, 20_000) + "\n…";
	}

}
