package com.workhub.integration;

import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface IntegrationTokenRepository extends JpaRepository<IntegrationToken, UUID> {

	Optional<IntegrationToken> findByTokenHash(String tokenHash);

	@org.springframework.data.jpa.repository.Modifying(flushAutomatically = true, clearAutomatically = true)
	@org.springframework.data.jpa.repository.Query("update IntegrationToken t set t.revokedAt = :now where t.userId = :userId and t.revokedAt is null")
	int revokeAllOf(@org.springframework.data.repository.query.Param("userId") UUID userId,
			@org.springframework.data.repository.query.Param("now") java.time.Instant now);

}
