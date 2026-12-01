package com.workhub.security;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;

import com.workhub.user.User;
import com.workhub.user.UserRepository;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Maps a ForgeAI Core account to this module's user: by {@code core_id}, else by e-mail (an account that existed here
 * before Core owned users is claimed once), else a new user is created on the spot. Users created this way have an
 * unusable password: they only ever sign in through Core.
 */
@Service
public class CoreIdentityService {

	private final UserRepository users;

	private final TransactionTemplate tx;

	/** bcrypt of 32 random bytes nobody knows: no password matches it. */
	private final String unusablePasswordHash;

	public CoreIdentityService(UserRepository users, TransactionTemplate tx) {
		this.users = users;
		this.tx = tx;
		byte[] random = new byte[32];
		new SecureRandom().nextBytes(random);
		this.unusablePasswordHash = "{bcrypt}" + new BCryptPasswordEncoder().encode(Base64.getEncoder().encodeToString(random));
	}

	/** This module's user for a Core account, with what the decoder needs to refuse revoked sessions. */
	public record Account(UUID id, boolean locked, java.time.Instant sessionsRevokedAt) {

		static Account of(User user) {
			return new Account(user.getId(), user.isLocked(), user.getSessionsRevokedAt());
		}

	}

	public Account resolve(String coreId, String email, String name) {
		try {
			return tx.execute((status) -> resolveInTx(coreId, email, name));
		}
		catch (DataIntegrityViolationException race) {
			// the first two requests of a new user arrived together: the other one created the row, read it back
			return tx.execute((status) -> resolveInTx(coreId, email, name));
		}
	}

	private Account resolveInTx(String coreId, String email, String name) {
		User byCore = users.findByCoreId(coreId).orElse(null);
		if (byCore != null) {
			if (name != null && !name.isBlank() && !trim(name).equals(byCore.getFullName())) {
				byCore.rename(trim(name));
			}
			return Account.of(byCore);
		}
		if (email == null || email.isBlank()) {
			throw new IllegalArgumentException("Core token without e-mail for an unknown user");
		}
		String normalized = User.normalizeEmail(email);
		User byEmail = users.findByEmail(normalized).orElse(null);
		if (byEmail != null) {
			byEmail.linkCore(coreId);
			byEmail.markEmailVerified(); // Core accounts are issued by an admin for that address
			return Account.of(byEmail);
		}
		String fullName = (name == null || name.isBlank()) ? normalized.split("@")[0] : trim(name);
		User created = new User(normalized, unusablePasswordHash, fullName);
		// "changed at the epoch": while ForgeBridge still signs people in with their password, Core's password (asked
		// through the identity peer) is always newer than this placeholder and gets adopted.
		created.adoptPasswordHash(unusablePasswordHash, Instant.EPOCH);
		created.linkCore(coreId);
		created.markEmailVerified();
		return Account.of(users.saveAndFlush(created));
	}

	private static String trim(String name) {
		String s = name.strip();
		return (s.length() > 150) ? s.substring(0, 150) : s;
	}

}
