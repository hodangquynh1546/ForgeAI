package com.workhub.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.workhub.support.TestApi;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** Core locks an account or signs it out everywhere: the Work module stops accepting its sessions at once. */
@SpringBootTest(properties = "workhub.integration.webhook-secret=lock-test-key")
@AutoConfigureMockMvc
class AccountLockTests {

	private static final String KEY = "lock-test-key";

	@Autowired
	private MockMvc mockMvc;

	private static String coreId() {
		return UUID.randomUUID().toString().replace("-", "").substring(0, 24);
	}

	/** A Core token issued a few seconds ago (as one already in the browser when the lock happens). */
	private static String oldCoreToken(String coreId, String email) {
		return CoreTokenTests.coreToken(CoreTokenTests.CORE_SECRET,
				Map.of("sub", coreId, "email", email, "name", "x", "iat", Instant.now().minusSeconds(5)));
	}

	private void lock(String coreId, String email, boolean locked) throws Exception {
		mockMvc
			.perform(post("/api/integrations/core/users/" + coreId + "/lock").header("X-Integration-Key", KEY)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"email\":\"" + email + "\",\"locked\":" + locked + "}"))
			.andExpect(status().isOk());
	}

	@Test
	void lockingRefusesCoreTokensUntilUnlockedAndOldTokensStayDead() throws Exception {
		String coreId = coreId();
		String email = TestApi.uniqueEmail();
		String token = oldCoreToken(coreId, email);
		mockMvc.perform(get("/api/me").header("Authorization", "Bearer " + token)).andExpect(status().isOk());

		lock(coreId, email, true);
		mockMvc.perform(get("/api/me").header("Authorization", "Bearer " + token)).andExpect(status().isUnauthorized());

		lock(coreId, email, false);
		// the old token was issued before the lock: still refused; a fresh one works again
		mockMvc.perform(get("/api/me").header("Authorization", "Bearer " + token)).andExpect(status().isUnauthorized());
		String fresh = CoreTokenTests.coreToken(coreId, email, "x");
		mockMvc.perform(get("/api/me").header("Authorization", "Bearer " + fresh)).andExpect(status().isOk());
	}

	@Test
	void lockingAnOwnAccountStopsItsTokensAndPasswordSignIn() throws Exception {
		TestApi.Session session = TestApi.register(mockMvc);
		String coreId = coreId();
		// a token issued in an earlier second than the lock
		Thread.sleep(1100);
		lock(coreId, session.email(), true);

		mockMvc.perform(get("/api/me").header("Authorization", session.bearer())).andExpect(status().isUnauthorized());
		mockMvc
			.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
				.content(TestApi.json("email", session.email(), "password", TestApi.PASSWORD)))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("ACCOUNT_LOCKED"));
		mockMvc.perform(post("/api/auth/refresh").cookie(session.refreshCookie())).andExpect(status().isUnauthorized());
	}

	@Test
	void revokeSessionsSignsOutEverywhereButAllowsNewSessions() throws Exception {
		String coreId = coreId();
		String email = TestApi.uniqueEmail();
		String token = oldCoreToken(coreId, email);
		mockMvc.perform(get("/api/me").header("Authorization", "Bearer " + token)).andExpect(status().isOk());

		mockMvc
			.perform(post("/api/integrations/core/users/" + coreId + "/revoke-sessions").header("X-Integration-Key", KEY)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.known").value(true));
		mockMvc.perform(get("/api/me").header("Authorization", "Bearer " + token)).andExpect(status().isUnauthorized());
		mockMvc.perform(get("/api/me").header("Authorization", "Bearer " + CoreTokenTests.coreToken(coreId, email, "x")))
			.andExpect(status().isOk());
	}

	@Test
	void onlyCoreMayLockAccounts() throws Exception {
		mockMvc
			.perform(post("/api/integrations/core/users/" + coreId() + "/lock").contentType(MediaType.APPLICATION_JSON)
				.content("{\"locked\":true}"))
			.andExpect(status().isForbidden());
		mockMvc
			.perform(post("/api/integrations/core/users/" + coreId() + "/lock").header("X-Integration-Key", "wrong")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"locked\":true}"))
			.andExpect(status().isForbidden());
	}

	@Test
	void unknownAccountsAreReported() throws Exception {
		mockMvc
			.perform(post("/api/integrations/core/users/" + coreId() + "/lock").header("X-Integration-Key", KEY)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"email\":\"" + TestApi.uniqueEmail() + "\",\"locked\":true}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.known").value(false));
	}

	@Test
	void sameSecondRuleKeepsTheNewSessionAfterARevocation() {
		Instant revoked = Instant.parse("2026-12-01T10:00:00.700Z");
		assertThat(RevokedSessions.issuedBefore(Instant.parse("2026-12-01T10:00:00Z"), revoked)).isFalse();
		assertThat(RevokedSessions.issuedBefore(Instant.parse("2026-12-01T09:59:59Z"), revoked)).isTrue();
		assertThat(RevokedSessions.issuedBefore(Instant.parse("2026-12-01T09:59:59Z"), null)).isFalse();
	}

}
