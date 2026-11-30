package com.workhub.security;

import java.time.Clock;
import java.time.Instant;
import java.util.Optional;

import com.workhub.auth.AuthService;
import com.workhub.integration.IntegrationTokenService;
import com.workhub.realtime.RealtimeHub;
import com.workhub.user.User;
import com.workhub.user.UserRepository;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What ForgeAI Core tells this module about an account it owns: locked/unlocked, or signed out everywhere (password
 * changed or reset). Locking takes effect at once: refresh and integration tokens are revoked, every token issued
 * before now is refused, and the person's WebSockets are closed.
 */
@Service
public class AccountLockService {

	private final UserRepository users;

	private final AuthService auth;

	private final IntegrationTokenService integrationTokens;

	private final RevokedSessions revoked;

	private final RealtimeHub hub;

	private final Clock clock;

	AccountLockService(UserRepository users, AuthService auth, IntegrationTokenService integrationTokens,
			RevokedSessions revoked, RealtimeHub hub, Clock clock) {
		this.users = users;
		this.auth = auth;
		this.integrationTokens = integrationTokens;
		this.revoked = revoked;
		this.hub = hub;
		this.clock = clock;
	}

	/** The account by Core id, else by e-mail (an account Core has not claimed yet); empty when this module never saw it. */
	private Optional<User> find(String coreId, String email) {
		Optional<User> byCore = users.findByCoreId(coreId);
		if (byCore.isPresent() || email == null || email.isBlank()) {
			return byCore;
		}
		return users.findByEmail(User.normalizeEmail(email)).map((u) -> {
			u.linkCore(coreId);
			return u;
		});
	}

	@Transactional
	public boolean setLocked(String coreId, String email, boolean locked) {
		Optional<User> found = find(coreId, email);
		if (found.isEmpty()) {
			return false;
		}
		User user = found.get();
		if (locked) {
			Instant now = clock.instant();
			user.lock(now);
			cut(user, now);
		}
		else {
			user.unlock();
		}
		return true;
	}

	@Transactional
	public boolean revokeSessions(String coreId, String email) {
		Optional<User> found = find(coreId, email);
		if (found.isEmpty()) {
			return false;
		}
		Instant now = clock.instant();
		found.get().revokeSessions(now);
		cut(found.get(), now);
		return true;
	}

	private void cut(User user, Instant now) {
		revoked.revoke(user.getId(), now);
		auth.signOutEverywhere(user.getId());
		integrationTokens.revokeAllOf(user.getId());
		hub.closeUser(user.getId());
	}

}
