package com.workhub.security;

import java.util.Map;

import com.workhub.common.ApiException;
import com.workhub.integration.IntegrationGate;

import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * Called by ForgeAI Core only (header {@code X-Integration-Key}), never by people: Core owns the accounts and tells
 * this module when one is locked, unlocked or signed out everywhere.
 */
@RestController
public class CoreAccountController {

	private final IntegrationGate gate;

	private final AccountLockService locks;

	CoreAccountController(IntegrationGate gate, AccountLockService locks) {
		this.gate = gate;
		this.locks = locks;
	}

	public record LockRequest(String email, boolean locked) {
	}

	public record SessionsRequest(String email) {
	}

	private void requireCore() {
		if (!gate.trusted()) {
			throw ApiException.forbidden("FORBIDDEN", "Only ForgeAI Core may call this endpoint");
		}
	}

	/** Lock or unlock; {@code known} tells whether this module had the account at all. */
	@PostMapping("/api/integrations/core/users/{coreId}/lock")
	public Map<String, Object> lock(@PathVariable String coreId, @RequestBody LockRequest request) {
		requireCore();
		return Map.of("known", locks.setLocked(coreId, request.email(), request.locked()));
	}

	@PostMapping("/api/integrations/core/users/{coreId}/revoke-sessions")
	public Map<String, Object> revokeSessions(@PathVariable String coreId, @RequestBody(required = false) SessionsRequest request) {
		requireCore();
		return Map.of("known", locks.revokeSessions(coreId, (request == null) ? null : request.email()));
	}

}
