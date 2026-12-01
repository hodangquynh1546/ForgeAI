package com.workhub.core;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.workhub.common.ApiException;
import com.workhub.integration.IntegrationGate;
import com.workhub.issue.Issue;
import com.workhub.issue.IssueCollaborationService;
import com.workhub.issue.IssueRepository;
import com.workhub.issue.IssueResponses.CommentResponse;
import com.workhub.project.ProjectMember;
import com.workhub.project.ProjectMemberRepository;
import com.workhub.project.ProjectRole;
import com.workhub.user.User;
import com.workhub.user.UserRepository;

import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * Core posts the results of an AI coding run on the task (PR link, summary, tests): a normal comment written as the
 * person who asked for the run when they are a member of the project, otherwise as the project manager. Only Core may
 * call this (header {@code X-Integration-Key}); the AI never changes the task's status.
 */
@RestController
public class CoreIssueController {

	private final IntegrationGate gate;

	private final IssueRepository issues;

	private final IssueCollaborationService collaboration;

	private final UserRepository users;

	private final ProjectMemberRepository members;

	CoreIssueController(IntegrationGate gate, IssueRepository issues, IssueCollaborationService collaboration,
			UserRepository users, ProjectMemberRepository members) {
		this.gate = gate;
		this.issues = issues;
		this.collaboration = collaboration;
		this.users = users;
		this.members = members;
	}

	public record CommentRequest(String coreUserId, String body) {
	}

	@PostMapping("/api/integrations/core/issues/{issueId}/comments")
	public Map<String, Object> comment(@PathVariable UUID issueId, @RequestBody CommentRequest request) {
		if (!gate.trusted()) {
			throw ApiException.forbidden("FORBIDDEN", "Only ForgeAI Core may call this endpoint");
		}
		if (request.body() == null || request.body().isBlank()) {
			throw ApiException.badRequest("BODY_REQUIRED", "A comment needs a body");
		}
		Issue issue = issues.findById(issueId).orElseThrow(() -> ApiException.notFound("ISSUE_NOT_FOUND", "Issue not found"));
		UUID author = (request.coreUserId() == null) ? null
				: users.findByCoreId(request.coreUserId()).map(User::getId)
					.filter((id) -> members.existsByProjectIdAndUserId(issue.getProjectId(), id))
					.orElse(null);
		if (author == null) {
			author = members.findAllByProjectIdAndRole(issue.getProjectId(), ProjectRole.PROJECT_MANAGER).stream()
				.map(ProjectMember::getUserId).findFirst()
				.orElseThrow(() -> ApiException.conflict("NO_AUTHOR", "No member can write this comment"));
		}
		String body = (request.body().length() <= 5000) ? request.body() : request.body().substring(0, 4990) + "\n…";
		CommentResponse created = collaboration.addComment(author, issueId, body, List.of());
		return Map.of("commentId", created.id(), "authorId", author);
	}

}
