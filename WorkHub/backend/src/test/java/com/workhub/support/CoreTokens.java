package com.workhub.support;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Map;

import javax.crypto.spec.SecretKeySpec;

import com.nimbusds.jose.jwk.source.ImmutableSecret;

import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

/** Access tokens as ForgeAI Core issues them (the shared login), for tests. */
public final class CoreTokens {

	/** Same value as workhub.core.jwt-secret in the surefire configuration (pom.xml). */
	public static final String SECRET = "test-only-core-secret-not-for-use-0123456789";

	private CoreTokens() {
	}

	public static String token(String secret, Map<String, Object> extra) {
		var key = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
		var encoder = new NimbusJwtEncoder(new ImmutableSecret<>(key));
		Instant now = Instant.now();
		JwtClaimsSet.Builder claims = JwtClaimsSet.builder()
			.issuer("forgeai-core")
			.issuedAt(now)
			.expiresAt(now.plusSeconds(900))
			.claim("typ", "access");
		extra.forEach(claims::claim);
		return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims.build()))
			.getTokenValue();
	}

	public static String token(String coreId, String email, String name) {
		return token(SECRET, Map.of("sub", coreId, "email", email, "name", name));
	}

}
