package com.workhub.security;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Component;

/**
 * In-memory "sessions revoked at" per user, so this module's own access tokens (15 minutes, no database lookup when
 * decoded) also stop at once when ForgeAI Core locks the account or signs it out everywhere. Core tokens are checked
 * against {@code users.sessions_revoked_at}, which survives a restart; own tokens are short enough not to need it.
 */
@Component
public class RevokedSessions {

	private final Map<UUID, Instant> revokedAt = new ConcurrentHashMap<>();

	public void revoke(UUID userId, Instant at) {
		revokedAt.merge(userId, at, (a, b) -> a.isAfter(b) ? a : b);
	}

	public boolean isRevoked(UUID userId, Instant issuedAt) {
		return issuedBefore(issuedAt, revokedAt.get(userId));
	}

	/**
	 * {@code iat} has second precision: a token issued in the same second as the revocation (the new session right after
	 * a password change) must still pass, so whole seconds are compared.
	 */
	static boolean issuedBefore(Instant issuedAt, Instant revoked) {
		if (revoked == null) {
			return false;
		}
		if (issuedAt == null) {
			return true;
		}
		return issuedAt.getEpochSecond() < revoked.getEpochSecond();
	}

}
