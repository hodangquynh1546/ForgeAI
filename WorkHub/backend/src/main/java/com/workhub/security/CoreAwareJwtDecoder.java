package com.workhub.security;

import java.nio.charset.StandardCharsets;
import java.text.ParseException;
import java.util.UUID;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import com.nimbusds.jwt.JWTParser;

import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;

/**
 * Accepts this module's own access tokens and, when configured, tokens issued by ForgeAI Core. A Core token is
 * verified with Core's key, must be an access token whose owner is not waiting to change a temporary password, and is
 * then re-issued in memory with {@code sub} = this module's user id, so every controller ({@link CurrentUser}) and the
 * WebSocket keep working unchanged. The Core id stays in the {@code core_sub} claim.
 */
public class CoreAwareJwtDecoder implements JwtDecoder {

	private final JwtDecoder local;

	private final JwtDecoder core;

	private final CoreProperties properties;

	private final CoreIdentityService identities;

	private final RevokedSessions revoked;

	public CoreAwareJwtDecoder(JwtDecoder local, CoreProperties properties, CoreIdentityService identities,
			RevokedSessions revoked) {
		this.revoked = revoked;
		this.local = local;
		this.properties = properties;
		this.identities = identities;
		if (properties.enabled()) {
			SecretKey key = new SecretKeySpec(properties.jwtSecret().getBytes(StandardCharsets.UTF_8), "HmacSHA256");
			NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
			decoder.setJwtValidator(JwtValidators.createDefaultWithIssuer(properties.issuer()));
			this.core = decoder;
		}
		else {
			this.core = null;
		}
	}

	@Override
	public Jwt decode(String token) throws JwtException {
		if (core == null || !properties.issuer().equals(issuerOf(token))) {
			Jwt own = local.decode(token);
			if (own.getSubject() != null && revoked.isRevoked(UUID.fromString(own.getSubject()), own.getIssuedAt())) {
				throw new BadJwtException("Session revoked");
			}
			return own;
		}
		Jwt jwt = core.decode(token);
		Object typ = jwt.getClaims().get("typ");
		if (typ != null && !"access".equals(typ)) {
			throw new BadJwtException("Not an access token");
		}
		if (Boolean.TRUE.equals(jwt.getClaims().get("pwd_change"))) {
			throw new BadJwtException("Password change required");
		}
		String coreId = jwt.getSubject();
		if (coreId == null || coreId.isBlank()) {
			throw new BadJwtException("Token without subject");
		}
		CoreIdentityService.Account account;
		try {
			account = identities.resolve(coreId, jwt.getClaimAsString("email"), jwt.getClaimAsString("name"));
		}
		catch (IllegalArgumentException ex) {
			throw new BadJwtException(ex.getMessage());
		}
		if (account.locked()) {
			throw new BadJwtException("Account locked");
		}
		if (RevokedSessions.issuedBefore(jwt.getIssuedAt(), account.sessionsRevokedAt())
				|| revoked.isRevoked(account.id(), jwt.getIssuedAt())) {
			throw new BadJwtException("Session revoked");
		}
		UUID userId = account.id();
		return Jwt.withTokenValue(jwt.getTokenValue())
			.headers((h) -> h.putAll(jwt.getHeaders()))
			.claims((c) -> {
				c.putAll(jwt.getClaims());
				c.put("sub", userId.toString());
				c.put("core_sub", coreId);
			})
			.build();
	}

	/** Issuer read without verifying, only to pick the key; the chosen decoder verifies everything. */
	private static String issuerOf(String token) {
		try {
			return JWTParser.parse(token).getJWTClaimsSet().getIssuer();
		}
		catch (ParseException ex) {
			return null;
		}
	}

}
