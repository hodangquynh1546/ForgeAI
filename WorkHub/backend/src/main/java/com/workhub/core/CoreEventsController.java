package com.workhub.core;

import java.util.ArrayList;
import java.util.List;

import com.workhub.common.ApiException;
import com.workhub.integration.IntegrationGate;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * One-way events from ForgeAI Core (header {@code X-Integration-Key}): users and projects with their members. Each item
 * is applied in its own transaction; failures are listed in the answer and Core retries them.
 */
@RestController
public class CoreEventsController {

	private final IntegrationGate gate;

	private final CoreSyncService sync;

	CoreEventsController(IntegrationGate gate, CoreSyncService sync) {
		this.gate = gate;
		this.sync = sync;
	}

	@PostMapping("/api/integrations/core/events")
	public CoreEvents.Result apply(@RequestBody CoreEvents.Batch batch) {
		if (!gate.trusted()) {
			throw ApiException.forbidden("FORBIDDEN", "Only ForgeAI Core may call this endpoint");
		}
		// each item through the proxy, in its own transaction: a bad project does not stop the others
		List<CoreEvents.Failure> failures = new ArrayList<>();
		int users = 0;
		for (CoreEvents.UserState u : (batch.users() == null) ? List.<CoreEvents.UserState>of() : batch.users()) {
			try {
				sync.applyUser(u);
				users++;
			}
			catch (RuntimeException ex) {
				failures.add(failure("user", u.coreId(), ex));
			}
		}
		List<CoreEvents.ProjectResult> results = new ArrayList<>();
		for (CoreEvents.ProjectState p : (batch.projects() == null) ? List.<CoreEvents.ProjectState>of() : batch.projects()) {
			try {
				results.add(sync.applyProject(p));
			}
			catch (RuntimeException ex) {
				failures.add(failure("project", p.coreProjectId(), ex));
			}
		}
		return new CoreEvents.Result(users, results, failures);
	}

	private static CoreEvents.Failure failure(String kind, String id, RuntimeException ex) {
		String code = (ex instanceof ApiException api) ? api.getCode() : ex.getClass().getSimpleName();
		return new CoreEvents.Failure(kind, id, code, ex.getMessage());
	}

}
