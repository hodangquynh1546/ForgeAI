package com.workhub.core;

import java.util.List;

import com.workhub.common.ApiException;
import com.workhub.integration.IntegrationGate;
import com.workhub.issue.IssueMapper;
import com.workhub.issue.IssueRepository;
import com.workhub.issue.IssueResponses.IssueResponse;
import com.workhub.project.Project;
import com.workhub.project.ProjectRepository;

import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * What ForgeAI Core reads back (header {@code X-Integration-Key}): the tasks implementing its use cases, so the
 * Spec module shows progress next to each use case without ForgeBridge. Read-only; Core never writes tasks here
 * except through the user's own token.
 */
@RestController
public class CoreQueryController {

	private final IntegrationGate gate;

	private final ProjectRepository projects;

	private final IssueRepository issues;

	private final IssueMapper mapper;

	CoreQueryController(IntegrationGate gate, ProjectRepository projects, IssueRepository issues, IssueMapper mapper) {
		this.gate = gate;
		this.projects = projects;
		this.issues = issues;
		this.mapper = mapper;
	}

	@GetMapping("/api/integrations/core/projects/{coreProjectId}/usecase-issues")
	@Transactional(readOnly = true)
	public List<IssueResponse> usecaseIssues(@PathVariable String coreProjectId) {
		if (!gate.trusted()) {
			throw ApiException.forbidden("FORBIDDEN", "Only ForgeAI Core may call this endpoint");
		}
		Project project = projects.findByCoreProjectId(coreProjectId)
			.orElseThrow(() -> ApiException.notFound("PROJECT_NOT_FOUND", "No project for this Core project"));
		return mapper.toResponses(project, issues.findAllByProjectIdAndUsecaseIdIsNotNullOrderByBacklogRankAscIdAsc(project.getId()), false);
	}

}
