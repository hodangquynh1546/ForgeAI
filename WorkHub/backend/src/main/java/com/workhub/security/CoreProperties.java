package com.workhub.security;

import java.nio.charset.StandardCharsets;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * ForgeAI Core (the shared login). Core signs access tokens with HS256 and {@code iss = issuer}; this module accepts
 * them when {@code jwtSecret} is set (blank = only this module's own tokens, as before).
 * {@code selfRegistration=false} closes the public sign-up: accounts are provisioned by an admin in Core.
 */
@ConfigurationProperties("workhub.core")
public record CoreProperties(String jwtSecret, String issuer, boolean selfRegistration) {

	public CoreProperties {
		jwtSecret = (jwtSecret == null) ? "" : jwtSecret;
		issuer = (issuer == null || issuer.isBlank()) ? "forgeai-core" : issuer;
		if (!jwtSecret.isEmpty() && jwtSecret.getBytes(StandardCharsets.UTF_8).length < 32) {
			throw new IllegalArgumentException("workhub.core.jwt-secret must be at least 32 bytes for HS256");
		}
	}

	public boolean enabled() {
		return !jwtSecret.isEmpty();
	}

}
