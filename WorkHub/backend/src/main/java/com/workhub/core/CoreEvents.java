package com.workhub.core;

import java.util.List;
import java.util.UUID;

/**
 * What ForgeAI Core sends: the current state of users and projects it owns (state transfer, not deltas), so applying
 * the same event twice or out of date order converges on Core's latest state.
 */
public final class CoreEvents {

	private CoreEvents() {
	}

	public record UserState(String coreId, String email, String name, Boolean locked) {
	}

	/** A member as Core sees it; {@code role} is owner, editor or viewer. */
	public record Member(String coreId, String email, String name, String role) {
	}

	/**
	 * {@code workProjectId} (optional) is the project this one is already paired with (data merge, ForgeBridge link): it
	 * is linked instead of creating a new one.
	 */
	public record ProjectState(String coreProjectId, UUID workProjectId, String name, String description, Boolean archived,
			Member owner, List<Member> members) {
	}

	public record Batch(List<UserState> users, List<ProjectState> projects) {
	}

	public record ProjectResult(String coreProjectId, UUID workProjectId, String key, UUID workspaceId, UUID teamId,
			boolean created) {
	}

	public record Failure(String kind, String id, String code, String message) {
	}

	public record Result(int users, List<ProjectResult> projects, List<Failure> failures) {
	}

}
